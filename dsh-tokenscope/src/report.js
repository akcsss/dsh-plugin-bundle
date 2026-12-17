import { Worker, parentPort, workerData } from 'node:worker_threads'
import { Ledger } from './ledger.js'

// The host owns the reporting calendar. Use local midnights, not 24-hour
// arithmetic: a daylight-saving transition can shorten or extend a day.
export function dayOf(time) {
  const date = new Date(time)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function validDay(day) {
  return typeof day === 'string' && /^(?:19|20|21)\d{2}-\d{2}-\d{2}$/.test(day) &&
    dayOf(new Date(`${day}T12:00:00`)) === day
}

export function parseRange(params) {
  const range = {}
  for (const [key, value] of params) {
    if (!['from', 'to', 'day'].includes(key) || Object.hasOwn(range, key) || !validDay(value)) {
      throw new RangeError('Expected one ISO calendar day per field')
    }
    range[key] = value
  }
  const { from = '', to = '9999', day } = range
  if (from > to || (day && (day < from || day > to))) throw new RangeError('Inconsistent reporting interval')
  return range
}

function empty() {
  return { tokens: 0, input: 0, uncached: 0, read: 0, write: 0, output: 0, reasoning: 0,
    calls: 0, missing: 0, cacheRate: null, measuredRate: null, measuredInput: 0,
    unknownCache: 0, unknownReasoning: 0, partial: 0 }
}

function record(stats, row) {
  if (row.missing) {
    stats.missing++
    return
  }
  const n = row.calls ?? 1
  stats.calls += n
  stats.tokens += row.total
  stats.input += row.total - row.output
  stats.output += row.output
  stats.uncached += row.uncached
  stats.read += row.read ?? 0
  stats.write += row.write ?? 0
  stats.reasoning += row.reasoning ?? 0
  if (row.read == null) stats.unknownCache += n
  else stats.measuredInput += row.total - row.output
  if (row.reasoning == null) stats.unknownReasoning += n
  if (row.read == null || row.write == null || row.total !== row.uncached + row.read + row.write + row.output) {
    stats.partial += n
  }
}

function finish(stats) {
  if (stats.measuredInput > 0) stats.measuredRate = stats.read / stats.measuredInput
  if (!stats.unknownCache) stats.cacheRate = stats.measuredRate
  if (![stats.tokens, stats.calls, stats.missing].every(Number.isSafeInteger)) throw new RangeError('Counter overflow')
  return stats
}

function group(table, key, row) {
  let stats = table.get(key)
  if (!stats) {
    stats = { key, ...empty() }
    table.set(key, stats)
  }
  record(stats, row)
}

const rank = map => Array.from(map.values(), finish).sort((a, b) => b.tokens - a.tokens || a.key.localeCompare(b.key))

// Display-only grouping. Keep ambiguous short names on live providers intact.
export function family(name, imported = false) {
  const base = name.replace(/\[[\w.-]+=[^\[\],]+(?:,[\w.-]+=[^\[\],]+)*\]$/, '') || name
  if ((imported && base === 'flash') || /^(?:[\w.-]+\/)?(?:person-)?deepseek-v4[.-]?1-flash(?:-(?:26)?1017)?$/i.test(base)) {
    return 'DeepSeek V4.1 Flash'
  }
  return base
}

export function buildReport(ledger, { from, to, day } = {}, now = Date.now()) {
  const start = from ? Date.parse(`${from}T00:00:00`) : 0
  let end = Number.MAX_SAFE_INTEGER
  if (to) {
    const midnight = new Date(`${to}T00:00:00`)
    end = midnight.setDate(midnight.getDate() + 1)
  }
  const totals = empty()
  const tables = { models: new Map(), providers: new Map(), projects: new Map(), sessions: new Map(),
    agents: new Map(), kinds: new Map() }
  const days = new Map(), detailModels = new Map(), detailTotals = empty()
  let importedCalls = 0
  function add(row, stamp) {
    const model = family(row.model, row.kind === 'imported')
    record(totals, row)
    group(days, stamp, row)
    group(tables.models, model, row)
    group(tables.providers, row.provider, row)
    group(tables.projects, row.project, row)
    group(tables.sessions, row.id.slice(0, 12), row)
    group(tables.agents, row.agent, row)
    group(tables.kinds, row.kind, row)
    if (day === stamp) {
      record(detailTotals, row)
      group(detailModels, model, row)
    }
  }
  for (const row of ledger.rows(start, end)) add(row, dayOf(row.time))
  for (const row of ledger.history()) {
    if ((from && row.day < from) || (to && row.day > to)) continue
    add({ ...row, agent: 'imported', kind: 'imported', project: 'imported', provider: 'imported' }, row.day)
    importedCalls += row.calls
  }
  const report = {
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone, today: dayOf(now), updatedAt: now,
    from: from ?? null, to: to ?? null,
    totals: finish(totals), importedCalls, sessionsTotal: tables.sessions.size,
    days: Array.from(days.values(), finish).sort((a, b) => a.key.localeCompare(b.key)),
    detail: day ? { day, totals: finish(detailTotals), models: rank(detailModels) } : null,
  }
  for (const [name, table] of Object.entries(tables)) {
    report[name] = rank(table)
    if (name === 'sessions') report[name] = report[name].slice(0, 100)
  }
  return report
}

// One read-only thread and a bounded cache. A range change never replays the
// source logs. Slow scans do not hold the DSH event loop or open write locks.
if (parentPort && workerData?.tokenScopeReader) {
  const ledger = new Ledger(workerData.tokenScopeReader, { readOnly: true })
  const cache = new Map()
  let epoch
  parentPort.on('message', ({ key, range }) => {
    try {
      const version = ledger.version()
      if (version !== epoch) {
        cache.clear()
        epoch = version
      }
      let report = cache.get(key)
      if (!report || dayOf(Date.now()) !== report.today) {
        report = ledger.snapshot(() => buildReport(ledger, range))
        if (cache.size >= 6) cache.delete(cache.keys().next().value)
        cache.set(key, report)
      }
      parentPort.postMessage({ key, report })
    } catch {
      parentPort.postMessage({ key, error: true })
    }
  })
}

export function createReader(path) {
  let thread, closed = false
  const requests = new Map()
  function start() {
    const worker = new Worker(new URL(import.meta.url), { workerData: { tokenScopeReader: path }, execArgv: [] })
    const fail = () => {
      if (worker !== thread) return
      thread = undefined
      for (const request of requests.values()) request.reject(new Error('Report worker stopped'))
      requests.clear()
    }
    worker.on('error', fail)
    worker.once('exit', fail)
    worker.on('message', ({ key, report, error }) => {
      if (thread !== worker) return
      const waiting = requests.get(key)
      requests.delete(key)
      if (error) waiting?.reject(new Error('Report unavailable'))
      else waiting?.resolve(report)
    })
    worker.unref()
    return worker
  }
  return {
    async query(range) {
      if (closed) throw new Error('Closed reader')
      const key = JSON.stringify([range.from, range.to, range.day])
      if (requests.has(key)) return requests.get(key).promise
      if (requests.size >= 12) throw new Error('Busy reader')
      thread ??= start()
      const pending = Promise.withResolvers()
      requests.set(key, pending)
      thread.ref()
      thread.postMessage({ key, range })
      try { return await pending.promise } finally { if (!requests.size) thread?.unref() }
    },
    async close() {
      closed = true
      await thread?.terminate()
    },
  }
}
