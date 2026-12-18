import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { foldPage } from '../src/engine.js'
import { Ledger } from '../src/ledger.js'
import { indexSession, createIndexer, sessionKey } from '../src/sync.js'
import { buildReport, createReader, family, parseRange } from '../src/report.js'
import { dataDirectory, reportRoute } from '../src/index.js'
import { applyHistory, planHistory } from '../tools/reconcile.mjs'

const time = Date.parse('2026-04-09T12:00:00')
const usage = { inputTokens: 5, cacheReadTokens: 78, cacheWriteTokens: 7, outputTokens: 10, reasoningTokens: 4 }
const model = 'sample/model[context=128k,fast=true]'
const secret = 'NEVER_PERSIST_PRIVATE_TEXT'
const source = { provider: 'example', model, replayState: secret }
const event = (seq, type, data) => ({ seq, time, type, data: { turn: 1, step: 1, ...data } })
const message = (seq, sample = usage) => event(seq, 'assistant/message', { usage: sample,
  message: { source, content: [secret] }, stream: [] })
const stream = (...samples) => samples.map(sample => ({ type: 'chunk', chunk: { type: 'usage', usage: sample } }))
const basic = [event(0, 'request/context', source), message(1)]

test('profile boundaries are supplied by the host, never inferred from the process cwd', () => {
  const root = join(tmpdir(), 'test-profile')
  assert.equal(dataDirectory({ get: () => ({ dir: root }) }, { DSH_PROFILE_DIR: tmpdir() }), join(root, 'data', 'dsh-tokenscope'))
  assert.throws(() => dataDirectory({ get: () => undefined }, {}))
  assert.throws(() => dataDirectory({ get: () => ({ dir: './relative' }) }, {}))
})

function file(t) {
  const root = mkdtempSync(join(tmpdir(), 'tokenscope-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return join(root, 'usage.sqlite')
}

function fixture(events = basic, prefix = 0) {
  const header = { id: 'test-session', createdAt: time, cwd: `/private/${secret}`, origin: 'subagent' }
  return {
    header, events, opens: 0, closes: 0, reads: [], revision: 'one',
    async list() { return [{ header, revision: this.revision }] },
    async open(id, access) {
      assert.equal(id, header.id)
      assert.equal(access, 'read')
      this.opens++
      return { header, inheritedEventCount: prefix, close: async () => { this.closes++ },
        read: async (offset, limit) => {
          this.reads.push([offset, limit])
          return { events: this.events.slice(offset, offset + limit) }
        } }
    },
  }
}

test('provider counts are disjoint; reasoning is already in output', () => {
  const { rows, state } = foldPage(basic)
  assert.deepEqual(rows[0], { seq: 1, time, provider: 'example', model, kind: 'message', uncached: 5,
    read: 78, write: 7, output: 10, reasoning: 4, total: 100, missing: 0 })
  assert.equal(JSON.stringify({ state, rows }).includes(secret), false)
  assert.deepEqual(foldPage(basic, state).rows, [])
  assert.equal(foldPage(basic, null, 2).rows.length, 0)
})

test('stream settlement is replaced across pages, retry and summary stay separate', async () => {
  const attempt = event(1, 'assistant/attempt', { stream: stream(usage, { ...usage, outputTokens: 11 }) })
  const events = [basic[0], attempt, message(2), event(3, 'llm/retry-started'),
    { ...attempt, seq: 4 }, event(5, 'compaction/summary', { model: 'compact', provider: 'p', usage, summary: secret })]
  const single = foldPage(events)
  assert.deepEqual(single.rows.map(r => [r.seq, r.total]), [[1, 100], [4, 101], [5, 100]])
  for (const pageSize of [1, 2, 3, 5, 7]) {
    const db = new Ledger(':memory:')
    const store = fixture(events)
    await indexSession(store, db, store.header.id, { pageSize })
    const result = buildReport(db)
    assert.equal(result.totals.tokens, 301)
    assert.equal(result.totals.calls, 3)
    assert.equal(result.agents[0].key, 'subagent')
    assert.equal(result.models[0].key, 'sample/model')
    assert.equal(JSON.stringify(result).includes(secret), false)
    assert.equal(JSON.stringify(result).includes(store.header.id), false)
    db.close()
  }
})

test('successive attempts share one settlement across pages until the matching retry', async () => {
  const sample = n => ({ inputTokens: n, outputTokens: 2 })
  const attempt = (seq, n) => event(seq, 'assistant/attempt', { stream: n == null ? [] : stream(sample(n)) })
  const events = [attempt(0, 10), attempt(1, 17), attempt(2), message(3, sample(17))]
  assert.deepEqual(foldPage(events).rows.map(r => [r.seq, r.kind, r.total]), [[0, 'message', 19]])
  events.push(attempt(4, 10), event(5, 'llm/retry-started', { step: 2 }), attempt(6, 17),
    event(7, 'llm/retry-started'), message(8, sample(10)))
  for (const pageSize of [1, 2, 3, 8]) {
    using db = new Ledger(':memory:')
    const store = fixture(events)
    await indexSession(store, db, store.header.id, { pageSize })
    assert.deepEqual([...db.rows()].map(r => [r.seq, r.kind, r.total]),
      [[0, 'message', 19], [4, 'attempt', 19], [8, 'message', 12]])
  }
})

test('only v1 cursors with attempts need a one-time replay, even with a matching tail', async () => {
  using db = new Ledger(':memory:')
  const store = fixture([event(0, 'assistant/attempt', { stream: stream(usage) }),
    message(1), event(2, 'turn/end')])
  const id = sessionKey(store.header.id)
  const replay = () => indexSession(store, db, store.header.id)
  await replay()
  const cursor = db.getCursor(id)
  const legacy = { id, project: 'test', agent: 'subagent', ...cursor, expected: cursor.next,
    state: { ...cursor.state, v: 1 }, reset: true }
  const [row] = db.rows()
  db.commit({ ...legacy, rows: [{ ...row, kind: 'attempt' }, { ...row, seq: 1 }] })
  assert.equal(buildReport(db).totals.tokens, 200)
  await replay()
  assert.equal(buildReport(db).totals.tokens, 100)
  assert.equal(db.getCursor(id).state.v, 3)
  db.commit({ ...legacy, rows: [row] })
  const version = db.version()
  store.reads.length = 0
  await replay()
  assert.equal(db.version(), version)
  assert.deepEqual(store.reads.map(([start]) => start), [2])
})

test('#19: prefer a valid direct usage, then the last complete valid stream sample', () => {
  const valid = { inputTokens: 10, outputTokens: 5 }
  const invalid = { inputTokens: '10', outputTokens: 5 }
  const samples = stream(usage, valid, { ...valid, inputTokens: -1 }, null, {})
  for (const kind of ['assistant/message', 'assistant/attempt']) {
    const fold = data => foldPage([event(0, kind, data)]).rows[0]
    for (const direct of [undefined, invalid]) {
      const row = fold({ usage: direct, stream: samples })
      assert.deepEqual([row.uncached, row.output, row.total, row.missing], [10, 5, 15, 0])
    }
    assert.equal(fold({ usage, stream: samples }).total, 100)
    assert.equal(fold({ usage: invalid, stream: stream(invalid, null) }).missing, 1)
    assert.equal(fold({ stream: stream(valid, { inputTokens: 0, outputTokens: 0 }) }).total, 0)
  }
  assert.equal(foldPage([event(0, 'compaction/summary', { usage: invalid, stream: samples })]).rows[0].missing, 1)
})

test('#19: repair a previously missing v2 row once, without double-counting on the next scan', async () => {
  using db = new Ledger(':memory:')
  const store = fixture([event(0, 'assistant/message', { usage: {}, stream: stream(usage) }), event(1, 'turn/end')])
  const id = sessionKey(store.header.id)
  const replay = () => indexSession(store, db, store.header.id, { pageSize: 1 })
  await replay()
  const cursor = db.getCursor(id)
  const missing = foldPage([message(0, {})]).rows[0]
  db.commit({ id, project: 'test', agent: 'subagent', ...cursor, expected: cursor.next,
    state: { ...cursor.state, v: 2 }, reset: true, rows: [missing] })
  assert.equal(buildReport(db).totals.missing, 1)
  await replay()
  assert.equal(buildReport(db).totals.tokens, 100)
  assert.equal(buildReport(db).totals.missing, 0)
  const revision = db.version()
  await replay()
  assert.equal(db.version(), revision)
  assert.equal([...db.rows()].length, 1)
})

test('invalid usage and unknown routes do not abort indexing or fabricate zero cache reads', async () => {
  const store = fixture([event(0, 'assistant/attempt', { stream: [] }), event(1, 'llm/retry-started'),
    event(2, 'assistant/message', { usage: { inputTokens: 20, outputTokens: 5, totalTokens: 99 },
      message: { source: { provider: 'https://example.com', model: 'sk-fake' } } }),
    message(3, { ...usage, inputTokens: -1 }), message(4, { ...usage, reasoningTokens: 12 })])
  const db = new Ledger(':memory:')
  await indexSession(store, db, store.header.id)
  const report = buildReport(db)
  assert.equal(report.totals.tokens, 99)
  assert.equal(report.totals.calls, 1)
  assert.equal(report.totals.missing, 3)
  assert.equal(report.totals.unknownCache, 1)
  assert.equal(report.totals.cacheRate, null)
  assert.equal(report.models[0].key, 'unknown')
  assert.doesNotMatch(JSON.stringify([...db.rows()]), /https:|sk-fake/)
  db.close()
})

test('skip inherited prefix, restart from checkpoint, repair a truncated tail, reject stale writer', async t => {
  const path = file(t)
  const store = fixture([...basic, message(2)], 2)
  let db = new Ledger(path)
  await indexSession(store, db, store.header.id)
  assert.equal(store.reads[0][0], 2)
  const revision = db.version()
  db.close()
  db = new Ledger(path)
  await indexSession(store, db, store.header.id)
  assert.equal(db.version(), revision)
  store.events.push(message(3))
  await indexSession(store, db, store.header.id)
  assert.equal(buildReport(db).totals.tokens, 200)
  assert.equal(db.commit({ id: sessionKey(store.header.id), project: 'p', agent: 'main', next: 5,
    state: {}, anchor: 'a', expected: 3 }), false)
  store.events.pop()
  await indexSession(store, db, store.header.id)
  assert.equal(buildReport(db).totals.tokens, 100)
  assert.equal(store.closes, store.opens)
  db.close()
})

test('anchor checks never consume the only slot on one-event pages', async t => {
  const db = new Ledger(':memory:')
  t.after(() => db.close())
  const store = fixture([...basic])
  const replay = () => indexSession(store, db, store.header.id, { pageSize: 1 })
  await replay()
  store.events.push(message(2), message(3))
  await replay()
  assert.deepEqual([...db.rows()].map(r => r.seq), [1, 2, 3])
  const version = db.version()
  await replay()
  assert.equal(db.version(), version)
  assert.equal(store.closes, store.opens)
})

test('a changed metered tail invalidates an otherwise identical anchor, while text changes do not', async () => {
  using db = new Ledger(':memory:')
  const store = fixture([message(0), message(1)])
  const replay = () => indexSession(store, db, store.header.id)
  await replay()
  const version = db.version()
  store.events[1].data.message.content = ['text is outside the index']
  await replay()
  assert.equal(db.version(), version)
  store.events = [message(0, { ...usage, inputTokens: 25 }), message(1, { ...usage, inputTokens: 50 })]
  await replay()
  assert.equal(buildReport(db).totals.tokens, 265)
  assert.equal(db.version(), version + 1)
})

test('invalid read lengths and timestamps never advance a checkpoint', async () => {
  using db = new Ledger(':memory:')
  const store = fixture()
  await assert.rejects(indexSession(store, db, store.header.id, { pageSize: Number.MAX_SAFE_INTEGER }), /page size/)
  assert.equal(store.opens, 0)
  const [row] = foldPage(basic).rows
  for (const time of [-1, 1.5, 1e20, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => db.commit({ id: 'bad', project: 'fixture', agent: 'main', next: 2,
      state: {}, anchor: 'bad', rows: [{ ...row, time }] }), /row.time/)
  }
  assert.equal(db.getCursor('bad'), null)
  assert.equal(db.version(), 0)
})

test('a corrupt replacement log cannot displace the last complete session', async t => {
  const db = new Ledger(':memory:')
  t.after(() => db.close())
  const store = fixture([...basic, message(2), message(3)])
  const replay = () => indexSession(store, db, store.header.id, { pageSize: 2 })
  await replay()
  const saved = db.getCursor(sessionKey(store.header.id))
  const revision = db.version()
  store.events = [event(0, 'turn/start'), message(1), message(4)]
  await assert.rejects(replay(), /contiguous/)
  assert.equal(db.version(), revision)
  assert.deepEqual(db.getCursor(sessionKey(store.header.id)), saved)
  assert.equal(buildReport(db).totals.tokens, 300)
  store.events = [basic[0], event(1, 'assistant/attempt', { stream: stream(usage) }), message(2)]
  await replay()
  assert.equal(db.version(), revision + 1)
  assert.deepEqual([...db.rows()].map(r => [r.seq, r.kind]), [[1, 'message']])
  assert.equal(buildReport(db).totals.tokens, 100)
  assert.equal(store.opens, store.closes)
})

test('gap leaves previous checkpoint intact, reader always closes', async () => {
  const db = new Ledger(':memory:')
  const store = fixture([...basic, message(3)])
  await assert.rejects(indexSession(store, db, store.header.id, { pageSize: 2 }), /contiguous/)
  assert.equal(db.getCursor(sessionKey(store.header.id)).next, 2)
  store.events[2] = message(2)
  await indexSession(store, db, store.header.id, { pageSize: 2 })
  assert.equal(buildReport(db).totals.tokens, 200)
  assert.equal(store.closes, store.opens)
  db.close()
})

test('fork initially contains only inherited events, then counts the child exactly once', async () => {
  const db = new Ledger(':memory:')
  const store = fixture([...basic], basic.length)
  await indexSession(store, db, store.header.id)
  assert.equal(buildReport(db).totals.tokens, 0)
  store.events.push(event(2, 'session/end-seed', { inherited: true }), message(3))
  await indexSession(store, db, store.header.id, { pageSize: 1 })
  await indexSession(store, db, store.header.id)
  assert.equal(buildReport(db).totals.tokens, 100)
  db.close()
})

test('idle reconciliation skips unchanged logs; bursts of hints are deduplicated', async () => {
  const db = new Ledger(':memory:')
  const store = fixture([...basic])
  const index = createIndexer(store, db)
  await index.reconcile()
  await index.reconcile()
  assert.equal(store.opens, 1)
  store.events.push(message(2))
  for (let i = 0; i < 50; i++) index.notify(store.header, message(2))
  await index.reconcile()
  assert.equal(store.opens, 2)
  assert.equal(buildReport(db).totals.tokens, 200)
  assert.deepEqual(index.progress(), { running: false, done: 1, total: 1, errors: 0 })
  await index.close()
  db.close()
})

test('read-only worker honours inclusive local dates and sees new commits', async t => {
  const path = file(t)
  const db = new Ledger(path)
  const store = fixture([...basic, { ...message(2), time: Date.parse('2026-04-10T00:00:00') }])
  await indexSession(store, db, store.header.id)
  const reader = createReader(path)
  try {
    const range = { from: '2026-04-09', to: '2026-04-09', day: '2026-04-09' }
    const [a, b] = await Promise.all([reader.query(range), reader.query(range)])
    assert.deepEqual(a, b)
    assert.equal(a.totals.tokens, 100)
    assert.equal(a.totals.cacheRate, 78 / 90)
    assert.equal(a.detail.models[0].tokens, 100)
    assert.equal((await reader.query({})).totals.tokens, 200)
    store.events.push(message(3))
    await indexSession(store, db, store.header.id)
    assert.equal((await reader.query({})).totals.tokens, 300)
  } finally {
    await reader.close()
    db.close()
  }
})

test('invalid dates, duplicate fields and out-of-range selections fail closed', () => {
  for (const query of ['day=2025-02-29', 'from=2026-02-04&to=2026-01-01', 'q=2',
    'from=2026-01-01&day=2020-10-01', 'to=2026-01-01&to=2026-01-02']) {
    assert.throws(() => parseRange(new URLSearchParams(query)), RangeError)
  }
})

test('reports require authenticated owner and same-origin read-only request', async () => {
  const route = reportRoute({ query: async () => ({ ok: true }) }, { progress: () => ({}) })
  assert.equal(route.auth, 'required')
  async function status(kind, method = 'GET', site = 'same-origin', url = route.path) {
    const res = { writeHead(code, headers) { this.code = code; assert.match(headers['Cache-Control'], /no-store/) }, end() {} }
    await route.handler({ url, method, headers: { 'x-tokenscope': '1', 'sec-fetch-site': site } }, res, { principal: { kind } })
    return res.code
  }
  assert.equal(await status('owner'), 200)
  assert.equal(await status('guest'), 403)
  assert.equal(await status('owner', 'GET', ''), 403)
  assert.equal(await status('owner', 'GET', 'cross-site'), 403)
  assert.equal(await status('owner', 'POST'), 405)
  assert.equal(await status('owner', 'GET', 'same-origin', '/?day=bad'), 400)
})

test('history replacements are not additions; overlapping and returning sessions are counted once', async () => {
  const db = new Ledger(':memory:')
  const bucket = { calls: 3, input: 90, cacheHit: 65, cacheWrite: 5, output: 10, reasoning: 4 }
  function history(id, data = bucket) {
    return { id, fold: { title: secret, total: data, byDayModels: { '2026-04-09': { sample: data } } } }
  }
  const source = { version: 1, updatedAt: 123, sessions: [history('test-session'), history('old')] }
  const changes = { version: 1, baseTime: 123, sessions: [history('old', { ...bucket, input: 120 })] }
  await indexSession(fixture(), db, 'test-session')
  const { candidates, summary } = planHistory(source, changes, db)
  assert.equal(summary.overlap, 1)
  assert.equal(summary.candidateTokens, 130)
  assert.equal(db.importHistory(candidates), 1)
  assert.equal(db.importHistory(candidates), 0)
  assert.throws(() => db.importHistory([{ ...candidates[0], id: 'rollback' }, { ...candidates[0], calls: 9 }]))
  assert.equal(buildReport(db).totals.tokens, 230)
  assert.equal(buildReport(db).importedCalls, 3)
  assert.throws(() => planHistory(source, { ...changes, baseTime: 1 }, db), /checkpoint/)
  const returned = fixture()
  returned.header.id = 'old'
  await indexSession(returned, db, 'old')
  assert.equal(buildReport(db).totals.tokens, 200)
  assert.equal(buildReport(db).importedCalls, 0)
  db.close()
})

function archived(id, { day = '2026-04-09', model = 'history-model', input = 90, output = 10, total } = {}) {
  const data = { input, output, cacheHit: 60, calls: 1 }
  return { id, fold: { total: total ?? data, byDayModels: { [day]: { [model]: data } } } }
}

test('reconciliation counts exact prefixes, separate attempts and native-only sessions', async t => {
  const db = new Ledger(':memory:')
  t.after(() => db.close())
  const store = fixture([message(0), event(1, 'assistant/attempt', { stream: stream(usage) }),
    event(2, 'llm/retry-started'), message(3)])
  await indexSession(store, db, store.header.id)
  store.header.id = 'new-session'
  await indexSession(store, db, store.header.id)
  const preview = session => planHistory({ version: 1, sessions: [session] }, undefined, db).summary
  const report = preview(archived('test-session'))
  assert.equal(report.onlyNativeTokens, 300)
  assert.equal(report.attemptDifference, 100)
  assert.equal(report.appendedTokens, 100)
  assert.equal(report.residualDifference, 0)
  assert.equal(report.nativeTokens, report.oldTokens + report.onlyNativeTokens + report.attemptDifference + report.appendedTokens)
  const different = preview(archived('test-session', { input: 80, output: 20 }))
  assert.equal(different.appendedTokens, 0)
  assert.equal(different.residualDifference, 100)
  assert.equal(different.residualSessions, 1)
})

test('reimport identifies exact matches and rejects changed or moved buckets before opening a writer', t => {
  const path = file(t)
  using db = new Ledger(path)
  const preview = (...sessions) => db.snapshot(() => planHistory({ version: 1, sessions }, undefined, db))
  const first = preview(archived('old'))
  assert.equal(first.summary.pendingTokens, 100)
  assert.equal(applyHistory(first, () => new Ledger(path)), 1)
  const revision = db.version()
  const same = preview(archived('old'))
  const never = () => assert.fail('unexpected write connection')
  assert.equal(same.summary.matchedRows, 1)
  assert.equal(same.summary.matchedTokens, 100)
  assert.equal(same.summary.pendingRows, 0)
  assert.equal(applyHistory(same, never), 0)
  assert.equal(preview(archived('other')).summary.retainedTokens, 100)
  for (const edit of [{ day: '2026-04-10' }, { model: 'renamed' }, { input: 99 }]) {
    const changed = preview(archived('old', edit), archived('another'))
    assert.equal(changed.summary.conflictingRows, 1)
    assert.throws(() => applyHistory(changed, never), /Unreconciled/)
  }
  const mismatch = preview(archived('bad', { total: { calls: 1, input: 80, output: 20 } }))
  assert.equal(mismatch.summary.unresolvedSessions, 1)
  assert.throws(() => applyHistory(mismatch, never), /Unreconciled/)
  const ambiguous = archived('ambiguous')
  const models = ambiguous.fold.byDayModels['2026-04-09']
  models[' history-model'] = { ...models['history-model'] }
  ambiguous.fold.total = { input: 180, output: 20, calls: 2 }
  assert.throws(() => preview(ambiguous), /Duplicate normalized/)
  assert.equal(db.version(), revision)
  assert.equal(buildReport(db).totals.tokens, 100)
})

test('a stale import plan rolls back inside the write transaction', async t => {
  const path = file(t)
  using db = new Ledger(path)
  const plan = db.snapshot(() => planHistory({ version: 1, sessions: [archived('old')] }, undefined, db))
  await indexSession(fixture(), db, 'test-session')
  const revision = db.version()
  assert.throws(() => applyHistory(plan, () => new Ledger(path)), /changed after preview/)
  assert.equal(db.version(), revision)
  assert.equal([...db.history()].length, 0)
})

test('a foreign database cannot be adopted as an index', t => {
  const path = file(t)
  const db = new DatabaseSync(path)
  db.exec('CREATE TABLE unrelated (note TEXT)')
  db.close()
  assert.throws(() => new Ledger(path))
})

test('only unambiguous versions and known historical labels share a family', () => {
  assert.equal(family('deepseek-v4.1-flash'), family('deepseek-v41-flash-1017'))
  assert.equal(family('flash', true), family('deepseek-v4-1-flash'))
  assert.notEqual(family('flash'), family('deepseek-v4-1-flash'))
  assert.equal(family('org/name[context=96k,fast=true]'), 'org/name')
  assert.equal(family('org/name[beta]'), 'org/name[beta]')
})

test('partial cache coverage discloses the measured denominator only', async () => {
  const db = new Ledger(':memory:')
  const store = fixture([message(0), message(1, { inputTokens: 100, outputTokens: 3 })])
  await indexSession(store, db, store.header.id)
  const { totals } = buildReport(db)
  assert.equal(totals.cacheRate, null)
  assert.equal(totals.measuredRate, 78 / 90)
  assert.equal(totals.measuredInput, 90)
  assert.equal(totals.input, 190)
  db.close()
})

test('JSONL reads only one suffix per synchronization, even across page boundaries', async () => {
  const db = new Ledger(':memory:')
  const store = fixture(Array.from({ length: 9 }, (_, seq) => message(seq)))
  const open = store.open.bind(store)
  store.open = async (...args) => {
    const handle = await open(...args)
    const read = handle.read
    handle.read = (from, count = Number.MAX_SAFE_INTEGER) => read(from, count)
    return handle
  }
  await indexSession(store, db, store.header.id, { pageSize: 2, jsonl: true })
  store.events.push(message(9))
  await indexSession(store, db, store.header.id, { pageSize: 2, jsonl: true })
  assert.deepEqual(store.reads.map(([from]) => from), [0, 8])
  assert.equal(buildReport(db).totals.tokens, 1000)
  db.close()
})
