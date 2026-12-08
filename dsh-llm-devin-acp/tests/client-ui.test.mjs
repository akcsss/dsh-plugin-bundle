/**
 * Unit tests for the Devin ACP Web client UI (`src/client.js` / `lib/client.js`),
 * preflight checks (`src/preflight.ts`), remote RPC validation (`src/remote.ts`),
 * catalog metadata (`src/catalog.ts`), and localized labels (`src/labels.ts`).
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

import {
  cleanVersionString,
  extractShortVersion,
  parseAuthStatusOutput,
  resolveDevinBinary,
  runDevinPreflight,
} from '../lib/preflight.js'
import {
  formatModelTitle,
  modelFamilyOf,
  modelSummaryOf,
  modelTierOf,
} from '../lib/catalog.js'
import {
  FAILURE_LABELS,
  labeled,
  modeLabel,
  permissionPolicyLabel,
} from '../lib/labels.js'
import {
  DevinRemote,
  INVOCATIONS,
  PACKAGE_NAME,
  SERVICE_NAME,
  parseApiKeyRequest,
  parseConfigureRequest,
  parseLoginCodeRequest,
  parseUsageRequest,
  parseWarmupRequest,
} from '../lib/remote.js'
import {
  buildLayouts,
  identityFromAuthStatus,
  keyHint,
  loginFailureOf,
  parseCredentials,
  parseLoginUrl,
  systemCredentialsPath,
} from '../lib/accounts.js'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const libClientPath = join(root, 'lib', 'client.js')
const iconPath = join(root, 'icon.svg')

const FIXED_NOW = Date.parse('2026-11-20T12:00:00.000Z')

function createMiniReact() {
  let active = null

  const flatten = (items, out = []) => {
    for (const item of items) {
      if (Array.isArray(item)) flatten(item, out)
      else if (item !== null && item !== undefined && typeof item !== 'boolean') out.push(item)
    }
    return out
  }
  const depsEqual = (a, b) => {
    if (!a || !b || a.length !== b.length) return false
    for (let i = 0; i < a.length; i += 1) if (!Object.is(a[i], b[i])) return false
    return true
  }

  const React = {
    createElement(type, props, ...children) {
      const flat = flatten(children)
      const nextProps = { ...(props || {}) }
      if (flat.length > 0) nextProps.children = flat
      return { __vnode: true, type, props: nextProps, ref: props ? props.ref : undefined }
    },
    useState(initial) {
      const inst = active
      const idx = inst.hookIndex++
      if (!(idx in inst.hooks)) inst.hooks[idx] = { value: typeof initial === 'function' ? initial() : initial }
      const slot = inst.hooks[idx]
      const setState = (next) => {
        const value = typeof next === 'function' ? next(slot.value) : next
        if (!Object.is(value, slot.value)) {
          slot.value = value
          inst.root.render()
        }
      }
      return [slot.value, setState]
    },
    useRef(initial) {
      const inst = active
      const idx = inst.hookIndex++
      if (!(idx in inst.hooks)) inst.hooks[idx] = { current: initial }
      return inst.hooks[idx]
    },
    useCallback(fn, deps) {
      const inst = active
      const idx = inst.hookIndex++
      const prev = inst.hooks[idx]
      if (!prev || !depsEqual(prev.deps, deps)) inst.hooks[idx] = { fn, deps }
      return inst.hooks[idx].fn
    },
    useEffect(fn, deps) {
      const inst = active
      const idx = inst.hookIndex++
      const prev = inst.hooks[idx]
      if (!prev || !depsEqual(prev.deps, deps)) {
        const slot = { deps, cleanup: prev ? prev.cleanup : undefined }
        inst.hooks[idx] = slot
        inst.root.pendingEffects.push(() => {
          if (typeof slot.cleanup === 'function') slot.cleanup()
          slot.cleanup = fn()
        })
      }
    },
    useSyncExternalStore(subscribe, getSnapshot) {
      React.useEffect(() => subscribe(() => activeRootRender()), [subscribe])
      const inst = active
      const activeRootRender = () => inst.root.render()
      return getSnapshot()
    },
  }

  function mount(Component, initialProps) {
    const root = {
      props: initialProps,
      instances: new Map(),
      pendingEffects: [],
      tree: null,
      render() {
        const seen = new Set()
        const renderVNode = (vnode, path) => {
          if (vnode === null || vnode === undefined || typeof vnode === 'boolean') return null
          if (typeof vnode === 'string' || typeof vnode === 'number') return String(vnode)
          if (!vnode.__vnode) return null
          if (typeof vnode.type === 'function') {
            seen.add(path)
            let inst = root.instances.get(path)
            if (!inst) {
              inst = { hooks: [], hookIndex: 0, root }
              root.instances.set(path, inst)
            }
            const prev = active
            active = inst
            inst.hookIndex = 0
            const rendered = vnode.type(vnode.props)
            active = prev
            return renderVNode(rendered, `${path}>f`)
          }
          const children = (vnode.props.children || []).map((child, i) => renderVNode(child, `${path}/${i}`)).filter((child) => child !== null)
          return { tag: vnode.type, props: vnode.props, children }
        }
        root.tree = renderVNode(React.createElement(Component, root.props), 'root')
        for (const [key, inst] of root.instances.entries()) {
          if (!seen.has(key)) {
            for (const hook of inst.hooks) if (hook && typeof hook.cleanup === 'function') hook.cleanup()
            root.instances.delete(key)
          }
        }
        while (root.pendingEffects.length > 0) {
          const batch = root.pendingEffects.splice(0)
          for (const run of batch) run()
        }
        return root.tree
      },
      unmount() {
        for (const inst of root.instances.values()) {
          for (const hook of inst.hooks) if (hook && typeof hook.cleanup === 'function') hook.cleanup()
        }
        root.instances.clear()
        root.tree = null
      },
    }
    root.render()
    return root
  }

  return { React, mount }
}

function textOf(node) {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string') return node
  return (node.children || []).map(textOf).join('')
}

function findAll(node, predicate, acc = []) {
  if (!node || typeof node === 'string') return acc
  if (predicate(node)) acc.push(node)
  for (const child of node.children || []) findAll(child, predicate, acc)
  return acc
}
const findOne = (node, predicate) => findAll(node, predicate)[0] || null
const flush = async () => { await new Promise((resolve) => setTimeout(resolve, 0)) }

function makeDefaultStatus(overrides = {}) {
  const availableModels = [
    {
      id: 'swe-1-6-fast',
      name: 'SWE-1.6 Fast',
      rawName: 'SWE-1.6 Fast',
      family: 'cognition',
      tier: 'fast',
      summary: modelSummaryOf('swe-1-6-fast'),
      contextWindow: 200_000,
      fallback: false,
      enabled: true,
    },
    {
      id: 'swe-1-6',
      name: 'SWE-1.6',
      rawName: 'SWE-1.6',
      family: 'cognition',
      tier: 'standard',
      summary: modelSummaryOf('swe-1-6'),
      contextWindow: 200_000,
      fallback: false,
      enabled: true,
    },
    {
      id: 'claude-sonnet-4-6',
      name: 'Claude Sonnet 4.6',
      rawName: 'Claude Sonnet 4.6',
      family: 'anthropic',
      tier: 'standard',
      summary: modelSummaryOf('claude-sonnet-4-6'),
      contextWindow: 200_000,
      efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
      fallback: false,
      enabled: true,
    },
  ]
  return {
    state: 'ready',
    detail: 'devin acp 已就绪',
    liveSessions: 1,
    discoveredModels: true,
    provider: 'devin',
    displayName: 'Devin',
    modelDisplayNames: {},
    cliFound: true,
    binary: '/opt/homebrew/bin/devin',
    binarySource: 'homebrew',
    version: '3000.14.30821 (a09cd7f323ee)',
    shortVersion: '3000.14.30821',
    auth: {
      authenticated: true,
      method: 'oauth',
      summary: 'Logged in as dev@cognition.ai',
      credentialsPath: '/Users/test/.local/share/devin/credentials.toml',
    },
    defaultMode: 'auto',
    permissionPolicy: 'ask-dsh',
    contextWindow: 200_000,
    configuredContextWindow: 0,
    visibleModels: [],
    models: availableModels,
    availableModels,
    modes: ['auto', 'ask', 'plan', 'accept-edits', 'smart', 'bypass'],
    permissionPolicies: ['ask-dsh', 'auto-allow', 'auto-deny'],
    accounts: [makeAccount({ id: 'default', system: true, label: 'This Mac', source: 'system' }), makeAccount({ id: 'acc-work', label: '工作号', source: 'api-key', keyHint: '…9f2c', priority: 2 })],
    terminalLogin: true,
    checkedAt: new Date(FIXED_NOW).toISOString(),
    ...overrides,
  }
}

function makeAccount(overrides = {}) {
  return {
    id: 'acc-x', label: '', system: false, enabled: true, signedIn: true, source: 'login', identity: undefined, keyHint: undefined,
    state: 'ready', error: undefined, cooldown: undefined, sessions: 0, visibleModels: [], priority: 1, weight: 1,
    availableModels: [{ id: 'swe-1-6-fast', name: 'SWE-1.6 Fast', enabled: true }, { id: 'swe-1-6', name: 'SWE-1.6', enabled: true }],
    catalogUpdatedAt: undefined, loginPending: false, usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
    ...overrides,
  }
}

function loadClientPlugin({ language = 'zh-CN', remoteService, initialStatus } = {}) {
  const { React, mount } = createMiniReact()
  let loadedSpec = null
  const window = { __ModuleLoader__: { load(spec) { loadedSpec = spec } } }

  class CustomDate extends Date {
    static now() { return FIXED_NOW }
  }

  const intervals = new Set()
  const clipboardWrites = []
  const sandbox = {
    window,
    document: { addEventListener() {}, removeEventListener() {} },
    navigator: {
      language,
      clipboard: {
        writeText: async (text) => { clipboardWrites.push(text) },
      },
    },
    Date: CustomDate,
    console,
    TypeError,
    Error,
    Promise,
    Object,
    Array,
    Number,
    String,
    Math,
    RegExp,
    JSON,
    setTimeout,
    clearTimeout,
    setInterval(fn) { const token = { fn }; intervals.add(token); return token },
    clearInterval(token) { intervals.delete(token) },
  }
  const code = readFileSync(libClientPath, 'utf8')
  vm.runInNewContext(code, sandbox, { filename: libClientPath })
  assert.ok(loadedSpec, 'window.__ModuleLoader__.load should receive a module spec')
  assert.equal(loadedSpec.id, 'dsh-llm-devin-acp')

  const plugin = loadedSpec.factory((pkg) => {
    if (pkg === 'react') return React
    if (pkg === '@deepseek-ai/dsh-client-ui-primitives') return {}
    throw new Error(`Unexpected require(${pkg})`)
  })

  const registered = new Map()
  const registeredById = new Map()
  let currentModel = { provider: 'devin', model: 'swe-1-6-fast' }
  const subscribers = new Set()
  const store = {
    getSnapshot: () => ({ current: currentModel }),
    subscribe: (callback) => { subscribers.add(callback); return () => subscribers.delete(callback) },
    setCurrent(next) { currentModel = next; for (const callback of [...subscribers]) callback() },
  }

  let statusState = makeDefaultStatus(initialStatus)
  const configureCalls = []
  const accountCalls = []
  const defaultService = {
    status: async () => statusState,
    usage: async ({ sessionId }) => ({
      session: {
        sessionId,
        model: 'swe-1-6-fast',
        mode: 'accept-edits',
        inputTokens: 4200,
        outputTokens: 1800,
        reasoningTokens: 600,
        cacheReadTokens: 1000,
        totalTokens: 6000,
        turns: 2,
        updatedAt: new Date(FIXED_NOW).toISOString(),
      },
      status: statusState,
    }),
    quota: async () => ({
      state: 'ok',
      updatedAt: new Date(FIXED_NOW).toISOString(),
      accountId: 'default',
      quota: {
        planName: 'Max',
        cycleStart: '2026-11-19T02:31:16.000Z',
        cycleEnd: '2026-12-19T02:31:16.000Z',
        dailyRemainingPercent: 100,
        weeklyRemainingPercent: 2,
        overageBalanceMicros: 0,
        dailyResetAt: '2026-11-22T08:00:00.000Z',
        weeklyResetAt: '2026-11-22T08:00:00.000Z',
      },
    }),
    warmup: async () => statusState,
    configure: async (patch) => {
      const copy = JSON.parse(JSON.stringify(patch))
      configureCalls.push(copy)
      const nextVisible = Array.isArray(copy.visibleModels) ? copy.visibleModels : statusState.visibleModels
      const nextAvailable = statusState.availableModels.map((m) => ({
        ...m,
        enabled: nextVisible.length === 0 || nextVisible.includes(m.id),
      }))
      const nextAccounts = Array.isArray(copy.accounts)
        ? copy.accounts.map((profile) => {
          const prev = statusState.accounts.find((row) => row.id === profile.id)
          return { ...(prev || makeAccount({ id: profile.id, signedIn: false, source: 'none', availableModels: [] })), ...profile, label: profile.displayName || (profile.system ? 'This Mac' : '') }
        })
        : statusState.accounts
      statusState = {
        ...statusState,
        ...copy,
        accounts: nextAccounts,
        ...(copy.contextWindow !== undefined ? {
          configuredContextWindow: copy.contextWindow,
          contextWindow: copy.contextWindow === 0 ? 200_000 : copy.contextWindow,
        } : {}),
        visibleModels: nextVisible,
        availableModels: nextAvailable,
        models: nextAvailable.filter((m) => m.enabled),
      }
      return statusState
    },
  }
  defaultService.accounts = async () => statusState.accounts
  defaultService.login = async (request) => {
    accountCalls.push(['login', JSON.parse(JSON.stringify(request))])
    return { accountId: request.accountId, url: 'https://app.devin.ai/auth/cli/continue?state=s1&prompt=select_account', command: 'XDG_DATA_HOME=/x devin auth login --force-manual-token-flow' }
  }
  defaultService.loginCode = async (request) => {
    accountCalls.push(['loginCode', JSON.parse(JSON.stringify(request))])
    statusState = { ...statusState, accounts: statusState.accounts.map((row) => (row.id === request.accountId ? { ...row, signedIn: true, source: 'login', identity: 'new@example.com' } : row)) }
    return { success: true, identity: 'new@example.com', error: undefined, models: 169 }
  }
  defaultService.cancelLogin = async (request) => { accountCalls.push(['cancelLogin', JSON.parse(JSON.stringify(request))]); return statusState }
  defaultService.apiKey = async (request) => {
    accountCalls.push(['apiKey', JSON.parse(JSON.stringify(request))])
    if (request.apiKey === 'bad-key-0000') return { success: false, identity: undefined, error: '[未登录] Devin 账号认证失败', models: 0 }
    statusState = { ...statusState, accounts: statusState.accounts.map((row) => (row.id === request.accountId ? { ...row, signedIn: true, source: 'api-key', keyHint: '…7777' } : row)) }
    return { success: true, identity: undefined, error: undefined, models: 169 }
  }
  const service = { ...defaultService, ...(remoteService || {}) }

  const directory = {
    store,
    select: async () => ({ ok: true }),
  }
  const slots = {
    inject(_slotName, registerFn) { return registerFn() },
    register(meta, Component) {
      registered.set(meta.name, { meta, Component })
      if (meta.id) registeredById.set(`${meta.name}:${meta.id}`, { meta, Component })
      return () => {
        registered.delete(meta.name)
        if (meta.id) registeredById.delete(`${meta.name}:${meta.id}`)
      }
    },
  }
  const ctx = {
    remote: { $mount: () => () => undefined },
    slots,
    modelDirectories: { directoryFor: () => directory },
    effect(fn) { fn() },
    get(key) { return key === 'remote.devinAcp' ? service : undefined },
    inject(_deps, callback) { callback(ctx) },
  }
  plugin.apply(ctx)
  return { registered, registeredById, mount, store, directory, configureCalls, accountCalls, clipboardWrites, intervals, status: () => statusState }
}

test('icon.svg uses the 64x64 DSH vector plate convention and Devin brand palette', () => {
  const svg = readFileSync(iconPath, 'utf8')
  assert.match(svg, /viewBox="0 0 64 64"/)
  assert.match(svg, /rx="14"/)
  assert.match(svg, /aria-label="Devin ACP"/)
  assert.match(svg, /#38BDF8/)
})

test('preflight helpers resolve binary, parse version, and classify auth status', async () => {
  const probe = resolveDevinBinary('/custom/bin/devin', {
    exists: (p) => p === '/custom/bin/devin',
  })
  assert.equal(probe.found, true)
  assert.equal(probe.binary, '/custom/bin/devin')
  assert.equal(probe.source, 'configured')

  const brewProbe = resolveDevinBinary('', {
    platform: 'darwin',
    env: { PATH: '/usr/bin:/opt/homebrew/bin' },
    exists: (p) => p === '/opt/homebrew/bin/devin',
  })
  assert.equal(brewProbe.found, true)
  assert.equal(brewProbe.binary, '/opt/homebrew/bin/devin')
  assert.equal(brewProbe.source, 'homebrew')

  const winCliBin = join('C:\\Users\\test\\AppData\\Local', 'devin', 'cli', 'bin', 'devin.exe')
  const winProbe = resolveDevinBinary('', {
    platform: 'win32',
    env: { PATH: 'C:\\Windows\\System32', LOCALAPPDATA: 'C:\\Users\\test\\AppData\\Local' },
    home: 'C:\\Users\\test',
    exists: (p) => p === winCliBin,
  })
  assert.equal(winProbe.found, true)
  assert.equal(winProbe.binary, winCliBin)
  assert.equal(winProbe.source, 'local-bin')

  assert.equal(cleanVersionString('devin 3000.14.30821 (a09cd7f323ee)\n'), '3000.14.30821 (a09cd7f323ee)')
  assert.equal(extractShortVersion('devin 3000.14.30821 (a09cd7f323ee)'), '3000.14.30821')

  const signedOut = parseAuthStatusOutput(
    'Not logged in.\n  Credentials path: /Users/tester/.local/share/devin/credentials.toml\nRun `devin auth login` to authenticate.',
    '',
    0,
    {},
  )
  assert.equal(signedOut.authenticated, false)
  assert.equal(signedOut.method, 'none')
  assert.equal(signedOut.credentialsPath, '/Users/tester/.local/share/devin/credentials.toml')

  const apiKeyAuth = parseAuthStatusOutput('Not logged in.', '', 1, { WINDSURF_API_KEY: 'wk-test-123' })
  assert.equal(apiKeyAuth.authenticated, true)
  assert.equal(apiKeyAuth.method, 'api-key')

  const oauthAuth = parseAuthStatusOutput(
    'Logged in as engineer@cognition.ai\n  Credentials path: /Users/tester/.local/share/devin/credentials.toml',
    '',
    0,
    {},
  )
  assert.equal(oauthAuth.authenticated, true)
  assert.equal(oauthAuth.method, 'oauth')
  assert.match(oauthAuth.summary, /engineer@cognition\.ai/)

  const probes = []
  const report = await runDevinPreflight(
    '/opt/homebrew/bin/devin',
    async (argv) => {
      probes.push(argv.slice(1).join(' '))
      return { code: 0, stdout: 'devin 3000.14.30821 (a09cd7f323ee)', stderr: '' }
    },
    {},
    { exists: () => true },
  )
  assert.equal(report.cliFound, true)
  assert.equal(report.shortVersion, '3000.14.30821')
  assert.deepEqual(probes, ['--version'], 'preflight no longer runs `devin auth status`: ACP ignores the CLI login')
})

test('account helpers parse credentials, the sign-in URL behind terminal escapes, failures, identities, and layouts', () => {
  assert.deepEqual(parseCredentials('windsurf_api_key = "devin-session-token$abc.def"\napi_server_url = "https://server.example"\ndevin_webapp_host = "app.devin.ai"\n'), {
    apiKey: 'devin-session-token$abc.def', apiServerUrl: 'https://server.example',
  })
  assert.equal(parseCredentials('api_server_url = "https://server.example"\n'), undefined)
  const url = 'https://app.devin.ai/auth/cli/continue?state=abc&prompt=select_account&code_challenge=x&code_challenge_method=S256&cli_pkce_marker=1'
  assert.equal(parseLoginUrl(`\u001b[?2004hVisit \u001b]8;;${url}\u001b\\${url}\u001b]8;;\u001b\\ to sign in, then copy the code and paste it below.\r\n`), url)
  assert.equal(parseLoginUrl('Starting…'), undefined)
  assert.equal(loginFailureOf('Visit https://x to sign in\r\n\u001b[?25lError: Failed to exchange code for host https://app.devin.ai\r\n'), 'Error: Failed to exchange code for host https://app.devin.ai')
  assert.equal(identityFromAuthStatus('Logged in as dev@cognition.ai\n  Credentials path: /x'), 'dev@cognition.ai')
  assert.equal(identityFromAuthStatus('Not logged in.'), undefined)
  assert.equal(keyHint('devin-session-token$abcdefgh1234'), '…1234')
  const layouts = buildLayouts({
    home: '/pool',
    env: { XDG_DATA_HOME: '/xdg' },
    accounts: [{ id: '', displayName: '', enabled: false, system: true, visibleModels: [] }, { id: '', displayName: ' 备用  号 ', enabled: true, visibleModels: ['a', 'a', ' b '] }],
    exists: (path) => path === join('/pool', 'accounts', 'acc-1'),
  })
  assert.deepEqual(layouts.map((layout) => [layout.id, layout.label, layout.enabled, layout.credentialsPath]), [
    ['default', '', true, join('/xdg', 'devin', 'credentials.toml')],
    ['acc-2', '备用 号', true, join('/pool', 'accounts', 'acc-2', 'data', 'devin', 'credentials.toml')],
  ])
  assert.deepEqual(layouts[1].visibleModels, ['a', 'b'])
  assert.equal(
    systemCredentialsPath({ APPDATA: 'C:\\Users\\win\\AppData\\Roaming' }, 'win32', 'C:\\Users\\win'),
    join('C:\\Users\\win\\AppData\\Roaming', 'devin', 'credentials.toml'),
  )
  assert.throws(() => buildLayouts({ home: '/pool', accounts: [{ id: 'bad id', displayName: '', enabled: true, visibleModels: [] }] }), /may only use/)
})

test('catalog and label helpers classify families, tiers, titles, and localized labels', () => {
  assert.equal(modelFamilyOf('swe-1-6-fast'), 'cognition')
  assert.equal(modelFamilyOf('adaptive'), 'cognition')
  assert.equal(modelFamilyOf('claude-opus-4-6'), 'anthropic')
  assert.equal(modelFamilyOf('gpt-5.4'), 'openai')
  assert.equal(modelTierOf('swe-1-6-fast'), 'fast')
  assert.equal(modelTierOf('adaptive'), 'adaptive')
  assert.equal(modelTierOf('claude-opus-4-6'), 'flagship')
  assert.equal(formatModelTitle('swe-1-6-fast'), 'SWE-1.6 Fast')
  assert.equal(formatModelTitle('claude-sonnet-4-6'), 'Claude Sonnet 4.6')

  assert.equal(labeled('AUTH', 'Devin 未登录'), '[未登录] Devin 未登录')
  assert.equal(labeled('CLI_NOT_FOUND', '未找到 CLI'), '[未安装 CLI] 未找到 CLI')
  assert.ok(FAILURE_LABELS.RATE_LIMIT)
  assert.equal(modeLabel('accept-edits', 'zh'), '自动接受编辑')
  assert.equal(modeLabel('accept-edits', 'en'), 'Accept edits')
  assert.equal(permissionPolicyLabel('auto-allow', 'zh'), '自动允许原生工具')
  assert.equal(permissionPolicyLabel('ask-dsh', 'en'), 'Deny unbridged prompts (safe)')
})

test('remote validators and DevinRemote enforce typed request contracts', async () => {
  assert.equal(PACKAGE_NAME, 'dsh-llm-devin-acp')
  assert.equal(SERVICE_NAME, 'devinAcp')
  assert.deepEqual(INVOCATIONS.map((entry) => entry.method), ['status', 'usage', 'quota', 'warmup', 'configure', 'accounts', 'login', 'loginCode', 'cancelLogin', 'apiKey'])
  assert.deepEqual(parseWarmupRequest(undefined), {})
  assert.deepEqual(parseWarmupRequest({ accountId: 'acc-1' }), { accountId: 'acc-1' })
  assert.deepEqual(parseLoginCodeRequest({ accountId: 'acc-1', code: '  pC8u-SeGj  ' }), { accountId: 'acc-1', code: 'pC8u-SeGj' })
  assert.throws(() => parseLoginCodeRequest({ accountId: 'acc-1', code: 'a b' }), /code/)
  assert.throws(() => parseApiKeyRequest({ accountId: 'acc-1', apiKey: 'secret with spaces' }), (error) => {
    assert.doesNotMatch(error.message, /secret/, 'the key never enters an error message')
    return true
  })
  assert.deepEqual(parseConfigureRequest({ accounts: [{ id: '', displayName: ' 主号 ', system: true }] }).accounts, [
    { id: '', displayName: '主号', enabled: true, system: true, visibleModels: [], priority: 1, weight: 1 },
  ])
  assert.throws(() => parseConfigureRequest({ accounts: [{ id: 'x', priority: 0 }] }), /priority/)
  assert.deepEqual(parseUsageRequest({ sessionId: 'sess-1' }), { sessionId: 'sess-1' })
  assert.throws(() => parseUsageRequest({}), /Invalid devin usage request\.sessionId/)

  const parsedPatch = parseConfigureRequest({
    displayName: 'Devin Pro',
    defaultMode: 'smart',
    permissionPolicy: 'auto-allow',
    contextWindow: 128_000,
    visibleModels: ['swe-1-6-fast', 'swe-1-6'],
  })
  assert.deepEqual(parsedPatch, {
    displayName: 'Devin Pro',
    defaultMode: 'smart',
    permissionPolicy: 'auto-allow',
    contextWindow: 128_000,
    visibleModels: ['swe-1-6-fast', 'swe-1-6'],
  })
  assert.throws(() => parseConfigureRequest({ defaultMode: 'invalid-mode' }), /Invalid devin defaultMode/)
  assert.equal(parseConfigureRequest({ engineMode: 'native' }).engineMode, 'native')
  assert.throws(() => parseConfigureRequest({ engineMode: 'bridge' }), /Invalid devin engineMode/)
  assert.throws(() => parseConfigureRequest({ engineMode: 'sidecar' }), /Invalid devin engineMode/)
  assert.equal(parseConfigureRequest({ engineMode: 'proxy' }).engineMode, 'proxy')
  assert.equal(parseConfigureRequest({ cacheKeepalive: 'always' }).cacheKeepalive, 'always')
  assert.throws(() => parseConfigureRequest({ cacheKeepalive: '15m' }), /Invalid devin cacheKeepalive/)
  assert.throws(() => parseConfigureRequest({ permissionPolicy: 'invalid-policy' }), /Invalid devin permissionPolicy/)
  assert.throws(() => parseConfigureRequest({ contextWindow: -10 }), /Invalid devin contextWindow/)
  assert.ok(typeof DevinRemote === 'function')
})

test('StatusPill stays hidden for other providers and shows minimal metric + slim popover', async () => {
  const { registered, mount, store } = loadClientPlugin({ language: 'en-US' })
  const slot = registered.get('conversation.input.right')
  assert.ok(slot, 'StatusPill should register on conversation.input.right')
  const view = mount(slot.Component, slot.meta.inject('session-1'))
  await flush()

  const button = findOne(view.tree, (node) => node.tag === 'button')
  assert.ok(button)
  assert.equal(textOf(view.tree), '6K')
  assert.match(button.props.title, /Devin \(Connected\)/)
  assert.match(button.props.title, /Session tokens: 6K/)

  button.props.onClick()
  await flush()
  const dialog = findOne(view.tree, (node) => node.props && node.props.role === 'dialog')
  assert.ok(dialog, 'clicking the status pill opens the popover dialog')
  const dialogText = textOf(dialog)
  assert.match(dialogText, /Connected · v3000\.14\.30821/)
  assert.doesNotMatch(dialogText, /Mode/, 'session mode follows the native permission preset, not a plugin row')
  assert.match(dialogText, /PlanMax · 11-19 – 12-19/)
  assert.match(dialogText, /Weekly quota98% used/)
  assert.match(dialogText, /Daily quota0% used/)
  assert.doesNotMatch(dialogText, /Extra usage balance|On-demand balance/, 'a zero on-demand balance stays out of the popover')
  assert.match(dialogText, /4\.2K \/ 1\.8K · Thinking 600/)
  assert.match(dialogText, /6K \(2 turns\)/)
  assert.doesNotMatch(dialogText, /swe-1-6-fast/, 'Model row is omitted to avoid duplicating the model seat')
  assert.doesNotMatch(dialogText, /Signed in/, 'Auth row is omitted when signed in')

  store.setCurrent({ provider: 'deepseek', model: 'deepseek-chat' })
  assert.equal(view.tree, null, 'the pill disappears when another provider is selected')
  view.unmount()
})

test('StatusPill shows current context instead of the internal-call billing sum', async () => {
  const { registered, mount } = loadClientPlugin({
    language: 'zh-CN',
    remoteService: {
      usage: async ({ sessionId }) => ({
        session: {
          sessionId,
          model: 'swe-2',
          mode: 'accept-edits',
          accountId: 'default',
          inputTokens: 1_098,
          outputTokens: 5_296,
          reasoningTokens: 0,
          cacheReadTokens: 84_640,
          totalTokens: 795_381,
          contextTokens: 85_738,
          billedTokens: 795_381,
          internalCalls: 9,
          turns: 1,
          updatedAt: new Date(FIXED_NOW).toISOString(),
        },
        status: makeDefaultStatus(),
      }),
    },
  })
  const slot = registered.get('conversation.input.right')
  const view = mount(slot.Component, slot.meta.inject('session-context'))
  await flush()
  const button = findOne(view.tree, (node) => node.tag === 'button')
  assert.equal(textOf(button), '85.7K')
  assert.match(button.props.title, /当前上下文: 85\.7K/)
  assert.doesNotMatch(button.props.title, /795K/, 'the trigger does not advertise the billing sum as context')
  button.props.onClick()
  await flush()
  const dialogText = textOf(findOne(view.tree, (node) => node.props && node.props.role === 'dialog'))
  assert.match(dialogText, /当前上下文85\.7K/)
  assert.match(dialogText, /累计计费795K \(9 次内部调用\)/)
  view.unmount()
})

test('StatusPill reads latestPrompt when the session total is still the billing sum', async () => {
  const { registered, mount } = loadClientPlugin({
    language: 'zh-CN',
    remoteService: {
      usage: async ({ sessionId }) => ({
        session: {
          sessionId,
          model: 'swe-2',
          mode: 'accept-edits',
          inputTokens: 86_245,
          outputTokens: 5_296,
          reasoningTokens: 0,
          cacheReadTokens: 703_840,
          totalTokens: 795_381,
          turns: 1,
          updatedAt: new Date(FIXED_NOW).toISOString(),
        },
        telemetry: {
          steps: 9,
          uncachedInputTokens: 86_245,
          outputTokens: 5_296,
          cacheReadTokens: 703_840,
          cacheWriteTokens: 0,
          latestPrompt: { inputTokens: 1_098, cacheReadTokens: 84_640, cacheWriteTokens: 0 },
        },
        status: makeDefaultStatus(),
      }),
    },
  })
  const slot = registered.get('conversation.input.right')
  const view = mount(slot.Component, slot.meta.inject('session-legacy-sum'))
  await flush()
  const button = findOne(view.tree, (node) => node.tag === 'button')
  assert.equal(textOf(button), '85.7K')
  assert.match(button.props.title, /当前上下文: 85\.7K/)
  button.props.onClick()
  await flush()
  const dialogText = textOf(findOne(view.tree, (node) => node.props && node.props.role === 'dialog'))
  assert.match(dialogText, /累计计费795K \(9 次内部调用\)/)
  view.unmount()
})

test('StatusPill shows the live Max quota window (hidden daily, exhausted weekly, negative on-demand)', async () => {
  const { registered, mount } = loadClientPlugin({
    language: 'zh-CN',
    remoteService: {
      quota: async () => ({
        state: 'ok',
        updatedAt: new Date(FIXED_NOW).toISOString(),
        accountId: 'default',
        quota: {
          planName: 'Max',
          cycleStart: '2026-11-19T02:31:16.000Z',
          cycleEnd: '2026-12-19T02:31:16.000Z',
          hideDailyQuota: true,
          hideWeeklyQuota: false,
          billingStrategy: 'quota',
          weeklyRemainingPercent: 0,
          overageBalanceMicros: -450798,
          dailyResetAt: '2026-11-22T08:00:00.000Z',
          weeklyResetAt: '2026-11-22T08:00:00.000Z',
        },
      }),
    },
  })
  const slot = registered.get('conversation.input.right')
  const view = mount(slot.Component, slot.meta.inject('session-max'))
  await flush()
  const button = findOne(view.tree, (node) => node.tag === 'button')
  button.props.onClick()
  await flush()
  const dialog = findOne(view.tree, (node) => node.props && node.props.role === 'dialog')
  const dialogText = textOf(dialog)
  assert.match(dialogText, /套餐Max · 11-19 – 12-19/)
  assert.match(dialogText, /周配额已用尽/)
  assert.match(dialogText, /按量余额-\$0\.45/)
  assert.match(dialogText, /周配额重置/)
  assert.doesNotMatch(dialogText, /日配额/, 'the server hides the daily window on this plan')
  assert.doesNotMatch(dialogText, /not a percentage|not reported/, 'the live shape must not fall back to an error')
  view.unmount()
})

test('StatusPill highlights sign-in required state and hides token section when empty', async () => {
  const { registered, mount, clipboardWrites } = loadClientPlugin({
    language: 'zh-CN',
    initialStatus: {
      state: 'signed-out',
      auth: {
        authenticated: false,
        method: 'none',
        summary: 'Not logged in',
        credentialsPath: '/Users/test/.local/share/devin/credentials.toml',
      },
    },
    remoteService: {
      usage: async () => ({ session: null }),
    },
  })
  const slot = registered.get('conversation.input.right')
  const view = mount(slot.Component, slot.meta.inject('session-signed-out'))
  await flush()

  assert.equal(textOf(view.tree), '未登录')
  const button = findOne(view.tree, (node) => node.tag === 'button')
  button.props.onClick()
  await flush()
  const dialog = findOne(view.tree, (node) => node.props && node.props.role === 'dialog')
  assert.ok(dialog)
  const dialogText = textOf(dialog)
  assert.match(dialogText, /请在「设置 → Devin」添加账号/)
  assert.doesNotMatch(dialogText, /devin auth login/, 'ACP ignores the CLI login, so the popover no longer suggests it')
  assert.doesNotMatch(dialogText, /输入 \/ 输出|本会话合计/, 'token section hidden when tokens === 0')
  assert.doesNotMatch(dialogText, /登录态|当前模型/, 'Auth and Model label rows removed')
  assert.deepEqual(clipboardWrites, [])
  view.unmount()
})

test('StatusPill shows live prompt-cache countdown on capsule body and popover, warning under 60s and Expired after TTL', async () => {
  const future45s = new Date(FIXED_NOW + 45_000).toISOString()
  const live = loadClientPlugin({
    language: 'zh-CN',
    remoteService: {
      usage: async ({ sessionId }) => ({
        session: {
          sessionId,
          model: 'swe-2-1',
          mode: 'proxy',
          accountId: 'default',
          inputTokens: 53_241,
          outputTokens: 6_053,
          reasoningTokens: 0,
          cacheReadTokens: 0,
          totalTokens: 59_294,
          contextTokens: 31_600,
          turns: 2,
          updatedAt: new Date(FIXED_NOW - 255_000).toISOString(),
        },
        cache: {
          expiresAt: future45s,
          ttlMs: 300_000,
          updatedAt: new Date(FIXED_NOW - 255_000).toISOString(),
          source: 'default',
          model: 'swe-2-1',
        },
        status: makeDefaultStatus(),
      }),
    },
  })
  const liveSlot = live.registered.get('conversation.input.right')
  const liveView = live.mount(liveSlot.Component, liveSlot.meta.inject('session-cache-live'))
  await flush()

  const button = findOne(liveView.tree, (node) => node.tag === 'button')
  const capsuleText = textOf(button)
  assert.equal(capsuleText, '31.6K· 45s', 'capsule body shows context and compact seconds countdown')
  const cacheSpan = findOne(button, (node) => node.props?.className === 'dsh-dv-cache-pill')
  assert.ok(cacheSpan)
  assert.equal(cacheSpan.props.style.color, 'var(--dsw-alias-state-warn-primary)', 'under 60s highlights in warning color')
  assert.match(button.props.title, /缓存有效: 45 秒/)

  button.props.onClick()
  await flush()
  const dialogText = textOf(findOne(liveView.tree, (node) => node.props && node.props.role === 'dialog'))
  assert.match(dialogText, /缓存有效45 秒/)
  liveView.unmount()

  const expired = loadClientPlugin({
    language: 'zh-CN',
    remoteService: {
      usage: async ({ sessionId }) => ({
        session: {
          sessionId,
          model: 'swe-2-1',
          mode: 'proxy',
          accountId: 'default',
          inputTokens: 10_000,
          outputTokens: 1_000,
          reasoningTokens: 0,
          cacheReadTokens: 0,
          totalTokens: 11_000,
          contextTokens: 10_000,
          turns: 1,
          updatedAt: new Date(FIXED_NOW - 400_000).toISOString(),
        },
        cache: {
          expiresAt: new Date(FIXED_NOW - 10_000).toISOString(),
          ttlMs: 300_000,
          updatedAt: new Date(FIXED_NOW - 400_000).toISOString(),
          source: 'default',
          model: 'swe-2-1',
        },
        status: makeDefaultStatus(),
      }),
    },
  })
  const expSlot = expired.registered.get('conversation.input.right')
  const expView = expired.mount(expSlot.Component, expSlot.meta.inject('session-cache-expired'))
  await flush()
  const expBtn = findOne(expView.tree, (node) => node.tag === 'button')
  assert.equal(textOf(expBtn), '10K', 'expired cache hides countdown from capsule body')
  expBtn.props.onClick()
  await flush()
  const expDialogText = textOf(findOne(expView.tree, (node) => node.props && node.props.role === 'dialog'))
  assert.match(expDialogText, /缓存有效已过期/)
  expView.unmount()
})

test('ModelParameterRows is no longer registered in the composer model menu', async () => {
  const { registered } = loadClientPlugin({ language: 'en-US' })
  assert.equal(
    registered.get('conversation.input.model.parameters'),
    undefined,
    'neither mode/permission nor context-window controls are registered in the composer model menu',
  )
})

test('SettingsCard renders streamlined signed-out banner, compact card without CLI/alias rows, and model allowlist', async () => {
  const { registered, mount, configureCalls } = loadClientPlugin({
    language: 'zh-CN',
    initialStatus: {
      state: 'signed-out',
      accounts: [],
      auth: {
        authenticated: false,
        method: 'none',
        summary: 'Not logged in',
        credentialsPath: '',
      },
    },
  })
  const slot = registered.get('settings.section')
  assert.ok(slot, 'SettingsCard should register on settings.section')
  const view = mount(slot.Component, slot.meta.inject())
  await flush()

  const text = textOf(view.tree)
  assert.doesNotMatch(text, /ACP v1|Native Agent/, 'header tag removed')
  assert.match(text, /添加 Devin 账号/)
  assert.match(text, /浏览器登录、粘贴 API Key，或使用本机登录/)
  assert.doesNotMatch(text, /1\. |2\. /, 'numbered banner steps removed')
  assert.doesNotMatch(text, /登录状态/, 'the CLI-login Authentication row is gone')
  assert.match(text, /账号尚未添加/)
  assert.doesNotMatch(text, /静态起步目录|ACP 实时目录|活跃会话|可用模型概览/, 'redundant status tags and catalog summary removed')

  const statusRow = findOne(view.tree, (node) => node.props?.className === 'dsh-dv-row' && /状态/.test(textOf(node)))
  assert.ok(statusRow)
  assert.match(textOf(statusRow), /未登录/)
  assert.match(textOf(statusRow), /v3000\.14\.30821/)
  assert.doesNotMatch(textOf(statusRow), /200K/, 'context-window tag removed from Status row')

  const cliRow = findOne(view.tree, (node) => node.props?.className === 'dsh-dv-row' && /^CLI/.test(textOf(node)))
  assert.equal(cliRow, null, 'CLI path row removed')
  assert.doesNotMatch(text, /\/opt\/homebrew\/bin\/devin/, 'CLI path is not shown in SettingsCard')
  assert.doesNotMatch(text, /凭据路径/)

  const hints = findAll(view.tree, (node) => node.props?.className === 'dsh-dv-hint')
  assert.equal(hints.length, 0, 'no plugin-owned mode/permission hint remains')

  const mainCard = () => findOne(view.tree, (node) => node.props?.className === 'dsh-dv-card')
  assert.equal(findAll(view.tree, (node) => node.props?.className === 'dsh-dv-card').length, 1, 'single main settings card')
  assert.doesNotMatch(text, /显示别名|Display aliases/, 'Display aliases row removed')

  const expandableRows = findAll(view.tree, (node) => node.tag === 'button' && node.props['data-interactive'] === 'true')
  assert.equal(expandableRows.length, 1, 'Engine only; mode, permission, per-model context window, and aliases are omitted')
  assert.doesNotMatch(text, /上下文窗口|自动 \(200K\)/, 'context-window config row removed')
  assert.doesNotMatch(text, /会话模式|工具权限/, 'no duplicated mode or permission control')

  const sonnetRow = findOne(view.tree, (node) => node.props?.className === 'dsh-modelselection-row' && /claude-sonnet-4-6/.test(textOf(node)))
  assert.match(textOf(sonnetRow), /Claude Sonnet 4\.6思考 低–最大/, 'a model row shows its thought-level range beside its name')
  const sonnetName = findOne(sonnetRow, (node) => node.props?.className === 'dsh-modelselection-name')
  assert.equal(sonnetName.props.title, 'Claude Sonnet 4.6 · 思考强度：低 / 中 / 高 / 超高 / 最大')
  const fastRow = findOne(view.tree, (node) => node.props?.className === 'dsh-modelselection-row' && /swe-1-6-fast/.test(textOf(node)))
  assert.doesNotMatch(textOf(fastRow), /思考/, 'a model without thought levels shows no range')
  const removeFirstModel = findOne(view.tree, (node) => node.tag === 'button' && node.props['aria-label'] === '移除 swe-1-6-fast')
  assert.ok(removeFirstModel, 'ModelSelectionBlock renders inline remove button per model')
  removeFirstModel.props.onClick()
  await flush()
  assert.deepEqual(configureCalls.at(-1), { visibleModels: ['swe-1-6', 'claude-sonnet-4-6'] })
  const engineBtn = findOne(mainCard(), (node) => node.tag === 'button' && /引擎/.test(textOf(node)))
  assert.ok(engineBtn, 'Engine row renders inside main card')
  engineBtn.props.onClick()
  await flush()
  const engineOptionNodes = findAll(mainCard(), (node) => node.tag === 'button' && /dsh-dv-option/.test(node.props?.className || ''))
  assert.deepEqual(engineOptionNodes.map((node) => textOf(node)), ['ACP', '反代'])
  assert.doesNotMatch(textOf(mainCard()), /Devin 执行|DSH 执行/)
  engineOptionNodes.find((node) => textOf(node) === '反代').props.onClick()
  await flush()
  assert.deepEqual(configureCalls.at(-1), { engineMode: 'proxy' })
  view.unmount()
})

test('SettingsCard shows concise Authentication row when signed in and hides CLI/Auth rows when CLI is missing', async () => {
  const signedIn = loadClientPlugin({
    language: 'en-US',
    initialStatus: {
      state: 'ready',
      auth: {
        authenticated: true,
        method: 'oauth',
        summary: 'Logged in as engineer@cognition.ai',
        credentialsPath: '/Users/test/.local/share/devin/credentials.toml',
      },
    },
  })
  const signedInSlot = signedIn.registered.get('settings.section')
  const signedInView = signedIn.mount(signedInSlot.Component, signedInSlot.meta.inject())
  await flush()
  const signedInText = textOf(signedInView.tree)
  assert.match(signedInText, /Accounts2 ready · 2 total/)
  assert.doesNotMatch(signedInText, /Authentication|devin auth login/)
  signedInView.unmount()

  const missingCli = loadClientPlugin({
    language: 'en-US',
    initialStatus: {
      state: 'missing-cli',
      cliFound: false,
      binary: '',
      shortVersion: 'unknown',
      auth: { authenticated: false, method: 'none', summary: 'Devin CLI not installed', credentialsPath: '' },
    },
  })
  const missingSlot = missingCli.registered.get('settings.section')
  const missingView = missingCli.mount(missingSlot.Component, missingSlot.meta.inject())
  await flush()
  const missingText = textOf(missingView.tree)
  assert.match(missingText, /Install the Devin CLI/)
  assert.match(missingText, /curl -fsSL https:\/\/cli\.devin\.ai\/install\.sh \| bash/)
  assert.doesNotMatch(missingText, /Authentication|Not found on PATH|CLI\/|CLI—/, 'hides Auth and empty CLI row when banner covers missing CLI')
  assert.doesNotMatch(missingText, /Add account/, 'the account panel waits for the CLI')
  missingView.unmount()
})

test('AccountsPanel lists accounts with source and scheduling badges, and keeps the machine row label out of the stored profile', async () => {
  const { registered, mount, configureCalls } = loadClientPlugin({ language: 'zh-CN' })
  const slot = registered.get('settings.section')
  const view = mount(slot.Component, slot.meta.inject())
  await flush()
  const cards = findAll(view.tree, (node) => node.props?.className === 'dsh-dv-acc-card')
  assert.equal(cards.length, 2)
  assert.match(textOf(cards[0]), /本机本机登录P1/)
  assert.match(textOf(cards[1]), /工作号API KeyP2/)
  assert.match(textOf(cards[1]), /API Key …9f2c/)
  assert.match(textOf(view.tree), /可用 2 · 共 2 个/)
  assert.equal(findOne(view.tree, (node) => node.tag === 'button' && /使用本机登录/.test(textOf(node))), null, 'hidden while the machine row exists')

  const disable = findOne(cards[1], (node) => node.tag === 'button' && textOf(node) === '停用')
  disable.props.onClick()
  await flush()
  assert.deepEqual(configureCalls.at(-1).accounts, [
    { id: 'default', displayName: '', enabled: true, system: true, visibleModels: [], priority: 1, weight: 1 },
    { id: 'acc-work', displayName: '工作号', enabled: false, visibleModels: [], priority: 2, weight: 1 },
  ])

  const remove = () => findOne(view.tree, (node) => node.props?.['data-dv-account'] === 'acc-work')
  findOne(remove(), (node) => node.tag === 'button' && textOf(node) === '删除').props.onClick()
  await flush()
  findOne(remove(), (node) => node.tag === 'button' && textOf(node) === '确认删除').props.onClick()
  await flush()
  assert.deepEqual(configureCalls.at(-1).accounts.map((profile) => profile.id), ['default'])
  view.unmount()
})

test('Add account creates a sandboxed row, opens the browser sign-in, and submits the pasted code', async () => {
  const { registered, mount, configureCalls, accountCalls, clipboardWrites } = loadClientPlugin({ language: 'zh-CN', initialStatus: { accounts: [] } })
  const slot = registered.get('settings.section')
  const view = mount(slot.Component, slot.meta.inject())
  await flush()
  assert.match(textOf(view.tree), /还没有 Devin 账号/)
  const remark = findOne(view.tree, (node) => node.tag === 'input' && node.props['aria-label'] === '备注名称（可选）')
  remark.props.onChange({ target: { value: '  备用   号 ' } })
  await flush()
  findOne(view.tree, (node) => node.tag === 'button' && textOf(node) === '添加账号').props.onClick()
  await flush()
  await flush()
  const added = configureCalls.at(-1).accounts
  assert.equal(added.length, 1)
  assert.match(added[0].id, /^acc-[a-z0-9]{8}$/)
  assert.equal(added[0].displayName, '备用 号')
  assert.deepEqual(accountCalls[0], ['login', { accountId: added[0].id }])

  const ticket = findOne(view.tree, (node) => node.props?.['data-dv-ticket'] === added[0].id)
  assert.ok(ticket, 'the sign-in hand-off opens on the new card')
  assert.match(textOf(ticket), /https:\/\/app\.devin\.ai\/auth\/cli\/continue\?state=s1/)
  findOne(ticket, (node) => node.tag === 'button' && node.props['data-dv-copy'] === 'link').props.onClick()
  await flush()
  assert.deepEqual(clipboardWrites, ['https://app.devin.ai/auth/cli/continue?state=s1&prompt=select_account'])
  findOne(ticket, (node) => node.tag === 'input').props.onChange({ target: { value: ' code-123 ' } })
  await flush()
  findOne(view.tree, (node) => node.tag === 'button' && textOf(node) === '提交').props.onClick()
  await flush()
  await flush()
  assert.deepEqual(accountCalls[1], ['loginCode', { accountId: added[0].id, code: 'code-123' }])
  assert.equal(findOne(view.tree, (node) => node.props?.['data-dv-ticket'] === added[0].id), null)
  assert.match(textOf(view.tree), /已登录 new@example\.com · 读取到 169 个模型/)
  view.unmount()
})

test('An unsigned account accepts a pasted API key, and a rejected key shows the error without closing the field', async () => {
  const pending = makeAccount({ id: 'acc-new', signedIn: false, source: 'none', availableModels: [] })
  const { registered, mount, accountCalls } = loadClientPlugin({ language: 'zh-CN', initialStatus: { accounts: [pending] } })
  const slot = registered.get('settings.section')
  const view = mount(slot.Component, slot.meta.inject())
  await flush()
  const card = () => findOne(view.tree, (node) => node.props?.['data-dv-account'] === 'acc-new')
  assert.match(textOf(card()), /未命名未登录/)
  findOne(card(), (node) => node.tag === 'button' && textOf(node) === 'API Key').props.onClick()
  await flush()
  const field = () => findOne(card(), (node) => node.tag === 'input' && node.props.type === 'password')
  field().props.onChange({ target: { value: 'bad-key-0000' } })
  await flush()
  findOne(card(), (node) => node.tag === 'button' && textOf(node) === '保存').props.onClick()
  await flush()
  await flush()
  assert.match(textOf(card()), /Devin 账号认证失败/)
  assert.ok(field(), 'the key field stays open after a rejection')
  field().props.onChange({ target: { value: 'good-key-7777' } })
  await flush()
  findOne(card(), (node) => node.tag === 'button' && textOf(node) === '保存').props.onClick()
  await flush()
  await flush()
  assert.deepEqual(accountCalls.map((call) => call[1].apiKey), ['bad-key-0000', 'good-key-7777'])
  assert.match(textOf(card()), /API Key 已保存 · 读取到 169 个模型/)
  assert.equal(field(), null)
  view.unmount()
})

test('Use this machine\'s login adds the system row and refreshes its catalog; the editor saves scheduling', async () => {
  const warmups = []
  const { registered, mount, configureCalls } = loadClientPlugin({
    language: 'zh-CN',
    initialStatus: { accounts: [makeAccount({ id: 'acc-work', label: '工作号' })] },
    remoteService: { warmup: async (request) => {
      warmups.push(JSON.parse(JSON.stringify(request)))
      return makeDefaultStatus({ accounts: [makeAccount({ id: 'default', system: true, label: 'This Mac', source: 'system' }), makeAccount({ id: 'acc-work', label: '工作号' })] })
    }, },
  })
  const slot = registered.get('settings.section')
  const view = mount(slot.Component, slot.meta.inject())
  await flush()
  findOne(view.tree, (node) => node.tag === 'button' && textOf(node) === '使用本机登录').props.onClick()
  await flush()
  await flush()
  assert.deepEqual(configureCalls.at(-1).accounts[0], { id: 'default', system: true, displayName: '', enabled: true, visibleModels: [], priority: 1, weight: 1 })
  assert.deepEqual(warmups.at(-1), { accountId: 'default' })

  const work = findOne(view.tree, (node) => node.props?.['data-dv-account'] === 'acc-work')
  findOne(work, (node) => node.tag === 'button' && textOf(node) === '编辑').props.onClick()
  await flush()
  const editor = () => findOne(view.tree, (node) => node.props?.['data-dv-editor'] === 'acc-work')
  assert.ok(editor())
  findOne(editor(), (node) => node.tag === 'button' && node.props['aria-label'] === '降低优先级').props.onClick()
  await flush()
  const dialog = findOne(view.tree, (node) => node.props?.role === 'dialog')
  findOne(dialog, (node) => node.tag === 'button' && textOf(node) === '保存').props.onClick()
  await flush()
  await flush()
  assert.equal(configureCalls.at(-1).accounts.find((profile) => profile.id === 'acc-work').priority, 2)
  assert.equal(editor(), null, 'the editor closes after a successful save')
  view.unmount()
})

test('parseUsageRequest validates optional step-window hints', () => {
  assert.deepEqual(
    parseUsageRequest({
      sessionId: 'sess-1',
      hints: [{ startMs: 1000, endMs: 5000, snippet: '  hello world snippet  ' }],
    }),
    {
      sessionId: 'sess-1',
      hints: [{ startMs: 1000, endMs: 5000, snippet: 'hello world snippet' }],
    },
  )
  assert.throws(() => parseUsageRequest({ sessionId: 'sess-1', hints: [{ startMs: 5000, endMs: 1000 }] }), TypeError)
  assert.throws(() => parseUsageRequest({ sessionId: 'sess-1', hints: 'bad' }), TypeError)
})

test('DevinActivityPill and DevinUsagePill display real Devin telemetry and fall back cleanly on non-Devin sessions', async () => {
  const usageCalls = []
  const devinTelemetry = {
    steps: 72,
    llmMs: 1_750_900,
    toolMs: 280_500,
    ttftMs: 351_750,
    ttftSteps: 67,
    decodeMs: 1_408_100,
    decodeTokens: 160_477,
    uncachedInputTokens: 163_715,
    outputTokens: 160_477,
    cacheReadTokens: 25_887_413,
    cacheWriteTokens: 536_536,
    latestPrompt: { inputTokens: 1_098, outputTokens: 5_296, cacheReadTokens: 84_640, cacheWriteTokens: 0 },
  }
  const { registeredById, mount, store } = loadClientPlugin({
    language: 'zh-CN',
    remoteService: {
      usage: async (req) => {
        usageCalls.push(JSON.parse(JSON.stringify(req)))
        return { session: null, telemetry: devinTelemetry, status: makeDefaultStatus() }
      },
    },
  })
  const actSlot = registeredById.get('conversation.composer.dock:activity')
  const useSlot = registeredById.get('conversation.composer.dock:usage')
  assert.ok(actSlot && useSlot, 'both composer dock entries should register')
  assert.equal(actSlot.meta.priority, -10)
  assert.equal(useSlot.meta.priority, -10)

  const settledNodes = [{
    kind: 'assistant',
    turn: 1,
    step: 1,
    time: 1795926269290,
    requestConfig: { provider: 'devin', model: 'claude-fable-5-2' },
    timing: { stepStartTime: 1795924292124, firstTokenTime: 1795924298224, completedTime: 1795926269290 },
    blocks: [{ kind: 'text', text: '两个功能都在插件 dsh-ace 里，设计本身扎实。' }],
    usage: { inputTokens: 547_634, outputTokens: 9_252, cacheReadTokens: 530_115, cacheWriteTokens: 17_432 },
  }]
  const useChat = (selector) => selector({ legacy: { nodes: settledNodes } })
  const useProjection = (key) => {
    if (key === 'sessionStats') return { turns: 1, steps: 1, llmMs: 1_977_166, toolMs: 0, ttftMs: 6_100, ttftSteps: 1, decodeMs: 1_971_066, decodeTokens: 9_252 }
    if (key === 'tokenUsage') return { uncachedInputTokens: 547_634, outputTokens: 9_252, cacheReadTokens: 530_115, cacheWriteTokens: 17_432 }
    if (key === 'modelSelection') return { lastUsed: { provider: 'devin', model: 'claude-fable-5-2' } }
    return undefined
  }
  const useSession = (selector) => selector({ running: false })

  const actView = mount(actSlot.Component, {
    ...actSlot.meta.inject('sess-devin'),
    useChat,
    useProjection,
    useSession,
  })
  const useView = mount(useSlot.Component, {
    ...useSlot.meta.inject('sess-devin'),
    useChat,
    useProjection,
    useSession,
  })
  await flush()
  await flush()

  assert.equal(usageCalls.length, 1, 'shared telemetry hub coalesces dock RPCs')
  assert.equal(usageCalls[0].hints.length, 1)
  assert.match(textOf(actView.tree), /1 轮 1 步/)
  assert.doesNotMatch(textOf(actView.tree), /72 步/, 'internal inference calls are not DSH steps')
  assert.match(textOf(actView.tree), /114 tok\/s/)
  assert.match(textOf(useView.tree), /91K tok/)
  assert.match(textOf(useView.tree), /缓存命中 99%/)
  assert.doesNotMatch(textOf(useView.tree), /26\.7M/, 'the face is one request, not the internal-loop sum')

  // Open the activity dialog and verify Model time, Tool time, TTFT, and TPS
  findOne(actView.tree, (node) => node.tag === 'button').props.onClick()
  await flush()
  const dialogText = textOf(actView.tree)
  assert.match(dialogText, /内部调用.*72/)
  assert.match(dialogText, /模型用时.*29分11秒/)
  assert.match(dialogText, /工具用时.*4分41秒/)
  assert.match(dialogText, /首 token 平均.*5\.3秒/)
  assert.match(dialogText, /输出速度.*114 tok\/s/)
  findOne(useView.tree, (node) => node.tag === 'button').props.onClick()
  await flush()
  const usageDialog = textOf(useView.tree)
  assert.match(usageDialog, /累计计费/)
  assert.match(usageDialog, /26,748,141 tok/)
  assert.match(usageDialog, /72 次内部调用/)
  actView.unmount()
  useView.unmount()

  // Non-Devin session: zero RPC calls and native DSH stats/usage rendered unchanged
  store.setCurrent({ provider: 'deepseek', model: 'deepseek-chat' })
  const beforeCalls = usageCalls.length
  const nonDevinAct = mount(actSlot.Component, {
    ...actSlot.meta.inject('sess-other'),
    useChat: (selector) => selector({ legacy: { nodes: [] } }),
    useProjection: (key) => {
      if (key === 'sessionStats') return { turns: 2, steps: 4, llmMs: 12_000, toolMs: 3_000, ttftMs: 2_000, ttftSteps: 4, decodeMs: 10_000, decodeTokens: 500 }
      if (key === 'modelSelection') return { lastUsed: { provider: 'deepseek', model: 'deepseek-chat' } }
      return undefined
    },
    useSession,
  })
  await flush()
  assert.equal(usageCalls.length, beforeCalls, 'non-Devin session never polls devinAcp/usage')
  assert.match(textOf(nonDevinAct.tree), /2 轮 4 步/)
  assert.match(textOf(nonDevinAct.tree), /50 tok\/s/)
  nonDevinAct.unmount()
})

test('FusionPanel manages custom Proxy Fusion presets and official ACP Fusion pairings, and StatusPill splits Lead/Sidekick usage', async () => {
  // 1. Proxy mode: create, toggle, edit, and delete a custom Fusion preset
  const proxyHarness = loadClientPlugin({
    language: 'zh-CN',
    initialStatus: {
      engineMode: 'proxy',
      fusionPresets: [],
    },
  })
  const proxySlot = proxyHarness.registered.get('settings.section')
  const proxyView = proxyHarness.mount(proxySlot.Component, proxySlot.meta.inject())
  await flush()

  const panelProxy = findOne(proxyView.tree, (node) => node.props?.['data-dv-fusion-panel'] === 'proxy')
  assert.ok(panelProxy, 'Proxy FusionPanel mounts when engineMode is proxy')
  assert.match(textOf(panelProxy), /Proxy Fusion 自定义组合/)
  assert.match(textOf(panelProxy), /尚未添加自定义组合/)

  findOne(panelProxy, (node) => node.tag === 'button' && textOf(node) === '新建组合').props.onClick()
  await flush()
  const modal = () => findOne(proxyView.tree, (node) => node.props?.['data-dv-fusion-modal'] === 'true')
  assert.ok(modal())
  assert.equal(findOne(modal(), (node) => node.tag === 'input' && node.props['aria-label'] === '副手最大步数'), null, 'Sidekick runs automatically without manual step cap input')
  findOne(modal(), (node) => node.tag === 'input' && node.props['aria-label'] === '组合名称').props.onChange({ target: { value: 'Sonnet + SWE' } })
  findOne(modal(), (node) => node.tag === 'select' && node.props['aria-label'] === '主模型').props.onChange({ target: { value: 'claude-sonnet-4-6' } })
  findOne(modal(), (node) => node.tag === 'select' && node.props['aria-label'] === '主模型思考强度').props.onChange({ target: { value: 'high' } })
  findOne(modal(), (node) => node.tag === 'select' && node.props['aria-label'] === '副手模型').props.onChange({ target: { value: 'swe-1-6-fast' } })
  findOne(modal(), (node) => node.tag === 'textarea').props.onChange({ target: { value: 'Run tests' } })
  await flush()

  const dialog = findOne(proxyView.tree, (node) => node.props?.role === 'dialog')
  findOne(dialog, (node) => node.tag === 'button' && textOf(node) === '保存组合').props.onClick()
  await flush()
  await flush()

  assert.deepEqual(proxyHarness.configureCalls.at(-1), {
    fusionPresets: [{
      id: '',
      name: 'Sonnet + SWE',
      leadModel: 'claude-sonnet-4-6',
      leadEffort: 'high',
      sidekickModel: 'swe-1-6-fast',
      sidekickPrompt: 'Run tests',
      enabled: true,
    }],
  })

  // Render an existing preset card and test toggle + edit + remove
  proxyView.unmount()
  const seededProxy = loadClientPlugin({
    language: 'zh-CN',
    initialStatus: {
      engineMode: 'proxy',
      fusionPresets: [{
        id: 'custom-fusion-sonnet-swe',
        name: 'Sonnet + SWE',
        leadModel: 'claude-sonnet-4-6',
        leadEffort: 'high',
        sidekickModel: 'swe-1-6-fast',
        maxSidekickSteps: 6,
        enabled: true,
      }],
    },
  })
  const seededView = seededProxy.mount(seededProxy.registered.get('settings.section').Component, seededProxy.registered.get('settings.section').meta.inject())
  await flush()
  const card = findOne(seededView.tree, (node) => node.props?.['data-dv-fusion'] === 'custom-fusion-sonnet-swe')
  assert.ok(card)
  findOne(card, (node) => node.tag === 'button' && textOf(node) === '停用').props.onClick()
  await flush()
  assert.equal(seededProxy.configureCalls.at(-1).fusionPresets[0].enabled, false)
  findOne(card, (node) => node.tag === 'button' && textOf(node) === '删除').props.onClick()
  await flush()
  assert.deepEqual(seededProxy.configureCalls.at(-1).fusionPresets, [])
  seededView.unmount()

  // 2. Native ACP mode: official Fusion Lead + Sidekick quick-add selector
  const officialStatus = makeDefaultStatus()
  const officialModels = [
    ...officialStatus.availableModels,
    {
      id: 'fusion-claude-opus-5-5-medium-sidekick-swe-2-1-medium',
      name: 'Fusion (Claude Opus 5.5 Medium + SWE-2.1 Medium)',
      rawName: 'Fusion (Claude Opus 5.5 Medium + SWE-2.1 Medium)',
      family: 'fusion',
      tier: 'flagship',
      summary: 'Official Fusion',
      contextWindow: 1_000_000,
      efforts: [],
      enabled: false,
    },
  ]
  const nativeHarness = loadClientPlugin({
    language: 'zh-CN',
    initialStatus: {
      engineMode: 'native',
      visibleModels: ['swe-1-6'],
      availableModels: officialModels,
      models: officialModels.filter(m => m.id === 'swe-1-6'),
    },
  })
  const nativeSlot = nativeHarness.registered.get('settings.section')
  const nativeView = nativeHarness.mount(nativeSlot.Component, nativeSlot.meta.inject())
  await flush()
  const nativePanel = findOne(nativeView.tree, (node) => node.props?.['data-dv-fusion-panel'] === 'native')
  assert.ok(nativePanel)
  findOne(nativePanel, (node) => node.tag === 'button' && textOf(node) === '添加到模型列表').props.onClick()
  await flush()
  assert.deepEqual(nativeHarness.configureCalls.at(-1), {
    visibleModels: ['swe-1-6', 'fusion-claude-opus-5-5-medium-sidekick-swe-2-1-medium'],
  })
  nativeView.unmount()

  // 3. StatusPill popover renders Lead and Sidekick usage split when session.fusion exists
  const pillHarness = loadClientPlugin({
    language: 'zh-CN',
    remoteService: {
      usage: async () => ({
        session: {
          sessionId: 'sess-fusion-ui',
          model: 'custom-fusion-sonnet-swe',
          mode: 'proxy',
          accountId: 'default',
          inputTokens: 4_000,
          outputTokens: 1_000,
          reasoningTokens: 0,
          cacheReadTokens: 15_000,
          totalTokens: 20_000,
          contextTokens: 12_000,
          billedTokens: 20_000,
          internalCalls: 4,
          turns: 2,
          updatedAt: new Date(FIXED_NOW).toISOString(),
          fusion: {
            presetId: 'custom-fusion-sonnet-swe',
            presetName: 'Sonnet + SWE',
            leadModel: 'claude-opus-5-5',
            sidekickModel: 'swe-2-1',
            leadInputTokens: 2_000,
            leadOutputTokens: 500,
            leadCacheReadTokens: 7_500,
            leadTurns: 2,
            sidekickInputTokens: 2_000,
            sidekickOutputTokens: 500,
            sidekickCacheReadTokens: 7_500,
            sidekickTurns: 2,
          },
        },
        telemetry: null,
        cache: {
          expiresAt: new Date(FIXED_NOW + 240_000).toISOString(),
          ttlMs: 300_000,
          updatedAt: new Date(FIXED_NOW).toISOString(),
          source: 'default',
          model: 'claude-opus-5-5',
        },
        status: makeDefaultStatus({ engineMode: 'proxy' }),
        quota: null,
      }),
    },
  })
  const pillSlot = pillHarness.registered.get('conversation.input.right')
  const pillView = pillHarness.mount(pillSlot.Component, pillSlot.meta.inject('sess-fusion-ui'))
  await flush()
  await flush()
  findOne(pillView.tree, (node) => node.tag === 'button').props.onClick()
  await flush()
  const popoverText = textOf(findOne(pillView.tree, (node) => node.props?.role === 'dialog'))
  assert.match(popoverText, /主模型.*claude-opus-5-5.*10K.*2 次/)
  assert.match(popoverText, /副手.*swe-2-1.*10K.*2 次.*50%/)
  pillView.unmount()
})

test('SettingsCard shows Cache keepalive row only in proxy mode and StatusPill surfaces keepalive status', async () => {
  const nativeSettings = loadClientPlugin({
    language: 'zh-CN',
    initialStatus: { engineMode: 'native', cacheKeepalive: '30m' },
  })
  const nativeSlot = nativeSettings.registered.get('settings.section')
  const nativeView = nativeSettings.mount(nativeSlot.Component, nativeSlot.meta.inject())
  await flush()
  assert.equal(findOne(nativeView.tree, (node) => node.tag === 'button' && /缓存保活/.test(textOf(node))), null, 'native ACP mode hides proxy keepalive setting')
  nativeView.unmount()

  const proxySettings = loadClientPlugin({
    language: 'zh-CN',
    initialStatus: { engineMode: 'proxy', cacheKeepalive: '30m' },
  })
  const secSlot = proxySettings.registered.get('settings.section')
  const secView = proxySettings.mount(secSlot.Component, secSlot.meta.inject())
  await flush()
  const mainCard = () => findOne(secView.tree, (node) => node.props?.className === 'dsh-dv-card')
  const kaBtn = findOne(mainCard(), (node) => node.tag === 'button' && /缓存保活/.test(textOf(node)))
  assert.ok(kaBtn, 'Cache keepalive row renders in proxy mode')
  assert.match(textOf(kaBtn), /30 分钟/)
  kaBtn.props.onClick()
  await flush()
  const kaOpts = findAll(mainCard(), (node) => node.tag === 'button' && /dsh-dv-option/.test(node.props?.className || ''))
  assert.deepEqual(kaOpts.map((node) => textOf(node)), ['关闭', '30 分钟', '2 小时', '一直保活'])
  kaOpts.find((node) => textOf(node) === '一直保活').props.onClick()
  await flush()
  assert.deepEqual(proxySettings.configureCalls.at(-1), { cacheKeepalive: 'always' })
  secView.unmount()

  const kaPill = loadClientPlugin({
    language: 'zh-CN',
    remoteService: {
      usage: async ({ sessionId }) => ({
        session: {
          sessionId,
          model: 'swe-2-1',
          mode: 'proxy',
          accountId: 'default',
          inputTokens: 20_000,
          outputTokens: 500,
          reasoningTokens: 0,
          cacheReadTokens: 15_000,
          totalTokens: 35_500,
          contextTokens: 20_000,
          turns: 1,
          updatedAt: new Date(FIXED_NOW).toISOString(),
        },
        cache: {
          expiresAt: new Date(FIXED_NOW + 275_000).toISOString(),
          ttlMs: 300_000,
          updatedAt: new Date(FIXED_NOW).toISOString(),
          source: 'default',
          model: 'swe-2-1',
          keepalive: true,
          pings: 2,
        },
        status: makeDefaultStatus({ engineMode: 'proxy', cacheKeepalive: 'always' }),
      }),
    },
  })
  const pillSlot = kaPill.registered.get('conversation.input.right')
  const pillView = kaPill.mount(pillSlot.Component, pillSlot.meta.inject('sess-ka-ui'))
  await flush()
  const button = findOne(pillView.tree, (node) => node.tag === 'button')
  assert.equal(textOf(button), '20K· 4:35', 'capsule body stays compact')
  assert.match(button.props.title, /缓存有效: 4 分 35 秒 · 已续期 2 次/)
  button.props.onClick()
  await flush()
  const dialogText = textOf(findOne(pillView.tree, (node) => node.props?.role === 'dialog'))
  assert.match(dialogText, /缓存有效4 分 35 秒 · 已续期 2 次/)
  pillView.unmount()
})
