/**
 * Browser-login session stored for this plugin only.
 * The cookie header is written with mode 0600 and is never logged.
 * @module dsh-llm-dumate/session-file
 */

import { randomBytes } from 'node:crypto'
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'

/** Cookie names that are enough to exchange a DuMate gateway token. */
export const LOGIN_COOKIE_NAMES = ['bce-sessionid', 'bce-user-info', 'BDUSS', 'BDUSS_BFESS'] as const

/** One cookie observed in the login browser. */
export interface ObservedCookie {
  name: string
  value: string
  domain?: string
}

/**
 * Legacy saved browser session path under `$DSH_HOME/cache/dsh-llm-dumate/session.json`.
 * @param root - DSH home. Defaults to `$DSH_HOME` or `~/.dsh`.
 * @returns absolute json path.
 */
export function legacySessionFilePath(root?: string): string {
  const home = root?.trim() || process.env.DSH_HOME?.trim() || join(homedir(), '.dsh')
  return join(home, 'cache', 'dsh-llm-dumate', 'session.json')
}

/**
 * Path of the saved browser session.
 * @param root - DSH home. Defaults to `$DSH_HOME` or `~/.dsh`.
 * @returns absolute json path.
 */
export function sessionFilePath(root?: string): string {
  const home = root?.trim() || process.env.DSH_HOME?.trim() || join(homedir(), '.dsh')
  return join(home, 'storages', 'dsh-llm-dumate', 'session.json')
}

/**
 * Move a legacy saved DuMate browser session file from `$DSH_HOME/cache` to
 * `$DSH_HOME/storages` when the destination file does not exist yet.
 * @param targetPath - destination session file path.
 * @param legacyPath - legacy cache session file path.
 * @returns true when a file was moved.
 */
export function migrateLegacySessionFile(
  targetPath: string = sessionFilePath(),
  legacyPath: string = legacySessionFilePath(),
): boolean {
  if (resolve(targetPath) === resolve(legacyPath) || existsSync(targetPath)) return false
  let isFile = false
  try {
    isFile = lstatSync(legacyPath).isFile()
  } catch (_missingLegacy) {
    // Missing or unreadable legacy session files require no migration.
    isFile = false
  }
  if (!isFile) return false
  mkdirSync(dirname(targetPath), { recursive: true, mode: 0o700 })
  try {
    renameSync(legacyPath, targetPath)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code
    if (code !== 'EXDEV' && code !== 'EPERM' && code !== 'EACCES' && code !== 'EBUSY') throw error
    cpSync(legacyPath, targetPath, { verbatimSymlinks: true })
    try {
      rmSync(legacyPath, { force: true })
    } catch (rmErr) {
      const rmCode = (rmErr as NodeJS.ErrnoException | undefined)?.code
      if (rmCode !== 'EPERM' && rmCode !== 'EACCES' && rmCode !== 'EBUSY') throw rmErr
    }
  }
  try {
    chmodSync(targetPath, 0o600)
  } catch (_advisoryMode) {
    // Mode bits are advisory on Windows filesystems.
  }
  return true
}

/**
 * Keep the Baidu session cookies and drop everything else from the login browser.
 * @param cookies - cookies read from the temporary Chrome profile.
 * @returns allowlisted cookies, session cookie first.
 */
export function pickLoginCookies(cookies: readonly ObservedCookie[]): ObservedCookie[] {
  const wanted = new Set<string>(LOGIN_COOKIE_NAMES)
  const picked: ObservedCookie[] = []
  for (const cookie of cookies) {
    if (!wanted.has(cookie.name) || cookie.value.trim().length === 0) continue
    const domain = cookie.domain ?? ''
    if (domain.length > 0 && !domain.includes('baidu.com')) continue
    picked.push({
      name: cookie.name,
      value: cookie.value,
      ...(domain.length > 0 ? { domain } : {}),
    })
  }
  picked.sort((left, right) => {
    if (left.name === right.name) return 0
    if (left.name === 'bce-sessionid') return -1
    if (right.name === 'bce-sessionid') return 1
    return left.name < right.name ? -1 : 1
  })
  return picked
}

/**
 * Whether the allowlisted set can be exchanged for a gateway token.
 * @param cookies - cookies from {@link pickLoginCookies}.
 * @returns true when both the HttpOnly session and the CSRF cookie are present.
 */
export function hasLoginSession(cookies: readonly ObservedCookie[]): boolean {
  const names = new Set(cookies.map(cookie => cookie.name))
  return names.has('bce-sessionid') && names.has('bce-user-info')
}

const ANALYTICS_DOMAINS = new Set([
  '.hm.baidu.com',
  'hm.baidu.com',
  'hao123.com',
  '.hao123.com',
  'yoojia.com',
  '.yoojia.com',
  'xlab.baidu.com',
])

/**
 * Keep every Baidu cookie except analytics domains.
 * The gateway token exchange needs the live set, not only the four known names.
 * @param cookies - cookies read from the login browser.
 * @returns cookies whose domain is under `baidu.com`.
 */
export function baiduSessionCookies(cookies: readonly ObservedCookie[]): ObservedCookie[] {
  const picked: ObservedCookie[] = []
  for (const cookie of cookies) {
    const domain = cookie.domain ?? ''
    if (cookie.name.length === 0 || cookie.value.trim().length === 0) continue
    if (domain.length > 0 && !domain.includes('baidu.com')) continue
    if (ANALYTICS_DOMAINS.has(domain.toLowerCase())) continue
    picked.push({
      name: cookie.name,
      value: cookie.value,
      ...(domain.length > 0 ? { domain } : {}),
    })
  }
  return picked
}

/**
 * Whether the browser has started a Baidu session worth exchanging for a token.
 * @param cookies - cookies from {@link baiduSessionCookies}.
 * @returns true when a console session cookie or `BDUSS` is present.
 */
export function hasSessionHint(cookies: readonly ObservedCookie[]): boolean {
  const names = new Set(cookies.map(cookie => cookie.name))
  return names.has('bce-sessionid') || names.has('bce-long-term-sessionid') || names.has('BDUSS')
}

/**
 * Read a previously saved browser login.
 * @param path - session file. Defaults to {@link sessionFilePath}.
 * @returns cookie header and account label, or undefined when absent or unreadable.
 */
export function readSavedSession(path?: string): { cookie: string; accountName: string } | undefined {
  if (path === undefined) {
    try {
      migrateLegacySessionFile()
    } catch (_migrationFailed) {
      // Keep reading the resolved session file even if legacy migration fails.
    }
  }
  const resolvedPath = path ?? sessionFilePath()
  try {
    const parsed = JSON.parse(readFileSync(resolvedPath, 'utf8')) as { schema?: unknown; cookie?: unknown; accountName?: unknown }
    if (parsed.schema !== 1 || typeof parsed.cookie !== 'string') return undefined
    const cookie = parsed.cookie.trim()
    if (!/(?:^|;\s*)(?:bce-sessionid|bce-long-term-sessionid|BDUSS|BDUSS_BFESS)=/i.test(cookie)) return undefined
    const accountName = typeof parsed.accountName === 'string' && parsed.accountName.trim().length > 0
      ? parsed.accountName.trim()
      : '浏览器登录'
    return { cookie, accountName }
  } catch {
    return undefined
  }
}

function atomicWriteMode0600(path: string, body: string): void {
  const dir = dirname(path)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  try { chmodSync(dir, 0o700) } catch { /* advisory on Windows */ }
  const tmp = join(dir, `.${basename(path)}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`)
  try {
    writeFileSync(tmp, body, { encoding: 'utf8', mode: 0o600, flag: 'wx' })
    try { chmodSync(tmp, 0o600) } catch { /* advisory on Windows */ }
    renameSync(tmp, path)
    try { chmodSync(path, 0o600) } catch { /* advisory on Windows */ }
  } catch (error) {
    try { rmSync(tmp, { force: true }) } catch { /* ignore */ }
    throw error
  }
}

/**
 * Store a verified browser login.
 * @param cookie - Cookie header, already reduced to the login allowlist.
 * @param accountName - display name safe to show in the UI.
 * @param path - session file. Defaults to {@link sessionFilePath}.
 */
export function writeSavedSession(cookie: string, accountName: string, path = sessionFilePath()): void {
  const body = `${JSON.stringify({
    schema: 1,
    accountName,
    cookie,
    savedAt: new Date().toISOString(),
  }, null, 2)}\n`
  atomicWriteMode0600(path, body)
}

/**
 * Remove a saved browser/cookie login file when present.
 * @param path - session file. Defaults to {@link sessionFilePath}.
 * @returns true when an existing file was removed.
 */
export function clearSavedSession(path = sessionFilePath()): boolean {
  if (!existsSync(path)) return false
  rmSync(path, { force: true })
  return true
}

/**
 * Path of the cached live gateway model catalog (metadata only, no credentials).
 * @param root - DSH home. Defaults to `$DSH_HOME` or `~/.dsh`.
 * @returns absolute json path.
 */
export function catalogCachePath(root?: string): string {
  const home = root?.trim() || process.env.DSH_HOME?.trim() || join(homedir(), '.dsh')
  return join(home, 'storages', 'dsh-llm-dumate', 'catalog-cache.json')
}

/**
 * Read a previously cached gateway `/v1/models` payload.
 * @param path - cache file path. Defaults to {@link catalogCachePath}.
 * @returns cached model entries and fetch timestamp, or undefined when absent/invalid.
 */
export function readCatalogCache(path = catalogCachePath()): { syncedAt: string; models: unknown[] } | undefined {
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as { schema?: unknown; syncedAt?: unknown; models?: unknown }
    if (parsed.schema !== 1 || !Array.isArray(parsed.models) || parsed.models.length === 0) return undefined
    const syncedAt = typeof parsed.syncedAt === 'string' ? parsed.syncedAt : ''
    return { syncedAt, models: parsed.models }
  } catch {
    return undefined
  }
}

/**
 * Persist sanitized gateway model metadata so startups immediately see the live roster.
 * @param models - raw gateway `/v1/models` entries (no credentials).
 * @param path - cache file path. Defaults to {@link catalogCachePath}.
 */
export function writeCatalogCache(models: readonly unknown[], path = catalogCachePath()): void {
  if (!Array.isArray(models) || models.length === 0) return
  const body = `${JSON.stringify({
    schema: 1,
    syncedAt: new Date().toISOString(),
    models,
  }, null, 2)}\n`
  atomicWriteMode0600(path, body)
}
