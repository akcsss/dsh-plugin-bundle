import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { Config } from '../lib/config.js'
import { parseGrowthGroups, runGrowthAutoCycle } from '../lib/growth-plan.js'
import { DumateRuntime } from '../lib/runtime.js'
import { INVOCATIONS } from '../lib/remote.js'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const libClientPath = join(root, 'lib', 'client.js')
const srcClientPath = join(root, 'src', 'client.js')

function clientBundleFromSrc() {
  return `;(() => {\n${readFileSync(srcClientPath, 'utf8')}\n})();\n`
}

function createMiniReact() {
  let active = null
  const flatten = (items, out = []) => {
    for (const item of items) {
      if (Array.isArray(item)) flatten(item, out)
      else if (item !== null && item !== undefined && typeof item !== 'boolean') out.push(item)
    }
    return out
  }
  const depsEqual = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]))
  const React = {
    createElement(type, props, ...children) {
      const flat = flatten(children)
      const nextProps = { ...(props || {}) }
      if (flat.length > 0) nextProps.children = flat
      return { __vnode: true, type, props: nextProps }
    },
    useState(initial) {
      const inst = active
      const idx = inst.hookIndex++
      if (!(idx in inst.hooks)) inst.hooks[idx] = { value: typeof initial === 'function' ? initial() : initial }
      const slot = inst.hooks[idx]
      const setState = (next) => {
        const val = typeof next === 'function' ? next(slot.value) : next
        if (!Object.is(val, slot.value)) {
          slot.value = val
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
      const inst = active
      React.useEffect(() => subscribe(() => inst.root.render()), [subscribe])
      return getSnapshot()
    },
  }
  function mount(Component, initialProps) {
    const rootInst = {
      props: initialProps,
      instances: new Map(),
      pendingEffects: [],
      tree: null,
      render() {
        const renderVNode = (vnode, path) => {
          if (vnode === null || vnode === undefined || typeof vnode === 'boolean') return null
          if (typeof vnode === 'string' || typeof vnode === 'number') return String(vnode)
          if (!vnode.__vnode) return null
          if (typeof vnode.type === 'function') {
            let inst = rootInst.instances.get(path)
            if (!inst) {
              inst = { hooks: [], hookIndex: 0, root: rootInst }
              rootInst.instances.set(path, inst)
            }
            const prev = active
            active = inst
            inst.hookIndex = 0
            const rendered = vnode.type(vnode.props)
            active = prev
            return renderVNode(rendered, `${path}>f`)
          }
          const children = (vnode.props.children || []).map((c, i) => renderVNode(c, `${path}/${i}`)).filter(c => c !== null)
          return { tag: vnode.type, props: vnode.props, children }
        }
        rootInst.tree = renderVNode(React.createElement(Component, rootInst.props), 'root')
        while (rootInst.pendingEffects.length > 0) {
          for (const fn of rootInst.pendingEffects.splice(0)) fn()
        }
        return rootInst.tree
      },
      unmount() {
        for (const inst of rootInst.instances.values()) {
          for (const hook of inst.hooks) if (hook && typeof hook.cleanup === 'function') hook.cleanup()
        }
      },
    }
    rootInst.render()
    return rootInst
  }
  return { React, mount }
}

const textOf = (n) => (n == null ? '' : typeof n === 'string' ? n : (n.children || []).map(textOf).join(''))
const flush = async () => { await new Promise(r => setTimeout(r, 0)) }
function findNodes(node, pred, out = []) {
  if (!node || typeof node !== 'object') return out
  if (pred(node)) out.push(node)
  for (const child of node.children || []) findNodes(child, pred, out)
  return out
}

test('runtime manages status, cookie import, check-in, model selection, and logout without leaking secrets', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dumate-rt-test-'))
  const sessionPath = join(dir, 'session.json')
  let modelsUpdatedCount = 0
  try {
    const rt = new DumateRuntime(
      Config({ userDataDir: join(dir, 'missing-desktop') }),
      async () => undefined,
      {
        sessionPath,
        onModelsChanged: () => { modelsUpdatedCount += 1 },
        fetchGatewayToken: async () => ({
          token: 'secret-gateway-bearer-token',
          expiresAt: Date.now() + 3_600_000,
          accountName: '测试用户',
          source: 'manual',
        }),
        fetchAccountLabel: async () => '测试用户',
        fetchPointsOverview: async () => ({ available: 1280, total: 2000, used: 720 }),
        fetchDailyBonusInfo: async () => ({ hasIssued: false, totalTimes: 6 }),
        claimDailyBonus: async () => ({ ok: true, hasIssued: true, totalTimes: 7, message: '签到成功（累计 7 天）' }),
      },
    )

    const initial = rt.status()
    assert.equal(initial.state, 'signed-out')
    assert.equal(initial.signedIn, false)
    assert.equal(initial.availableModels.length > 0, true)

    const afterImport = await rt.importCookie('bce-sessionid=super-secret-sid; bce-user-info=csrf-val')
    assert.equal(afterImport.state, 'ready')
    assert.equal(afterImport.signedIn, true)
    assert.equal(afterImport.accountName, '测试用户')
    assert.equal(afterImport.credentialSource, 'browser')
    assert.equal(afterImport.points.available, 1280)
    assert.equal(afterImport.checkin.hasIssued, false)
    assert.equal(afterImport.checkin.totalTimes, 6)
    const serialized = JSON.stringify(afterImport)
    assert.doesNotMatch(serialized, /super-secret-sid/)
    assert.doesNotMatch(serialized, /secret-gateway-bearer-token/)

    const checkinRun = await rt.checkin()
    assert.equal(checkinRun.ok, true)
    assert.equal(checkinRun.status.checkin.hasIssued, true)
    assert.equal(checkinRun.status.checkin.totalTimes, 7)

    const configured = rt.configure({
      showRateInModelName: false,
      autoCheckin: false,
      enabledModelIds: ['qwen3.5-35b-a3b', 'deepseek-v4-pro'],
    })
    assert.equal(configured.showRateInModelName, false)
    assert.equal(configured.checkin.autoCheckin, false)
    assert.deepEqual(configured.availableModels.filter(m => m.enabled).map(m => m.id), ['qwen3.5-35b-a3b', 'deepseek-v4-pro'])
    assert.equal(modelsUpdatedCount >= 2, true)

    const afterLogout = rt.logout()
    assert.equal(afterLogout.signedIn, false)
    assert.equal(afterLogout.state, 'signed-out')
    assert.equal(existsSync(sessionPath), false)

    // BDUSS cookie with leading "Cookie:" prefix must persist and survive reload.
    const afterBduss = await rt.importCookie('Cookie: BDUSS=bduss-secret-val; bce-user-info=csrf-val')
    assert.equal(afterBduss.signedIn, true)
    assert.equal(afterBduss.state, 'ready')
    assert.equal(afterBduss.credentialSource, 'browser')
    assert.equal(rt.status().signedIn, true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('config marks manualCookie as secret and browser login cancel/retry does not race', async () => {
  assert.equal(Config.dict.manualCookie.meta.role, 'secret')

  const dir = mkdtempSync(join(tmpdir(), 'dumate-race-test-'))
  const sessionPath = join(dir, 'session.json')
  try {
    let callNum = 0
    let rejectFirst = null
    let resolveSecond = null
    const rt = new DumateRuntime(
      Config({ userDataDir: join(dir, 'missing-desktop') }),
      async () => undefined,
      {
        sessionPath,
        loginWithBrowser: async () => {
          callNum += 1
          if (callNum === 1) {
            return await new Promise((_res, rej) => { rejectFirst = rej })
          }
          return await new Promise((res) => { resolveSecond = res })
        },
        abortBrowserLogin: () => {},
        fetchGatewayToken: async () => ({
          token: 'tok',
          expiresAt: Date.now() + 600_000,
          accountName: '新账号',
          source: 'browser',
        }),
        fetchAccountLabel: async () => '新账号',
        fetchPointsOverview: async () => undefined,
        fetchDailyBonusInfo: async () => undefined,
      },
    )

    assert.equal(rt.beginBrowserLogin().state, 'pending')
    rt.cancelBrowserLogin()
    assert.equal(rt.loginStatus().state, 'cancelled')
    // Start second login before first task rejects.
    assert.equal(rt.beginBrowserLogin().state, 'pending')
    rejectFirst(new Error('百度账号登录已取消'))
    await flush()
    // Cancelled first task must NOT overwrite second pending login!
    assert.equal(rt.loginStatus().state, 'pending')
    resolveSecond({ ok: true, accountName: '新账号', message: '登录成功' })
    await flush()
    await flush()
    assert.equal(rt.loginStatus().state, 'ok')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('composed lib/client.js requires only react, mounts all 4 UI slots, and supports full panel workflow', async () => {
  assert.equal(existsSync(libClientPath), true)
  assert.equal(readFileSync(libClientPath, 'utf8'), clientBundleFromSrc())

  const dir = mkdtempSync(join(tmpdir(), 'dumate-ui-test-'))
  const sessionPath = join(dir, 'session.json')
  try {
    const rt = new DumateRuntime(
      Config({ userDataDir: join(dir, 'missing-desktop') }),
      async () => undefined,
      {
        sessionPath,
        fetchGatewayToken: async () => ({
          token: 'secret-token',
          expiresAt: Date.now() + 3_600_000,
          accountName: '搭子测试号',
          source: 'manual',
        }),
        fetchAccountLabel: async () => '搭子测试号',
        fetchPointsOverview: async () => ({ available: 888, total: 1000, used: 112 }),
        fetchDailyBonusInfo: async () => ({ hasIssued: false, totalTimes: 3 }),
        claimDailyBonus: async () => ({ ok: true, hasIssued: true, totalTimes: 4, message: '签到成功（累计 4 天）' }),
      },
    )
    await rt.importCookie('bce-sessionid=sid123; bce-user-info=csrf456')

    const { React, mount } = createMiniReact()
    let spec = null
    const docListeners = []
    const sandbox = {
      window: {
        __ModuleLoader__: { load(s) { spec = s } },
        innerWidth: 1280,
        innerHeight: 800,
        addEventListener() {},
        removeEventListener() {},
      },
      document: {
        addEventListener(type, fn, capture) { docListeners.push({ type, fn, capture: !!capture }) },
        removeEventListener(type, fn, capture) {
          const idx = docListeners.findIndex(l => l.type === type && l.fn === fn && l.capture === !!capture)
          if (idx >= 0) docListeners.splice(idx, 1)
        },
      },
      navigator: { language: 'zh-CN' },
      Date,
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
      Intl,
      Set,
      setTimeout,
      clearTimeout,
      setInterval() { return {} },
      clearInterval() {},
    }
    vm.runInNewContext(readFileSync(libClientPath, 'utf8'), sandbox, { filename: libClientPath })
    assert.equal(spec.id, 'dsh-llm-dumate')

    // Strictly allow ONLY `react` (proving zero host primitive package dependency).
    const plugin = spec.factory((pkg) => {
      if (pkg === 'react') return React
      throw new Error(`Disallowed require(${pkg})`)
    })

    const slots = new Map()
    let mountedDescriptors = null
    const configureCalls = []
    let currentGrowth = {
      ok: true,
      enabled: true,
      remainingDraws: 1,
      groups: [
        {
          groupCode: 'starter',
          groupName: '搭子初启',
          bonusRewardCount: 1,
          bonusRewardPoints: 0,
          tasks: [
            { taskId: 7, taskType: 'QUERY_INPUT', groupCode: 'starter', groupName: '搭子初启', title: '文件生成', subTitle: '帮你搞定PPT', query: '做一份PPT', rewardCount: 0, rewardPoints: 0, repeatCount: 1, completedCount: 0, done: false, automatable: true },
          ],
        },
        {
          groupCode: 'daily',
          groupName: '每日推荐任务',
          bonusRewardCount: 0,
          bonusRewardPoints: 0,
          tasks: [
            { taskId: 9, taskType: 'DUAL_LOGIN', groupCode: 'daily', groupName: '每日推荐任务', title: '下载并登录手机端', subTitle: '+1000积分', query: '', rewardCount: 1, rewardPoints: 1000, repeatCount: 1, completedCount: 0, done: false, automatable: false },
          ],
        },
      ],
      tasks: [
        { taskId: 7, taskType: 'QUERY_INPUT', groupCode: 'starter', groupName: '搭子初启', title: '文件生成', subTitle: '帮你搞定PPT', query: '做一份PPT', rewardCount: 0, rewardPoints: 0, repeatCount: 1, completedCount: 0, done: false, automatable: true },
        { taskId: 9, taskType: 'DUAL_LOGIN', groupCode: 'daily', groupName: '每日推荐任务', title: '下载并登录手机端', subTitle: '+1000积分', query: '', rewardCount: 1, rewardPoints: 1000, repeatCount: 1, completedCount: 0, done: false, automatable: false },
      ],
      automatablePendingCount: 1,
      myPrizes: [],
      checkedAt: new Date().toISOString(),
    }

    const remoteService = {
      status: async () => rt.status(),
      warmup: async () => await rt.warmup(),
      configure: async (patch) => {
        configureCalls.push(patch)
        return rt.configure(patch)
      },
      beginLogin: async () => rt.beginBrowserLogin(),
      loginStatus: async () => rt.loginStatus(),
      cancelLogin: async () => rt.cancelBrowserLogin(),
      importCookie: async (req) => await rt.importCookie(req.cookie),
      logout: async () => rt.logout(),
      checkin: async () => await rt.checkin(),
      growthPlan: async () => currentGrowth,
      runGrowthTasks: async () => {
        currentGrowth = {
          ...currentGrowth,
          remainingDraws: 2,
          automatablePendingCount: 0,
          tasks: currentGrowth.tasks.map(t => (t.taskId === 7 ? { ...t, done: true, completedCount: 1 } : t)),
        }
        return {
          ok: true,
          doneCount: 1,
          alreadyCount: 0,
          failCount: 0,
          skippedCount: 1,
          drawsDelta: 1,
          results: [{ taskId: 7, title: '文件生成', taskType: 'QUERY_INPUT', ok: true, message: '已完成' }],
          snapshot: currentGrowth,
          message: '完成 1 项任务，抽奖次数 +1',
          status: rt.status(),
        }
      },
      drawGrowthPrize: async () => {
        currentGrowth = {
          ...currentGrowth,
          remainingDraws: Math.max(0, currentGrowth.remainingDraws - 1),
          myPrizes: [{ prizeName: '500积分', prizeType: 'POINTS' }],
        }
        return {
          ok: true,
          prizeName: '500积分',
          prizeType: 'POINTS',
          message: '恭喜抽中「500积分」！奖励已发放到账号',
          snapshot: currentGrowth,
          status: rt.status(),
        }
      },
      runGrowthAuto: async () => {
        currentGrowth = {
          ...currentGrowth,
          remainingDraws: 0,
          automatablePendingCount: 0,
          tasks: currentGrowth.tasks.map(t => (t.taskId === 7 ? { ...t, done: true, completedCount: 1 } : t)),
          myPrizes: [
            { prizeName: '500积分', prizeType: 'POINTS' },
            { prizeName: '10积分', prizeType: 'POINTS' },
            { prizeName: '10积分', prizeType: 'POINTS' },
          ],
        }
        return {
          ok: true,
          tasksDoneCount: 1,
          tasksFailedCount: 0,
          drawsCount: 2,
          prizesWon: [{ prizeName: '500积分' }, { prizeName: '10积分' }],
          pointsDelta: 510,
          snapshot: currentGrowth,
          message: '完成 1 项任务 · 自动抽奖 2 次（500积分、10积分）· 净增 +510 积分',
          at: new Date().toISOString(),
          status: rt.status(),
        }
      },
    }

    let currentModel = { provider: 'dumate', model: 'qwen3.5-35b-a3b' }
    const subs = new Set()
    const modelStore = {
      getSnapshot: () => ({ current: currentModel }),
      subscribe: (fn) => { subs.add(fn); return () => subs.delete(fn) },
    }
    const localeService = {
      getLocale: () => ({ active: 'zh', revision: 1 }),
      getSnapshot: () => ({ active: 'zh', revision: 1 }),
      subscribe: () => () => {},
    }

    const ctx = {
      remote: { $mount(info) { mountedDescriptors = info } },
      slots: {
        inject(_slot, factory) { factory(); return () => {} },
        register(meta, Component) { slots.set(meta.name, { meta, Component }); return () => {} },
      },
      modelDirectories: { directoryFor: () => ({ store: modelStore }) },
      get(key) {
        if (key === 'remote.dumateProvider') return remoteService
        if (key === 'locale') return localeService
        return undefined
      },
      effect(fn) { return fn() },
      inject(_deps, cb) { cb(ctx) },
    }

    plugin.apply(ctx)
    assert.equal(mountedDescriptors.package, 'dsh-llm-dumate')
    assert.equal(mountedDescriptors.descriptors.length, INVOCATIONS.length)
    assert.equal(slots.has('settings.section'), true)
    assert.equal(slots.has('settings.section.icon'), true)
    assert.equal(slots.has('settings.models.provider-card'), true)
    assert.equal(slots.has('conversation.input.right'), true)

    // Render sidebar icon
    const iconSlot = slots.get('settings.section.icon')
    const iconRoot = mount(iconSlot.Component, { size: 16, active: true })
    assert.equal(iconRoot.tree.tag, 'svg')

    // Render Settings section with portal support
    const settingsSlot = slots.get('settings.section')
    assert.equal(settingsSlot.meta.id, 'dumate')
    assert.equal(settingsSlot.meta.label(), '百度搭子')
    let portalRenderCount = 0
    const FakePortal = (p) => { portalRenderCount += 1; return React.createElement('div', { 'data-portal': 'true' }, p.children) }
    const useDocumentPortal = () => FakePortal
    const settingsRoot = mount(settingsSlot.Component, { ...settingsSlot.meta.inject(), useDocumentPortal })
    await flush()
    await flush()
    await flush()

    const totalModels = rt.status().availableModels.length
    assert.equal(totalModels, 15)
    const initialText = textOf(settingsRoot.tree)
    assert.match(initialText, /百度搭子/)
    assert.match(initialText, /搭子测试号/)
    assert.match(initialText, /888 积分/)
    assert.match(initialText, /今日待签到/)
    assert.match(initialText, new RegExp(`全部 ${totalModels} 个模型`))
    assert.match(initialText, /qwen3\.5-35b-a3b/)
    assert.match(initialText, /qwen4-max/)
    assert.match(initialText, /深度思考/)
    assert.match(initialText, /同步目录/)
    assert.match(initialText, /成长计划与抽奖/)
    assert.match(initialText, /自动做任务并抽奖/)
    assert.match(initialText, /文件生成/)
    assert.match(initialText, /立即全自动执行/)
    assert.doesNotMatch(initialText, /需客户端 \/ 手动完成的任务/)

    // Run full-auto growth cycle (tasks + all draws) and verify grouped prizes & cleared state
    const runAutoBtn = findNodes(settingsRoot.tree, n => n.tag === 'button' && textOf(n).includes('立即全自动执行'))[0]
    assert.ok(runAutoBtn)
    runAutoBtn.props.onClick()
    await flush()
    await flush()
    const afterAutoText = textOf(settingsRoot.tree)
    assert.match(afterAutoText, /完成 1 项任务 · 自动抽奖 2 次/)
    assert.match(afterAutoText, /已全部清空/)
    assert.match(afterAutoText, /10积分 ×2/)

    // Toggle "自动做任务并抽奖" switch off and verify configure call
    const autoGrowthSwitch = findNodes(settingsRoot.tree, n => n.tag === 'button' && n.props?.role === 'switch' && n.props?.['aria-label'] === '自动做任务并抽奖')[0]
    assert.ok(autoGrowthSwitch)
    assert.equal(autoGrowthSwitch.props['aria-checked'], true)
    autoGrowthSwitch.props.onClick()
    await flush()
    await flush()
    assert.deepEqual(JSON.parse(JSON.stringify(configureCalls.shift())), { autoGrowthPlan: false })

    // Click "立即签到" and verify check-in state updates & button switches to "重新检查"
    const checkinBtn = findNodes(settingsRoot.tree, n => n.tag === 'button' && textOf(n).includes('立即签到'))[0]
    assert.ok(checkinBtn)
    checkinBtn.props.onClick()
    await flush()
    await flush()
    assert.match(textOf(settingsRoot.tree), /今日已签 · 累计 4 天/)
    assert.match(textOf(settingsRoot.tree), /重新检查/)

    // Toggle "启动自动签到" switch
    const autoSwitch = findNodes(settingsRoot.tree, n => n.tag === 'button' && n.props?.role === 'switch' && n.props?.['aria-label'] === '启动自动签到')[0]
    assert.ok(autoSwitch)
    assert.equal(autoSwitch.props['aria-checked'], true)
    autoSwitch.props.onClick()
    await flush()
    await flush()
    assert.deepEqual(JSON.parse(JSON.stringify(configureCalls[0])), { autoCheckin: false })

    // Open model selection modal, verify portalled & capture-phase Escape stops propagation
    const selectModelsBtn = findNodes(settingsRoot.tree, n => n.tag === 'button' && textOf(n).trim() === '选择模型')[0]
    assert.ok(selectModelsBtn)
    selectModelsBtn.props.onClick()
    await flush()
    const dialogs = findNodes(settingsRoot.tree, n => n.tag === 'div' && n.props?.role === 'dialog')
    assert.equal(dialogs.length, 1)
    assert.equal(portalRenderCount >= 1, true)
    const checkboxes = findNodes(dialogs[0], n => n.tag === 'input' && n.props?.type === 'checkbox')
    assert.equal(checkboxes.length, totalModels)

    const captureKeydown = docListeners.find(l => l.type === 'keydown' && l.capture === true)
    assert.ok(captureKeydown, 'ModelPickerModal must register capture-phase keydown')
    let stoppedImmediate = false
    let prevented = false
    captureKeydown.fn({
      key: 'Escape',
      preventDefault() { prevented = true },
      stopPropagation() {},
      stopImmediatePropagation() { stoppedImmediate = true },
    })
    assert.equal(prevented, true)
    assert.equal(stoppedImmediate, true)
    assert.equal(findNodes(settingsRoot.tree, n => n.tag === 'div' && n.props?.role === 'dialog').length, 0)

    // Remove one model inline
    const modelRemoveBtns = findNodes(settingsRoot.tree, n => n.tag === 'button' && typeof n.props?.['aria-label'] === 'string' && n.props['aria-label'].startsWith('移除 '))
    assert.equal(modelRemoveBtns.length, totalModels)
    modelRemoveBtns[1].props.onClick()
    await flush()
    await flush()
    assert.match(textOf(settingsRoot.tree), new RegExp(`已选 ${totalModels - 1} \\/ ${totalModels} 个模型`))

    // Models page provider-card collapses when open === false, and links to DuMate settings when open
    const providerCardSlot = slots.get('settings.models.provider-card')
    const collapsedRoot = mount(providerCardSlot.Component, { ...providerCardSlot.meta.inject(), provider: { id: 'dumate' }, open: false })
    assert.equal(collapsedRoot.tree, null)
    const openCardRoot = mount(providerCardSlot.Component, { ...providerCardSlot.meta.inject(), provider: { id: 'dumate' }, open: true })
    await flush()
    assert.match(textOf(openCardRoot.tree), /前往「百度搭子」设置登录与签到/)

    // Composer status pill renders points when dumate is active, portals popover with data-composer-overlay, hides on other providers
    const pillSlot = slots.get('conversation.input.right')
    const pillRoot = mount(pillSlot.Component, { ...pillSlot.meta.inject('sess-1'), useDocumentPortal })
    await flush()
    await flush()
    assert.match(textOf(pillRoot.tree), /百度搭子/)
    assert.match(textOf(pillRoot.tree), /888 积分/)
    const pillBtn = findNodes(pillRoot.tree, n => n.tag === 'button' && n.props?.['aria-haspopup'] === 'dialog')[0]
    assert.ok(pillBtn)
    pillBtn.props.onClick()
    await flush()
    const pop = findNodes(pillRoot.tree, n => n.tag === 'div' && n.props?.['data-composer-overlay'] === 'true')[0]
    assert.ok(pop, 'StatusPill popover must carry data-composer-overlay="true"')

    currentModel = { provider: 'deepseek', model: 'deepseek-chat' }
    for (const fn of subs) fn()
    assert.equal(pillRoot.tree, null)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('parseGrowthGroups classifies automatable vs client/manual tasks accurately', () => {
  const parsed = parseGrowthGroups({
    groups: [
      {
        group_code: 'starter',
        group_name: '搭子初启',
        bonus_reward_count: 1,
        tasks: [
          { task_id: 7, task_type: 'QUERY_INPUT', title: '文件生成', repeat_count: 1, completed_count: 0, query: '做PPT' },
          { task_id: 6, task_type: 'USE_SKILL', title: '体验使用技能', repeat_count: 1, completed_count: 1, reward_count: 1 },
          { task_id: 9, task_type: 'DUAL_LOGIN', title: '下载并登录手机端', repeat_count: 1, completed_count: 0, reward_points: 1000 },
        ],
      },
    ],
  })
  assert.equal(parsed.groups.length, 1)
  assert.equal(parsed.tasks.length, 3)
  assert.equal(parsed.tasks[0].automatable, true)
  assert.equal(parsed.tasks[0].done, false)
  assert.equal(parsed.tasks[1].automatable, true)
  assert.equal(parsed.tasks[1].done, true)
  assert.equal(parsed.tasks[2].automatable, false)
  assert.equal(parsed.tasks[2].rewardPoints, 1000)
})

test('runGrowthAutoCycle completes multi-wave automatable tasks, drains draws, and ignores manual tasks', async () => {
  let wave1Done = false
  let wave2Done = false
  let remainingDraws = 0
  let drawsMade = 0
  const completedIds = []

  const fakeFetch = async (url, init) => {
    const href = String(url)
    if (href.includes('/growth-plan/tasks')) {
      const tasks = [
        { task_id: 101, task_type: 'USE_SKILL', title: '体验技能', repeat_count: 1, completed_count: wave1Done ? 1 : 0, reward_count: 1 },
        { task_id: 202, task_type: 'DUAL_LOGIN', title: '下载客户端', repeat_count: 1, completed_count: 0, reward_points: 5000 },
      ]
      if (wave1Done) {
        tasks.push({ task_id: 102, task_type: 'USE_SKILL', title: '进阶技能', repeat_count: 1, completed_count: wave2Done ? 1 : 0, reward_count: 1 })
      }
      return new Response(JSON.stringify({ code: 0, success: true, result: { groups: [{ group_code: 'adv', group_name: '进阶挑战', tasks }] } }), { status: 200 })
    }
    if (href.includes('/growth-plan/draw/status')) {
      return new Response(JSON.stringify({ code: 0, success: true, result: { remaining_draws: remainingDraws, my_prizes: [] } }), { status: 200 })
    }
    if (href.includes('/growth-plan/task/complete')) {
      const body = JSON.parse(String(init?.body ?? '{}'))
      completedIds.push(body.task_id)
      if (body.task_id === 101) { wave1Done = true; remainingDraws += 1 }
      if (body.task_id === 102) { wave2Done = true; remainingDraws += 1 }
      return new Response(JSON.stringify({ code: 0, success: true, result: { reward_count: 1 } }), { status: 200 })
    }
    if (href.includes('/growth-plan/draw')) {
      remainingDraws = Math.max(0, remainingDraws - 1)
      drawsMade += 1
      return new Response(JSON.stringify({ code: 0, success: true, result: { draw_record_id: `r-${drawsMade}`, prize_name: drawsMade === 1 ? '50积分' : '100积分', prize_type: 'POINTS' } }), { status: 200 })
    }
    return new Response(JSON.stringify({ code: 404 }), { status: 404 })
  }

  const res = await runGrowthAutoCycle({
    manualCookie: 'bce-sessionid=test-session; bce-user-info=csrf-token',
    fetchImpl: fakeFetch,
    pauseMs: 0,
  })
  assert.equal(res.ok, true)
  assert.deepEqual(completedIds, [101, 102])
  assert.equal(res.tasksDoneCount, 2)
  assert.equal(res.drawsCount, 2)
  assert.equal(res.snapshot.remainingDraws, 0)
  assert.deepEqual(res.prizesWon.map(p => p.prizeName), ['50积分', '100积分'])
  assert.match(res.message, /完成 2 项任务/)
  assert.match(res.message, /自动抽奖 2 次/)
})
