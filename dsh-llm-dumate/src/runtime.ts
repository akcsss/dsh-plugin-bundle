/**
 * Credential lookup, gateway streaming, live status probing, login control,
 * check-in, and catalog management for DuMate.
 * @module dsh-llm-dumate/runtime
 */

import {
  attributionHeaders,
  EMPTY_RESPONSE_CODE,
  LlmError,
  QUOTA_EXCEEDED_CODE,
  ToolCallId,
} from '@deepseek-ai/dsh-llm'
import type { GenerateOptions, StreamChunk, TokenUsage } from '@deepseek-ai/dsh-llm'
import {
  buildCookieHeader,
  cachedTokenInfo,
  claimDailyBonus,
  DEFAULT_GATEWAY_URL,
  DUMATE_UA,
  fetchAccountLabel,
  fetchDailyBonusInfo,
  fetchGatewayModels,
  fetchGatewayToken,
  fetchPointsOverview,
  inspectDesktopPresence,
  invalidateGatewayToken,
  loadDumateCredentials,
  parseCookieString,
  resolveGatewayUrl,
  type CheckinResult,
  type DailyBonusInfo,
  type DumatePointsInfo,
  type GatewayToken,
} from './auth.ts'
import { abortBrowserLogin, loginWithBrowser, type BrowserLoginResult } from './browser-login.ts'
import {
  canonicalModelId,
  discoverDumateCatalog,
  fallbackWireModelId,
  reasoningSpecFor,
  resolveWireModelId,
  wireSupportsToolImage,
  type DumateModel,
} from './catalog.ts'
import { credentialOptionsFrom, current, type Config, type CredentialOptions } from './config.ts'
import {
  drawGrowthLottery,
  fetchGrowthPlan,
  runAutomatableGrowthTasks,
  runGrowthAutoCycle,
  type GrowthAutoRunResult,
  type GrowthDrawRunResult,
  type GrowthPlanSnapshot,
  type GrowthTaskRunSummary,
} from './growth-plan.ts'
import { projectChatRequest, type ProjectImage } from './project.ts'
import {
  catalogCachePath,
  clearSavedSession,
  readSavedSession,
  sessionFilePath,
  writeCatalogCache,
  writeSavedSession,
} from './session-file.ts'
import { OpenAiSseParser, type RawChunk, type RawUsage } from './sse.ts'

const REQUEST_IMAGE_MAX_BYTES = 1_048_576

interface ImageStore {
  readImageRequest(
    ref: unknown,
    target: { width: number; height: number; maxImageBytes: number; imageTargetBytes: number; maxBytes?: number },
    signal?: AbortSignal,
  ): Promise<{ data: Uint8Array; mediaType: string }>
}

/** Mutable settings fields editable live from the DuMate panel. */
export interface DumateLiveOverrides {
  userDataDir?: string
  manualCookie?: string
  gatewayUrl?: string
  autoCheckin?: boolean
  autoGrowthPlan?: boolean
  showRateInModelName?: boolean
  enabledModelIds?: string[]
}

/** Model row projected into panel status snapshots. */
export interface DumateStatusModel {
  id: string
  name: string
  rawLabel: string
  enabled: boolean
  contextWindow: number
  maxTokens: number
  supportsImage: boolean
  supportsToolImage: boolean
  supportsVideo?: boolean
  reasoning: boolean
  reasoningMode: 'never' | 'switchable' | 'always'
  reasoningEfforts: string[]
  defaultEffort?: string
  pointsPer1kIn?: number
  pointsPer1kOut?: number
  realBackend?: string
}

/** Background browser-login progress state. */
export interface DumateLoginState {
  state: 'idle' | 'pending' | 'ok' | 'error' | 'cancelled'
  message: string
  accountName?: string
  startedAt?: string
  finishedAt?: string
}

/** Daily check-in state shown in the Settings panel and composer pill. */
export interface DumateCheckinSnapshot {
  autoCheckin: boolean
  hasIssued?: boolean
  totalTimes?: number
  lastResult?: { ok: boolean; message: string; at: string }
}

/** Auto growth-plan task & draw state shown in the Settings panel. */
export interface DumateGrowthSnapshot {
  autoGrowthPlan: boolean
  lastResult?: { ok: boolean; message: string; at: string }
}

/** Complete panel-facing status snapshot (never contains cookie or token bytes). */
export interface DumateStatus {
  state: 'ready' | 'signed-out' | 'expired' | 'error'
  provider: string
  displayName: string
  signedIn: boolean
  accountName: string
  credentialSource: 'none' | 'browser' | 'desktop' | 'manual' | 'env'
  hasSavedSession: boolean
  hasManualCookie: boolean
  hasEnvCookie: boolean
  tokenValid: boolean
  tokenExpiresAt?: string
  points?: DumatePointsInfo
  checkin: DumateCheckinSnapshot
  growth: DumateGrowthSnapshot
  login: DumateLoginState
  gatewayUrl: string
  configuredGatewayUrl: string
  defaultGatewayUrl: string
  userDataDir: string
  resolvedUserDataDir: string
  desktopAuthPresent: boolean
  sessionFilePath: string
  catalogSource: 'gateway-live' | 'desktop-opencode' | 'builtin'
  catalogSyncedAt?: string
  showRateInModelName: boolean
  enabledModelIds: string[]
  availableModels: DumateStatusModel[]
  checkedAt?: string
  error?: string
}

/** Result returned by a manual check-in invocation. */
export interface DumateCheckinRun {
  ok: boolean
  message: string
  status: DumateStatus
}

/** Optional runtime hooks and dependency overrides for testing. */
export interface DumateRuntimeOptions {
  onModelsChanged?: () => void
  clearPersistedManualCookie?: () => Promise<void>
  sessionPath?: string
  catalogCachePath?: string
  fetchGatewayToken?: typeof fetchGatewayToken
  fetchGatewayModels?: typeof fetchGatewayModels
  fetchAccountLabel?: typeof fetchAccountLabel
  fetchPointsOverview?: typeof fetchPointsOverview
  fetchDailyBonusInfo?: typeof fetchDailyBonusInfo
  claimDailyBonus?: typeof claimDailyBonus
  fetchGrowthPlan?: typeof fetchGrowthPlan
  runAutomatableGrowthTasks?: typeof runAutomatableGrowthTasks
  drawGrowthLottery?: typeof drawGrowthLottery
  runGrowthAutoCycle?: typeof runGrowthAutoCycle
  loginWithBrowser?: typeof loginWithBrowser
  abortBrowserLogin?: typeof abortBrowserLogin
}

function quotaMessage(text: string): boolean {
  return /quota|insufficient|balance|\u79ef\u5206\u4e0d\u8db3|\u4f59\u989d\u4e0d\u8db3/i.test(text)
}

function failureCode(status: number, text: string): string {
  if (status === 401) return 'AUTH'
  if (status === 429) return 'RATE_LIMIT'
  if (status === 402 || quotaMessage(text)) return QUOTA_EXCEEDED_CODE
  return 'PROVIDER_ERROR'
}

function toUsage(raw: RawUsage): TokenUsage {
  const usage: TokenUsage = {
    inputTokens: raw.inputTokens,
    outputTokens: raw.outputTokens,
  }
  if (raw.totalTokens !== undefined) usage.totalTokens = raw.totalTokens
  if (raw.cacheReadTokens !== undefined) usage.cacheReadTokens = raw.cacheReadTokens
  if (raw.reasoningTokens !== undefined) usage.reasoningTokens = raw.reasoningTokens
  return usage
}

function toChunk(raw: RawChunk): StreamChunk {
  if (raw.type === 'tool-call-delta') {
    return {
      type: 'tool-call-delta',
      index: raw.index,
      id: ToolCallId(raw.id),
      ...(raw.name === undefined ? {} : { name: raw.name }),
      argumentsDelta: raw.argumentsDelta,
    }
  }
  if (raw.type === 'block-end') {
    if (raw.block.type === 'tool-call') {
      return {
        type: 'block-end',
        index: raw.index,
        block: {
          type: 'tool-call',
          id: ToolCallId(raw.block.id),
          name: raw.block.name,
          arguments: raw.block.arguments,
        },
      }
    }
    if (raw.block.type === 'reasoning') {
      return { type: 'block-end', index: raw.index, block: { type: 'reasoning', text: raw.block.text } }
    }
    return { type: 'block-end', index: raw.index, block: { type: 'text', text: raw.block.text } }
  }
  if (raw.type === 'usage') return { type: 'usage', usage: toUsage(raw.usage) }
  if (raw.type === 'finish') {
    if (raw.reason === 'error') {
      return {
        type: 'finish',
        reason: {
          kind: 'error',
          failure: {
            message: raw.message ?? '百度搭子请求失败',
            code: failureCode(0, raw.message ?? ''),
          },
        },
      }
    }
    if (raw.reason === 'tool-calls') return { type: 'finish', reason: { kind: 'tool-calls' } }
    if (raw.reason === 'max-tokens') return { type: 'finish', reason: { kind: 'max-tokens' } }
    return { type: 'finish', reason: { kind: 'stop' } }
  }
  return raw
}

function parseRetryAfterMs(response: Response): number | undefined {
  const guardMs = Number(response.headers.get('guard-retry-after-ms'))
  if (Number.isFinite(guardMs) && guardMs > 0) return Math.round(guardMs)
  const retryAfter = response.headers.get('retry-after')?.trim() ?? ''
  if (retryAfter.length === 0) return undefined
  const seconds = Number(retryAfter)
  if (Number.isFinite(seconds) && seconds > 0) return Math.round(seconds * 1_000)
  const dateMs = Date.parse(retryAfter)
  if (Number.isFinite(dateMs) && dateMs > Date.now()) return Math.round(dateMs - Date.now())
  return undefined
}

function formatCooldownHint(ms: number): string {
  const totalMinutes = Math.max(1, Math.ceil(ms / 60_000))
  const duration = totalMinutes >= 60
    ? `${(totalMinutes / 60).toFixed(totalMinutes % 60 === 0 ? 0 : 1)} 小时`
    : `${totalMinutes} 分钟`
  const resume = new Date(Date.now() + ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  const clock = `${pad(resume.getHours())}:${pad(resume.getMinutes())}`
  return `预计冷却约 ${duration}（约 ${clock} 恢复），可先切换 Qwen3.8-Flash / Qwen3.8-Max / Qwen3.5 等可用模型`
}

async function errorFromResponse(response: Response): Promise<LlmError> {
  const text = (await response.text().catch(() => '')).slice(0, 300)
  const status = response.status
  const detail = text.replace(/\s+/g, ' ').trim()
  const retryAfterMs = status === 429 ? parseRetryAfterMs(response) : undefined
  let message = detail.length > 0
    ? `百度搭子 HTTP ${status}：${detail}`
    : `百度搭子 HTTP ${status}`
  if (status === 429 && retryAfterMs !== undefined && retryAfterMs >= 60_000) {
    message = `百度搭子触发用户级限流（HTTP 429），${formatCooldownHint(retryAfterMs)}`
  }
  return LlmError.fromFailure({
    message,
    code: failureCode(status, text),
    ...(status >= 100 && status <= 599 ? { status } : {}),
    ...(retryAfterMs !== undefined ? { providerRetryAfterMs: retryAfterMs } : {}),
  })
}

function isExpiredError(error: unknown): boolean {
  const status = typeof (error as { status?: unknown })?.status === 'number'
    ? (error as { status: number }).status
    : undefined
  if (status === 401) return true
  const msg = error instanceof Error ? error.message : String(error)
  return /401|过期|expired|重新登录|登录凭证/i.test(msg)
}

/** Live DuMate catalog, auth/points status, login control, and chat stream. */
export class DumateRuntime {
  private readonly overrides: DumateLiveOverrides = {}
  private verifiedAccountName: string | undefined
  private tokenExpiresAt: number | undefined
  private points: DumatePointsInfo | undefined
  private bonusInfo: DailyBonusInfo | undefined
  private lastCheckin: { ok: boolean; message: string; at: string } | undefined
  private lastGrowthAuto: { ok: boolean; message: string; at: string } | undefined
  private growthAutoTask: Promise<GrowthAutoRunResult & { status: DumateStatus }> | undefined
  private checkedAt: string | undefined
  private lastError: string | undefined
  private expired = false
  private liveGatewayModels: unknown[] | undefined
  private catalogSyncedAt: string | undefined
  private lastCatalogSignature = ''
  private loginState: DumateLoginState = { state: 'idle', message: '' }
  private loginTask: Promise<void> | undefined
  private readonly wireCooldowns = new Map<string, number>()

  constructor(
    private readonly config: Config,
    private readonly readImage: (block: { attachment?: { width?: number; height?: number } }) => Promise<ProjectImage | undefined>,
    private readonly options: DumateRuntimeOptions = {},
  ) {}

  private effectiveUserDataDir(): string {
    return (this.overrides.userDataDir ?? current(this.config.userDataDir)).trim()
  }

  private effectiveManualCookie(): string {
    return (this.overrides.manualCookie ?? current(this.config.manualCookie)).trim()
  }

  effectiveAutoCheckin(): boolean {
    return this.overrides.autoCheckin ?? current(this.config.autoCheckin)
  }

  effectiveAutoGrowthPlan(): boolean {
    return this.overrides.autoGrowthPlan ?? current(this.config.autoGrowthPlan)
  }

  private effectiveShowRate(): boolean {
    return this.overrides.showRateInModelName ?? current(this.config.showRateInModelName)
  }

  private effectiveEnabledModelIds(): string[] {
    const raw = this.overrides.enabledModelIds ?? current(this.config.enabledModelIds)
    const out: string[] = []
    for (const item of raw) {
      const id = canonicalModelId(item)
      if (id.length > 0 && !out.includes(id)) out.push(id)
    }
    return out
  }

  /** Effective credential inputs combining live overrides and plugin config. */
  credentialOptions(): CredentialOptions & { sessionPath?: string } {
    const base = credentialOptionsFrom(this.config)
    return {
      userDataDir: this.overrides.userDataDir !== undefined ? this.overrides.userDataDir.trim() : base.userDataDir,
      manualCookie: this.overrides.manualCookie !== undefined ? this.overrides.manualCookie.trim() : base.manualCookie,
      gatewayUrl: this.overrides.gatewayUrl !== undefined ? this.overrides.gatewayUrl.trim() : base.gatewayUrl,
      ...(this.options.sessionPath !== undefined ? { sessionPath: this.options.sessionPath } : {}),
    }
  }

  private savedSessionPath(): string {
    return this.options.sessionPath ?? sessionFilePath()
  }

  private resolvedCatalogCachePath(): string | undefined {
    if (this.options.catalogCachePath !== undefined) return this.options.catalogCachePath
    // Isolated test runtimes passing a custom sessionPath should not read the user's real catalog cache.
    if (this.options.sessionPath !== undefined) return undefined
    return catalogCachePath()
  }

  private discoverCatalog() {
    const credsOpts = this.credentialOptions()
    const cacheFile = this.resolvedCatalogCachePath()
    return discoverDumateCatalog({
      ...(credsOpts.userDataDir.length > 0 ? { userDataDir: credsOpts.userDataDir } : {}),
      showRate: this.effectiveShowRate(),
      ...(this.liveGatewayModels !== undefined ? { liveGatewayModels: this.liveGatewayModels } : {}),
      ...(cacheFile !== undefined ? { catalogCacheFile: cacheFile } : {}),
      ...(this.catalogSyncedAt !== undefined ? { syncedAt: this.catalogSyncedAt } : {}),
      allowGated: credsOpts.gatewayUrl.length > 0,
    })
  }

  private loadCredentials() {
    const creds = this.credentialOptions()
    if (this.options.sessionPath !== undefined) {
      const saved = readSavedSession(this.options.sessionPath)
      const manual = creds.manualCookie || process.env.DUMATE_COOKIE?.trim() || ''
      if (manual.length === 0 && saved !== undefined) {
        const cookies = parseCookieString(saved.cookie)
        if (cookies.length >= 2 && cookies.some(cookie => /session|bduss/i.test(cookie.name))) {
          return {
            ok: true as const,
            source: 'browser' as const,
            cookies,
            accountId: 'browser',
            accountName: saved.accountName,
          }
        }
      }
    }
    return loadDumateCredentials({
      userDataDir: creds.userDataDir,
      manualCookie: creds.manualCookie,
      ...(this.options.sessionPath !== undefined ? { sessionPath: this.options.sessionPath } : {}),
    })
  }

  /** Models visible in the picker, honoring the enable list. */
  models(): DumateModel[] {
    const discovered = this.discoverCatalog().models
    const enabled = this.effectiveEnabledModelIds()
    if (enabled.length === 0) return discovered
    const allow = new Set(enabled)
    const filtered = discovered.filter(model => allow.has(model.id))
    return filtered.length > 0 ? filtered : discovered
  }

  /**
   * Resolve one model, synthesizing a generic entry for an unknown id.
   * @param id - requested model id.
   * @returns catalog metadata.
   */
  find(id: string): DumateModel {
    const canonical = canonicalModelId(id)
    const hit = this.discoverCatalog().models.find(model => model.id === canonical)
    if (hit !== undefined) return hit
    const spec = reasoningSpecFor(canonical)
    return {
      id: canonical,
      name: canonical,
      rawLabel: canonical,
      contextWindow: 200_000,
      maxTokens: 32_000,
      supportsImage: false,
      supportsToolImage: false,
      reasoning: spec !== undefined,
      ...(spec !== undefined ? { reasoningSpec: spec } : {}),
    }
  }

  /**
   * Synchronous, zero-network status snapshot for the Settings panel and composer pill.
   * Never includes cookie or bearer token values.
   */
  status(): DumateStatus {
    const credsOpts = this.credentialOptions()
    const creds = this.loadCredentials()
    const saved = readSavedSession(this.savedSessionPath())
    const hasManualCookie = credsOpts.manualCookie.length > 0
    const hasEnvCookie = (process.env.DUMATE_COOKIE?.trim() ?? '').length > 0
    const desktop = inspectDesktopPresence(credsOpts.userDataDir)
    const tokenMeta = cachedTokenInfo({
      userDataDir: credsOpts.userDataDir,
      manualCookie: credsOpts.manualCookie,
      ...(this.options.sessionPath !== undefined ? { sessionPath: this.options.sessionPath } : {}),
    })
    const expiresAt = tokenMeta.valid ? tokenMeta.expiresAt : (this.tokenExpiresAt && this.tokenExpiresAt > Date.now() ? this.tokenExpiresAt : undefined)
    const tokenValid = tokenMeta.valid || (expiresAt !== undefined && expiresAt > Date.now())

    const showRate = this.effectiveShowRate()
    const enabledIds = this.effectiveEnabledModelIds()
    const allow = enabledIds.length > 0 ? new Set(enabledIds) : undefined
    const catalog = this.discoverCatalog()
    const effectiveAllow = allow && catalog.models.some(m => allow.has(m.id)) ? allow : undefined
    const availableModels: DumateStatusModel[] = catalog.models.map(model => ({
      id: model.id,
      name: model.name,
      rawLabel: model.rawLabel ?? model.name,
      enabled: effectiveAllow === undefined ? true : effectiveAllow.has(model.id),
      contextWindow: model.contextWindow,
      maxTokens: model.maxTokens,
      supportsImage: model.supportsImage,
      supportsToolImage: model.supportsToolImage,
      ...(model.supportsVideo === true ? { supportsVideo: true } : {}),
      reasoning: model.reasoning,
      reasoningMode: model.reasoningSpec?.mode ?? 'never',
      reasoningEfforts: model.reasoningSpec ? [...model.reasoningSpec.efforts] : [],
      ...(model.reasoningSpec?.defaultEffort !== undefined ? { defaultEffort: model.reasoningSpec.defaultEffort } : {}),
      ...(model.pointsPer1kIn !== undefined ? { pointsPer1kIn: model.pointsPer1kIn } : {}),
      ...(model.pointsPer1kOut !== undefined ? { pointsPer1kOut: model.pointsPer1kOut } : {}),
      ...(model.realBackend !== undefined ? { realBackend: model.realBackend } : {}),
    }))

    let credentialSource: DumateStatus['credentialSource'] = 'none'
    let signedIn = false
    let accountName = ''
    let state: DumateStatus['state'] = 'signed-out'

    if (creds.ok) {
      signedIn = true
      credentialSource = creds.source === 'manual' && creds.fromEnv ? 'env' : creds.source
      accountName = this.verifiedAccountName || creds.accountName
      if (this.expired) {
        state = 'expired'
      } else if (this.lastError !== undefined) {
        state = 'error'
      } else {
        state = 'ready'
      }
    } else {
      state = 'signed-out'
    }

    const checkin: DumateCheckinSnapshot = {
      autoCheckin: this.effectiveAutoCheckin(),
      ...(this.bonusInfo?.hasIssued !== undefined ? { hasIssued: this.bonusInfo.hasIssued } : {}),
      ...(this.bonusInfo?.totalTimes !== undefined ? { totalTimes: this.bonusInfo.totalTimes } : {}),
      ...(this.lastCheckin !== undefined ? { lastResult: { ...this.lastCheckin } } : {}),
    }

    const growth: DumateGrowthSnapshot = {
      autoGrowthPlan: this.effectiveAutoGrowthPlan(),
      ...(this.lastGrowthAuto !== undefined ? { lastResult: { ...this.lastGrowthAuto } } : {}),
    }

    return {
      state,
      provider: this.config.provider,
      displayName: this.config.displayName,
      signedIn,
      accountName,
      credentialSource,
      hasSavedSession: saved !== undefined,
      hasManualCookie,
      hasEnvCookie,
      tokenValid,
      ...(expiresAt !== undefined ? { tokenExpiresAt: new Date(expiresAt).toISOString() } : {}),
      ...(this.points !== undefined ? { points: { ...this.points } } : {}),
      checkin,
      growth,
      login: { ...this.loginState },
      gatewayUrl: resolveGatewayUrl(credsOpts.gatewayUrl),
      configuredGatewayUrl: credsOpts.gatewayUrl,
      defaultGatewayUrl: DEFAULT_GATEWAY_URL,
      userDataDir: credsOpts.userDataDir,
      resolvedUserDataDir: desktop.dir,
      desktopAuthPresent: desktop.hasAuthFile,
      sessionFilePath: this.savedSessionPath(),
      catalogSource: catalog.source,
      ...(catalog.syncedAt !== undefined ? { catalogSyncedAt: catalog.syncedAt } : {}),
      showRateInModelName: showRate,
      enabledModelIds: enabledIds,
      availableModels,
      ...(this.checkedAt !== undefined ? { checkedAt: this.checkedAt } : {}),
      ...(this.lastError !== undefined ? { error: this.lastError } : {}),
    }
  }

  /**
   * Actively probe credentials, verify gateway token exchange, and fetch
   * account nickname, points overview, and daily check-in status.
   */
  async warmup(): Promise<DumateStatus> {
    const credsOpts = this.credentialOptions()
    const creds = this.loadCredentials()
    this.checkedAt = new Date().toISOString()
    if (!creds.ok) {
      this.verifiedAccountName = undefined
      this.tokenExpiresAt = undefined
      this.points = undefined
      this.bonusInfo = undefined
      this.lastGrowthAuto = undefined
      this.expired = false
      this.lastError = undefined
      return this.status()
    }

    const getToken = this.options.fetchGatewayToken ?? fetchGatewayToken
    const getModels = this.options.fetchGatewayModels ?? (this.options.fetchGatewayToken !== undefined ? undefined : fetchGatewayModels)
    const getLabel = this.options.fetchAccountLabel ?? fetchAccountLabel
    const getPoints = this.options.fetchPointsOverview ?? fetchPointsOverview
    const getBonus = this.options.fetchDailyBonusInfo ?? fetchDailyBonusInfo
    const queryOpts = {
      userDataDir: credsOpts.userDataDir,
      manualCookie: credsOpts.manualCookie || (this.options.sessionPath !== undefined ? buildCookieHeader(creds.cookies, 'console.bce.baidu.com') || buildCookieHeader(creds.cookies) : ''),
      gatewayUrl: credsOpts.gatewayUrl,
    }

    try {
      const token: GatewayToken = await getToken({ ...queryOpts, force: true })
      this.tokenExpiresAt = token.expiresAt
      this.expired = false
      this.lastError = undefined
      const [label, points, bonus, liveModels] = await Promise.all([
        getLabel(queryOpts).catch(() => creds.accountName),
        getPoints(queryOpts).catch(() => undefined),
        getBonus(queryOpts).catch(() => undefined),
        getModels !== undefined ? getModels(queryOpts).catch(() => undefined) : Promise.resolve(undefined),
      ])
      this.verifiedAccountName = label || creds.accountName
      this.points = points
      if (bonus !== undefined) this.bonusInfo = bonus
      if (Array.isArray(liveModels) && liveModels.length > 0) {
        this.liveGatewayModels = liveModels
        this.catalogSyncedAt = new Date().toISOString()
        const cacheFile = this.resolvedCatalogCachePath()
        if (cacheFile !== undefined) {
          try { writeCatalogCache(liveModels, cacheFile) } catch { /* read-only disk should not break warmup */ }
        }
        const sig = this.models().map(m => `${m.id}:${m.supportsImage}:${m.reasoningSpec?.mode ?? 'never'}`).join('|')
        if (sig !== this.lastCatalogSignature) {
          this.lastCatalogSignature = sig
          this.options.onModelsChanged?.()
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.tokenExpiresAt = undefined
      this.expired = isExpiredError(error)
      this.lastError = message
    }
    return this.status()
  }

  /** Apply live configuration overrides and notify model listeners when needed. */
  configure(patch: DumateLiveOverrides): DumateStatus {
    let modelsChanged = false
    let authChanged = false

    if (patch.userDataDir !== undefined) {
      const next = patch.userDataDir.trim()
      if (next !== this.effectiveUserDataDir()) {
        this.overrides.userDataDir = next
        authChanged = true
        modelsChanged = true
      }
    }
    if (patch.manualCookie !== undefined) {
      const next = patch.manualCookie.trim()
      if (next !== this.effectiveManualCookie()) {
        this.overrides.manualCookie = next
        authChanged = true
      }
    }
    if (patch.gatewayUrl !== undefined) {
      this.overrides.gatewayUrl = patch.gatewayUrl.trim()
    }
    if (patch.autoCheckin !== undefined) {
      this.overrides.autoCheckin = patch.autoCheckin
    }
    if (patch.autoGrowthPlan !== undefined) {
      this.overrides.autoGrowthPlan = patch.autoGrowthPlan
    }
    if (patch.showRateInModelName !== undefined) {
      if (patch.showRateInModelName !== this.effectiveShowRate()) {
        this.overrides.showRateInModelName = patch.showRateInModelName
        modelsChanged = true
      }
    }
    if (patch.enabledModelIds !== undefined) {
      const normalized: string[] = []
      for (const item of patch.enabledModelIds) {
        const id = item.trim()
        if (id.length > 0 && !normalized.includes(id)) normalized.push(id)
      }
      this.overrides.enabledModelIds = normalized
      modelsChanged = true
    }

    if (authChanged) {
      invalidateGatewayToken()
      this.tokenExpiresAt = undefined
      this.verifiedAccountName = undefined
      this.points = undefined
      this.bonusInfo = undefined
      this.lastGrowthAuto = undefined
      this.expired = false
      this.lastError = undefined
    }
    if (modelsChanged) {
      this.options.onModelsChanged?.()
    }
    return this.status()
  }

  /** Record a check-in outcome (used by both startup auto-check-in and manual check-in). */
  recordCheckinResult(result: CheckinResult): void {
    this.lastCheckin = {
      ok: result.ok,
      message: result.message,
      at: new Date().toISOString(),
    }
    if (result.hasIssued !== undefined) {
      this.bonusInfo = {
        hasIssued: result.hasIssued,
        ...(result.totalTimes !== undefined ? { totalTimes: result.totalTimes } : (this.bonusInfo?.totalTimes !== undefined ? { totalTimes: this.bonusInfo.totalTimes } : {})),
      }
    }
  }

  /** Run daily check-in right now and refresh points/status. */
  async checkin(): Promise<DumateCheckinRun> {
    const credsOpts = this.credentialOptions()
    const creds = this.loadCredentials()
    const queryOpts = {
      userDataDir: credsOpts.userDataDir,
      manualCookie: credsOpts.manualCookie || (creds.ok && this.options.sessionPath !== undefined ? buildCookieHeader(creds.cookies, 'console.bce.baidu.com') || buildCookieHeader(creds.cookies) : ''),
    }
    const runner = this.options.claimDailyBonus ?? claimDailyBonus
    const result = await runner(queryOpts)
    this.recordCheckinResult(result)
    if (result.ok) {
      const getPoints = this.options.fetchPointsOverview ?? fetchPointsOverview
      const nextPoints = await getPoints(queryOpts).catch(() => undefined)
      if (nextPoints !== undefined) this.points = nextPoints
    }
    return {
      ok: result.ok,
      message: result.message,
      status: this.status(),
    }
  }

  private growthQueryOptions() {
    const credsOpts = this.credentialOptions()
    const creds = this.loadCredentials()
    return {
      userDataDir: credsOpts.userDataDir,
      manualCookie: credsOpts.manualCookie || (creds.ok && this.options.sessionPath !== undefined ? buildCookieHeader(creds.cookies, 'console.bce.baidu.com') || buildCookieHeader(creds.cookies) : ''),
      gatewayUrl: credsOpts.gatewayUrl,
    }
  }

  /** Fetch live Growth Plan ("搭子充能计划") tasks and remaining draw count. */
  async growthPlan(): Promise<GrowthPlanSnapshot> {
    const fn = this.options.fetchGrowthPlan ?? fetchGrowthPlan
    return await fn(this.growthQueryOptions())
  }

  /** Run one or all automatable Growth Plan tasks and refresh account points. */
  async runGrowthTasks(taskId?: number | string): Promise<GrowthTaskRunSummary & { status: DumateStatus }> {
    const queryOpts = this.growthQueryOptions()
    const fn = this.options.runAutomatableGrowthTasks ?? runAutomatableGrowthTasks
    const summary = await fn(queryOpts, taskId)
    const getPoints = this.options.fetchPointsOverview ?? fetchPointsOverview
    const nextPoints = await getPoints(queryOpts).catch(() => undefined)
    if (nextPoints !== undefined) this.points = nextPoints
    return {
      ...summary,
      status: this.status(),
    }
  }

  /** Execute one user-triggered Growth Plan lottery draw and refresh account points. */
  async drawGrowthPrize(): Promise<GrowthDrawRunResult & { status: DumateStatus }> {
    const queryOpts = this.growthQueryOptions()
    const fn = this.options.drawGrowthLottery ?? drawGrowthLottery
    const result = await fn(queryOpts)
    const getPoints = this.options.fetchPointsOverview ?? fetchPointsOverview
    const nextPoints = await getPoints(queryOpts).catch(() => undefined)
    if (nextPoints !== undefined) this.points = nextPoints
    return {
      ...result,
      status: this.status(),
    }
  }

  /**
   * Run a full-auto Growth Plan cycle (complete all web-automatable task waves
   * and claim all remaining draws), deduplicating concurrent invocations.
   */
  async runGrowthAuto(): Promise<GrowthAutoRunResult & { status: DumateStatus }> {
    if (this.growthAutoTask !== undefined) return await this.growthAutoTask
    const task = (async () => {
      const queryOpts = this.growthQueryOptions()
      const fn = this.options.runGrowthAutoCycle ?? runGrowthAutoCycle
      const result = await fn(queryOpts)
      this.lastGrowthAuto = {
        ok: result.ok,
        message: result.message,
        at: result.at || new Date().toISOString(),
      }
      const getPoints = this.options.fetchPointsOverview ?? fetchPointsOverview
      const nextPoints = await getPoints(queryOpts).catch(() => undefined)
      if (nextPoints !== undefined) this.points = nextPoints
      return {
        ...result,
        status: this.status(),
      }
    })().finally(() => {
      if (this.growthAutoTask === task) this.growthAutoTask = undefined
    })
    this.growthAutoTask = task
    return await task
  }

  /** Start temporary Chrome login in the background and track progress for polling. */
  beginBrowserLogin(): DumateLoginState {
    if (this.loginState.state === 'pending' && this.loginTask !== undefined) {
      return { ...this.loginState }
    }
    const startedAt = new Date().toISOString()
    this.loginState = {
      state: 'pending',
      message: '正在启动 Chrome 打开百度智能云登录页…',
      startedAt,
    }
    const runner = this.options.loginWithBrowser ?? loginWithBrowser
    let task: Promise<void>
    task = runner({
      ...(this.options.sessionPath !== undefined ? { sessionPath: this.options.sessionPath } : {}),
      onProgress: (message: string) => {
        if (this.loginTask !== task) return
        if (this.loginState.state === 'pending') {
          this.loginState = { ...this.loginState, message }
        }
      },
    }).then(async (res: BrowserLoginResult) => {
      if (this.loginTask !== task) return
      const hadManual = this.effectiveManualCookie().length > 0
      this.overrides.manualCookie = ''
      if (hadManual) {
        await this.options.clearPersistedManualCookie?.().catch(() => undefined)
      }
      this.verifiedAccountName = res.accountName
      this.expired = false
      this.lastError = undefined
      invalidateGatewayToken()
      this.options.onModelsChanged?.()
      await this.warmup().catch(() => undefined)
      if (this.loginTask !== task) return
      this.loginState = {
        state: 'ok',
        message: res.message,
        accountName: res.accountName,
        startedAt,
        finishedAt: new Date().toISOString(),
      }
    }, (error: unknown) => {
      if (this.loginTask !== task) return
      const message = error instanceof Error ? error.message : String(error)
      const cancelled = /取消|abort/i.test(message)
      this.loginState = {
        state: cancelled ? 'cancelled' : 'error',
        message,
        startedAt,
        finishedAt: new Date().toISOString(),
      }
    }).finally(() => {
      if (this.loginTask === task) this.loginTask = undefined
    })
    this.loginTask = task
    return { ...this.loginState }
  }

  /** Read current background browser-login state. */
  loginStatus(): DumateLoginState {
    return { ...this.loginState }
  }

  /** Abort an in-flight browser login window. */
  cancelBrowserLogin(): DumateStatus {
    const abortFn = this.options.abortBrowserLogin ?? abortBrowserLogin
    this.loginTask = undefined
    abortFn()
    if (this.loginState.state === 'pending') {
      this.loginState = {
        ...this.loginState,
        state: 'cancelled',
        message: '已取消百度账号登录',
        finishedAt: new Date().toISOString(),
      }
    }
    return this.status()
  }

  /**
   * Verify a manually pasted Baidu Cookie header against the gateway, save it
   * to the 0600 session file, and refresh live status.
   */
  async importCookie(rawCookie: string): Promise<DumateStatus> {
    const trimmed = rawCookie.trim()
    const cookies = parseCookieString(trimmed)
    if (cookies.length < 2 || !cookies.some(cookie => /session|bduss/i.test(cookie.name))) {
      throw new Error('Cookie 格式无效：至少需要两个键值，并包含登录会话（例如 bce-sessionid）')
    }
    const header = buildCookieHeader(cookies, 'console.bce.baidu.com') || buildCookieHeader(cookies)
    const getToken = this.options.fetchGatewayToken ?? fetchGatewayToken
    const getLabel = this.options.fetchAccountLabel ?? fetchAccountLabel
    const token = await getToken({ manualCookie: header, force: true })
    const accountName = await getLabel({ manualCookie: header }).catch(() => '手动 Cookie')
    const hadManual = this.effectiveManualCookie().length > 0
    writeSavedSession(header, accountName, this.savedSessionPath())
    this.overrides.manualCookie = ''
    if (hadManual) {
      await this.options.clearPersistedManualCookie?.().catch(() => undefined)
    }
    this.verifiedAccountName = accountName
    this.tokenExpiresAt = token.expiresAt
    this.expired = false
    this.lastError = undefined
    this.loginState = {
      state: 'ok',
      message: `已保存账号「${accountName}」的登录态`,
      accountName,
      finishedAt: new Date().toISOString(),
    }
    invalidateGatewayToken()
    this.options.onModelsChanged?.()
    return await this.warmup()
  }

  /** Clear the saved session file and cached tokens/points. */
  logout(): DumateStatus {
    clearSavedSession(this.savedSessionPath())
    this.overrides.manualCookie = ''
    this.verifiedAccountName = undefined
    this.tokenExpiresAt = undefined
    this.points = undefined
    this.bonusInfo = undefined
    this.lastCheckin = undefined
    this.lastGrowthAuto = undefined
    this.expired = false
    this.lastError = undefined
    this.loginState = { state: 'idle', message: '' }
    invalidateGatewayToken()
    this.options.onModelsChanged?.()
    return this.status()
  }

  /** Notify runtime after the `dumate_login` tool finishes successfully. */
  async onToolLoginComplete(accountName: string): Promise<void> {
    const hadManual = this.effectiveManualCookie().length > 0
    this.overrides.manualCookie = ''
    if (hadManual) {
      await this.options.clearPersistedManualCookie?.().catch(() => undefined)
    }
    this.verifiedAccountName = accountName
    this.expired = false
    this.lastError = undefined
    this.loginState = {
      state: 'ok',
      message: `已登录百度账号「${accountName}」`,
      accountName,
      finishedAt: new Date().toISOString(),
    }
    invalidateGatewayToken()
    this.options.onModelsChanged?.()
    void this.warmup().catch(() => undefined)
  }

  /** Clean up in-flight browser login when the plugin unloads. */
  dispose(): void {
    if (this.loginState.state === 'pending') {
      const abortFn = this.options.abortBrowserLogin ?? abortBrowserLogin
      abortFn()
    }
  }

  /**
   * Stream one DSH turn through the signed-in DuMate account.
   * @param options - the assembled model request.
   * @returns DSH stream chunks.
   */
  private wireCooldownRemainingMs(wireId: string): number {
    const key = wireId.toLowerCase()
    const until = this.wireCooldowns.get(key)
    if (until === undefined) return 0
    const rem = until - Date.now()
    if (rem <= 0) {
      this.wireCooldowns.delete(key)
      return 0
    }
    return rem
  }

  private recordWireCooldown(wireId: string, error: unknown): void {
    const retryMs = (error as { providerRetryAfterMs?: unknown } | null)?.providerRetryAfterMs
    const status = (error as { status?: unknown } | null)?.status
    if (status === 429 && typeof retryMs === 'number' && Number.isFinite(retryMs) && retryMs >= 60_000) {
      this.wireCooldowns.set(wireId.toLowerCase(), Date.now() + Math.round(retryMs))
    }
  }

  async *stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    const model = this.find(options.model)
    const creds = this.credentialOptions()
    const primaryWire = resolveWireModelId(options.model)
    const backupWire = fallbackWireModelId(primaryWire)

    let activeWire = primaryWire
    let usedBackup = false
    if (backupWire !== undefined && this.wireCooldownRemainingMs(primaryWire) > 0 && this.wireCooldownRemainingMs(backupWire) === 0) {
      activeWire = backupWire
      usedBackup = true
    }

    const sendForWire = async (wireModelId: string): Promise<Response> => {
      const body = await projectChatRequest({
        model: wireModelId,
        modelCap: model.maxTokens,
        messages: options.messages,
        ...(options.system === undefined ? {} : { system: options.system }),
        ...(options.tools === undefined ? {} : { tools: options.tools }),
        ...(options.reasoningEffort === undefined ? {} : { reasoningEffort: options.reasoningEffort }),
        ...(model.reasoningSpec === undefined ? {} : { reasoningSpec: model.reasoningSpec }),
        supportsImage: model.supportsImage,
        supportsToolImage: wireSupportsToolImage(wireModelId, model.supportsToolImage),
        ...(options.maxTokens === undefined ? {} : { maxTokens: options.maxTokens }),
        ...(options.temperature === undefined ? {} : { temperature: options.temperature }),
        ...(options.stop === undefined ? {} : { stop: options.stop }),
        resolveImage: block => this.readImage(block),
      })
      return await this.post(creds, body, options.signal, true)
    }

    let response: Response
    try {
      response = await sendForWire(activeWire)
    } catch (error) {
      this.recordWireCooldown(activeWire, error)
      const status = (error as { status?: unknown } | null)?.status
      const retryMs = (error as { providerRetryAfterMs?: unknown } | null)?.providerRetryAfterMs
      if (
        !usedBackup
        && backupWire !== undefined
        && status === 429
        && typeof retryMs === 'number'
        && retryMs >= 60_000
        && options.signal?.aborted !== true
      ) {
        activeWire = backupWire
        usedBackup = true
        try {
          response = await sendForWire(activeWire)
        } catch (backupError) {
          this.recordWireCooldown(activeWire, backupError)
          throw backupError
        }
      } else {
        throw error
      }
    }
    yield* this.readResponse(response, options.signal)
  }

  private async post(
    creds: CredentialOptions & { sessionPath?: string },
    body: Record<string, unknown>,
    signal: AbortSignal | undefined,
    allowRefresh: boolean,
  ): Promise<Response> {
    const getToken = this.options.fetchGatewayToken ?? fetchGatewayToken
    let gateway: GatewayToken
    try {
      gateway = await getToken(creds)
      this.tokenExpiresAt = gateway.expiresAt
      this.expired = false
    } catch (error) {
      const message = error instanceof Error ? error.message : '百度搭子登录态不可用'
      const status = typeof (error as { status?: unknown }).status === 'number'
        ? (error as { status: number }).status
        : 401
      if (status === 401) {
        this.expired = true
        this.lastError = message
      }
      throw new LlmError(message, 'AUTH', status >= 100 && status <= 599 ? { status } : {})
    }
    const attribution = attributionHeaders()
    const response = await fetch(resolveGatewayUrl(creds.gatewayUrl), {
      method: 'POST',
      headers: {
        authorization: `Bearer ${gateway.token}`,
        'content-type': 'application/json',
        accept: 'text/event-stream',
        'x-dumate-client-type': 'web',
        'x-dumate-account-id': 'global',
        'user-agent': DUMATE_UA,
        'x-dsh-user-agent': attribution['user-agent'] ?? 'deepseek-harness',
      },
      body: JSON.stringify(body),
      ...(signal === undefined ? {} : { signal }),
      redirect: 'error',
    })
    if (response.status === 401 && allowRefresh) {
      await response.body?.cancel().catch(() => undefined)
      invalidateGatewayToken()
      try {
        await getToken({ ...creds, force: true })
      } catch (error) {
        const message = error instanceof Error ? error.message : '百度搭子 token 刷新失败'
        this.expired = true
        this.lastError = message
        throw new LlmError(message, 'AUTH', { status: 401 })
      }
      return this.post(creds, body, signal, false)
    }
    if (!response.ok) throw await errorFromResponse(response)
    return response
  }

  private async *readResponse(response: Response, signal: AbortSignal | undefined): AsyncIterable<StreamChunk> {
    const state = { sawContent: false, finished: false }
    const type = response.headers.get('content-type') ?? ''
    if (!type.includes('text/event-stream')) {
      const text = await response.text()
      const trimmed = text.trim()
      const piece = trimmed.startsWith('{') || trimmed.startsWith('[') ? `data: ${trimmed}\n\n` : text
      yield* this.yieldParsed(new OpenAiSseParser(), piece, true, signal, state)
      return
    }
    const reader = response.body?.getReader()
    if (reader === undefined) throw LlmError.fromFailure({ message: '百度搭子没有返回响应体', code: 'PROVIDER_ERROR' })
    const parser = new OpenAiSseParser()
    const decoder = new TextDecoder()
    try {
      while (true) {
        if (signal?.aborted) throw new LlmError('百度搭子请求已取消', 'ABORTED')
        const step = await reader.read()
        const piece = decoder.decode(step.value ?? new Uint8Array(), { stream: !step.done })
        yield* this.yieldParsed(parser, piece, step.done, signal, state)
        if (state.finished) {
          if (!step.done) await reader.cancel().catch(() => undefined)
          break
        }
        if (step.done) break
      }
    } finally {
      reader.releaseLock()
    }
  }

  private async *yieldParsed(
    parser: OpenAiSseParser,
    piece: string,
    done: boolean,
    signal: AbortSignal | undefined,
    state: { sawContent: boolean; finished: boolean },
  ): AsyncIterable<StreamChunk> {
    const raw = parser.push(piece)
    if (done) raw.push(...parser.end())
    if (raw.some(item => item.type === 'block-start')) state.sawContent = true
    for (const item of raw) {
      if (signal?.aborted) throw new LlmError('百度搭子请求已取消', 'ABORTED')
      if (item.type === 'finish') state.finished = true
      if (item.type === 'finish' && item.reason === 'stop' && !state.sawContent) {
        throw new LlmError('百度搭子返回了空回复', EMPTY_RESPONSE_CODE)
      }
      if (item.type === 'finish' && item.reason === 'error' && !state.sawContent) {
        throw LlmError.fromFailure({ message: item.message ?? '百度搭子请求失败', code: failureCode(0, item.message ?? '') })
      }
      yield toChunk(item)
    }
  }
}

/**
 * Build the image reader used by one plugin instance.
 * @param store - attachment service, when the host provides one.
 * @returns a resolver that falls back to a text placeholder on failure.
 */
export function imageReader(
  store: ImageStore | undefined,
): (block: { attachment?: { width?: number; height?: number } }) => Promise<ProjectImage | undefined> {
  return async block => {
    if (store === undefined || block.attachment === undefined) return undefined
    try {
      const image = await store.readImageRequest(block.attachment, {
        width: block.attachment.width ?? 1024,
        height: block.attachment.height ?? 1024,
        maxImageBytes: REQUEST_IMAGE_MAX_BYTES,
        imageTargetBytes: REQUEST_IMAGE_MAX_BYTES,
        maxBytes: REQUEST_IMAGE_MAX_BYTES,
      })
      return { data: Buffer.from(image.data).toString('base64'), mimeType: image.mediaType }
    } catch {
      return undefined
    }
  }
}
