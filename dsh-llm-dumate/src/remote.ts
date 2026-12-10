/**
 * Typert Remote service `dumateProvider`: live status, token & points probe,
 * browser login lifecycle, manual cookie verification, daily check-in, and
 * persisted configuration updates.
 * @module dsh-llm-dumate/remote
 */

import type { Context } from '@deepseek-ai/cordis'
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type { InvocationDescriptor, TypertCodec } from '@deepseek-ai/dsh-typert-protocol'
import type {
  GrowthAutoRunResult,
  GrowthDrawRunResult,
  GrowthPlanSnapshot,
  GrowthTaskRunSummary,
} from './growth-plan.ts'
import type {
  DumateCheckinRun,
  DumateLiveOverrides,
  DumateLoginState,
  DumateRuntime,
  DumateStatus,
} from './runtime.ts'

export const PACKAGE_NAME = 'dsh-llm-dumate'
export const SERVICE_NAME = 'dumateProvider'

declare module '@deepseek-ai/cordis' {
  interface Context {
    dumateProvider: DumateRemote
  }
}

interface ImportCookieRequest {
  cookie: string
}

interface RunGrowthTasksRequest {
  taskId?: number | string
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`Invalid ${label}`)
  }
  return value as Record<string, unknown>
}

function parseEnabledModelIds(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 500) {
    throw new TypeError('Invalid dumate enabledModelIds')
  }
  const out: string[] = []
  for (const item of value) {
    if (typeof item !== 'string' || item.trim() === '' || item.length > 200) {
      throw new TypeError('Invalid dumate enabledModelIds entry')
    }
    const id = item.trim()
    if (!out.includes(id)) out.push(id)
  }
  return out
}

function parseConfigureRequest(value: unknown): DumateLiveOverrides {
  const rec = asRecord(value, 'dumate configure request')
  const out: DumateLiveOverrides = {}
  if (rec.autoCheckin !== undefined) {
    if (typeof rec.autoCheckin !== 'boolean') throw new TypeError('Invalid dumate autoCheckin')
    out.autoCheckin = rec.autoCheckin
  }
  if (rec.autoGrowthPlan !== undefined) {
    if (typeof rec.autoGrowthPlan !== 'boolean') throw new TypeError('Invalid dumate autoGrowthPlan')
    out.autoGrowthPlan = rec.autoGrowthPlan
  }
  if (rec.showRateInModelName !== undefined) {
    if (typeof rec.showRateInModelName !== 'boolean') throw new TypeError('Invalid dumate showRateInModelName')
    out.showRateInModelName = rec.showRateInModelName
  }
  if (rec.enabledModelIds !== undefined) {
    out.enabledModelIds = parseEnabledModelIds(rec.enabledModelIds)
  }
  if (rec.gatewayUrl !== undefined) {
    if (typeof rec.gatewayUrl !== 'string' || rec.gatewayUrl.length > 2048) {
      throw new TypeError('Invalid dumate gatewayUrl')
    }
    const trimmed = rec.gatewayUrl.trim()
    if (trimmed.length > 0) {
      let parsed: URL
      try {
        parsed = new URL(trimmed)
      } catch {
        throw new TypeError('网关地址格式无效，请输入完整的 http:// 或 https:// 地址')
      }
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        throw new TypeError('网关地址必须使用 http:// 或 https:// 协议')
      }
    }
    out.gatewayUrl = trimmed
  }
  if (rec.userDataDir !== undefined) {
    if (typeof rec.userDataDir !== 'string' || rec.userDataDir.length > 1024) {
      throw new TypeError('Invalid dumate userDataDir')
    }
    out.userDataDir = rec.userDataDir.trim()
  }
  return out
}

function parseImportCookieRequest(value: unknown): ImportCookieRequest {
  const rec = asRecord(value, 'dumate importCookie request')
  if (typeof rec.cookie !== 'string' || rec.cookie.trim() === '' || rec.cookie.length > 65_536) {
    throw new TypeError('Cookie 不能为空')
  }
  return { cookie: rec.cookie.trim() }
}

function parseRunGrowthTasksRequest(value: unknown): RunGrowthTasksRequest {
  if (value === undefined || value === null) return {}
  const rec = asRecord(value, 'dumate runGrowthTasks request')
  if (rec.taskId === undefined || rec.taskId === null || rec.taskId === '') return {}
  if (typeof rec.taskId === 'number' && Number.isSafeInteger(rec.taskId) && rec.taskId >= 0) {
    return { taskId: rec.taskId }
  }
  if (typeof rec.taskId === 'string' && rec.taskId.trim().length > 0 && rec.taskId.length <= 128) {
    return { taskId: rec.taskId.trim() }
  }
  throw new TypeError('Invalid dumate runGrowthTasks.taskId')
}

function codec<T>(symbol: string, parse: (value: unknown) => T): TypertCodec<T> {
  return { mode: 'strict', typeSymbol: symbol, create: () => ({ parse }) }
}

const parseAnyObject = (label: string) => (value: unknown): Record<string, unknown> => asRecord(value, label)

const statusCodec = codec(`${PACKAGE_NAME}#Status`, parseAnyObject('dumate status'))
const loginStateCodec = codec(`${PACKAGE_NAME}#LoginState`, parseAnyObject('dumate loginState'))
const checkinRunCodec = codec(`${PACKAGE_NAME}#CheckinRun`, parseAnyObject('dumate checkinRun'))
const growthPlanCodec = codec(`${PACKAGE_NAME}#GrowthPlan`, parseAnyObject('dumate growthPlan'))
const growthTaskRunCodec = codec(`${PACKAGE_NAME}#GrowthTaskRun`, parseAnyObject('dumate growthTaskRun'))
const growthDrawCodec = codec(`${PACKAGE_NAME}#GrowthDraw`, parseAnyObject('dumate growthDraw'))
const growthAutoCodec = codec(`${PACKAGE_NAME}#GrowthAuto`, parseAnyObject('dumate growthAuto'))

/** Invocation descriptors registered with the Host Gateway. */
export const INVOCATIONS: readonly InvocationDescriptor[] = [
  { id: `${PACKAGE_NAME}#${SERVICE_NAME}/status`, service: SERVICE_NAME, namespace: SERVICE_NAME, method: 'status', invocation: { kind: 'direct' }, parameters: [], result: statusCodec },
  { id: `${PACKAGE_NAME}#${SERVICE_NAME}/warmup`, service: SERVICE_NAME, namespace: SERVICE_NAME, method: 'warmup', invocation: { kind: 'direct' }, parameters: [], result: statusCodec },
  { id: `${PACKAGE_NAME}#${SERVICE_NAME}/configure`, service: SERVICE_NAME, namespace: SERVICE_NAME, method: 'configure', invocation: { kind: 'direct' }, parameters: [{ name: 'request', wire: 'request', source: 'json', codec: codec(`${PACKAGE_NAME}#ConfigureRequest`, parseConfigureRequest) }], result: statusCodec },
  { id: `${PACKAGE_NAME}#${SERVICE_NAME}/beginLogin`, service: SERVICE_NAME, namespace: SERVICE_NAME, method: 'beginLogin', invocation: { kind: 'direct' }, parameters: [], result: loginStateCodec },
  { id: `${PACKAGE_NAME}#${SERVICE_NAME}/loginStatus`, service: SERVICE_NAME, namespace: SERVICE_NAME, method: 'loginStatus', invocation: { kind: 'direct' }, parameters: [], result: loginStateCodec },
  { id: `${PACKAGE_NAME}#${SERVICE_NAME}/cancelLogin`, service: SERVICE_NAME, namespace: SERVICE_NAME, method: 'cancelLogin', invocation: { kind: 'direct' }, parameters: [], result: statusCodec },
  { id: `${PACKAGE_NAME}#${SERVICE_NAME}/importCookie`, service: SERVICE_NAME, namespace: SERVICE_NAME, method: 'importCookie', invocation: { kind: 'direct' }, parameters: [{ name: 'request', wire: 'request', source: 'json', codec: codec(`${PACKAGE_NAME}#ImportCookieRequest`, parseImportCookieRequest) }], result: statusCodec },
  { id: `${PACKAGE_NAME}#${SERVICE_NAME}/logout`, service: SERVICE_NAME, namespace: SERVICE_NAME, method: 'logout', invocation: { kind: 'direct' }, parameters: [], result: statusCodec },
  { id: `${PACKAGE_NAME}#${SERVICE_NAME}/checkin`, service: SERVICE_NAME, namespace: SERVICE_NAME, method: 'checkin', invocation: { kind: 'direct' }, parameters: [], result: checkinRunCodec },
  { id: `${PACKAGE_NAME}#${SERVICE_NAME}/growthPlan`, service: SERVICE_NAME, namespace: SERVICE_NAME, method: 'growthPlan', invocation: { kind: 'direct' }, parameters: [], result: growthPlanCodec },
  { id: `${PACKAGE_NAME}#${SERVICE_NAME}/runGrowthTasks`, service: SERVICE_NAME, namespace: SERVICE_NAME, method: 'runGrowthTasks', invocation: { kind: 'direct' }, parameters: [{ name: 'request', wire: 'request', source: 'json', acceptsUndefined: true, codec: codec(`${PACKAGE_NAME}#RunGrowthTasksRequest`, parseRunGrowthTasksRequest) }], result: growthTaskRunCodec },
  { id: `${PACKAGE_NAME}#${SERVICE_NAME}/drawGrowthPrize`, service: SERVICE_NAME, namespace: SERVICE_NAME, method: 'drawGrowthPrize', invocation: { kind: 'direct' }, parameters: [], result: growthDrawCodec },
  { id: `${PACKAGE_NAME}#${SERVICE_NAME}/runGrowthAuto`, service: SERVICE_NAME, namespace: SERVICE_NAME, method: 'runGrowthAuto', invocation: { kind: 'direct' }, parameters: [], result: growthAutoCodec },
]

interface ConfigEditorLike {
  edit?(
    entry: unknown,
    change: (current: Record<string, unknown>, inherited: Record<string, unknown>) => Record<string, unknown>,
  ): Promise<void>
}

interface SettingsWriter {
  writable?: boolean
  update?(ns: string, patch: Record<string, unknown>): Promise<void>
}

export interface DumateRemoteConfig {
  runtime: DumateRuntime
  settingsNs: string
  entry?: unknown
}

/** Remote RPC surface for `dsh-llm-dumate`. */
export class DumateRemote extends TypertRemoteService {
  constructor(
    ctx: Context,
    private readonly options: DumateRemoteConfig,
  ) {
    super(ctx, SERVICE_NAME)
  }

  status(): DumateStatus {
    return this.options.runtime.status()
  }

  async warmup(): Promise<DumateStatus> {
    return await this.options.runtime.warmup()
  }

  async configure(request: DumateLiveOverrides): Promise<DumateStatus> {
    const patch = parseConfigureRequest(request)
    if (Object.keys(patch).length > 0) {
      await this.persistSettings({ ...patch })
    }
    const next = this.options.runtime.configure(patch)
    if (patch.userDataDir !== undefined && next.signedIn) {
      return await this.options.runtime.warmup()
    }
    return next
  }

  beginLogin(): DumateLoginState {
    return this.options.runtime.beginBrowserLogin()
  }

  loginStatus(): DumateLoginState {
    return this.options.runtime.loginStatus()
  }

  cancelLogin(): DumateStatus {
    return this.options.runtime.cancelBrowserLogin()
  }

  async importCookie(request: ImportCookieRequest): Promise<DumateStatus> {
    const { cookie } = parseImportCookieRequest(request)
    const hadManual = this.options.runtime.status().hasManualCookie
    const next = await this.options.runtime.importCookie(cookie)
    if (hadManual) {
      try {
        await this.persistSettings({ manualCookie: '' })
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error)
        return { ...next, error: `新会话已保存，但未能自动清除配置文件中的旧手动 Cookie（${msg}），请手动清理` }
      }
    }
    return next
  }

  async logout(): Promise<DumateStatus> {
    const hadManual = this.options.runtime.status().hasManualCookie
    let persistWarning: string | undefined
    if (hadManual) {
      try {
        await this.persistSettings({ manualCookie: '' })
      } catch (error) {
        persistWarning = error instanceof Error ? error.message : String(error)
      }
    }
    const next = this.options.runtime.logout()
    const resolved = next.signedIn ? await this.options.runtime.warmup() : next
    if (persistWarning !== undefined) {
      return { ...resolved, error: `本地会话已清除，但配置文件中的手动 Cookie 未能自动清空（${persistWarning}）` }
    }
    return resolved
  }

  async checkin(): Promise<DumateCheckinRun> {
    return await this.options.runtime.checkin()
  }

  async growthPlan(): Promise<GrowthPlanSnapshot> {
    return await this.options.runtime.growthPlan()
  }

  async runGrowthTasks(request?: RunGrowthTasksRequest): Promise<GrowthTaskRunSummary & { status: DumateStatus }> {
    const parsed = parseRunGrowthTasksRequest(request)
    return await this.options.runtime.runGrowthTasks(parsed.taskId)
  }

  async drawGrowthPrize(): Promise<GrowthDrawRunResult & { status: DumateStatus }> {
    return await this.options.runtime.drawGrowthPrize()
  }

  async runGrowthAuto(): Promise<GrowthAutoRunResult & { status: DumateStatus }> {
    return await this.options.runtime.runGrowthAuto()
  }

  private async persistSettings(patch: Record<string, unknown>): Promise<void> {
    const editor = this.ctx.get('configEditor') as ConfigEditorLike | undefined
    if (editor !== undefined && typeof editor.edit === 'function' && this.options.entry !== undefined) {
      await editor.edit(this.options.entry, (cur) => ({ ...cur, ...patch }))
      return
    }
    const settings = this.ctx.get('settings') as SettingsWriter | undefined
    if (settings !== undefined && typeof settings.update === 'function' && settings.writable !== false) {
      await settings.update(this.options.settingsNs, { ...patch })
      return
    }
    throw new Error('当前配置文件不可写，无法保存百度搭子设置')
  }
}

interface TypertRegistrar {
  register?(contribution: unknown): () => void | Promise<void>
}

/** Register Typert descriptors with Host Gateway when available. */
export function registerRemote(ctx: Context): void {
  ctx.inject(['typert'], (scope) => {
    scope.effect(() => {
      const registrar = scope.get('typert') as TypertRegistrar | undefined
      if (registrar === undefined || typeof registrar.register !== 'function') return () => undefined
      return registrar.register({
        package: PACKAGE_NAME,
        face: 'host',
        schemas: [],
        model: { services: [], events: [], objects: [] },
        invocations: INVOCATIONS,
      })
    }, 'dsh-llm-dumate: remote descriptors')
  })
}
