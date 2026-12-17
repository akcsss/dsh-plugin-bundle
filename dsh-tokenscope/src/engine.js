/**
 * DSH TokenScope — page fold over durable session usage settlements.
 *
 * Pure ESM, dependency-free, no compilation. Only the public DSH session event
 * shapes (host 0.2.3-alpha.4) are consumed:
 *   - assistant/message  : data.message.source {provider, model}, data.usage,
 *                          data.stream (last {type:'chunk', chunk:{type:'usage'}})
 *   - assistant/attempt  : same usage lookup (no message source),
 *                          data.stream (and data.usage if present)
 *   - compaction/summary : data.provider / data.model / data.usage
 *   - request/header     : data.header.config {provider, model}
 *   - request/context    : data {provider, model}
 *   - boundaries         : step/start, step/end, turn/start, turn/end,
 *                          llm/retry-started, session/end-seed
 *
 * Rows are keyed by the first settlement seq of a request. If the same
 * request (same turn+step, no retry-started or new step boundary) reports a
 * newer attempt or final message, the latest sample replaces the provisional
 * row and keeps the first seq, even across
 * pages. A missing sample never replaces an already accurate sample.
 *
 * `foldPage` returns only the rows created or updated by THIS call, already
 * coalesced by seq; a streaming caller merges pages by upserting on `seq`.
 * `state` is a small JSON-restorable whitelist object:
 *   { v, lastSeq, route: { provider, model }, group: null | { turn, step, seq, missing } }
 * No message content, addresses, credentials, or raw event payloads are kept.
 */

const STATE_VERSION = 2;
const MAX_ROUTE_LENGTH = 128;
const ROUTE_VALUE_RE = /^[A-Za-z0-9][A-Za-z0-9._:/@+\-\[\]=,#]{0,127}$/;
const ROUTE_BANNED_PARTS = [
  '://', '..',
  'bearer', 'secret', 'password', 'passwd', 'api_key', 'api-key', 'apikey',
  'authorization', 'cookie', 'credential',
  'private_key', 'private-key', 'access_key', 'access-key',
  'refresh_token', 'refresh-token', 'session_token', 'session-token',
  'id_token', 'id-token',
];
const ROUTE_BANNED_TOKEN_RE = /(^|[^a-z0-9])sk-[a-z0-9]/i;

const INVALID = Symbol('invalid');

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Non-negative safe integer, normalizing -0; otherwise null. */
function safeCount(value) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) return null;
  return value === 0 ? 0 : value;
}

function safeTime(value) {
  const n = safeCount(value);
  return n === null ? 0 : n;
}

/** Conservative route-value filter; keeps legal model ids with parameters. */
export function cleanRouteValue(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_ROUTE_LENGTH) return null;
  if (!ROUTE_VALUE_RE.test(trimmed)) return null;
  if (/(@.*\.|(?:^|[/:])(?:\d{1,3}\.){3}\d{1,3}(?:[:/]|$)|(?:^|\W)(?:gh[pousr]_|github_pat_|eyJ)[A-Za-z0-9_-]{8,})/i.test(trimmed)) return null;
  if (/(?:^|[\[,])(?:key|token|auth|signature)=/i.test(trimmed)) return null;
  const lower = trimmed.toLowerCase();
  for (const part of ROUTE_BANNED_PARTS) {
    if (lower.includes(part)) return null;
  }
  if (ROUTE_BANNED_TOKEN_RE.test(trimmed)) return null;
  return trimmed;
}

function optionalCount(value) {
  if (value === undefined || value === null) return null;
  const n = safeCount(value);
  return n === null ? INVALID : n;
}

/**
 * Validate and normalize one TokenUsage-shaped value.
 * Returns null when the sample is absent or invalid.
 * reasoningTokens is informational and already included in outputTokens, so
 * the fallback total never adds it again.
 */
function normalizeUsage(raw) {
  if (!isRecord(raw)) return null;
  const uncached = safeCount(raw.inputTokens);
  if (uncached === null) return null;
  const output = safeCount(raw.outputTokens);
  if (output === null) return null;

  const read = optionalCount(raw.cacheReadTokens);
  if (read === INVALID) return null;
  const write = optionalCount(raw.cacheWriteTokens);
  if (write === INVALID) return null;
  const reasoning = optionalCount(raw.reasoningTokens);
  if (reasoning === INVALID || (reasoning !== null && reasoning > output)) return null;

  const componentSum = uncached
    + (read === null ? 0 : read)
    + (write === null ? 0 : write)
    + output;
  if (!Number.isSafeInteger(componentSum)) return null;

  let total = componentSum;
  if (raw.totalTokens !== undefined && raw.totalTokens !== null) {
    const reportedTotal = safeCount(raw.totalTokens);
    if (reportedTotal !== null && reportedTotal >= componentSum && (read === null || write === null)) total = reportedTotal;
  }

  return { uncached, read, write, output, reasoning, total };
}

function lastStreamUsage(stream) {
  for (let i = stream.length - 1; i >= 0; i -= 1) {
    const record = stream[i];
    if (!isRecord(record) || record.type !== 'chunk') continue;
    const chunk = record.chunk;
    if (!isRecord(chunk) || chunk.type !== 'usage') continue;
    return chunk.usage;
  }
  return null;
}

/** data.usage has priority; stream is consulted only when data.usage is absent. */
function extractUsage(data, allowStream) {
  if (data === null) return null;
  if (data.usage !== undefined && data.usage !== null) {
    return normalizeUsage(data.usage);
  }
  if (allowStream && Array.isArray(data.stream)) {
    return normalizeUsage(lastStreamUsage(data.stream));
  }
  return null;
}

function makeRow(seq, time, provider, model, kind, usage) {
  if (usage === null) {
    return {
      seq,
      time,
      provider,
      model,
      kind,
      uncached: 0,
      read: null,
      write: null,
      output: 0,
      reasoning: null,
      total: 0,
      missing: 1,
    };
  }
  return {
    seq,
    time,
    provider,
    model,
    kind,
    uncached: usage.uncached,
    read: usage.read,
    write: usage.write,
    output: usage.output,
    reasoning: usage.reasoning,
    total: usage.total,
    missing: 0,
  };
}

function resolveRoute(route, providerCandidate, modelCandidate) {
  const provider = (providerCandidate == null ? route.provider : cleanRouteValue(providerCandidate)) ?? 'unknown';
  const model = (modelCandidate == null ? route.model : cleanRouteValue(modelCandidate)) ?? 'unknown';
  return { provider, model };
}

function updateRoute(route, providerRaw, modelRaw) {
  route.provider = cleanRouteValue(providerRaw);
  route.model = cleanRouteValue(modelRaw);
}

function emptyState() {
  return {
    v: STATE_VERSION,
    lastSeq: -1,
    route: { provider: null, model: null },
    group: null,
  };
}

/** Strict whitelist rebuild of a previous JSON state; malformed input -> fresh state. */
function restoreState(previous) {
  const state = emptyState();
  if (!isRecord(previous) || (previous.v !== STATE_VERSION && previous.v !== 1)) return state;

  const lastSeq = previous.lastSeq;
  if (typeof lastSeq === 'number' && Number.isSafeInteger(lastSeq) && lastSeq >= -1) {
    state.lastSeq = lastSeq === 0 ? 0 : lastSeq;
  }

  if (isRecord(previous.route)) {
    state.route.provider = cleanRouteValue(previous.route.provider);
    state.route.model = cleanRouteValue(previous.route.model);
  }

  if (isRecord(previous.group)) {
    const g = previous.group;
    const seq = safeCount(g.seq);
    const missing = g.missing === 0 ? 0 : g.missing === 1 ? 1 : null;
    if (seq !== null && missing !== null) {
      state.group = {
        turn: safeCount(g.turn),
        step: safeCount(g.step),
        seq,
        missing,
      };
    }
  }

  return state;
}

function pushRow(rows, rowIndex, row) {
  rowIndex.set(row.seq, rows.length);
  rows.push(row);
}

function upsertRow(rows, rowIndex, row) {
  const index = rowIndex.get(row.seq);
  if (index === undefined) {
    rowIndex.set(row.seq, rows.length);
    rows.push(row);
  } else {
    rows[index] = row;
  }
}

function handleSettlement(event, seq, type, data, state, rows, rowIndex) {
  const time = safeTime(event.time);

  if (type === 'compaction/summary') {
    const providerRaw = data === null ? undefined : data.provider;
    const modelRaw = data === null ? undefined : data.model;
    const route = resolveRoute(state.route, providerRaw, modelRaw);
    const usage = extractUsage(data, false);
    const row = makeRow(seq, time, route.provider, route.model, 'summary', usage);
    pushRow(rows, rowIndex, row);
    return;
  }

  const isMessage = type === 'assistant/message';
  const kind = isMessage ? 'message' : 'attempt';
  const turn = data === null ? null : safeCount(data.turn);
  const step = data === null ? null : safeCount(data.step);
  let source = null;
  if (data !== null && isRecord(data.message) && isRecord(data.message.source)) {
    source = data.message.source;
  }
  const route = resolveRoute(
    state.route,
    source === null ? undefined : source.provider,
    source === null ? undefined : source.model,
  );
  const usage = extractUsage(data, true);
  const row = makeRow(seq, time, route.provider, route.model, kind, usage);

  // Only an explicit retry starts a new charge within a pending step.
  if (state.group !== null && turn !== null && step !== null
    && state.group.turn === turn && state.group.step === step) {
    const group = state.group;
    if (isMessage) state.group = null;
    if (group.missing === 0 && row.missing === 1) {
      // A missing report must not replace an already accurate sample.
      return;
    }
    group.missing = row.missing;
    upsertRow(rows, rowIndex, { ...row, seq: group.seq });
    return;
  }

  pushRow(rows, rowIndex, row);
  if (kind === 'attempt') {
    state.group = { turn, step, seq, missing: row.missing };
  } else {
    state.group = null;
  }
}

function processEvent(event, seq, state, rows, rowIndex) {
  const type = typeof event.type === 'string' ? event.type : '';
  const data = isRecord(event.data) ? event.data : null;

  switch (type) {
    case 'request/header': {
      if (data !== null && isRecord(data.header) && isRecord(data.header.config)) {
        updateRoute(state.route, data.header.config.provider, data.header.config.model);
      }
      return;
    }
    case 'request/context': {
      if (data !== null) updateRoute(state.route, data.provider, data.model);
      return;
    }
    case 'step/start':
    case 'step/end':
    case 'turn/start':
    case 'turn/end': {
      state.group = null;
      return;
    }
    case 'llm/retry-started': {
      if (state.group && data && state.group.turn === data.turn && state.group.step === data.step) {
        state.group = null;
      }
      return;
    }
    case 'session/end-seed': {
      state.group = null;
      state.route.provider = null;
      state.route.model = null;
      return;
    }
    case 'assistant/message':
    case 'assistant/attempt':
    case 'compaction/summary': {
      handleSettlement(event, seq, type, data, state, rows, rowIndex);
      return;
    }
    default:
      return;
  }
}

/**
 * Fold one page of session events into usage rows and a resumable state.
 *
 * @param {Array<object>} events Session events of this page (absolute, monotonic seq).
 * @param {object|null} [previous=null] State returned by the previous foldPage call.
 * @param {number} [inheritedEventCount=0] Fork prefix length; events with seq below this are skipped.
 * @returns {{rows: Array<object>, state: object}}
 *   rows: rows created/updated on this page, at most one per seq.
 *   state: JSON-restorable whitelist state for the next page.
 */
export function foldPage(events, previous = null, inheritedEventCount = 0) {
  const state = restoreState(previous);
  const inherited = safeCount(inheritedEventCount);
  const inheritedFloor = inherited === null ? 0 : inherited;
  const rows = [];
  const rowIndex = new Map();

  if (!Array.isArray(events)) return { rows, state };

  for (const event of events) {
    if (!isRecord(event)) continue;
    const seq = safeCount(event.seq);
    if (seq === null) continue;
    if (seq <= state.lastSeq) continue;
    state.lastSeq = seq;
    if (seq < inheritedFloor) continue;
    processEvent(event, seq, state, rows, rowIndex);
  }

  return { rows, state };
}
