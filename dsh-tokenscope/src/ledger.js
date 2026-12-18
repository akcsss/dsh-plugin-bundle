import { DatabaseSync } from 'node:sqlite';

const SCHEMA_VERSION = 1;
const BUSY_TIMEOUT_MS = 100;
const ROW_KINDS = new Set(['message', 'attempt', 'summary']);

const SCHEMA_SQL = `
CREATE TABLE sessions (
  id TEXT PRIMARY KEY NOT NULL,
  project TEXT NOT NULL,
  agent TEXT NOT NULL,
  next INTEGER NOT NULL,
  state TEXT NOT NULL,
  anchor TEXT NOT NULL
);
CREATE TABLE "rows" (
  id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  time INTEGER NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('message', 'attempt', 'summary')),
  uncached INTEGER NOT NULL,
  "read" INTEGER,
  "write" INTEGER,
  output INTEGER NOT NULL,
  reasoning INTEGER,
  total INTEGER NOT NULL,
  missing INTEGER NOT NULL CHECK (missing IN (0, 1)),
  FOREIGN KEY (id) REFERENCES sessions (id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX rows_session_seq ON "rows" (id, seq);
CREATE INDEX rows_time ON "rows" (time);
CREATE TABLE history (
  id TEXT NOT NULL,
  day TEXT NOT NULL,
  model TEXT NOT NULL,
  calls INTEGER NOT NULL,
  uncached INTEGER NOT NULL,
  "read" INTEGER NOT NULL,
  "write" INTEGER NOT NULL,
  output INTEGER NOT NULL,
  reasoning INTEGER NOT NULL,
  total INTEGER NOT NULL
);
CREATE UNIQUE INDEX history_session_day_model ON history (id, day, model);
CREATE TABLE meta (
  key TEXT PRIMARY KEY NOT NULL,
  value INTEGER NOT NULL
);
INSERT INTO meta (key, value) VALUES ('revision', 0);
`;

/**
 * @typedef {object} Cursor
 * @property {number} next
 * @property {unknown} state Caller-defined JSON state.
 * @property {string} anchor
 */

/**
 * @typedef {object} UsageRow
 * @property {number} seq
 * @property {number} time Epoch milliseconds.
 * @property {string} provider
 * @property {string} model
 * @property {'message'|'attempt'|'summary'} kind
 * @property {number} uncached
 * @property {number|null} read
 * @property {number|null} write
 * @property {number} output
 * @property {number|null} reasoning
 * @property {number} total
 * @property {0|1} missing
 */

/**
 * @typedef {object} HistoryRow
 * @property {string} id
 * @property {string} day Calendar day in YYYY-MM-DD form.
 * @property {string} model
 * @property {number} calls
 * @property {number} uncached
 * @property {number} read
 * @property {number} write
 * @property {number} output
 * @property {number} reasoning
 * @property {number} total
 */

/** @typedef {UsageRow & { id: string, project: string, agent: string }} LedgerRow */

/**
 * @typedef {object} CommitInput
 * @property {string} id
 * @property {string} project
 * @property {string} agent
 * @property {number} next
 * @property {unknown} state JSON-serializable state.
 * @property {string} anchor
 * @property {Iterable<UsageRow>} [rows]
 * @property {boolean} [reset=false]
 * @property {number} [expected=0] Cursor value expected before this commit.
 */

/**
 * Local SQLite ledger for token-scope cursors and usage rows.
 * All operations are synchronous and run on one node:sqlite connection.
 */
export class Ledger {
  #db;
  #closed = false;
  #readOnly = false;
  #getSession;
  #needsUsageReplay;
  #getRevision;
  #bumpRevision;
  #insertSession;
  #updateSession;
  #deleteRows;
  #getRow;
  #getRowsForSession;
  #upsertRow;
  #listSessions;
  #listRows;
  #getHistoryRow;
  #insertHistory;
  #listHistory;

  /**
   * Open or create a ledger database. With readOnly=true, an existing database
   * is opened without schema creation, migrations, or journal-mode changes.
   * @param {string} path SQLite database path, or ':memory:'.
   * @param {{ readOnly?: boolean }} [options]
   */
  constructor(path, options = {}) {
    if (typeof path !== 'string') {
      throw new TypeError('path must be a string');
    }
    if (options === null || typeof options !== 'object' || Array.isArray(options)) {
      throw new TypeError('options must be an object');
    }
    const { readOnly = false } = options;
    if (typeof readOnly !== 'boolean') {
      throw new TypeError('options.readOnly must be a boolean');
    }
    this.#readOnly = readOnly;
    const db = readOnly ? new DatabaseSync(path, { readOnly: true }) : new DatabaseSync(path);
    this.#db = db;
    try {
      db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
      if (readOnly) {
        db.exec('PRAGMA query_only = ON');
        this.#verifyExistingSchema();
      } else {
        db.exec('PRAGMA foreign_keys = ON');
        db.exec('PRAGMA synchronous = NORMAL');
        this.#ensureSchema();
        this.#ensureWal();
      }
      this.#prepareStatements();
    } catch (error) {
      this.#closed = true;
      try {
        db.close();
      } catch {
        // Ignore close errors while propagating the original failure.
      }
      throw error;
    }
  }

  /**
   * Read the stored cursor for a session.
   * @param {string} id
   * @returns {Cursor|null}
   */
  getCursor(id) {
    this.#assertOpen();
    assertString('id', id);
    const row = this.#getSession.get(id);
    if (!row) {
      return null;
    }
    return {
      next: row.next,
      state: JSON.parse(row.state),
      anchor: row.anchor,
    };
  }

  needsUsageReplay(id) {
    this.#assertOpen();
    return !!this.#needsUsageReplay.get(id);
  }

  /**
   * Atomically write the session cursor and its rows. Rows are keyed by
   * (id, seq); the last duplicate seq in the page wins. With reset=true,
   * all existing rows for this session are replaced in the same transaction.
   * @param {CommitInput} input
   * @returns {boolean} true on success, false on optimistic conflict.
   */
  commit(input) {
    this.#assertOpen();
    this.#assertWritable();
    if (input === null || typeof input !== 'object') {
      throw new TypeError('commit input must be an object');
    }
    const {
      id,
      project,
      agent,
      next,
      state,
      anchor,
      rows = [],
      reset = false,
      expected = 0,
    } = input;

    assertString('id', id);
    assertString('project', project);
    assertString('agent', agent);
    assertString('anchor', anchor);
    assertNonNegativeSafeInteger('next', next);
    assertNonNegativeSafeInteger('expected', expected);
    if (typeof reset !== 'boolean') {
      throw new TypeError('reset must be a boolean');
    }
    if (rows === null || rows === undefined || typeof rows === 'string' || typeof rows[Symbol.iterator] !== 'function') {
      throw new TypeError('rows must be an iterable of row objects');
    }

    let stateJson;
    try {
      stateJson = JSON.stringify(state);
    } catch (error) {
      throw new TypeError('state must be JSON-serializable', { cause: error });
    }
    if (typeof stateJson !== 'string') {
      throw new TypeError('state must be JSON-serializable');
    }

    const pageRows = new Map();
    for (const rawRow of rows) {
      const row = normalizeRow(rawRow);
      pageRows.set(row.seq, row);
    }

    const db = this.#db;
    let inTx = false;
    try {
      db.exec('BEGIN IMMEDIATE');
      inTx = true;

      const existing = this.#getSession.get(id);
      const currentNext = existing ? existing.next : 0;
      if (expected !== currentNext) {
        db.exec('ROLLBACK');
        inTx = false;
        return false;
      }

      const sessionChanged = !existing
        || existing.project !== project
        || existing.agent !== agent
        || existing.next !== next
        || existing.state !== stateJson
        || existing.anchor !== anchor;

      let rowsChanged = false;
      const rowsToUpsert = [];
      if (reset) {
        const existingRows = this.#getRowsForSession.all(id);
        if (existingRows.length !== pageRows.size) {
          rowsChanged = true;
        } else {
          for (const existingRow of existingRows) {
            const incoming = pageRows.get(existingRow.seq);
            if (!incoming || !rowMatches(existingRow, incoming)) {
              rowsChanged = true;
              break;
            }
          }
        }
        if (rowsChanged) {
          for (const row of pageRows.values()) rowsToUpsert.push(row);
        }
      } else {
        for (const incoming of pageRows.values()) {
          const existingRow = this.#getRow.get(id, incoming.seq);
          if (!existingRow || !rowMatches(existingRow, incoming)) {
            rowsChanged = true;
            rowsToUpsert.push(incoming);
          }
        }
      }

      if (!sessionChanged && !rowsChanged) {
        db.exec('ROLLBACK');
        inTx = false;
        return true;
      }

      if (existing) {
        this.#updateSession.run(project, agent, next, stateJson, anchor, id);
      } else {
        this.#insertSession.run(id, project, agent, next, stateJson, anchor);
      }

      if (reset) {
        if (rowsChanged) {
          this.#deleteRows.run(id);
          for (const row of rowsToUpsert) {
            this.#upsertRow.run(id, ...rowParams(row));
          }
        }
      } else {
        for (const row of rowsToUpsert) {
          this.#upsertRow.run(id, ...rowParams(row));
        }
      }

      const bumped = this.#bumpRevision.run();
      if (Number(bumped.changes) !== 1) {
        throw new Error('Ledger metadata is corrupted: revision row is missing');
      }

      db.exec('COMMIT');
      inTx = false;
      return true;
    } catch (error) {
      if (inTx) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // Preserve the original error.
        }
      }
      throw error;
    }
  }

  /**
   * Atomically import legacy daily history rows keyed by (id, day, model).
   * Existing equal rows are skipped; any differing existing row throws and
   * rolls back the entire import. Returns the number of rows inserted.
   * @param {Iterable<HistoryRow>} rows
   * @param {{expectedRevision?: number}} [options] Refuse a stale reconciliation plan.
   * @returns {number}
   */
  importHistory(rows, { expectedRevision } = {}) {
    this.#assertOpen();
    this.#assertWritable();
    if (rows === null || rows === undefined || typeof rows === 'string' || typeof rows[Symbol.iterator] !== 'function') {
      throw new TypeError('importHistory expects an iterable of history rows');
    }
    const normalized = [];
    for (const rawRow of rows) {
      normalized.push(normalizeHistoryRow(rawRow));
    }
    if (normalized.length === 0) {
      return 0;
    }

    const db = this.#db;
    let inTx = false;
    try {
      db.exec('BEGIN IMMEDIATE');
      inTx = true;
      if (expectedRevision !== undefined && expectedRevision !== this.version()) {
        throw new Error('Ledger changed after preview; run reconciliation again');
      }
      let added = 0;
      for (const row of normalized) {
        const existing = this.#getHistoryRow.get(row.id, row.day, row.model);
        if (existing) {
          if (!historyRowMatches(existing, row)) {
            throw new Error(`History row conflict for (${row.id}, ${row.day}, ${row.model})`);
          }
          continue;
        }
        this.#insertHistory.run(...historyParams(row));
        added += 1;
      }

      if (added === 0) {
        db.exec('ROLLBACK');
        inTx = false;
        return 0;
      }

      const bumped = this.#bumpRevision.run();
      if (Number(bumped.changes) !== 1) {
        throw new Error('Ledger metadata is corrupted: revision row is missing');
      }

      db.exec('COMMIT');
      inTx = false;
      return added;
    } catch (error) {
      if (inTx) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // Preserve the original error.
        }
      }
      throw error;
    }
  }

  /**
   * Iterate imported history rows whose id has no matching session/cursor.
   * @returns {Generator<HistoryRow>}
   */
  *history() {
    this.#assertOpen();
    for (const row of this.#listHistory.iterate()) {
      yield {
        id: row.id,
        day: row.day,
        model: row.model,
        calls: row.calls,
        uncached: row.uncached,
        read: row.read,
        write: row.write,
        output: row.output,
        reasoning: row.reasoning,
        total: row.total,
      };
    }
  }

  /**
   * Run a synchronous callback inside one consistent read snapshot
   * (BEGIN DEFERRED ... COMMIT). A thrown error rolls the snapshot back.
   * @template T
   * @param {() => T} fn
   * @returns {T}
   */
  snapshot(fn) {
    this.#assertOpen();
    if (typeof fn !== 'function') {
      throw new TypeError('snapshot expects a function');
    }
    const db = this.#db;
    db.exec('BEGIN DEFERRED');
    let inTx = true;
    try {
      const result = fn();
      if (result !== null && typeof result === 'object' && typeof result.then === 'function') {
        throw new TypeError('snapshot callback must be synchronous');
      }
      db.exec('COMMIT');
      inTx = false;
      return result;
    } catch (error) {
      if (inTx) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // Preserve the original error.
        }
      }
      throw error;
    }
  }

  /**
   * Iterate all rows whose epoch-ms time is in [from, until), ordered by session id then seq.
   * @param {number} [from=0]
   * @param {number} [until=Number.MAX_SAFE_INTEGER]
   * @returns {Generator<LedgerRow>}
   */
  *rows(from = 0, until = Number.MAX_SAFE_INTEGER) {
    this.#assertOpen();
    assertSafeInteger('from', from);
    assertSafeInteger('until', until);
    for (const row of this.#listRows.iterate(from, until)) {
      yield {
        id: row.id,
        project: row.project,
        agent: row.agent,
        seq: row.seq,
        time: row.time,
        provider: row.provider,
        model: row.model,
        kind: row.kind,
        uncached: row.uncached,
        read: row.read,
        write: row.write,
        output: row.output,
        reasoning: row.reasoning,
        total: row.total,
        missing: row.missing,
      };
    }
  }

  /**
   * Iterate session metadata, ordered by session id.
   * @returns {Generator<{id: string, project: string, agent: string, next: number}>}
   */
  *sessions() {
    this.#assertOpen();
    for (const row of this.#listSessions.iterate()) {
      yield { id: row.id, project: row.project, agent: row.agent, next: row.next };
    }
  }

  /**
   * Return a change token for report caches. It changes on every persisted commit,
   * including commits made by other connections to the same database.
   * @returns {number}
   */
  version() {
    this.#assertOpen();
    const row = this.#getRevision.get();
    if (!row || !Number.isSafeInteger(row.value) || row.value < 0) {
      throw new Error('Ledger metadata is corrupted: invalid revision');
    }
    return row.value;
  }

  /** Close the database connection. Safe to call more than once. */
  close() {
    if (this.#closed) {
      return;
    }
    this.#closed = true;
    this.#db.close();
  }

  /** Close automatically when used with `using`. */
  [Symbol.dispose]() {
    this.close();
  }

  #assertOpen() {
    if (this.#closed) {
      throw new Error('Ledger is closed');
    }
  }

  #assertWritable() {
    if (this.#readOnly) {
      throw new Error('Ledger is read-only');
    }
  }

  #verifyExistingSchema() {
    const version = Number(this.#db.prepare('PRAGMA user_version').get().user_version);
    if (version !== SCHEMA_VERSION) {
      throw schemaError(`schema version ${version} is not supported (expected ${SCHEMA_VERSION})`);
    }
    this.#verifySchema();
  }

  #ensureSchema() {
    const db = this.#db;
    const getVersion = () => Number(db.prepare('PRAGMA user_version').get().user_version);
    let version = getVersion();

    if (version === 0) {
      this.#assertEmptyDatabase();
      db.exec('BEGIN IMMEDIATE');
      let inTx = true;
      try {
        version = getVersion();
        if (version === 0) {
          this.#assertEmptyDatabase();
          db.exec(SCHEMA_SQL);
          db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
          version = SCHEMA_VERSION;
        } else if (version !== SCHEMA_VERSION) {
          throw schemaError(`schema version ${version} is not supported`);
        }
        db.exec('COMMIT');
        inTx = false;
      } catch (error) {
        if (inTx) {
          try {
            db.exec('ROLLBACK');
          } catch {
            // Preserve the original error.
          }
        }
        throw error;
      }
    } else if (version !== SCHEMA_VERSION) {
      throw schemaError(`schema version ${version} is not supported (expected ${SCHEMA_VERSION})`);
    }

    this.#verifySchema();
    this.#ensureRowsTimeIndex();
  }

  #assertEmptyDatabase() {
    const object = this.#db.prepare(
      "SELECT type, name FROM sqlite_master WHERE type IN ('table', 'view', 'trigger', 'index') AND name NOT LIKE 'sqlite_%' LIMIT 1",
    ).get();
    if (object) {
      throw new Error(`Refusing to modify unknown database: found existing ${object.type} "${object.name}"`);
    }
  }

  #verifySchema() {
    this.#verifyTable('sessions', ['id', 'project', 'agent', 'next', 'state', 'anchor']);
    this.#verifyTable('rows', [
      'id', 'seq', 'time', 'provider', 'model', 'kind', 'uncached',
      'read', 'write', 'output', 'reasoning', 'total', 'missing',
    ]);
    this.#verifyTable('history', [
      'id', 'day', 'model', 'calls', 'uncached', 'read', 'write',
      'output', 'reasoning', 'total',
    ]);
    this.#verifyTable('meta', ['key', 'value']);
    this.#verifyUniqueIndex('rows', ['id', 'seq']);
    this.#verifyUniqueIndex('history', ['id', 'day', 'model']);

    const revision = this.#db.prepare("SELECT value FROM meta WHERE key = 'revision'").get();
    if (!revision || !Number.isSafeInteger(revision.value) || revision.value < 0) {
      throw schemaError('meta table is missing a valid revision row');
    }
  }

  #ensureRowsTimeIndex() {
    const index = this.#db.prepare(
      "SELECT 1 AS present FROM sqlite_master WHERE type = 'index' AND tbl_name = 'rows' AND name = 'rows_time'",
    ).get();
    if (!index) {
      this.#db.exec('CREATE INDEX IF NOT EXISTS rows_time ON "rows" (time)');
    }
  }

  #verifyTable(table, requiredColumns) {
    const found = new Set(
      this.#db.prepare(`PRAGMA table_info("${table}")`).all().map((column) => column.name),
    );
    const missing = requiredColumns.filter((column) => !found.has(column));
    if (missing.length > 0) {
      throw schemaError(`table "${table}" is missing columns: ${missing.join(', ')}`);
    }
  }

  #verifyUniqueIndex(table, requiredColumns) {
    const indexes = this.#db.prepare(`PRAGMA index_list("${table}")`).all();
    for (const index of indexes) {
      if (!index.unique) {
        continue;
      }
      const name = String(index.name).replaceAll('"', '""');
      const columns = this.#db.prepare(`PRAGMA index_info("${name}")`).all().map((column) => column.name);
      if (columns.length === requiredColumns.length && requiredColumns.every((column, i) => columns[i] === column)) {
        return;
      }
    }
    throw schemaError(`table "${table}" is missing a unique index on (${requiredColumns.join(', ')})`);
  }

  #ensureWal() {
    const mode = String(this.#db.prepare('PRAGMA journal_mode').get()?.journal_mode ?? '').toLowerCase();
    if (mode !== 'wal' && mode !== 'memory') {
      this.#db.exec('PRAGMA journal_mode = WAL');
    }
  }

  #prepareStatements() {
    const db = this.#db;
    this.#getSession = db.prepare(
      'SELECT project, agent, next, state, anchor FROM sessions WHERE id = ?',
    );
    this.#needsUsageReplay = db.prepare(`SELECT 1 FROM "rows" WHERE id = ?
      AND (kind = 'attempt' OR (kind = 'message' AND missing = 1)) LIMIT 1`);
    this.#getRevision = db.prepare("SELECT value FROM meta WHERE key = 'revision'");
    this.#bumpRevision = db.prepare("UPDATE meta SET value = value + 1 WHERE key = 'revision'");
    this.#insertSession = db.prepare(
      'INSERT INTO sessions (id, project, agent, next, state, anchor) VALUES (?, ?, ?, ?, ?, ?)',
    );
    this.#updateSession = db.prepare(
      'UPDATE sessions SET project = ?, agent = ?, next = ?, state = ?, anchor = ? WHERE id = ?',
    );
    this.#deleteRows = db.prepare('DELETE FROM "rows" WHERE id = ?');
    this.#getRow = db.prepare(
      'SELECT seq, time, provider, model, kind, uncached, "read", "write", output, reasoning, total, missing FROM "rows" WHERE id = ? AND seq = ?',
    );
    this.#getRowsForSession = db.prepare(
      'SELECT seq, time, provider, model, kind, uncached, "read", "write", output, reasoning, total, missing FROM "rows" WHERE id = ? ORDER BY seq',
    );
    this.#upsertRow = db.prepare(`
      INSERT INTO "rows" (id, seq, time, provider, model, kind, uncached, "read", "write", output, reasoning, total, missing)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id, seq) DO UPDATE SET
        time = excluded.time,
        provider = excluded.provider,
        model = excluded.model,
        kind = excluded.kind,
        uncached = excluded.uncached,
        "read" = excluded."read",
        "write" = excluded."write",
        output = excluded.output,
        reasoning = excluded.reasoning,
        total = excluded.total,
        missing = excluded.missing
    `);
    this.#listSessions = db.prepare('SELECT id, project, agent, next FROM sessions ORDER BY id');
    this.#listRows = db.prepare(`
      SELECT r.id, s.project, s.agent, r.seq, r.time, r.provider, r.model, r.kind,
             r.uncached, r."read", r."write", r.output, r.reasoning, r.total, r.missing
      FROM "rows" AS r
      JOIN sessions AS s ON s.id = r.id
      WHERE r.time >= ? AND r.time < ?
      ORDER BY r.id ASC, r.seq ASC
    `);
    this.#getHistoryRow = db.prepare(
      'SELECT calls, uncached, "read", "write", output, reasoning, total FROM history WHERE id = ? AND day = ? AND model = ?',
    );
    this.#insertHistory = db.prepare(
      'INSERT INTO history (id, day, model, calls, uncached, "read", "write", output, reasoning, total) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    this.#listHistory = db.prepare(`
      SELECT h.id, h.day, h.model, h.calls, h.uncached, h."read", h."write", h.output, h.reasoning, h.total
      FROM history AS h
      WHERE NOT EXISTS (SELECT 1 FROM sessions AS s WHERE s.id = h.id)
      ORDER BY h.id ASC, h.day ASC, h.model ASC
    `);
  }
}

function schemaError(detail) {
  return new Error(`Unsupported ledger database: ${detail}`);
}

function assertString(name, value) {
  if (typeof value !== 'string') {
    throw new TypeError(`${name} must be a string`);
  }
}

function assertSafeInteger(name, value) {
  if (!Number.isSafeInteger(value)) {
    throw new TypeError(`${name} must be a safe integer`);
  }
}

function assertNonNegativeSafeInteger(name, value) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`${name} must be a non-negative safe integer`);
  }
}

function assertFiniteNumber(name, value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${name} must be a finite number`);
  }
}

function assertNullableFiniteNumber(name, value) {
  if (value !== null) {
    assertFiniteNumber(name, value);
  }
}

function normalizeRow(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new TypeError('row must be an object');
  }
  const {
    seq,
    time,
    provider,
    model,
    kind,
    uncached,
    read,
    write,
    output,
    reasoning,
    total,
    missing,
  } = raw;

  assertNonNegativeSafeInteger('row.seq', seq);
  assertNonNegativeSafeInteger('row.time', time);
  if (time > 8.64e15) throw new RangeError('row.time is outside the supported date range');
  assertString('row.provider', provider);
  assertString('row.model', model);
  if (!ROW_KINDS.has(kind)) {
    throw new TypeError("row.kind must be 'message', 'attempt', or 'summary'");
  }
  assertFiniteNumber('row.uncached', uncached);
  assertNullableFiniteNumber('row.read', read);
  assertNullableFiniteNumber('row.write', write);
  assertFiniteNumber('row.output', output);
  assertNullableFiniteNumber('row.reasoning', reasoning);
  assertFiniteNumber('row.total', total);
  if (missing !== 0 && missing !== 1) {
    throw new TypeError('row.missing must be 0 or 1');
  }

  return {
    seq,
    time,
    provider,
    model,
    kind,
    uncached,
    read,
    write,
    output,
    reasoning,
    total,
    missing,
  };
}

function rowParams(row) {
  return [
    row.seq,
    row.time,
    row.provider,
    row.model,
    row.kind,
    row.uncached,
    row.read,
    row.write,
    row.output,
    row.reasoning,
    row.total,
    row.missing,
  ];
}

function rowMatches(dbRow, row) {
  return dbRow.seq === row.seq
    && dbRow.time === row.time
    && dbRow.provider === row.provider
    && dbRow.model === row.model
    && dbRow.kind === row.kind
    && dbRow.uncached === row.uncached
    && dbRow.read === row.read
    && dbRow.write === row.write
    && dbRow.output === row.output
    && dbRow.reasoning === row.reasoning
    && dbRow.total === row.total
    && dbRow.missing === row.missing;
}

function assertIsoDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new TypeError('history.day must be a string in YYYY-MM-DD format');
  }
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const date = Number(value.slice(8, 10));
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (month < 1 || month > 12 || date < 1 || date > daysInMonth[month - 1]) {
    throw new TypeError('history.day must be a valid calendar date');
  }
}

function normalizeHistoryRow(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new TypeError('history row must be an object');
  }
  const { id, day, model, calls, uncached, read, write, output, reasoning, total } = raw;
  assertString('history.id', id);
  assertIsoDay(day);
  assertString('history.model', model);
  assertNonNegativeSafeInteger('history.calls', calls);
  assertNonNegativeSafeInteger('history.uncached', uncached);
  assertNonNegativeSafeInteger('history.read', read);
  assertNonNegativeSafeInteger('history.write', write);
  assertNonNegativeSafeInteger('history.output', output);
  assertNonNegativeSafeInteger('history.reasoning', reasoning);
  assertNonNegativeSafeInteger('history.total', total);
  return { id, day, model, calls, uncached, read, write, output, reasoning, total };
}

function historyParams(row) {
  return [
    row.id,
    row.day,
    row.model,
    row.calls,
    row.uncached,
    row.read,
    row.write,
    row.output,
    row.reasoning,
    row.total,
  ];
}

function historyRowMatches(dbRow, row) {
  return dbRow.calls === row.calls
    && dbRow.uncached === row.uncached
    && dbRow.read === row.read
    && dbRow.write === row.write
    && dbRow.output === row.output
    && dbRow.reasoning === row.reasoning
    && dbRow.total === row.total;
}
