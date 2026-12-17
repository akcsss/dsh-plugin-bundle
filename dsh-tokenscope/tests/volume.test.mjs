import test from 'node:test'
import assert from 'node:assert/strict'
import { Ledger } from '../src/ledger.js'
import { indexSession } from '../src/sync.js'
import { buildReport } from '../src/report.js'

test('61,440 metered calls over 44 days: conservation and zero unchanged commits', async t => {
  const db = new Ledger(':memory:')
  t.after(() => db.close())
  const source = {
    async open(id) {
      const time = new Date(2026, 6, 1 + Number(id) % 44, 12).getTime()
      return {
        header: { id, createdAt: time }, inheritedEventCount: 0, async close() {},
        async read(from, size) {
          const length = Math.max(0, Math.min(size, 256 - from))
          const events = Array.from({ length }, (_, i) => ({
            type: 'assistant/message', time, seq: from + i,
            data: { turn: 1, step: from + i,
              usage: { inputTokens: 4500, cacheReadTokens: 185000, cacheWriteTokens: 0, outputTokens: 500 },
              message: { source: { provider: 'fixture', model: `model-${(from + i) % 24}` } } },
          }))
          return { events }
        },
      }
    },
  }
  async function replay() {
    for (let i = 0; i < 240; i++) await indexSession(source, db, String(i))
  }
  const start = performance.now()
  await replay()
  const indexed = performance.now()
  const report = buildReport(db)
  const queried = performance.now()
  const week = buildReport(db, { from: '2026-07-01', to: '2026-07-07' })
  const ranged = performance.now()
  const version = db.version()
  await replay()
  const repeated = performance.now()
  assert.equal(report.totals.tokens, 11_673_600_000)
  assert.equal(report.totals.calls, 61_440)
  assert.equal(report.sessionsTotal, 240)
  assert.equal(report.sessions.length, 100)
  assert.equal(report.days.length, 44)
  assert.equal(report.models.length, 24)
  for (const group of ['days', 'models', 'agents', 'providers', 'projects', 'kinds']) {
    assert.equal(report[group].reduce((sum, row) => sum + row.tokens, 0), report.totals.tokens)
  }
  assert.equal(week.totals.calls, 10_752)
  assert.equal(db.version(), version)
  t.diagnostic(`In-memory ms: index ${Math.round(indexed - start)}, all ${Math.round(queried - indexed)}, ` +
    `week ${Math.round(ranged - queried)}, unchanged ${Math.round(repeated - ranged)}`)
})
