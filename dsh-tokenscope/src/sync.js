import { createHash } from 'node:crypto'
import { setImmediate as yieldToHost } from 'node:timers/promises'
import { foldPage } from './engine.js'

const digest = value => createHash('sha256').update(value).digest('hex')
export const sessionKey = id => digest(`session:${id}`)

function dimensions(header) {
  return {
    id: sessionKey(header.id),
    project: header.cwd ? `ws-${digest(`workspace:${header.cwd}`).slice(0, 10)}` : 'unknown',
    agent: ['side', 'subagent'].includes(header.origin) ? header.origin : 'main',
  }
}

// Across service restarts revisions are incomparable. Check the last indexed
// position against the log before trusting a saved cursor, without saving text.
function boundary(event, handle) {
  const parts = [handle.header.createdAt, handle.inheritedEventCount,
    event?.seq, event?.type, event?.time, event?.data?.turn, event?.data?.step]
  // Keep existing non-metered anchors stable. For settlements include only
  // the normalized usage and route, never message text or raw stream data.
  if (event) {
    const row = foldPage([event]).rows[0]
    if (row) parts.push(row)
  }
  return digest(JSON.stringify(parts))
}

export async function indexSession(store, ledger, id, { signal, pageSize = 256, jsonl = false } = {}) {
  if (!Number.isSafeInteger(pageSize) || pageSize <= 0 || pageSize === Number.MAX_SAFE_INTEGER) {
    throw new RangeError('Invalid index page size')
  }
  const handle = await store.open(id, 'read', { signal })
  try {
    const meta = dimensions(handle.header)
    const prefix = handle.inheritedEventCount
    if (!Number.isSafeInteger(prefix) || prefix < 0 || handle.header.id !== id) {
      throw new Error('Incompatible session metadata')
    }
    const cursor = ledger.getCursor(meta.id)
    let expected = cursor?.next ?? 0
    // A malformed final sample could leave either a missing row or an older
    // provisional attempt. Repair affected old cursors once, even if the tail matches.
    let reset = [1, 2].includes(cursor?.state?.v) && ledger.needsUsageReplay(meta.id)
    let buffered, position = 0
    const read = async (start, length = pageSize) => (await handle.read(start, jsonl ? undefined : length, { signal })).events
    if (cursor && !reset) {
      const checkTail = expected > prefix
      if (checkTail) {
        // The anchor is not part of the next page, even when pageSize is 1.
        buffered = await read(expected - 1, pageSize + 1)
        position = 1
      }
      const last = checkTail ? buffered[0] : null
      reset = expected < prefix || cursor.anchor !== boundary(last, handle)
      if (reset) { buffered = undefined; position = 0 }
    }
    let next = reset || !cursor ? prefix : expected
    let state = reset ? null : cursor?.state ?? null
    // A replaced log must validate in full before displacing a working index.
    // Retain compact settlements only, never source events across page reads.
    const replacement = reset ? new Map() : null
    let first = true, anchor
    function commit(rows) {
      if (!ledger.commit({ ...meta, next, state, rows, anchor, expected, reset })) {
        throw new Error('Another indexer advanced this cursor')
      }
      expected = next
    }
    for (;;) {
      signal?.throwIfAborted()
      buffered ??= await read(next)
      const events = buffered.slice(position, position + pageSize)
      position += events.length
      signal?.throwIfAborted()
      if (!events.length && (!first || (cursor && !reset))) break
      for (let i = 0; i < events.length; i++) {
        if (events[i].seq !== next + i) throw new Error('Non-contiguous session log')
      }
      const page = foldPage(events, state, prefix)
      next += events.length
      state = page.state
      anchor = boundary(events.at(-1), handle)
      if (replacement) {
        for (const row of page.rows) replacement.set(row.seq, row)
      } else commit(page.rows)
      if (position >= buffered.length) {
        if (jsonl || events.length < pageSize) break
        buffered = undefined
        position = 0
      }
      first = false
      await yieldToHost()
    }
    if (replacement) commit(replacement.values())
  } finally {
    await handle.close()
  }
}

const wakeEvents = new Set(['assistant/attempt', 'assistant/message', 'compaction/summary', 'turn/end'])

// A notification is a hint, never a second source of usage. Accept notifications
// during a backfill and drain them before sleeping. One reader limits host I/O.
export function createIndexer(store, ledger, { delay = 1200, interval = 300_000 } = {}) {
  const controller = new AbortController()
  const { signal } = controller
  const revisions = new Map()
  const jsonlSessions = new Set()
  const dirty = new Set()
  const failures = new Set()
  let active, timer, periodic
  let discovery = false
  let done = 0, total = 0, listingFailed = false

  async function visit(id, snapshot) {
    if (snapshot?.revision != null && revisions.get(id) === snapshot.revision && !failures.has(id)) return
    try {
      await indexSession(store, ledger, id, { signal, jsonl: jsonlSessions.has(id) })
      if (snapshot?.revision != null) revisions.set(id, snapshot.revision)
      else revisions.delete(id)
      failures.delete(id)
    } catch {
      // A damaged session is local to this row. Leave its last good cursor in
      // place and retry on the next discovery. Never log paths or model text.
      if (!signal.aborted) failures.add(id)
    }
    await yieldToHost()
  }

  async function drain() {
    while (!signal.aborted && (discovery || dirty.size)) {
      if (discovery) {
        discovery = false
        let list
        try {
          list = await store.list({ signal })
          listingFailed = false
        } catch {
          listingFailed = true
          continue
        }
        done = 0
        total = list.length
        const ids = new Set(list.map(s => s.header.id))
        jsonlSessions.clear()
        for (const item of list) if (item.location?.kind === 'jsonl') jsonlSessions.add(item.header.id)
        for (const key of revisions.keys()) if (!ids.has(key)) revisions.delete(key)
        for (const key of failures) if (!ids.has(key)) failures.delete(key)
        for (const item of [...list].sort((a, b) => b.header.createdAt - a.header.createdAt)) {
          if (signal.aborted) return
          await visit(item.header.id, item)
          done++
          if (dirty.size && done % 20 === 0) await drainHints()
        }
      }
      await drainHints()
    }
  }

  async function drainHints() {
    const ids = Array.from(dirty)
    dirty.clear()
    for (const id of ids) {
      if (signal.aborted) return
      await visit(id)
    }
  }

  function run() {
    clearTimeout(timer)
    timer = undefined
    if (signal.aborted) return Promise.resolve()
    if (!active) {
      active = drain().catch(() => { listingFailed = true }).finally(() => {
        active = undefined
        if (!signal.aborted && (dirty.size || discovery)) schedule()
      })
    }
    return active
  }

  function schedule() {
    if (!active && !timer && !signal.aborted) timer = setTimeout(run, delay).unref()
  }

  function reconcile() {
    discovery = true
    return run()
  }

  return {
    start() {
      if (periodic || signal.aborted) return
      periodic = setInterval(reconcile, interval).unref()
      void reconcile()
    },
    notify(session, event) {
      if (signal.aborted || !wakeEvents.has(event.type)) return
      dirty.add(session.id)
      schedule()
    },
    reconcile,
    progress: () => ({ running: Boolean(active), done, total, errors: failures.size + Number(listingFailed) }),
    async close() {
      clearTimeout(timer)
      clearInterval(periodic)
      controller.abort()
      await active
      dirty.clear()
    },
  }
}
