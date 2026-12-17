// Optional offline bridge for a version-1 usage export. Never imported by the
// host: an ordinary install has no knowledge of other plugins or their files.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { cleanRouteValue } from '../src/engine.js'
import { Ledger } from '../src/ledger.js'
import { validDay } from '../src/report.js'
import { sessionKey } from '../src/sync.js'

function count(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid usage counter')
  return value
}

function checkedRows(source) {
  if (source?.version !== 1 || !Array.isArray(source.sessions)) throw new Error('Expected version 1 sessions')
  const rows = new Map()
  for (const session of source.sessions) {
    if (typeof session?.id !== 'string' || !session.id || rows.has(session.id) || !session.fold?.total) {
      throw new Error('Invalid or duplicate session in history file')
    }
    rows.set(session.id, session.fold)
  }
  return rows
}

// The change set holds replacement sessions relative to a single checkpoint,
// not deltas to be added to the checkpoint's counters.
export function planHistory(source, changes, ledger) {
  const sessions = checkedRows(source)
  if (changes !== undefined) {
    if (changes?.baseTime !== count(source.updatedAt)) throw new Error('Mismatched changes checkpoint')
    for (const [key, value] of checkedRows(changes)) sessions.set(key, value)
  }
  const native = new Map(Array.from(ledger.sessions(), row => [row.id, 0]))
  const attempts = new Map()
  for (const row of ledger.rows()) {
    native.set(row.id, count(native.get(row.id) + row.total))
    if (row.kind === 'attempt') attempts.set(row.id, (attempts.get(row.id) ?? 0) + row.total)
  }
  const candidates = [], differences = []
  const summary = { oldTokens: 0, nativeTokens: 0, overlap: 0, onlyNative: 0, onlyHistory: 0,
    candidateTokens: 0, attemptDifference: 0, residualDifference: 0, unresolvedSessions: 0, unresolvedTokens: 0 }
  for (const tokens of native.values()) summary.nativeTokens = count(summary.nativeTokens + tokens)
  for (const [rawId, fold] of sessions) {
    const id = sessionKey(rawId)
    const expected = count(count(fold.total.input) + count(fold.total.output))
    summary.oldTokens = count(summary.oldTokens + expected)
    if (native.has(id)) {
      summary.overlap++
      const observed = native.get(id)
      if (observed !== expected) {
        const attemptTokens = attempts.get(id) ?? 0
        const residual = observed - expected - attemptTokens
        summary.attemptDifference += attemptTokens
        summary.residualDifference += residual
        differences.push({ session: id.slice(0, 12), expected, observed, attemptTokens, residual })
      }
      continue
    }
    summary.onlyHistory++
    const batch = []
    let sum = 0, calls = 0
    for (const [day, models] of Object.entries(fold.byDayModels ?? {})) {
      if (!validDay(day)) throw new Error('Invalid history date')
      for (const [key, data] of Object.entries(models)) {
        const model = cleanRouteValue(key)
        if (!model) throw new Error('Unsafe history model label; sanitize the source before import')
        const read = count(data.cacheHit), write = count(data.cacheWrite ?? 0)
        const uncached = count(count(data.input) - read - write)
        const output = count(data.output), reasoning = count(data.reasoning ?? 0)
        if (reasoning > output) throw new Error('Invalid reasoning subtotal')
        const total = count(data.input + output)
        const n = count(data.calls)
        if (!n && !total) continue
        if (!n) throw new Error('History usage without calls')
        batch.push({ id, day, model, calls: n, uncached, read, write, output, reasoning, total })
        sum = count(sum + total)
        calls = count(calls + n)
      }
    }
    if (sum !== expected || calls !== count(fold.total.calls)) {
      summary.unresolvedSessions++
      summary.unresolvedTokens += expected
      continue
    }
    summary.candidateTokens = count(summary.candidateTokens + sum)
    for (const row of batch) candidates.push(row)
  }
  summary.onlyNative = native.size - summary.overlap
  return { candidates, summary, differences }
}

function readDocument(file) {
  const raw = readFileSync(file, 'utf8')
  try { return JSON.parse(raw) } catch { throw new Error('Malformed JSON document') }
}

function main(args) {
  const { values } = parseArgs({ args, options: { db: { type: 'string' }, source: { type: 'string' },
    changes: { type: 'string' }, apply: { type: 'boolean' } } })
  if (!values.db || !values.source) throw new Error('--db and --source are required')
  const source = readDocument(values.source)
  let changes
  try { changes = readDocument(values.changes ?? `${values.source}.changes`) }
  catch (error) { if (values.changes || error.code !== 'ENOENT') throw error }
  // Verify the destination exists, even on --apply. An accidental path must
  // never initialize an empty index and turn every session into a candidate.
  const reader = new Ledger(values.db, { readOnly: true })
  let plan
  try { plan = reader.snapshot(() => planHistory(source, changes, reader)) } finally { reader.close() }
  const { candidates, summary, differences } = plan
  console.log(JSON.stringify({ mode: values.apply ? 'apply' : 'preview', ...summary,
    changedSessions: differences.length, firstDifferences: differences.slice(0, 20) }, null, 2))
  if (values.apply) {
    if (summary.unresolvedSessions) throw new Error('Unreconciled history: nothing imported')
    const writer = new Ledger(values.db)
    try { console.log(JSON.stringify({ inserted: writer.importHistory(candidates) })) } finally { writer.close() }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(process.argv.slice(2)) } catch (error) {
    console.error('TokenScope:', error.message)
    process.exitCode = 1
  }
}
