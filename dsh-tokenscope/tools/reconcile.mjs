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
  const native = new Map()
  for (const { id } of ledger.sessions()) {
    native.set(id, { tokens: 0, attempts: 0, calls: 0, input: 0, output: 0 })
  }
  for (const [rawId, fold] of sessions) {
    const tally = native.get(sessionKey(rawId))
    if (tally) tally.limit = count(fold.total.calls)
  }
  // Compare against the first N reported calls, not the file timestamp: the
  // old writer could checkpoint different sessions at different positions.
  for (const row of ledger.rows()) {
    const tally = native.get(row.id)
    tally.tokens = count(tally.tokens + row.total)
    if (row.kind === 'attempt') tally.attempts += row.total
    else if (!row.missing && tally.calls < tally.limit) {
      tally.calls++
      tally.input += row.total - row.output
      tally.output += row.output
    }
  }
  const candidates = [], differences = []
  const summary = { oldTokens: 0, nativeTokens: 0, overlap: 0, onlyNative: 0, onlyHistory: 0, onlyNativeTokens: 0,
    candidateTokens: 0, attemptDifference: 0, appendedTokens: 0, residualDifference: 0, residualSessions: 0,
    unresolvedSessions: 0, unresolvedTokens: 0, matchedRows: 0, matchedTokens: 0,
    pendingRows: 0, pendingTokens: 0, conflictingRows: 0, retainedTokens: 0 }
  for (const tally of native.values()) {
    summary.nativeTokens = count(summary.nativeTokens + tally.tokens)
    if (tally.limit === undefined) summary.onlyNativeTokens += tally.tokens
  }
  const byKey = new Map()
  const historyKey = row => JSON.stringify([row.id, row.day, row.model])
  const checkedIds = new Set()
  for (const [rawId, fold] of sessions) {
    const id = sessionKey(rawId)
    const expected = count(count(fold.total.input) + count(fold.total.output))
    summary.oldTokens = count(summary.oldTokens + expected)
    if (native.has(id)) {
      summary.overlap++
      const tally = native.get(id)
      const observed = tally.tokens
      if (observed !== expected) {
        const attemptTokens = tally.attempts
        const exact = tally.calls === tally.limit && tally.input === fold.total.input && tally.output === fold.total.output
        const appended = exact ? observed - expected - attemptTokens : 0
        const residual = observed - expected - attemptTokens - appended
        summary.attemptDifference += attemptTokens
        summary.appendedTokens += appended
        summary.residualDifference += residual
        if (residual !== 0) summary.residualSessions++
        differences.push({ session: id.slice(0, 12), expected, observed, attemptTokens, appended, residual })
      }
      continue
    }
    summary.onlyHistory++
    const batch = []
    let sum = 0, calls = 0, outputs = 0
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
        outputs = count(outputs + output)
        calls = count(calls + n)
      }
    }
    if (sum !== expected || outputs !== fold.total.output || calls !== count(fold.total.calls)) {
      summary.unresolvedSessions++
      summary.unresolvedTokens += expected
      continue
    }
    summary.candidateTokens = count(summary.candidateTokens + sum)
    checkedIds.add(id)
    for (const row of batch) {
      const key = historyKey(row)
      if (byKey.has(key)) throw new Error('Duplicate normalized day/model in history')
      byKey.set(key, row)
      candidates.push(row)
    }
  }
  // A moved bucket (renamed model or corrected date) is not a fresh charge.
  // Reject replacements instead of silently retaining both versions.
  for (const saved of ledger.history()) {
    const key = historyKey(saved)
    const row = byKey.get(key)
    if (!checkedIds.has(saved.id)) summary.retainedTokens = count(summary.retainedTokens + saved.total)
    else if (row && Object.keys(row).every(k => row[k] === saved[k])) {
      summary.matchedRows++
      summary.matchedTokens += row.total
    } else summary.conflictingRows++
    byKey.delete(key)
  }
  summary.pendingRows = byKey.size
  for (const row of byKey.values()) summary.pendingTokens += row.total
  summary.onlyNative = native.size - summary.overlap
  return { candidates, summary, differences, revision: ledger.version() }
}

export function applyHistory({ candidates, summary, revision }, openWriter) {
  if (summary.unresolvedSessions || summary.conflictingRows) throw new Error('Unreconciled history: nothing imported')
  if (!summary.pendingRows) return 0
  const writer = openWriter()
  try { return writer.importHistory(candidates, { expectedRevision: revision }) }
  finally { writer.close() }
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
  const { summary, differences } = plan
  console.log(JSON.stringify({ mode: values.apply ? 'apply' : 'preview', ...summary,
    changedSessions: differences.length, firstDifferences: differences.slice(0, 20) }, null, 2))
  if (values.apply) console.log(JSON.stringify({ inserted: applyHistory(plan, () => new Ledger(values.db)) }))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(process.argv.slice(2)) } catch (error) {
    console.error('TokenScope:', error.message)
    process.exitCode = 1
  }
}
