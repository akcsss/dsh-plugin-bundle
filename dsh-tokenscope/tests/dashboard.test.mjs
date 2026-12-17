import test from 'node:test'
import assert from 'node:assert/strict'
import { buildReport, parseRange, createReader } from '../src/report.js'
import { Ledger } from '../src/ledger.js'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const today = '2026-03-09'
function row(seq, date, amount, model = 'demo', provider = 'one') {
  return { seq, time: Date.parse(`${date}T08:00:00`), model, provider, kind: 'message',
    total: amount, output: 1, uncached: amount - 1, read: 0, write: 0, reasoning: 0, missing: 0 }
}

function setup(t, file = ':memory:') {
  const db = new Ledger(file)
  t.after(() => db.close())
  const rows = [row(0, '2026-03-05', 1000), row(1, '2026-03-06', 40), row(2, '2026-03-07', 50),
    row(3, '2026-03-08', 10), row(4, today, 20), row(5, today, 30, 'second'), row(6, today, 60, 'demo', 'two')]
  db.commit({ id: 'alpha', agent: 'main', project: 'work', next: rows.length, anchor: 'latest', state: {}, rows })
  return db
}

test('preceding calendar period uses the same model and provider filters across DST', t => {
  const db = setup(t)
  const query = parseRange(new URLSearchParams(`from=2026-03-08&to=${today}&model=demo&provider=one&day=${today}`))
  const report = buildReport(db, query)
  assert.equal(report.totals.tokens, 30)
  assert.equal(report.previous.from, '2026-03-06')
  assert.equal(report.previous.to, '2026-03-07')
  assert.equal(report.previous.totals.tokens, 90)
  assert.equal(report.detail.totals.tokens, 20)
  for (const key of ['providers', 'models', 'projects', 'agents', 'sessions', 'kinds']) {
    assert.equal(report.detail[key].length, 1)
    assert.equal(report.detail[key][0].tokens, 20)
  }
  assert.equal(report.hours, null)
  assert.equal(buildReport(db).previous, null)
})

test('a mixed day separates time-stamped events from daily imports', t => {
  const db = setup(t)
  const range = { from: today, to: today }
  const native = buildReport(db, range)
  assert.equal(native.hours[0].key, '08:00')
  assert.equal(native.hours[0].tokens, 110)
  db.importHistory([{ id: 'gone', day: today, model: 'demo', total: 99, calls: 1, uncached: 98, read: 0, write: 0, output: 1, reasoning: 0 }])
  const mixed = buildReport(db, range)
  assert.equal(mixed.hours, null)
  assert.equal(mixed.timedHours[0].tokens, 110)
  assert.equal(mixed.totals.tokens, 209)
  assert.equal(mixed.importedCalls, 1)
  const filtered = buildReport(db, { ...range, provider: 'one' })
  assert.equal(filtered.importedCalls, 0)
  assert.equal(filtered.hours[0].tokens, 50)
  assert.equal(filtered.timedHours, null)
  const legacy = buildReport(db, { ...range, provider: 'imported' })
  assert.equal(legacy.hours, null)
  assert.equal(legacy.timedHours, null)
  assert.equal(legacy.totals.tokens, 99)
  assert.equal(buildReport(db, { from: '2026-03-10', to: '2026-03-10' }).previous.totals.tokens, 209)
})

test('partial prior coverage is distinguishable from a complete comparison', t => {
  const db = setup(t)
  const { previous } = buildReport(db, { from: '2026-03-07', to: today })
  assert.equal(previous.length, 3)
  assert.equal(previous.recordedDays, 2)
  assert.equal(previous.totals.tokens, 1040)
})

test('dimension parameters reject duplicates, unsafe labels, and unknown fields', () => {
  for (const value of ['model=a&model=b', 'provider=', 'model=bad%0Aname', 'team=one', `provider=${'x'.repeat(129)}`]) {
    assert.throws(() => parseRange(new URLSearchParams(value)), RangeError)
  }
  assert.equal(parseRange(new URLSearchParams('model=DeepSeek+V4.1+Flash')).model, 'DeepSeek V4.1 Flash')
})

test('worker pending requests and cached responses are isolated by both filters', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'tokenscope-reader-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'test.sqlite')
  setup(t, file).close()
  const reader = createReader(file)
  try {
    const ranges = [{ model: 'demo' }, { model: 'second' }, { model: 'demo', provider: 'two' }, {}]
    for (let pass = 0; pass < 2; pass++) {
      const reports = await Promise.all(ranges.map(range => reader.query(range)))
      assert.deepEqual(reports.map(report => report.totals.tokens), [1180, 30, 60, 1210])
    }
  } finally { await reader.close() }
})
