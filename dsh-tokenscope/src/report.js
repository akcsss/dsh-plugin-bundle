import { Worker, parentPort, workerData } from 'node:worker_threads'
import { Ledger } from './ledger.js'
import { decodeAliases, family, modelResolver, validLabel } from './models.js'
import { Catalog } from './catalog.js'
import { addCost, bundled, costFields, estimate, finishCost, parseRates, priceResolver, snapshotDate } from './pricing.js'

export { family }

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

export function parseRange(params, aliasHeader, ratesHeader) {
  const range = {}
  for (const [key, value] of params) {
    if (Object.hasOwn(range, key)) throw new RangeError('Duplicate field')
    if (key === 'tariff') {
      if (!['peak', 'base'].includes(value)) throw new RangeError('Invalid price mode')
    } else if (key === 'grouping') {
      if (!['auto', 'raw', 'manual'].includes(value)) throw new RangeError('Invalid model grouping')
    } else if (key === 'model' || key === 'provider') {
      if (!validLabel(value)) throw new RangeError('Invalid dimension')
    } else if (!['from', 'to', 'day'].includes(key) || !validDay(value)) throw new RangeError('Invalid date')
    range[key] = value
  }
  if (aliasHeader !== undefined) {
    if (range.grouping !== 'manual') throw new RangeError('Unexpected model aliases')
    range.aliases = decodeAliases(aliasHeader)
  }
  if (ratesHeader !== undefined) range.rates = parseRates(ratesHeader)
  const { from = '', to = '9999', day } = range
  if (from > to || (day && (day < from || day > to))) throw new RangeError('Inconsistent reporting interval')
  return range
}

// Subtract calendar days, not elapsed hours. A local day can span a DST change.
function previousPeriod(from, to) {
  if (!from || !to) return null
  const length = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1
  const date = new Date(`${from}T00:00:00`)
  date.setDate(date.getDate() - 1)
  const last = dayOf(date)
  date.setDate(date.getDate() - length + 1)
  return { from: dayOf(date), to: last, start: date.getTime(), length, recorded: new Set(), totals: empty() }
}

function empty() {
  return { tokens: 0, input: 0, uncached: 0, read: 0, write: 0, output: 0, reasoning: 0,
    calls: 0, missing: 0, cacheRate: null, measuredRate: null, measuredInput: 0,
    unknownCache: 0, unknownReasoning: 0, partial: 0, ...costFields() }
}

function record(stats, row) {
  if (row.missing) {
    stats.missing++
    return
  }
  const n = row.calls ?? 1
  addCost(stats, row.quote, row)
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
  finishCost(stats)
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
  return stats
}

const rank = map => Array.from(map.values(), finish).sort((a, b) => b.tokens - a.tokens || a.key.localeCompare(b.key))

function breakdown() {
  return { models: new Map(), providers: new Map(), projects: new Map(), sessions: new Map(),
    agents: new Map(), kinds: new Map() }
}

function collect(tables, row, model) {
  const modelStats = group(tables.models, model, row)
  group(modelStats.providers ??= new Map(), row.provider, row)
  group(tables.providers, row.provider, row)
  group(tables.projects, row.project, row)
  group(tables.sessions, row.id.slice(0, 12), row)
  group(tables.agents, row.agent, row)
  group(tables.kinds, row.kind, row)
}

function rankings(tables) {
  const result = { sessionsTotal: tables.sessions.size }
  for (const [name, table] of Object.entries(tables)) {
    const rows = rank(table)
    if (name === 'models') for (const model of rows) model.providers = rank(model.providers)
    result[name] = name === 'sessions' ? rows.slice(0, 100) : rows
  }
  return result
}

export function buildReport(ledger, range = {}, now = Date.now(), catalog = null) {
  const { from, to, day } = range
  const start = from ? Date.parse(`${from}T00:00:00`) : 0
  const prior = previousPeriod(from, to)
  let end = Number.MAX_SAFE_INTEGER
  if (to) {
    const midnight = new Date(`${to}T00:00:00`)
    end = midnight.setDate(midnight.getDate() + 1)
  }
  const totals = empty()
  const tables = breakdown(), detailTables = breakdown(), detailTotals = empty()
  const days = new Map(), hours = new Map()
  const single = !!from && from === to
  const resolveModel = modelResolver(range)
  const resolvePrice = priceResolver(catalog?.cards, range.rates)
  const prices = new Map()
  const peak = range.tariff !== 'base'
  const sources = new Map()
  let importedCalls = 0
  function add(row, stamp) {
    if (range.provider && row.provider !== range.provider) return
    const model = resolveModel(row)
    if (range.model && model !== range.model) return
    const price = resolvePrice(row)
    // Ledger iterators supply detached, short-lived rows. The derived quote
    // is shared by all dimensions and never persisted to the session index.
    row.quote = estimate(row, price.rate, peak)
    if (from && stamp < from) {
      if (prior && stamp >= prior.from) {
        if (!row.missing) prior.recorded.add(stamp)
        record(prior.totals, row)
      }
      return
    }
    record(totals, row)
    // Keep one default card per billing ID. Its route rows show which price
    // was actually applied, independent of display aliases and encounter order.
    if (!prices.has(price.id)) prices.set(price.id, { ...(price.fallback ?? price), calls: 0, tokens: 0, providers: new Map() })
    const usage = prices.get(price.id)
    if (!usage.providers.has(row.provider)) usage.providers.set(row.provider, {
      provider: row.provider, source: price.source, calls: 0, tokens: 0,
      ...(price.source === 'provider' && { rate: price.rate }),
    })
    if (!row.missing) {
      const channel = usage.providers.get(row.provider)
      channel.calls += row.calls ?? 1
      channel.tokens += row.total
      usage.calls += row.calls ?? 1
      usage.tokens += row.total
    }
    const route = `${row.provider}\0${row.model}`
    if (!sources.has(route)) sources.set(route, { provider: row.provider, id: row.model,
      suggested: family(row.model, row.kind === 'imported'), name: model })
    group(days, stamp, row)
    collect(tables, row, model)
    if (row.kind === 'imported') importedCalls += row.calls
    else if (single) group(hours, String(new Date(row.time).getHours()).padStart(2, '0') + ':00', row)
    if (day === stamp) {
      record(detailTotals, row)
      collect(detailTables, row, model)
    }
  }
  for (const row of ledger.rows(prior?.start ?? start, end)) add(row, dayOf(row.time))
  for (const row of ledger.history()) {
    if ((from && row.day < (prior?.from ?? from)) || (to && row.day > to)) continue
    add({ ...row, agent: 'imported', kind: 'imported', project: 'imported', provider: 'imported' }, row.day)
  }
  const chronological = table => Array.from(table.values(), finish).sort((a, b) => a.key.localeCompare(b.key))
  for (const price of prices.values()) price.providers = [...price.providers.values()].sort((a, b) => b.tokens - a.tokens)
  return {
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone, today: dayOf(now), updatedAt: now,
    from: from ?? null, to: to ?? null,
    filters: { model: range.model ?? null, provider: range.provider ?? null },
    grouping: range.grouping ?? 'auto', modelSources: [...sources.values()],
    pricing: { currency: 'USD', peak, snapshotDate, checkedAt: catalog?.checkedAt ?? 0,
      count: catalog?.cards.size ?? 0, failed: catalog?.failed ?? false, used: [...prices.values()] },
    totals: finish(totals), importedCalls, ...rankings(tables), days: chronological(days),
    hours: single && !importedCalls ? chronological(hours) : null,
    // Never assign a synthetic timestamp to a daily import.
    timedHours: single && importedCalls > 0 && totals.calls > importedCalls ? chronological(hours) : null,
    previous: prior && prior.totals.calls ? { from: prior.from, to: prior.to, totals: finish(prior.totals),
      recordedDays: prior.recorded.size, length: prior.length } : null,
    detail: day ? { day, totals: finish(detailTotals), ...rankings(detailTables) } : null,
  }
}

// One read-only thread and a bounded cache. A range change never replays the
// source logs. Slow scans do not hold the DSH event loop or open write locks.
if (parentPort && workerData?.tokenScopeReader) {
  const ledger = new Ledger(workerData.tokenScopeReader, { readOnly: true })
  const catalog = new Catalog(`${workerData.tokenScopeReader}.prices.json`)
  const cache = new Map()
  let epoch
  parentPort.on('message', async ({ key, range, prices }) => {
    try {
      if (prices) {
        if (prices !== 'read') {
          await catalog.sync(prices === 'now')
          cache.clear()
        }
        const rates = [...new Map([...bundled, ...catalog.cards])].map(([id, rate]) =>
          ({ id, rate, source: catalog.cards.has(id) ? 'models.dev' : 'snapshot' }))
        parentPort.postMessage({ key, report: { ...catalog.status(), snapshotDate, rates } })
        return
      }
      const version = ledger.version()
      if (version !== epoch) {
        cache.clear()
        epoch = version
      }
      let report = cache.get(key)
      if (!report || dayOf(Date.now()) !== report.today) {
        report = ledger.snapshot(() => buildReport(ledger, range, Date.now(), catalog))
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
  async function request(key, payload) {
    if (closed) throw new Error('Closed reader')
    if (requests.has(key)) return requests.get(key).promise
    if (requests.size >= 12) throw new Error('Busy reader')
    thread ??= start()
    const pending = Promise.withResolvers()
    requests.set(key, pending)
    thread.ref()
    thread.postMessage({ key, ...payload })
    try { return await pending.promise } finally { if (!requests.size) thread?.unref() }
  }
  return {
    query(range) {
      const key = JSON.stringify([range.from, range.to, range.day, range.model, range.provider, range.grouping, range.aliases, range.tariff, range.rates])
      return request(key, { range })
    },
    prices(mode = 'read') {
      return request(`prices:${mode}`, { prices: mode })
    },
    async close() {
      closed = true
      await thread?.terminate()
    },
  }
}
