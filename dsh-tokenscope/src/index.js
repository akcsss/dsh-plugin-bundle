import { mkdirSync } from 'node:fs'
import { join, isAbsolute } from 'node:path'
import { Ledger } from './ledger.js'
import { createIndexer } from './sync.js'
import { createReader, parseRange } from './report.js'

export const inject = ['sessionPersistence', 'webServer']

function ownerRoute(path, handle) {
  return {
    kind: 'exact', path: `/api/tokenscope/v1/${path}`, auth: 'required',
    async handler(req, res, peer) {
      function send(code, payload) {
        if (res.destroyed) return
        res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' })
        res.end(JSON.stringify(payload))
      }
      if (peer?.principal?.kind !== 'owner' || req.headers['x-tokenscope'] !== '1' ||
        req.headers['sec-fetch-site'] !== 'same-origin') {
        return send(403, { error: 'owner_required' })
      }
      try {
        await handle(req, send)
      } catch {
        send(503, { error: 'report_unavailable' })
      }
    },
  }
}

export function reportRoute(reader, indexer) {
  return ownerRoute('report', async (req, send) => {
    if (req.method !== 'GET') return send(405, { error: 'read_only' })
    let range
    try {
      range = parseRange(new URL(req.url, 'http://localhost').searchParams,
        req.headers['x-tokenscope-aliases'], req.headers['x-tokenscope-rates'])
    } catch {
      return send(400, { error: 'invalid_range' })
    }
    const report = await reader.query(range)
    send(200, { ...report, progress: indexer.progress() })
  })
}

export function pricesRoute(reader) {
  return ownerRoute('prices', async (req, send) => {
    if (req.method === 'GET') return send(200, await reader.prices())
    if (req.method !== 'POST') return send(405, { error: 'invalid_method' })
    const mode = req.headers['x-tokenscope-sync']
    if (!['now', 'auto'].includes(mode)) return send(400, { error: 'invalid_mode' })
    send(200, await reader.prices(mode))
  })
}

export function dataDirectory(ctx, env = process.env) {
  const root = ctx.get('profileContext')?.dir ?? env.DSH_PROFILE_DIR
  if (!root || !isAbsolute(root)) throw new Error('TokenScope needs an absolute DSH profile directory')
  return join(root, 'data', 'dsh-tokenscope')
}

export function apply(ctx) {
  const dir = dataDirectory(ctx)
  const file = join(dir, 'usage.sqlite')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const ledger = new Ledger(file)
  const reader = createReader(file)
  const indexer = createIndexer(ctx.sessionPersistence, ledger)
  ctx.effect(() => async () => {
    try { await Promise.all([indexer.close(), reader.close()]) } finally { ledger.close() }
  }, 'TokenScope: close readers and ledger')
  ctx.effect(() => ctx.webServer.register(reportRoute(reader, indexer)), 'TokenScope: owner report')
  ctx.effect(() => ctx.webServer.register(pricesRoute(reader)), 'TokenScope: public rates')
  ctx.on('session/event', indexer.notify, { global: true })
  indexer.start()
}
