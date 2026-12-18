globalThis.__ModuleLoader__.load({
  id: 'dsh-tokenscope',
  factory(require) {
    const React = require('react')
    const { createElement: h, useState, useEffect, useMemo, useRef, useSyncExternalStore } = React
    const endpoint = 'api/tokenscope/v1/report'
    const priceEndpoint = 'api/tokenscope/v1/prices'
    const dimensions = ['models', 'providers', 'projects', 'sessions', 'agents', 'kinds']
    const words = {
      title: ['用量洞察', 'Usage insights'], all: ['全部', 'All time'], week: ['近 7 天', '7 days'], today: ['今天', 'Today'],
      month: ['近 30 天', '30 days'], custom: ['自定义', 'Custom'], from: ['开始日期', 'From'], to: ['结束日期', 'To'],
      thisWeek: ['本周', 'This week'], thisMonth: ['本月', 'This month'], calendar: ['用量日历', 'Usage calendar'],
      earlierMonth: ['上个月', 'Previous month'], laterMonth: ['下个月', 'Next month'],
      weekdays: ['一 二 三 四 五 六 日', 'Mon Tue Wed Thu Fri Sat Sun'], noRecord: ['无记录', 'No records'],
      low: ['低', 'Low'], high: ['高', 'High'], outside: ['区间外', 'Outside range'],
      refresh: ['刷新', 'Refresh'], export: ['导出报表', 'Export report'], close: ['关闭', 'Close'],
      tokens: ['总用量', 'Total tokens'], input: ['输入', 'Input'], output: ['输出', 'Output'],
      reasoning: ['其中推理', 'Reasoning'], calls: ['已上报调用', 'Metered calls'], cacheRate: ['缓存命中率', 'Cache hit rate'],
      uncached: ['未缓存输入', 'Uncached'], read: ['缓存读取', 'Cache read'], write: ['缓存写入', 'Cache write'],
      daily: ['每日用量', 'Daily usage'], active: ['活跃天数', 'Active days'], avg: ['活跃日均', 'Per active day'],
      models: ['模型', 'Models'], providers: ['供应商', 'Providers'], projects: ['工作区', 'Workspaces'],
      sessions: ['会话', 'Sessions'], agents: ['智能体', 'Agents'], kinds: ['请求类型', 'Request types'],
      message: ['对话', 'Message'], attempt: ['独立尝试', 'Attempt'], summary: ['上下文压缩', 'Compaction'],
      main: ['主智能体', 'Main agent'], subagent: ['子智能体', 'Subagent'], side: ['侧会话', 'Side session'],
      imported: ['历史导入', 'Imported'], unknown: ['未知', 'Unknown'], ratio: ['占比', 'Share'],
      missing: ['未上报', 'Unmetered'], partial: ['缓存明细不全', 'Incomplete cache breakdown'],
      indexing: ['正在索引', 'Indexing'], errors: ['索引异常', 'Index errors'], updated: ['更新于', 'Updated'],
      loading: ['正在读取用量…', 'Reading usage…'], empty: ['这段时间没有调用记录', 'No calls in this period'],
      failed: ['读取报表失败', 'Could not load report'], denied: ['仅主机所有者可查看', 'Only the host owner can view usage'],
      expired: ['登录状态已过期，请重新打开 DSH', 'Session expired. Reopen DSH.'],
      stale: ['刷新失败，显示上次结果', 'Refresh failed. Showing previous results.'],
      invalid: ['请选择有效的日期范围', 'Select a valid date range'], top: ['前 100 个', 'Top 100'],
      detail: ['当日明细', 'Day details'], more: ['显示更多', 'Show more'], less: ['收起', 'Show less'],
      other: ['未分类输入', 'Unclassified input'], by: ['用量分布', 'Breakdown'], range: ['日期范围', 'Date range'],
      sample: ['已知样本命中率', 'Measured hit rate'], coverage: ['输入覆盖', 'Input coverage'],
      reportedReasoning: ['已上报推理', 'Reported reasoning'], known: ['已上报', 'Reported '], data: ['计量覆盖', 'Metering coverage'],
      trend: ['用量趋势', 'Usage trend'], hourly: ['每小时', 'Hourly'], peak: ['峰值', 'Peak'],
      area: ['面积图', 'Area chart'], bars: ['柱状图', 'Bar chart'], previous: ['较上期', 'vs prior'],
      none: ['暂无样本', 'No sample'], partialDay: ['含今日截至当前', 'Includes today so far'],
      priorDays: ['上期有记录', 'Prior days with usage'], timed: ['按小时可定位', 'Calls with time data'],
      chooseDay: ['按日查看', 'Pick a day'], byHour: ['按小时查看', 'Pick an hour'],
      metered: ['调用次数', 'Calls'], perCall: ['单次均量', 'Tokens per call'], mix: ['模型占比', 'Model share'],
      distribution: ['分布明细', 'Breakdown'], structure: ['Token 构成', 'Token mix'],
      rest: ['其他', 'Other'], focus: ['筛选', 'Filter'], reset: ['清除筛选', 'Clear filters'],
      find: ['搜索', 'Search'], noMatch: ['没有匹配的记录', 'No matching rows'],
      group: ['指标', 'Metric'], dateOnly: ['历史记录按日汇总', 'Daily history only'],
      priorFull: ['上期按完整自然日统计', 'Prior period uses full calendar days'],
      grouping: ['模型归并', 'Model grouping'], auto: ['自动匹配', 'Automatic'], manual: ['手动调整', 'Custom'], raw: ['原始 ID', 'Raw IDs'],
      apply: ['应用', 'Apply'], cancel: ['取消', 'Cancel'], source: ['原始 ID / 供应商', 'Raw ID / provider'],
      target: ['统计名称', 'Group name'], findModel: ['搜索模型或供应商', 'Search models or providers'],
      selected: ['已选', 'Selected'], separate: ['单独列出', 'Use raw ID'], undo: ['恢复自动匹配', 'Restore automatic match'],
      aliasInvalid: ['名称须以字母或数字开头，最多 128 个字符', 'Start with a letter or number, up to 128 characters'],
      tooMany: ['调整项过多，请减少后再应用', 'Too many overrides. Remove some before applying.'],
      unsaved: ['浏览器未能保存设置，本次查看仍生效', 'Browser storage unavailable. Applied for this view.'],
      usd: ['预估费用', 'Est. cost'], lowerBound: ['费用下界', 'Cost floor'], rates: ['价目表', 'Prices'],
      onlinePrices: ['自动更新 · 6 小时', 'Auto-sync · 6 h'], syncNow: ['立即同步', 'Sync now'], syncing: ['同步中…', 'Syncing…'],
      priceError: ['同步失败，沿用原价表', 'Sync failed. Previous rates retained.'],
      priced: ['Token 计价覆盖', 'Priced tokens'], unpriced: ['未定价', 'Unpriced'], toPrice: ['至', 'to'],
      snapshot: ['内置', 'Bundled'], customPrice: ['手填', 'Custom'], catalog: ['全部价格', 'Catalog'],
      used: ['当前模型', 'In report'], base: ['基础价', 'Base'], peakMode: ['峰谷计价', 'Peak rates'],
      peakCost: ['峰时费用', 'Peak cost'], valleyCost: ['谷时费用', 'Off-peak cost'], flatCost: ['固定价模型', 'Flat rates'],
      noBand: ['时段未知', 'Time unknown'], multiple: ['峰时倍率', 'Peak multiplier'],
      rateUnit: ['美元 / 百万 Token', 'USD / 1M tokens'], shortRead: ['缓存读', 'Read'], shortWrite: ['缓存写', 'Write'],
      listed: ['当前目录价估算，非实付账单', 'Current list-price estimate, not an invoice'],
      window: ['北京时间周一至周五 09:00–12:00、14:00–18:00。周末和中国节假日按谷价（2026–2027）。', 'Beijing time Mon–Fri 09:00–12:00, 14:00–18:00. Weekends and CN holidays off-peak (2026–2027).'],
      peakHint: ['峰价 = 基础价 × 倍率', 'Peak = base × multiplier'],
      entries: [' 个模型', ' models'], fillPrice: ['补价', 'Set rate'],
      estimateNote: ['缺少时刻或单次上下文的日汇总按区间估算；未定价项不计入。', 'Daily records without timing or context are bounded. Unpriced usage is excluded.'],
      extraCost: ['含近似计价', 'Approximate calls'], pricePrompt: ['按输入价', 'Input rate'],
      pricingHint: ['基础价按模型原始标识匹配，空白缓存单价按输入价估算。', 'Rates follow original models. Blank cache rates use the input rate.'],
      replaceTier: ['手填价替代该模型所有档位', 'Overrides all tiers for this model'],
      invalidRate: ['请填写有效输入、输出单价，倍率为 1–100', 'Enter valid rates and a multiplier of 1–100'],
      restorePrice: ['恢复目录价', 'Restore list price'],
      priceRule: ['单次输入', 'Prompt size'], priceEdit: ['修改单价', 'Edit rates'],
      priceInfo: ['按当前模型目录价重估所选时段；订阅、折扣和渠道加价未计入。', 'Repriced at current model rates, excluding subscriptions, discounts and markups.'],
      lowInfo: ['趋势与费用占比按区间下限展示', 'Trend and cost shares use the low estimate'],
      syncInfo: ['仅下载 models.dev 公开目录', 'Downloads only the public models.dev catalog'],
      cacheBase: ['基础单价', 'Base rates'], estimateRange: ['预估区间', 'Est. range'],
      callsUnit: ['次', ' calls'], synced: ['上次同步', 'Last sync'],
      priceSearch: ['搜索模型或供应商', 'Search models or providers'], peakFactor: ['峰时', 'Peak'],
      priceSettings: ['价格设置', 'Price settings'], gaps: ['缺价模型', 'Unpriced models'],
      mixedCost: ['部分未计价', 'Partially priced'], valuation: ['目录价估算', 'List estimate'],
      rateScope: ['适用范围', 'Rate scope'], defaultRate: ['模型默认价', 'Model default'],
      routeRate: ['供应商专属价', 'Provider rate'], inheritRate: ['沿用模型默认价', 'Use model default'],
      noDefault: ['未设默认价', 'No default rate'], sourceShare: ['来源占比', 'Provider share'],
      withinModel: ['占该模型用量', 'Share of this model'],
      editScopeHint: ['此价格仅用于所选供应商。', 'Applies only to this provider.'],
      pricePending: ['更改待应用', 'Changes pending'],
    }
    // Lucide, ISC / MIT. Geometry and notices: see THIRD_PARTY.md.
    const paths = {
      chart: 'M5 21v-6 M12 21V3 M19 21V9',
      calendar: 'M8 2v3 M16 2v3 M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z M3 9h18 M8 13h.01 M12 13h.01 M16 13h.01 M8 17h.01 M12 17h.01 M16 17h.01',
      left: 'm15 18-6-6 6-6', right: 'm9 18 6-6-6-6',
      area: 'M3 3v16a2 2 0 0 0 2 2h16 M7 11.207a.5.5 0 0 1 .146-.353l2-2a.5.5 0 0 1 .708 0l3.292 3.292a.5.5 0 0 0 .708 0l4.292-4.292a.5.5 0 0 1 .854.353V16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1z',
      sort: 'M12 5v14 M19 12l-7 7-7-7',
      refresh: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8 M21 3v5h-5 M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16 M8 16H3v5',
      export: 'M12 15V3 M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10l5 5 5-5',
      close: 'M18 6 6 18 M6 6l12 12',
      merge: 'm8 6 4-4 4 4 M12 2v10.3a4 4 0 0 1-1.172 2.872L4 22 M20 22l-5-5',
      undo: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8 M3 3v5h5',
      dollar: 'M12 3v18 M17 5H9.5a1 1 0 0 0 0 7h5a1 1 0 0 1 0 7H6',
      pencil: 'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z M15 5l4 4',
    }
    function Icon({ name = 'chart', size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d: paths[name] }))
    }

    const styles = `
    .tscope { --ink:var(--dsw-alias-label-primary); --sub:var(--dsw-alias-label-secondary);
      --line:var(--dsw-alias-border-l2); --soft:var(--dsw-alias-interactive-bg-hover);
      --paper:var(--dsw-alias-bg-base); --blue:var(--dsw-alias-state-business-primary);
      --green:color-mix(in srgb,var(--dsw-alias-state-success-primary) 74%,var(--blue));
      --sea:color-mix(in srgb,var(--blue) 55%,var(--green));
      --price:color-mix(in srgb,var(--dsw-alias-state-success-primary) 82%,var(--ink));
      --purple:var(--dsw-alias-chart-tools); --gold:var(--dsw-alias-state-warn-primary);
      height:100%; min-height:0; min-width:0; width:100%; overflow:auto; container-type:inline-size;
      font:inherit; font-size:14px; color:var(--ink); background:var(--paper); font-variant-numeric:tabular-nums; letter-spacing:0 }
    .tscope * { box-sizing:border-box }
    .tscope article { margin:auto; padding:26px 30px 48px; max-width:1320px }
    .tscope h1,.tscope h2,.tscope p { margin:0; line-height:1.45 }
    .tscope h1 { font-size:20px; font-weight:650 }
    .tscope h2 { font-size:15px; font-weight:600 }
    .tscope button,.tscope input,.tscope select { color:inherit; font:inherit; font-size:13px; border:1px solid var(--line);
      background:var(--paper); min-height:32px; padding:4px 10px; border-radius:7px; cursor:pointer; margin:0 }
    .tscope input { min-width:0; max-width:100% }
    .tscope button:hover,.tscope select:hover { background:var(--soft) }
    .tscope button:disabled { opacity:.5; cursor:default }
    .tscope :focus-visible { outline:2px solid var(--blue); outline-offset:2px }
    .tscope .line,.tscope .pieces,.tscope .controls,.tscope .tools { display:flex; align-items:center; gap:8px; flex-wrap:wrap }
    .tscope .line { justify-content:space-between; gap:12px }
    .tscope .actions { display:flex; align-items:center; gap:6px; flex-shrink:0 }
    .tscope .tool { width:32px; height:32px; display:grid; place-items:center; padding:0 }
    .tscope .pieces { padding:3px; background:var(--soft); border-radius:8px; gap:2px }
    .tscope .pieces button { background:transparent; border:1px solid transparent; min-height:28px; color:var(--sub); padding:3px 10px }
    .tscope .pieces button[aria-pressed=true] { border-color:var(--line); background:var(--paper); color:var(--ink); font-weight:550 }
    .tscope .pieces button:hover { color:var(--ink) }
    .tscope .label,.tscope small { color:var(--sub); font-size:12px; font-weight:400; line-height:1.55 }
    .tscope .note { margin-top:12px; font-size:12px; color:var(--sub); display:flex; flex-wrap:wrap; gap:8px 16px }
    .tscope .note[role=alert] { color:var(--dsw-alias-state-error-primary) }
    .tscope .brand { display:flex; gap:9px; align-items:center }
    .tscope .brand svg { color:var(--blue) }
    .tscope .status { gap:6px 14px; margin:8px 0 14px; align-items:center }
    .tscope .signal { display:flex; align-items:center; gap:6px }
    .tscope .signal::before { content:''; width:6px; height:6px; border-radius:50%; background:var(--green) }
    .tscope .warn::before { background:var(--gold) }
    .tscope .scope { color:var(--sub); margin-left:auto }
    .tscope .filters { display:flex; align-items:center; flex-wrap:wrap; gap:8px; margin:0 0 12px }
    .tscope .filters button { display:inline-flex; align-items:center; gap:7px; max-width:100%; overflow-wrap:anywhere; background:color-mix(in srgb,var(--blue) 7%,var(--paper)) }
    .tscope .stats { display:grid; grid-template-columns:1.18fr 1.1fr repeat(4,minmax(0,1fr)); border-block:1px solid var(--line) }
    .tscope .cost-line { display:flex; gap:8px 16px; align-items:center; flex-wrap:wrap; padding:10px 0; font-size:12px; color:var(--sub); border-bottom:1px solid var(--line) }
    .tscope .cost-line b { font-weight:550; color:var(--ink); margin-left:5px }
    .tscope .prices-open { display:flex; align-items:center; gap:4px; font-size:12px; min-height:28px; padding:3px 8px; color:var(--ink) }
    .tscope .prices-open svg { color:var(--green) }
    .tscope .cost-line .price-note { margin-left:auto; font-size:11px }
    .tscope .aliases.rate-modal { width:min(680px,calc(100vw - 24px)) }
    .tscope .aliases.rate-modal .pieces { display:flex }
    .tscope .rate-modal .pieces button { padding-inline:9px }
    .tscope .rate-modal .alias-body { overflow:auto; gap:10px }
    .tscope .rate-modal .price-list { min-height:108px; max-height:min(44dvh,390px); overflow:auto; overscroll-behavior:contain }
    .tscope .price-row { display:grid; width:100%; text-align:right; grid-template-columns:minmax(0,2.7fr) repeat(4,minmax(0,1fr)) minmax(0,.9fr);
      align-items:center; gap:8px; padding:8px 6px; border:0; border-bottom:1px solid var(--line); border-radius:0; font-size:12px; overflow-wrap:anywhere }
    .tscope .price-row>span:first-child { text-align:left }
    .tscope .price-row small { font-size:11px; display:block }
    .tscope .price-row.label { background:var(--paper); position:sticky; top:0; z-index:2 }
    .tscope .cost-options { display:flex; flex-wrap:wrap; align-items:center; gap:8px 18px; font-size:13px }
    .tscope .cost-options label { display:flex; gap:6px; align-items:center; cursor:pointer }
    .tscope .cost-options input[type=checkbox] { width:15px; height:15px; min-height:0; padding:0; cursor:pointer; accent-color:var(--blue) }
    .tscope .cost-options button { margin-left:auto; display:flex; align-items:center; gap:6px }
    .tscope .rate-editor { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:10px }
    .tscope .rate-editor label { min-width:0; color:var(--sub); font-size:12px }
    .tscope .rate-editor input { width:100%; color:var(--ink); margin-top:5px; padding-inline:6px }
    .tscope .rate-scope { display:flex; align-items:center; gap:8px; flex-wrap:wrap; font-size:13px }
    .tscope .rate-scope select { max-width:100%; min-width:0; flex:1 }
    .tscope .price-row .scoped { color:var(--blue) }
    .tscope .price-info { line-height:1.6; overflow-wrap:anywhere }
    .tscope .money small { display:block; font-size:11px }
    .tscope .money { font-weight:500 }
    .tscope .price-row:not(.label)>span:first-child { font-weight:550 }
    .tscope .price-row:focus-visible { outline-offset:-2px }
    .tscope .price-row .rate-missing { grid-column:2/-1; color:var(--sub); display:flex; align-items:center; gap:6px; justify-content:flex-end; flex-wrap:wrap }
    .tscope .price-row .rate-missing b { color:var(--ink); font-weight:500; text-decoration:underline; text-underline-offset:3px }
    .tscope .price-row .edit-icon { color:var(--sub); vertical-align:middle; margin-left:5px }
    .tscope .metric[data-metric=usd] { --accent:var(--price) }
    .tscope .cost-line .price-gap { color:var(--sub); font-size:12px; padding:0; min-height:22px; border:none; text-decoration:underline dotted; text-underline-offset:3px }
    .tscope .price-line { display:flex; align-items:center; flex-wrap:wrap; gap:6px 12px; color:var(--sub); font-size:12px }
    .tscope .price-line strong { color:var(--ink) }
    .tscope .mix .basis { display:flex; align-items:center; flex-wrap:nowrap; gap:2px }
    .tscope .mix .basis button { font-size:12px; padding-inline:6px; white-space:nowrap }
    .tscope .rate-modal .price-search { min-width:110px; flex:1; cursor:text }
    @media (max-width:600px) {
      .tscope .rate-modal .alias-body { padding:14px }
      .tscope .rate-editor { grid-template-columns:repeat(2,minmax(0,1fr)) }
      .tscope .price-row { grid-template-columns:minmax(0,2fr) repeat(3,minmax(0,1fr)); gap:6px; padding-inline:0 }
      .tscope .price-row>span:nth-child(4),.tscope .price-row>span:nth-child(6) { display:none }
    }
    .tscope .metric { position:relative; min-width:0; display:grid; gap:4px; align-content:start; overflow-wrap:anywhere; text-align:left;
      padding:15px 15px 10px; background:transparent; border:0; border-radius:0 }
    .tscope .metric+.metric { border-left:1px solid var(--line) }
    .tscope .metric[aria-pressed=true] { box-shadow:inset 0 -2px var(--accent); background:color-mix(in srgb,var(--accent) 5%,transparent) }
    .tscope .metric .label { font-weight:500; display:flex; align-items:center; gap:6px }
    .tscope .metric b { font-size:22px; font-weight:620; line-height:30px }
    .tscope .metric:first-child b { font-size:25px }
    .tscope .metric small { font-size:11.5px; line-height:17px; overflow-wrap:normal; text-wrap:balance }
    .tscope .metric small span { white-space:nowrap }
    .tscope .metric svg { width:100%; height:28px; margin-top:3px }
    .tscope .dot { display:inline-block; width:8px; height:8px; border-radius:2px; flex:none; background:var(--accent) }
    .tscope .pair { display:grid; grid-template-columns:minmax(0,1.8fr) minmax(248px,1fr); border-bottom:1px solid var(--line) }
    .tscope .trend { padding:20px 24px 18px 0; min-width:0 }
    .tscope .mix { padding:20px 0 18px 24px; border-left:1px solid var(--line); min-width:0 }
    .tscope .line small { font-size:12px }
    .tscope h2 .label { margin-left:8px }
    .tscope .trend .tool { min-height:26px; height:26px; width:28px; border:0; background:transparent; color:var(--sub) }
    .tscope .trend .tool[aria-pressed=true] { color:var(--ink); background:var(--paper); box-shadow:0 0 0 1px var(--line) }
    .tscope .trend .pieces { gap:3px; padding:3px }
    .tscope .calendar { margin:8px 0; min-width:0 }
    .tscope .cal-nav,.tscope .cal-scale { display:flex; gap:5px; align-items:center; font-size:12px }
    .tscope .cal-nav b { font-weight:550 }
    .tscope .cal-scale { color:var(--sub); font-size:11px }
    .tscope .cal-scale i { display:block; width:12px; height:12px; border-radius:3px }
    .tscope .cal-grid { display:grid; grid-template-columns:repeat(7,minmax(0,1fr)); gap:4px; margin-block:6px; text-align:center }
    .tscope .cal-grid .cal-day { min-height:28px; padding:2px; border:1px solid transparent; border-radius:5px; font-size:12px; background:var(--soft); color:var(--sub) }
    .tscope .cal-day[data-known=true],.tscope .cal-scale i { background:color-mix(in srgb,var(--accent) var(--heat),var(--paper)); color:var(--ink) }
    .tscope .cal-day[data-missing=true] { border:1px dashed var(--sub); background:var(--paper) }
    .tscope .cal-day[aria-pressed=true],.tscope .cal-day:enabled:hover { border-color:var(--ink); font-weight:650 }
    .tscope .cal-day[aria-pressed=true] { box-shadow:inset 0 0 0 1px var(--ink) }
    .tscope .cal-day[aria-current=date] { text-decoration:underline; text-underline-offset:3px }
    .tscope .cal-grid .cal-day[data-outside=true] { background:transparent; color:var(--sub); opacity:.52 }
    .tscope .cal-grid .cal-day:disabled:not([data-outside=true]) { opacity:1; border:1px dotted var(--line) }
    .tscope .cal-caption { min-height:19px; display:block; overflow-wrap:anywhere }
    .tscope .plot { height:170px; margin:23px 8px 32px 56px; position:relative; isolation:isolate; direction:ltr }
    .tscope .plot svg,.tscope .axis,.tscope .targets { position:absolute; inset:0; width:100%; height:100% }
    .tscope .axis { display:flex; flex-direction:column; justify-content:space-between }
    .tscope .tick { position:relative; width:100%; border-top:1px dashed var(--line); height:0 }
    .tscope .tick:last-child { border-top-style:solid }
    .tscope .tick small { position:absolute; right:calc(100% + 8px); top:0; transform:translateY(-50%); white-space:nowrap; font-size:11px }
    .tscope .targets { display:flex }
    .tscope .bar { flex:1 1 0; min-width:0; position:relative; border:0; background:transparent; padding:0; border-radius:3px }
    .tscope .bar:hover,.tscope .bar[aria-pressed=true] { background:color-mix(in srgb,var(--accent) 10%,transparent) }
    .tscope .bar .column { position:absolute; bottom:0; width:65%; max-width:36px; left:50%; transform:translateX(-50%); background:var(--accent); border-radius:3px 3px 0 0; opacity:.77 }
    .tscope .bar[aria-pressed=true] .column,.tscope .bar:hover .column { opacity:1 }
    .tscope .bar small { position:absolute; top:calc(100% + 8px); left:50%; transform:translateX(-50%); font-size:11px; white-space:nowrap }
    .tscope .bar:last-child small { left:auto; right:-6px; transform:none }
    .tscope .bar:first-child small { left:0; right:auto; transform:none }
    .tscope .cursor { position:absolute; width:1px; inset-block:0; background:var(--accent); pointer-events:none }
    .tscope .cursor i { position:absolute; left:50%; transform:translate(-50%,50%); border-radius:50%; border:2px solid var(--paper); width:10px; height:10px; background:var(--accent) }
    .tscope .bubble { position:absolute; display:grid; gap:4px; top:6px; z-index:2; min-width:140px; max-width:84%; padding:10px 12px;
      color:var(--ink); background:var(--paper); border:1px solid var(--line); border-radius:8px; font-size:12px; pointer-events:none; box-shadow:0 3px 14px var(--line) }
    .tscope .bubble b { font-size:14px; overflow-wrap:anywhere }
    .tscope .under { display:flex; align-items:center; gap:8px 18px; flex-wrap:wrap; color:var(--sub); font-size:12px; padding-top:6px }
    .tscope .under b { color:var(--ink); font-weight:550; margin-left:5px }
    .tscope .donut { width:120px; height:120px; margin:12px auto; border-radius:50%; padding:15px }
    .tscope .donut,.tscope .hole,.tscope .cursor i { corner-shape:round; clip-path:circle(50%) }
    .tscope .rank .filter-name,.tscope button.slice span { text-decoration:underline dotted var(--dsw-alias-label-tertiary); text-underline-offset:3px }
    .tscope button.slice:hover span { text-decoration-style:solid }
    .tscope .under select { font-size:12px; padding:3px 6px; min-height:28px; margin-left:auto; max-width:100% }
    .tscope .partial-time { width:100%; font-size:12px; color:var(--sub) }
    .tscope .hole { background:var(--paper); border-radius:50%; width:100%; height:100%; display:flex; flex-direction:column; align-items:center; justify-content:center }
    .tscope .hole b { font-size:18px; font-weight:620 }
    .tscope .hole small { font-size:11px; max-width:94%; white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
    .tscope .slice { display:flex; align-items:center; gap:7px; border:0; padding:3px 5px; min-height:25px; font-size:12px; width:100%; border-radius:4px; background:none; text-align:left }
    .tscope .slice span { flex:1; white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
    .tscope .slice b { font-weight:550 }
    .tscope .slice em { font-style:normal; color:var(--sub); min-width:45px; text-align:right }
    .tscope .mix .pieces button { font-size:12px; min-height:24px; padding:2px 8px }
    .tscope .mix>.line { gap:6px }
    .tscope .mix h2 { display:flex; align-items:center; gap:4px }
    .tscope .mix h2 small { margin-left:0 }
    .tscope .group-button,.tscope .aliases .tool { width:27px; height:27px; min-height:27px; border:0; background:none; color:var(--sub) }
    .tscope .group-button[data-mode=auto] { color:var(--blue) }
    .tscope .group-button[data-mode=manual] { display:flex; justify-content:center; align-items:center; gap:2px; width:auto; min-width:27px; padding:0 4px; font-size:11px; background:var(--soft); color:var(--blue) }
    @media (pointer:coarse) {
      .tscope .mix .group-button,.tscope .aliases .tool,.tscope .trend .tool,.tscope .cal-grid .cal-day { min-width:32px; min-height:36px }
    }
    .tscope .aliases { width:min(560px,calc(100vw - 24px)); max-width:none; padding:0; margin:auto;
      border:1px solid var(--line); border-radius:12px; background:var(--paper); color:var(--ink); font:inherit;
      max-height:calc(100dvh - 40px); box-shadow:0 12px 48px var(--line); overflow:hidden }
    .tscope .aliases::backdrop { background:var(--dsw-alias-bg-mask-2,rgba(0,0,0,.32)) }
    .tscope .alias-body { display:flex; flex-direction:column; gap:12px; padding:18px; max-height:calc(100dvh - 44px) }
    .tscope .aliases .pieces { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)) }
    .tscope .aliases .pieces button { padding-inline:3px }
    .tscope .aliases input { cursor:text }
    .tscope .aliases .lookup { flex:1; min-width:110px }
    .tscope .alias-list { overflow:auto; min-height:0; max-height:min(44dvh,360px); overscroll-behavior:contain }
    .tscope .alias-row { display:grid; grid-template-columns:minmax(0,1.3fr) minmax(0,1fr); align-items:center;
      gap:14px; padding:9px 6px; font-size:13px; border-bottom:1px solid var(--line); overflow-wrap:anywhere }
    .tscope .alias-row.label { padding-block:0 7px; font-size:12px }
    .tscope .alias-row>span,.tscope .alias-row>label { display:flex; align-items:center; gap:7px; min-width:0 }
    .tscope .alias-row>label { cursor:pointer }
    .tscope .alias-row span { min-width:0 }
    .tscope .alias-row small { display:block; font-size:11px; margin-top:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
    .tscope .alias-row .tool:focus-visible { outline-offset:0 }
    .tscope .alias-row input[type=checkbox] { width:15px; height:15px; min-height:0; flex:none; accent-color:var(--blue); cursor:pointer; padding:0 }
    .tscope .alias-row:has(label):hover,.tscope .alias-row.chosen { background:var(--soft) }
    .tscope .alias-row .edited { color:var(--blue) }
    .tscope .alias-row .tool { margin-left:auto; flex:none }
    .tscope .aliases .apply { color:var(--paper); background:var(--ink); font-weight:550; padding-inline:16px }
    .tscope .alias-controls { display:flex; gap:8px; align-items:center; justify-content:flex-end; flex-wrap:wrap }
    .tscope .alias-controls .label { margin-right:auto }
    .tscope .alias-name { flex:1; min-width:96px }
    .tscope .aliases [role=alert] { color:var(--dsw-alias-state-error-primary); font-size:12px }
    .tscope .details { display:flex; align-items:center; flex-wrap:wrap; gap:6px 16px; font-size:12px; margin-top:14px; padding:8px 12px; border-left:3px solid var(--blue); background:var(--soft) }
    .tscope .details .tool { margin-left:auto; background:none; border:none }
    .tscope .breakdown { padding-top:18px }
    .tscope .breakdown .pieces { gap:0; background:none; padding:0; border-radius:0; border-bottom:1px solid var(--line) }
    .tscope .breakdown .pieces button { border-radius:0; border:0; padding:6px 10px 9px }
    .tscope .breakdown .pieces button[aria-pressed=true] { color:var(--ink); box-shadow:inset 0 -2px var(--blue); background:none }
    .tscope .search { width:142px; padding:4px 9px; min-height:30px }
    .tscope .rank { display:grid; grid-template-columns:minmax(110px,1.95fr) .85fr .88fr .86fr 1fr 1fr 1.24fr; gap:10px;
      align-items:center; text-align:right; padding:10px 0; border-bottom:1px solid var(--line); font-size:13px }
    .tscope .rank>span { min-width:0; overflow-wrap:anywhere }
    .tscope .rank>span:first-child { text-align:left; font-weight:500; display:flex; align-items:center; gap:8px }
    .tscope .rank.label { font-size:12px; padding-top:10px }
    .tscope .rank button { border:0; padding:0; min-height:22px; border-radius:0; background:none; color:inherit; font-size:inherit; text-align:inherit; overflow-wrap:anywhere; min-width:0 }
    .tscope .rank button:hover { text-decoration:underline }
    .tscope .model-name { display:grid; gap:3px; min-width:0; flex:1; text-align:left }
    .tscope .model-name .filter-name { justify-self:start }
    .tscope .rank button.route { display:flex; align-items:center; gap:4px; color:var(--sub); justify-self:start; font-size:11.5px; font-weight:400 }
    .tscope .route svg { flex:none }
    .tscope .route[aria-expanded=true] svg { transform:rotate(90deg) }
    .tscope .rank button.route:hover,.tscope .rank button.route[aria-expanded=true] { color:var(--blue) }
    .tscope .rank.source-row { background:color-mix(in srgb,var(--accent) 4%,var(--paper)); font-size:12px; padding-block:7px; box-shadow:inset 2px 0 var(--accent) }
    .tscope .rank.source-row>span:first-child { padding-left:clamp(12px,4cqw,42px) }
    .tscope .source-row .count small { display:block; font-size:11px }
    .tscope .source-row .meter { color:var(--sub) }
    .tscope .rank .order { color:var(--sub); font-size:11px; min-width:18px; text-align:right }
    .tscope .rank [aria-sort=descending],.tscope .rank [aria-sort=ascending] { color:var(--ink); font-weight:600 }
    .tscope .rank [aria-sort=ascending] svg { transform:rotate(180deg) }
    .tscope .rank button svg { vertical-align:middle; margin-left:3px }
    .tscope .parts { display:flex; width:100%; height:7px; overflow:hidden; border-radius:3px; margin:13px 0 9px; background:var(--soft) }
    .tscope .parts span { min-width:0 }
    .tscope .measure { display:flex; align-items:center; gap:6px; font-size:12px; color:var(--sub) }
    .tscope .measure b { color:var(--ink); font-weight:550 }
    .tscope .measures { display:flex; flex-wrap:wrap; align-items:center; gap:6px 16px; margin-top:10px }
    .tscope .peak { display:inline-flex; align-items:center; gap:4px; padding:0; min-height:22px; background:none; border:none; color:var(--sub); font-size:12px }
    .tscope .peak:hover { color:var(--ink); text-decoration:underline; background:none }
    .tscope .short { margin-top:12px; overflow-wrap:anywhere }
    .tscope .meter { display:flex; gap:10px; align-items:center; justify-content:flex-end }
    .tscope .meter i { height:5px; background:var(--soft); border-radius:3px; flex:1; max-width:110px; overflow:hidden }
    .tscope .meter i b { display:block; height:100%; background:var(--accent,var(--blue)); border-radius:3px }
    .tscope .meter span { min-width:52px }
    .tscope .placeholder { min-height:130px; display:grid; place-items:center; color:var(--sub) }
    .tscope .dates { justify-content:flex-end; margin-top:12px }
    .tscope .pager { margin-top:12px }
    .tscope progress { width:110px; height:7px; accent-color:var(--blue); align-self:center }
    .tscope .foot { padding:16px 0; color:var(--sub); font-size:12px; line-height:1.8 }
    .tscope .foot summary { cursor:pointer }
    .tscope .foot .note { margin-top:6px }
    @container (min-width:1150px) {
      .tscope .wheel { display:grid; grid-template-columns:116px minmax(0,1fr); gap:10px; align-items:center; min-height:230px }
      .tscope .donut { height:116px; width:116px; padding:14px }
      .tscope .slice b { display:none }
    }
    @container (max-width:970px) {
      .tscope .metric { padding-inline:9px }
      .tscope .metric b,.tscope .metric:first-child b { font-size:20px }
      .tscope .metric small { font-size:11px }
      .tscope .meter i { display:none }
      .tscope .rank { grid-template-columns:minmax(118px,2fr) .9fr .9fr .9fr 1fr 1fr .85fr }
    }
    @container (max-width:930px) {
      .tscope .stats { grid-template-columns:repeat(3,minmax(0,1fr)) }
      .tscope .metric:nth-child(4) { border-left:0 }
      .tscope .metric:nth-child(n+4) { border-top:1px solid var(--line) }
      .tscope .metric { padding:12px 8px }
    }
    @container (max-width:800px) {
      .tscope article { padding:20px }
      .tscope .metric b,.tscope .metric:first-child b { font-size:19px }
      .tscope .pair { grid-template-columns:minmax(0,1.5fr) minmax(224px,1fr) }
      .tscope .trend { padding-right:14px }
      .tscope .mix { padding-left:14px }
      .tscope .rank { grid-template-columns:1.6fr .8fr .9fr .95fr .8fr }
      .tscope .rank .split { display:none }
    }
    @container (max-width:690px) {
      .tscope header .pieces { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); width:100% }
      .tscope header .pieces button { padding-inline:3px; min-height:32px }
      .tscope header .pieces button:last-child { grid-column:span 2 }
      .tscope .pair { display:block }
      .tscope .mix { border-left:0; border-top:1px solid var(--line); padding:14px 0 }
      .tscope .trend { padding-right:0 }
      .tscope .wheel { display:grid; grid-template-columns:120px minmax(0,1fr); gap:14px; align-items:center; margin-top:8px }
      .tscope .cost-line .price-note { margin-left:0 }
      .tscope .scope { margin:0 }
      .tscope .plot { height:144px }
    }
    @container (max-width:510px) {
      .tscope article { padding:18px 14px 44px }
      .tscope header.line { display:grid; gap:12px 6px; grid-template-columns:1fr auto }
      .tscope header h1 { font-size:16px }
      .tscope header .controls { display:contents }
      .tscope header .pieces { grid-row:2; grid-column:1/-1; justify-content:space-between }
      .tscope header .pieces button { flex:auto }
      .tscope header select { padding-inline:5px }
      .tscope .stats { grid-template-columns:repeat(2,minmax(0,1fr)) }
      .tscope .metric { padding:9px 10px; gap:1px }
      .tscope .metric:first-child b { font-size:24px }
      .tscope .metric:nth-child(4) { border-left:1px solid var(--line) }
      .tscope .metric:nth-child(odd) { border-left:0 }
      .tscope .metric:nth-child(n+3) { border-top:1px solid var(--line) }
      .tscope .metric:nth-child(n+3) svg { display:none }
      .tscope .metric:nth-child(2) b { font-size:22px }
      .tscope .wheel { grid-template-columns:106px minmax(0,1fr); gap:10px }
      .tscope .donut { width:104px; height:104px; padding:12px }
      .tscope .hole b { font-size:16px }
      .tscope .slice { gap:5px; padding-inline:2px }
      .tscope .slice b { display:none }
      .tscope .breakdown .pieces { width:100%; flex-wrap:nowrap; overflow:auto; scrollbar-width:thin }
      .tscope .breakdown .pieces button { flex:none; padding-inline:8px }
      .tscope .search { width:100% }
      .tscope .rank { grid-template-columns:1.5fr .9fr .9fr; gap:8px }
      .tscope .rank .count,.tscope .rank .meter,.tscope .rank .share-heading { display:none }
      .tscope .pieces button { padding-inline:7px }
      .tscope .bar em { display:none }
      .tscope .dates { justify-content:flex-start }
    }
    @container (max-width:350px) {
      .tscope .brand svg { display:none }
      .tscope .wheel { display:block }
      .tscope header.line { display:flex }
      .tscope header .actions { order:1 }
      .tscope header .pieces { order:2 }
    }`

    function download(report, format) {
      let text
      if (format === 'csv') {
        const fields = Object.keys(report.totals)
        const lines = [['dimension', 'key', ...fields, 'provider']]
        function add(dim, item, key = item.key, provider = '') {
          lines.push([dim, key, ...fields.map(k => item[k]), provider])
          for (const route of item.providers ?? []) add(`${dim}:providers`, route, key, route.key)
        }
        add('total', report.totals, 'all')
        for (const dim of ['days', 'hours', 'timedHours', ...dimensions]) {
          for (const item of report[dim] ?? []) add(dim, item)
          if (report.detail && dimensions.includes(dim)) {
            for (const item of report.detail[dim]) add(`${report.detail.day}:${dim}`, item)
          }
        }
        const cell = value => {
          const safe = String(value ?? '').replace(/^(?=[\s=+@-])/, "'")
          return `"${safe.replaceAll('"', '""')}"`
        }
        text = '\ufeff' + lines.map(line => line.map(cell).join(',')).join('\r\n')
      } else {
        const { modelSources, ...visible } = report
        text = JSON.stringify(visible, null, 2)
      }
      const url = URL.createObjectURL(new Blob([text], { type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `tokenscope-${report.today}.${format}`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }

    function useReport(query, refresh, aliases = '', rates = '') {
      const [state, set] = useState({})
      useEffect(() => {
        if (query == null) return
        let stopped = false, pending = false, timer, controller
        async function read() {
          clearTimeout(timer)
          if (stopped || pending || document.hidden) return
          controller = new AbortController()
          pending = true
          let delay = 20_000
          try {
            const response = await fetch(`${endpoint}?${query}`, { credentials: 'same-origin', cache: 'no-store',
              headers: { 'X-TokenScope': '1', ...(aliases && { 'X-TokenScope-Aliases': aliases }),
                ...(rates && { 'X-TokenScope-Rates': rates }) },
              signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]) })
            if (!response.ok) throw new Error(response.status === 401 ? 'expired' : response.status === 403 ? 'denied' : 'failed')
            const report = await response.json()
            if (report.progress.running) delay = 3000
            if (!stopped) set({ query, report, refresh, aliases, rates })
          } catch (error) {
            if (!stopped) set(last => {
              if (['expired', 'denied'].includes(error.message)) return { query, error: error.message, refresh, aliases, rates }
              if (last.query === query && last.aliases === aliases && last.rates === rates && last.report) return { ...last, error: 'stale', refresh }
              return { query, error: 'failed', refresh, aliases, rates }
            })
          } finally {
            pending = false
            if (!stopped && !document.hidden) timer = setTimeout(read, delay)
          }
        }
        void read()
        document.addEventListener('visibilitychange', read)
        return () => {
          stopped = true
          controller?.abort()
          clearTimeout(timer)
          document.removeEventListener('visibilitychange', read)
        }
      }, [query, refresh, aliases, rates])
      return state
    }

    function shift(iso, days) {
      const date = new Date(`${iso}T12:00:00Z`)
      date.setUTCDate(date.getUTCDate() + days)
      return date.toISOString().slice(0, 10)
    }

    // Work on the host's date strings. Local browser time can be a day off.
    const weekday = iso => (new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7
    function preset(span, today) {
      if (!today || span === 'all') return {}
      const offsets = { today: 0, thisWeek: -weekday(today), week: -6, month: -29 }
      const from = span === 'thisMonth' ? `${today.slice(0, 7)}-01` : shift(today, offsets[span])
      return { from, to: today }
    }

    function display(zh) {
      const locale = zh ? 'zh-CN' : 'en-US'
      const compact = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 2 })
      const full = new Intl.NumberFormat(locale)
      const ratio = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 })
      const share = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 })
      const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
      const small = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 6 })
      return {
        usd: n => n == null ? '–' : n > 0 && n < .000001 ? '<$0.000001' : (n < .1 ? small : dollars).format(n),
        share: value => value == null ? '–' : share.format(value),
        t: key => words[key]?.[zh ? 0 : 1] ?? key,
        exact: value => value == null ? '–' : full.format(value),
        fmt: value => value == null ? '–' : compact.format(value),
        pct: value => value == null ? '–' : value > 0 && value < .0001 ? '<0.01%' : ratio.format(value),
      }
    }

    function segments(options, value, onChange, label, text) {
      return h('div', { className: 'pieces', role: 'group', 'aria-label': label },
        options.map(key => h('button', { key, type: 'button', 'aria-pressed': value === key,
          onClick: () => onChange(key) }, text(key))))
    }

    function tool(name, label, onClick, disabled) {
      return h('button', { type: 'button', className: 'tool', title: label, 'aria-label': label, disabled, onClick }, h(Icon, { name }))
    }

    function components(row) {
      return [['read', 'green', row.read], ['uncached', 'blue', row.uncached], ['write', 'gold', row.write],
        ['other', 'sub', Math.max(0, row.input - row.read - row.uncached - row.write)], ['output', 'purple', row.output]]
    }

    const accents = { tokens: 'blue', usd: 'price', calls: 'green', uncached: 'gold', output: 'purple', measuredRate: 'sea' }
    const color = name => `var(--${name})`
    const hasRange = stats => stats.usdHigh > stats.usd
    const priceText = (stats, ui) => !stats.calls ? ui.t(stats.missing ? 'missing' : 'none')
      : stats.usd == null ? ui.t('unpriced') : hasRange(stats)
      ? `${ui.usd(stats.usd)} – ${ui.usd(stats.usdHigh)}` : ui.usd(stats.usd)
    const labelOf = (metric, a, t) => metric === 'usd' && hasRange(a) ? t('lowerBound')
      : t(metric === 'measuredRate' ? (a.unknownCache ? 'sample' : 'cacheRate') : metric)
    const valueOf = (row, key) => row?.calls ? row[key] : null
    const format = (ui, key, value, exact = false) => key === 'usd' ? ui.usd(value) : key === 'measuredRate' ? ui.pct(value)
      : exact || key === 'calls' ? ui.exact(value) : ui.fmt(value)

    function seriesFor(report) {
      if (report.hours || report.timedHours) {
        const hours = new Map((report.hours ?? report.timedHours).map(row => [row.key, row]))
        return Array.from({ length: 24 }, (_, i) => {
          const key = `${String(i).padStart(2, '0')}:00`
          return hours.get(key) ?? { key }
        })
      }
      const start = report.from ?? report.days[0]?.key
      const end = report.to ?? report.days.at(-1)?.key
      const count = Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1
      if (!start || !end || count > 366) return report.days
      const days = new Map(report.days.map(row => [row.key, row]))
      return Array.from({ length: count }, (_, i) => {
        const key = shift(start, i)
        return days.get(key) ?? { key }
      })
    }

    // Each known run has its own fill. A missing sample breaks the curve.
    function graph(points, key, mini = false) {
      const samples = points.map(row => valueOf(row, key))
      const peak = samples.reduce((best, v, i) => v != null && (best < 0 || v > samples[best]) ? i : best, -1)
      const maximum = key === 'usd' && samples[peak] > 0 ? samples[peak] : Math.max(1, samples[peak] ?? 0)
      const magnitude = 10 ** Math.floor(Math.log10(maximum))
      const ceiling = key === 'measuredRate' ? 1 : mini ? maximum : key === 'calls' ? Math.ceil(maximum / 4) * 4 : Math.ceil(maximum / magnitude * 5) * magnitude / 5
      const runs = []
      let run
      samples.forEach((v, i) => {
        if (v == null) { run = null; return }
        if (!run) { run = []; runs.push(run) }
        run.push([(i + .5) * 1000 / samples.length, 100 - v / ceiling * 100])
      })
      return { samples, ceiling, peak, runs }
    }

    function Area({ data, id, mini = false }) {
      return h('svg', { viewBox: '0 0 1000 100', preserveAspectRatio: 'none', 'aria-hidden': true, style: { overflow: 'visible' } },
        h('defs', null, h('linearGradient', { id, x1: '0%', x2: '0%', y1: '0%', y2: '100%' },
          h('stop', { offset: '0%', stopColor: 'var(--accent)', stopOpacity: mini ? .17 : .26 }),
          h('stop', { offset: '100%', stopColor: 'var(--accent)', stopOpacity: .015 }))),
        data.runs.map((run, i) => {
          const first = run[0][0], last = run.at(-1)[0]
          if (run.length === 1) return h('path', { key: i, d: `M${first},${run[0][1]}v.01`,
            stroke: 'var(--accent)', strokeWidth: mini ? 3 : 6, strokeLinecap: 'round', vectorEffect: 'non-scaling-stroke' })
          const path = `M${run.map(pair => pair.join(',')).join(' L')}`
          return h('g', { key: i },
            h('path', { d: `${path} L${last},100 H${first} Z`, fill: `url(#${id})` }),
            h('path', { d: path, stroke: 'var(--accent)', strokeWidth: mini ? 1.4 : 2.1,
              strokeLinejoin: 'round', vectorEffect: 'non-scaling-stroke', fill: 'none' }))
        }))
    }

    function Summary({ report, ui, series, metric, setMetric }) {
      const { totals: a, previous } = report
      const { t, fmt, exact, pct } = ui
      const notes = {
        tokens: a.calls ? `${exact(a.tokens)} tokens` : `${t('missing')} ${exact(a.missing)}${t('callsUnit')}`,
        calls: `${t('perCall')} ${fmt(a.calls ? a.tokens / a.calls : null)}`,
        usd: a.usd == null ? priceText(a, ui) : hasRange(a) ? `${t('toPrice')} ${ui.usd(a.usdHigh)}` : t('valuation'),
        uncached: `${t('input')} ${fmt(valueOf(a, 'input'))}`, output: `${t(a.unknownReasoning ? 'reportedReasoning' : 'reasoning')} ${fmt(a.unknownReasoning === a.calls ? null : a.reasoning)}`,
        measuredRate: `${t('coverage')} ${pct(a.input ? a.measuredInput / a.input : null)}`,
      }
      return h('div', { className: 'stats', role: 'group', 'aria-label': t('group') }, Object.keys(accents).map(key => {
        const name = key === 'usd' ? t(hasRange(a) ? 'estimateRange' : 'usd') : labelOf(key, a, t)
        const value = valueOf(a, key), before = valueOf(previous?.totals, key)
        const delta = value != null && before > 0 && !['usd', 'measuredRate'].includes(key) && previous.recordedDays === previous.length
          ? (value - before) / before : null
        const note = delta == null ? notes[key] : `${t('previous')} ${delta > 0 ? '+' : ''}${ui.share(delta)}`
        const split = note.lastIndexOf(' ')
        const title = [`${name} · ${format(ui, key, value, true)}`, notes[key]]
        if (delta != null) title.push(`${previous.from} – ${previous.to} · ${format(ui, key, before, true)}`, t('priorFull'))
        return h('button', { key, type: 'button', className: 'metric', 'data-metric': key,
          'aria-label': key === 'tokens' && delta == null ? `${name} · ${note}` : `${name} · ${format(ui, key, value, true)} · ${note}`,
          'aria-pressed': metric === key, title: title.join('\n'), onClick: () => setMetric(key), style: { '--accent': color(accents[key]) } },
          h('span', { className: 'label' }, h('i', { className: 'dot' }), name), h('b', null, format(ui, key, value)),
          h('small', null, note.slice(0, split + 1), h('span', null, note.slice(split + 1))),
          h(Area, { data: graph(series, key, true), id: `ts-mini-${key}`, mini: true }))
      }))
    }

    const palette = ['blue', 'green', 'purple', 'gold']
    const hue = i => palette[i] ? color(palette[i]) : `oklch(from var(--blue) l c calc(h + ${i * 137.5}))`
    const neutral = 'var(--dsw-alias-chart-system)'
    function labelFor(dim, key, t) {
      return dim === 'agents' || dim === 'kinds' || ['unknown', 'imported'].includes(key) ? t(key) : key
    }

    const modes = ['auto', 'manual', 'raw']
    const preferenceKey = `dsh-tokenscope:models:v1:${new URL('.', document.baseURI).pathname}`
    const aliasKey = (provider, id) => `${provider}\0${id}`
    const aliasValid = name => typeof name === 'string' && name === name.trim() &&
      /^[\p{L}\p{N}][\p{L}\p{N} ._:/@+\-\[\]=,#()]{0,127}$/u.test(name) && !name.includes('://')
    const encodeRules = rules => rules.length ? encodeURIComponent(JSON.stringify(rules)) : ''

    function preferences() {
      try {
        const saved = JSON.parse(localStorage.getItem(preferenceKey))
        if (modes.includes(saved?.mode) && Array.isArray(saved.rules) &&
          saved.rules.every(row => Array.isArray(row) && row.length === 3 && row.every(aliasValid)) &&
          new Set(saved.rules.map(([p, id]) => aliasKey(p, id))).size === saved.rules.length &&
          encodeRules(saved.rules).length <= 6144) return saved
      } catch { /* Storage may be unavailable in a private tab. */ }
      return { mode: 'auto', rules: [] }
    }

    function AliasDialog({ ui, prefs, report, dismiss, apply }) {
      const { t } = ui
      const ref = useRef(null)
      const [mode, setMode] = useState(prefs.mode)
      const [search, setSearch] = useState('')
      const [chosen, setChosen] = useState(() => new Set())
      const [name, setName] = useState('')
      const [rules, setRules] = useState(() => new Map(prefs.rules.map(rule => [aliasKey(...rule), rule])))
      const scoped = report.from || report.to || report.filters.provider || report.filters.model
      const catalog = useReport(scoped ? 'grouping=auto' : null, 0)
      const sources = (catalog.report ?? report).modelSources ?? []
      const manual = mode === 'manual'
      useEffect(() => {
        const dialog = ref.current
        dialog.showModal()
        dialog.querySelector('.pieces [aria-pressed=true]')?.focus()
        return () => dialog.close()
      }, [])

      const effective = new Map(rules)
      const label = name.trim()
      if (manual && chosen.size) {
        for (const { id, provider, suggested } of sources) {
          const key = aliasKey(provider, id)
          if (!chosen.has(key)) continue
          if (label === suggested) effective.delete(key)
          else effective.set(key, [provider, id, label])
        }
      }
      const next = { mode, rules: Array.from(effective.values()) }
      const changed = chosen.size > 0 || mode !== prefs.mode || rules.size !== prefs.rules.length
      const error = manual && chosen.size && !aliasValid(label) ? 'aliasInvalid' :
        encodeRules(next.rules).length > 6144 ? 'tooMany' : null
      const entries = sources.map(({ provider, id, suggested }) => {
        const key = aliasKey(provider, id)
        const current = mode === 'raw' ? id : manual ? effective.get(key)?.[2] ?? suggested : suggested
        return { key, provider, id, suggested, current }
      })
      // One line per ID in the preview, one per provider when editing exceptions.
      const counts = new Map(), preview = new Map()
      const term = search.trim().toLowerCase()
      for (const row of entries) {
        const key = manual ? row.key : aliasKey(row.current, row.id)
        const provider = labelFor('providers', row.provider, t)
        if (![row.id, provider, row.suggested, row.current].some(s => s.toLowerCase().includes(term))) continue
        if (preview.has(key)) preview.get(key).providers.push(provider)
        else {
          preview.set(key, { ...row, providers: [provider] })
          counts.set(row.suggested, (counts.get(row.suggested) ?? 0) + 1)
        }
      }
      const visible = [...preview.values()].sort((a, b) => counts.get(b.suggested) - counts.get(a.suggested)
        || a.suggested.localeCompare(b.suggested) || a.id.localeCompare(b.id) || a.provider.localeCompare(b.provider))
      function toggle(row) {
        const active = new Set(chosen)
        if (active.has(row.key)) active.delete(row.key)
        else {
          if (!active.size) setName(row.current)
          active.add(row.key)
        }
        setChosen(active)
      }
      function undo(key) {
        const updated = new Map(rules)
        updated.delete(key)
        setRules(updated)
        const active = new Set(chosen)
        active.delete(key)
        setChosen(active)
      }
      const single = chosen.size === 1 && entries.find(row => chosen.has(row.key))
      function splitName() {
        const used = new Set(entries.filter(row => row.key !== single.key).map(row => row.current))
        if (!used.has(single.id)) return single.id
        const provider = labelFor('providers', single.provider, t).slice(0, 48)
        for (let i = 1; ; i++) {
          const suffix = ` (${provider}${i === 1 ? '' : ` ${i}`})`
          const candidate = single.id.slice(0, 128 - suffix.length) + suffix
          if (!used.has(candidate)) return candidate
        }
      }
      const labels = new Set(entries.map(row => row.suggested))
      for (const rule of rules.values()) labels.add(rule[2])
      return h('dialog', { className: 'aliases', ref, 'aria-label': t('grouping'),
        onCancel: e => { e.preventDefault(); dismiss() }, onClick: e => { if (!changed && e.target === ref.current) dismiss() } },
        h('div', { className: 'alias-body' },
          h('div', { className: 'line' }, h('h2', null, t('grouping')), tool('close', t('close'), dismiss)),
          segments(modes, mode, value => { if (value !== mode) { setMode(value); setChosen(new Set()) } }, t('grouping'), t),
          h('div', { className: 'line' }, h('input', { type: 'search', className: 'lookup', value: search, placeholder: t('findModel'),
            'aria-label': t('findModel'), onChange: e => setSearch(e.target.value) }),
          h('small', null, `${new Set(entries.map(row => row.id)).size} ID → ${new Set(entries.map(row => row.current)).size} ${t('models')}`)),
          h('div', { className: 'alias-row label' }, h('span', null, t('source')), h('span', null, t('target'))),
          h('div', { className: 'alias-list' },
            scoped && !catalog.report && h('small', { role: 'status' }, t(catalog.error ?? 'loading')),
            !visible.length && h('div', { className: 'placeholder' }, t('noMatch')),
            visible.map(row => h('div', { key: row.key, className: `alias-row${chosen.has(row.key) ? ' chosen' : ''}` },
              h(manual ? 'label' : 'span', null,
                manual && h('input', { type: 'checkbox', checked: chosen.has(row.key), onChange: () => toggle(row) }),
                h('span', null, row.id, h('small', { title: row.providers.join(', ') }, row.providers.join(' · ')))),
              h('span', { className: manual && effective.has(row.key) ? 'edited' : '' }, h('span', null, row.current || '–'),
                manual && effective.has(row.key) && tool('undo', t('undo'), () => undo(row.key)))))),
          manual && chosen.size > 0 && h('div', { className: 'alias-controls' },
            h('small', null, `${t('selected')} ${chosen.size}`),
            h('input', { className: 'alias-name', value: name, maxLength: 128, list: 'ts-alias-options',
              placeholder: t('target'), 'aria-label': t('target'), onChange: e => setName(e.target.value) }),
            h('datalist', { id: 'ts-alias-options' }, Array.from(labels, value => h('option', { key: value, value }))),
            single && h('button', { onClick: () => setName(splitName()) }, t('separate'))),
          error && h('p', { role: 'alert' }, t(error)),
          h('div', { className: 'alias-controls' },
            h('button', { onClick: dismiss }, t('cancel')),
            h('button', { className: 'apply', disabled: !!error, onClick: () => apply(next) }, t('apply')))))
    }

    const priceKey = `dsh-tokenscope:prices:v1:${new URL('.', document.baseURI).pathname}`
    const validRate = n => Number.isFinite(n) && n >= 0 && n <= 100000
    const priceable = id => aliasValid(id) && !['unknown', 'imported'].includes(id)
    const rateKey = row => aliasKey(row[6] ?? '', row[0])
    const validRow = row => Array.isArray(row) && (row.length === 6 || (row.length === 7 && priceable(row[6]))) && aliasValid(row[0]) &&
      validRate(row[1]) && validRate(row[2]) && row.slice(3, 5).every(n => n === null || validRate(n)) &&
      Number.isFinite(row[5]) && row[5] >= 1 && row[5] <= 100

    function pricePreferences() {
      try {
        const obj = JSON.parse(localStorage.getItem(priceKey))
        if (Array.isArray(obj?.rows) && obj.rows.every(validRow) && new Set(obj.rows.map(rateKey)).size === obj.rows.length &&
          encodeRules(obj.rows).length <= 4096) return { peak: obj.peak !== false, auto: obj.auto === true, rows: obj.rows }
      } catch { /* Unavailable storage leaves the offline defaults in effect. */ }
      return { peak: true, auto: false, rows: [] }
    }

    async function loadPrices(mode, signal) {
      const response = await fetch(priceEndpoint, {
        method: mode ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store',
        signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
        headers: { 'X-TokenScope': '1', ...(mode && { 'X-TokenScope-Sync': mode }) },
      })
      if (!response.ok) throw new Error('Prices unavailable')
      return response.json()
    }

    const rateKeys = ['input', 'output', 'shortRead', 'shortWrite', 'multiple']
    function PriceDialog({ settings, report, ui, onApply, onSync, dismiss, initialTab }) {
      const { t, exact } = ui
      const ref = useRef(null), loading = useRef(null)
      const [catalog, setCatalog] = useState(null)
      const [error, setError] = useState(false)
      const [pending, setPending] = useState(false)
      const [peak, setPeak] = useState(settings.peak)
      const [auto, setAuto] = useState(settings.auto)
      const [tab, setTab] = useState(initialTab)
      const [term, setTerm] = useState('')
      const [editing, setEditing] = useState(null)
      const [draft, setDraft] = useState([])
      const [overrides, setOverrides] = useState(() => new Map(settings.rows.map(row => [rateKey(row), row])))
      const [dirty, setDirty] = useState(false)

      async function load(mode) {
        loading.current?.abort()
        const ctl = new AbortController()
        loading.current = ctl
        setPending(true)
        setError(false)
        try {
          const result = await loadPrices(mode, ctl.signal)
          if (ctl.signal.aborted) return
          setCatalog(result)
          if (mode) onSync()
        } catch { if (!ctl.signal.aborted) setError(true) }
        finally { if (!ctl.signal.aborted) setPending(false) }
      }
      useEffect(() => {
        const modal = ref.current
        modal.showModal()
        modal.querySelector('.price-search')?.focus()
        void load()
        return () => { loading.current?.abort(); modal.close() }
      }, [])

      const available = new Map((catalog?.rates ?? []).map(p => [p.id, p]))
      for (const p of report.pricing.used) {
        if (!available.has(p.id)) available.set(p.id, p.source === 'custom' ? { id: p.id, source: 'unpriced' } : p)
      }
      const used = new Map(report.pricing.used.map(p => [p.id, p]))
      const scoped = new Map()
      for (const [id, input, output, read, write, factor, provider] of overrides.values()) {
        if (provider) {
          if (!scoped.has(id)) scoped.set(id, new Set())
          scoped.get(id).add(provider)
          if (!available.has(id)) available.set(id, { id, source: 'unpriced' })
        } else available.set(id, { id, rate: { input, output, read, write, peak: factor, tiers: [] }, source: 'custom' })
      }
      function gap(p) {
        const usage = used.get(p.id)
        if (!usage || p.rate) return null
        const remaining = usage.providers?.filter(r => !scoped.get(p.id)?.has(r.provider)) ?? [usage]
        const calls = remaining.reduce((n, r) => n + r.calls, 0)
        return calls ? { calls, tokens: remaining.reduce((n, r) => n + r.tokens, 0) } : null
      }
      const needle = term.trim().toLowerCase()
      const list = [...available.values()].filter(p => (tab === 'catalog' || used.has(p.id)) &&
        (tab !== 'gaps' || gap(p)) && (p.id.toLowerCase().includes(needle) ||
          used.get(p.id)?.providers?.some(r => r.provider.toLowerCase().includes(needle)) ||
          [...(scoped.get(p.id) ?? [])].some(id => id.toLowerCase().includes(needle))))
        .sort((a, b) => Number(!!a.rate) - Number(!!b.rate) || Number(b.source === 'custom') - Number(a.source === 'custom') ||
          (tab === 'catalog' ? 0 : (used.get(b.id)?.tokens ?? 0) - (used.get(a.id)?.tokens ?? 0)) || a.id.localeCompare(b.id))
      const record = editing && available.get(editing.id)
      const channels = editing && new Set([...(used.get(editing.id)?.providers ?? []).map(p => p.provider).filter(priceable),
        ...(scoped.get(editing.id) ?? [])])
      const custom = editing && [editing.id, ...draft.map((value, i) => value === '' ? (i === 2 || i === 3 ? null : NaN) : Number(value)),
        ...(editing.provider ? [editing.provider] : [])]
      const hasEdit = editing && dirty
      const result = new Map(overrides)
      if (hasEdit) result.set(rateKey(custom), custom)
      const rows = [...result.values()]
      const invalid = hasEdit && !validRow(custom) ? 'invalidRate' : encodeRules(rows).length > 4096 ? 'tooMany' : null
      const stamp = catalog ?? report.pricing
      function edit(p, provider = '') {
        const saved = overrides.get(aliasKey(provider, p.id))
        const rate = p.rate
        setEditing({ id: p.id, provider })
        setDirty(false)
        setDraft((saved?.slice(1, 6) ?? [rate?.input, rate?.output, rate?.read, rate?.write, rate?.peak ?? 1]).map(n => String(n ?? '')))
      }
      function rowView(p) {
        const { id, rate, source } = p
        const values = [rate?.input, rate?.read, rate?.write, rate?.output]
        const origin = source === 'custom' ? t('customPrice') : source === 'models.dev' ? rate.vendor : t(source)
        const usage = gap(p)
        const count = scoped.get(id)?.size ?? 0
        return h('button', { key: id, className: 'price-row', onClick: () => edit(p), title: `${t('priceEdit')} · ${id}` },
          h('span', null, id, h('small', null, !rate && count ? t('noDefault') : origin,
            count > 0 && h('span', { className: 'scoped' }, ` · ${t('routeRate')} ${count}`),
            h('span', { className: 'edit-icon' }, h(Icon, { name: 'pencil', size: 11 })))),
          rate ? values.map((n, i) => h('span', { key: i, title: n == null ? t('pricePrompt') : undefined }, n ?? '–'))
            : h('span', { className: 'rate-missing' }, usage && `${exact(usage.calls)}${t('callsUnit')} · ${ui.fmt(usage.tokens)} tokens`,
              h('b', null, t(!usage && count ? 'priceEdit' : 'fillPrice'))),
          rate && h('span', null, rate.peak > 1 ? `×${rate.peak}` : '–'))
      }
      function rateInput(key, index) {
        return h('label', { key }, t(key), h('input', { type: 'number', min: index === 4 ? 1 : 0, max: index === 4 ? 100 : 100000,
          step: 'any', inputMode: 'decimal', value: draft[index], placeholder: index === 2 || index === 3 ? t('pricePrompt') : '',
          onChange: e => { const value = e.target.value; setDirty(true); setDraft(old => old.map((v, i) => i === index ? value : v)) } }))
      }
      const changed = hasEdit || peak !== settings.peak || auto !== settings.auto || overrides.size !== settings.rows.length
      function cancel() {
        if (editing) { setEditing(null); setDirty(false) } else dismiss()
      }
      return h('dialog', { ref, className: 'aliases rate-modal', 'aria-label': t('rates'),
        onCancel: e => { e.preventDefault(); cancel() }, onClick: e => { if (!changed && e.target === ref.current) dismiss() } },
        h('div', { className: 'alias-body' },
          h('div', { className: 'line' }, h('h2', null, t('rates'), h('small', { className: 'label' }, `${t('cacheBase')} · ${t('rateUnit')}`)),
            tool('close', t('close'), dismiss)),
          editing ? h(React.Fragment, null,
            h('strong', { className: 'price-info' }, editing.id),
            channels.size > 0 && h('label', { className: 'rate-scope' }, t('rateScope'),
              h('select', { value: editing.provider, disabled: dirty, onChange: e => edit(record, e.target.value) },
                h('option', { value: '' }, t('defaultRate')),
                [...channels].map(provider => h('option', { key: provider, value: provider }, provider,
                  scoped.get(editing.id)?.has(provider) ? ` · ${t('routeRate')}` : '')))),
            h('div', { className: 'rate-editor' }, rateKeys.map(rateInput)),
            h('small', null, editing.provider && t('editScopeHint'), ' ', t('pricingHint'), ' ', t('replaceTier')),
            Number(draft[4]) > 1 && h('small', null, `${t('peakHint')} · ${t('window')}`),
            Number(draft[4]) > 1 && validRow(custom) && h('div', { className: 'price-line' },
              h('strong', null, t('peakFactor')), ...draft.slice(0, 4).map((v, i) => h('span', { key: i },
                `${t(rateKeys[i])} ${ui.usd(Number(v || draft[0]) * Number(draft[4]))}`))),
            !overrides.has(rateKey(custom)) && record?.rate?.tiers?.map(step => h('div', { className: 'price-line', key: step.min },
              h('strong', null, `${t('priceRule')} ≥ ${exact(step.min)}`),
              `${t('input')} ${step.input} · ${t('shortRead')} ${step.read ?? '–'} · ${t('shortWrite')} ${step.write ?? '–'} · ${t('output')} ${step.output}`)),
            overrides.has(rateKey(custom)) && h('div', { className: 'tools' }, h('button', { onClick: () => {
              const updated = new Map(overrides); updated.delete(rateKey(custom)); setOverrides(updated); cancel()
            } }, h(Icon, { name: 'undo', size: 13 }), ' ', t(editing.provider ? 'inheritRate' : 'restorePrice')))) : h(React.Fragment, null,
            h('div', { className: 'cost-options' },
              h('label', null, h('input', { type: 'checkbox', checked: peak, onChange: e => setPeak(e.target.checked) }), t('peakMode')),
              h('label', { title: t('syncInfo') }, h('input', { type: 'checkbox', checked: auto, onChange: e => setAuto(e.target.checked) }), t('onlinePrices')),
              h('button', { className: 'sync-prices', title: t('syncInfo'), disabled: pending, onClick: () => load('now') },
                h(Icon, { name: 'refresh', size: 14 }), t(pending ? 'syncing' : 'syncNow'))),
            h('div', { className: 'price-line', role: 'status' },
              stamp.checkedAt ? `models.dev · ${stamp.count}${t('entries')} · ${t('synced')} ${new Date(stamp.checkedAt).toLocaleString()}`
                : `${t('snapshot')} · ${stamp.snapshotDate} · models.dev`,
              (error || stamp.failed) && h('span', { role: 'alert' }, t('priceError'))),
            peak && h('small', null, `${t('peakHint')} · ${t('window')}`),
            h('div', { className: 'line' }, segments(['used', 'gaps', 'catalog'], tab, setTab, t('rates'), t),
              h('input', { type: 'search', className: 'price-search', value: term, 'aria-label': t('priceSearch'),
                placeholder: t('priceSearch'), onChange: e => setTerm(e.target.value) })),
            h('div', { className: 'price-list' },
              h('div', { className: 'price-row label' }, ['models', 'input', 'shortRead', 'shortWrite', 'output', 'peakFactor'].map(k => h('span', { key: k }, t(k)))),
              list.length ? list.map(rowView) : h('div', { className: 'placeholder' }, t(pending ? 'loading' : 'noMatch'))),
            h('small', { className: 'price-info' }, t('priceInfo'), ' ', t('estimateNote'))),
          invalid && h('p', { role: 'alert' }, t(invalid)),
          h('div', { className: 'alias-controls' }, changed && h('span', { className: 'label', role: 'status' }, t('pricePending')),
            h('button', { onClick: cancel }, t('cancel')),
            h('button', { className: 'apply', disabled: !!invalid || pending, onClick: () => onApply({ auto, peak, rows }) }, t('apply')))))
    }

    function Mix({ scope, ui, focus, basis, setBasis, modelColors, grouping }) {
      const { t, exact, fmt, share } = ui
      const [hover, setHover] = useState(null)
      const sum = scope.totals[basis]
      const items = scope.models.filter(row => row[basis] > 0).sort((a, b) => b[basis] - a[basis])
      const slices = items.slice(0, 4).map(row => ({ key: row.key, value: row[basis] }))
      if (items.length > 4) slices.push({ key: null, value: items.slice(4).reduce((n, r) => n + r[basis], 0) })
      let offset = 0
      const fill = slices.map(({ key, value }, i) => {
        const start = offset
        offset += value / sum * 100
        const gap = slices.length === 1 ? 0 : Math.min(.48, (offset - start) / 5)
        const base = modelColors.get(key) ?? neutral
        const tint = hover != null && hover !== i ? `color-mix(in srgb,${base} 40%,var(--paper))` : base
        return `${tint} ${start}% ${offset - gap}%,var(--paper) ${offset - gap}% ${offset}%`
      })
      const active = slices[hover] ?? slices[0]
      return h('section', { className: 'mix' },
        h('div', { className: 'line' }, h('h2', null, t('mix'), scope.day && h('small', { className: 'label' }, scope.day.slice(5)),
          h('button', { className: 'tool group-button', 'data-mode': grouping.mode, 'aria-haspopup': 'dialog',
            title: `${t('grouping')} · ${t(grouping.mode)}`, 'aria-label': `${t('grouping')} · ${t(grouping.mode)}`,
            onClick: grouping.open }, h(Icon, { name: 'merge' }), grouping.mode === 'manual' && grouping.count > 0 ? grouping.count : null)),
          h('div', { className: 'pieces basis', role: 'group', 'aria-label': t('mix') },
            ['tokens', 'calls', 'usd'].map(key => h('button', { key, 'aria-pressed': basis === key,
              title: key === 'usd' ? t('lowInfo') : t(key), onClick: () => { setHover(null); setBasis(key) } },
              key === 'calls' ? t('metered') : key === 'usd' ? 'USD' : 'Token')))),
        !sum ? h('div', { className: 'placeholder' }, t('none')) : h('div', { className: 'wheel' },
          h('div', { className: 'donut', style: { background: `conic-gradient(${fill.join(',')})` }, 'aria-hidden': true },
            h('div', { className: 'hole' }, h('b', null, share(active.value / sum)),
              h('small', null, active.key == null ? t('rest') : `Top ${slices.indexOf(active) + 1}`))),
          h('div', { className: 'slices' }, slices.map(({ key, value }, i) => {
            const label = key == null ? t('rest') : labelFor('models', key, t)
            const title = `${label} · ${basis === 'usd' ? ui.usd(value) : `${exact(value)} ${basis === 'tokens' ? 'tokens' : t('metered')}`}`
            return h(key == null ? 'div' : 'button', { key: key ?? 'other-slice', className: 'slice',
              title, style: { '--accent': modelColors.get(key) ?? neutral }, onMouseEnter: () => setHover(i), onMouseLeave: () => setHover(null),
              ...(key == null ? {} : { onClick: () => focus('model', key), onFocus: () => setHover(i), onBlur: () => setHover(null),
                'aria-label': `${t('focus')} ${title}` }) }, h('i', { className: 'dot' }),
            h('span', null, label), h('b', null, basis === 'usd' ? ui.usd(value) : fmt(value)), h('em', null, share(value / sum)))
          }))))
    }

    function UsageCells({ row, ui, total, nested = false }) {
      const { t, exact, pct, fmt } = ui
      const fraction = row.calls && total > 0 ? row.tokens / total : null
      const quantity = key => valueOf(row, key)
      return h(React.Fragment, null,
        h('span', { role: 'cell', className: 'count' }, exact(row.calls),
          nested && row.missing > 0 && h('small', null, `${t('missing')} ${exact(row.missing)}${t('callsUnit')}`)),
        ['input', 'output'].map(key => h('span', { key, role: 'cell', className: 'split', title: exact(quantity(key)) }, fmt(quantity(key)))),
        h('span', { role: 'cell', title: exact(quantity('tokens')) }, h('b', null, fmt(quantity('tokens')))),
        h('span', { role: 'cell', className: 'money', title: priceText(row, ui) },
          row.usd == null ? h('small', null, priceText(row, ui)) : ui.usd(row.usd),
          hasRange(row) && h('small', null, `～ ${ui.usd(row.usdHigh)}`),
          row.unpricedCalls > 0 && row.pricedCalls > 0 && h('small', null, t('mixedCost'))),
        h('span', { role: 'cell', className: 'meter', title: nested ? t('withinModel') : undefined },
          fraction != null && h('i', null, h('b', { style: { width: `${fraction * 100}%` } })), h('span', null, pct(fraction))))
    }

    function ModelRoutes({ row, ui, focus, expanded, toggle }) {
      const routes = row.providers
      if (!routes?.length) return null
      const { t, pct, exact } = ui
      const first = routes[0], name = labelFor('providers', first.key, t)
      const missing = `${t('missing')} ${exact(first.missing)}${t('callsUnit')}`
      if (routes.length === 1) return h('button', { type: 'button', className: 'route',
        title: `${t('focus')} · ${row.key} · ${name}`, onClick: () => focus('provider', first.key, row.key) },
        first.missing ? `${name} · ${missing}` : name)
      const summary = `${name} ${first.calls ? pct(row.tokens ? first.tokens / row.tokens : null) : missing} +${routes.length - 1}`
      return h('button', { type: 'button', className: 'route', 'aria-expanded': expanded, onClick: toggle,
        'aria-label': `${row.key} · ${t('sourceShare')} · ${routes.length}` }, h(Icon, { name: 'right', size: 12 }),
        expanded ? `${t('providers')} · ${routes.length} · ${t('withinModel')}` : summary)
    }

    function Ranking({ scope, dim, setDim, ui, focus, modelColors }) {
      const { t, exact } = ui
      const [limit, setLimit] = useState(10)
      const [query, setQuery] = useState('')
      const [sort, setSort] = useState({ field: 'tokens', sign: -1 })
      const [expanded, setExpanded] = useState(null)
      const field = dim === 'models' ? 'model' : dim === 'providers' ? 'provider' : null
      const rows = scope[dim], total = scope.totals.tokens
      const needle = query.trim().toLowerCase()
      const matches = rows.filter(row => labelFor(dim, row.key, t).toLowerCase().includes(needle) ||
        row.providers?.some(r => labelFor('providers', r.key, t).toLowerCase().includes(needle)))
      matches.sort((a, b) => Number(a[sort.field] == null) - Number(b[sort.field] == null) ||
        sort.sign * (a[sort.field] - b[sort.field]) || b.tokens - a.tokens || a.key.localeCompare(b.key))
      const changeSort = key => setSort({ field: key, sign: key === sort.field ? -sort.sign : -1 })
      const head = (key, cls = '') => {
        const current = sort.field === key
        return h('span', { className: cls, role: 'columnheader', 'aria-sort': current ? sort.sign === 1 ? 'ascending' : 'descending' : 'none' },
          h('button', { onClick: () => changeSort(key), title: t(key) }, t(key), current && h(Icon, { name: 'sort', size: 12 })))
      }
      return h('section', { className: 'breakdown' },
        h('div', { className: 'line' }, segments(dimensions, dim, value => { setDim(value); setQuery(''); setLimit(10) }, t('distribution'), t),
          h('input', { type: 'search', className: 'search', value: query,
            placeholder: dim === 'models' ? t('findModel') : `${t('find')} · ${t(dim)}`,
            'aria-label': dim === 'models' ? t('findModel') : `${t('find')} ${t(dim)}`,
            onChange: e => { setLimit(10); setQuery(e.target.value) } })),
        h('div', { role: 'table', 'aria-label': t(dim) },
          h('div', { className: 'rank label', role: 'row' },
            h('span', { role: 'columnheader' }, `${t(dim)} · ${dim === 'sessions' && scope.sessionsTotal > rows.length ? t('top') : matches.length}`),
            head('calls', 'count'), head('input', 'split'), head('output', 'split'), head('tokens'),
            head('usd'), h('span', { role: 'columnheader', className: 'share-heading' }, `Token ${t('ratio')}`)),
          matches.slice(0, limit).map((row, index) => {
            const open = dim === 'models' && expanded === row.key && row.providers?.length > 1
            const label = labelFor(dim, row.key, t)
            const tint = dim === 'models' ? modelColors.get(row.key) ?? neutral : color('blue')
            return h('div', { key: row.key, role: 'rowgroup', style: { '--accent': tint } },
              h('div', { role: 'row', className: 'rank' },
                h('span', { role: 'cell' }, h('span', { className: 'order' }, index + 1), dim === 'models' && h('i', { className: 'dot' }),
                  field ? h('span', { className: 'model-name' },
                    h('button', { className: 'filter-name', onClick: () => focus(field, row.key), title: `${t('focus')} · ${label}` }, label),
                    dim === 'models' && h(ModelRoutes, { row, ui, focus, expanded: open, toggle: () => setExpanded(open ? null : row.key) })) : label),
                h(UsageCells, { row, ui, total })),
              open && row.providers.map(source => {
                const name = labelFor('providers', source.key, t)
                const count = source.calls ? `${exact(source.tokens)} tokens` : `${t('missing')} ${exact(source.missing)}${t('callsUnit')}`
                return h('div', { key: source.key, role: 'row', className: 'rank source-row' },
                  h('span', { role: 'cell' }, h('button', { type: 'button', className: 'filter-name',
                    title: `${t('focus')} · ${label} · ${name} · ${count}`, onClick: () => focus('provider', source.key, row.key) }, name)),
                  h(UsageCells, { row: source, ui, total: row.tokens, nested: true }))
              }))
          })),
        !matches.length && h('div', { className: 'placeholder' }, t('noMatch')),
        matches.length > 10 && h('button', { className: 'pager', onClick: () => setLimit(limit >= matches.length ? 10 : limit + 25) },
          t(limit >= matches.length ? 'less' : 'more')))
    }

    function UsageCalendar({ report, metric, ui, day, choose, month, setMonth, maximum }) {
      const { t } = ui
      const [hover, setHover] = useState(null)
      const from = report.from ?? report.days[0].key, to = report.to ?? report.days.at(-1).key
      const first = `${month}-01`
      const last = shift(`${shift(first, 31).slice(0, 7)}-01`, -1)
      const rows = new Map(report.days.map(row => [row.key, row]))
      const heat = value => ({ '--heat': `${5 + 39 * Math.sqrt(value / (maximum || 1))}%` })
      const keys = Array.from({ length: Number(last.slice(-2)) }, (_, index) => shift(first, index))
      const focusDay = [hover, day, report.today, keys.find(key => rows.has(key))].find(key =>
        key?.startsWith(month) && rows.has(key))
      function describe(key) {
        if (key < from || key > to) return `${key} · ${t('outside')}`
        const point = rows.get(key)
        const value = valueOf(point, metric)
        const amount = !point ? t('noRecord') : !point.calls ? t('missing') : metric === 'usd' ? priceText(point, ui)
          : value == null ? t('none') : format(ui, metric, value, true)
        return `${key} · ${labelOf(metric, point ?? report.totals, t)} ${amount}`
      }
      function move(e, index) {
        const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
        if (!offset) return
        e.preventDefault()
        const cells = e.currentTarget.parentElement.querySelectorAll('button')
        for (let i = index + offset; cells[i]; i += offset) {
          if (!cells[i].disabled) { cells[i].focus(); break }
        }
      }
      return h('div', { className: 'calendar', role: 'group', 'aria-label': t('calendar') },
        h('div', { className: 'line' }, h('div', { className: 'cal-nav' },
          tool('left', t('earlierMonth'), () => setMonth(shift(first, -1).slice(0, 7)), first <= from),
          h('b', { 'aria-live': 'polite' }, month),
          tool('right', t('laterMonth'), () => setMonth(shift(last, 1).slice(0, 7)), last >= to)),
          h('div', { className: 'cal-scale', 'aria-hidden': true }, t('low'),
            [0, .0625, .25, .5625, 1].map(n => h('i', { key: n, style: heat(n * (maximum || 1)) })), t('high'))),
        h('div', { className: 'cal-grid', onMouseLeave: () => setHover(null) },
          t('weekdays').split(' ').map(label => h('small', { key: label }, label)),
          keys.map((key, i) => {
            const point = rows.get(key), value = valueOf(point, metric)
            const outside = key < from || key > to
            return h('button', { key, type: 'button', className: 'cal-day', title: describe(key), 'aria-label': describe(key),
              'aria-pressed': day === key, 'aria-current': report.today === key ? 'date' : undefined,
              'data-outside': outside, 'data-known': value != null, 'data-missing': !!point && value == null,
              style: { gridColumnStart: i === 0 ? weekday(first) + 1 : undefined, ...heat(value ?? 0) },
              disabled: outside || !point, tabIndex: focusDay === key ? 0 : -1, onKeyDown: e => move(e, i),
              onFocus: () => setHover(key), onBlur: () => setHover(null), onMouseEnter: () => setHover(key),
              onClick: () => choose(key === day ? null : key) }, i + 1)
          })),
        h('small', { className: 'cal-caption' }, focusDay ? describe(focusDay) : t('noRecord')))
    }

    function Trend({ report, series, metric, ui, day, choose, dailyView, setDailyView }) {
      const { t, exact } = ui
      const [hover, setHover] = useState(null)
      const [hourlyView, setHourlyView] = useState('bars')
      const [hour, setHour] = useState(null)
      const [month, setMonth] = useState(null)
      const data = useMemo(() => graph(series, metric), [series, metric])
      const { peak, samples, ceiling } = data
      const hourly = !!(report.hours || report.timedHours)
      const mode = hourly ? hourlyView : dailyView
      const setMode = hourly ? setHourlyView : setDailyView
      const label = labelOf(metric, report.totals, t)
      const show = (v, full) => format(ui, metric, v, full)
      const active = series.findIndex(row => row.key === (hover || (hourly ? hour : day)))
      const row = series[active]
      const position = (active + .5) * 100 / series.length
      const xLabel = key => hourly ? key : key.slice(5)
      const labels = new Set(Array.from({ length: Math.min(series.length, 5) }, (_, i) =>
        Math.round((series.length - 1) * i / Math.max(1, Math.min(4, series.length - 1)))))
      const calendar = !hourly && mode === 'calendar'
      const pickDay = key => { if (key) setMonth(key.slice(0, 7)); choose(key) }
      const select = key => hourly ? setHour(hour === key ? null : key) : pickDay(day === key ? null : key)
      function move(e) {
        const el = e.currentTarget
        const next = { ArrowRight: el.nextElementSibling, ArrowLeft: el.previousElementSibling,
          Home: el.parentElement.firstElementChild, End: el.parentElement.lastElementChild }[e.key]
        if (next) { e.preventDefault(); next.focus() }
      }
      return h('section', { className: 'trend', style: { '--accent': color(accents[metric]) } },
        h('div', { className: 'line' }, h('h2', null, t('trend'), h('span', { className: 'label' }, hourly ? `${label} · ${t('hourly')}` : label)),
          h('div', { className: 'pieces', role: 'group', 'aria-label': t('trend') }, (hourly ? ['area', 'bars'] : ['area', 'bars', 'calendar']).map(key =>
            h('button', { key, className: 'tool', title: t(key), 'aria-label': t(key), 'aria-pressed': mode === key,
              onClick: () => { setHover(null); setMode(key) } }, h(Icon, { name: key === 'bars' ? 'chart' : key }))))),
        calendar ? h(UsageCalendar, { report, metric, ui, day, choose: pickDay, setMonth,
          month: month ?? (day ?? report.to ?? report.days.at(-1).key).slice(0, 7), maximum: samples[peak] }) :
        h('div', { className: 'plot' },
          h('div', { className: 'axis', 'aria-hidden': true }, [1, .75, .5, .25, 0].map(f => h('div', { key: f, className: 'tick' },
            h('small', null, metric === 'calls' ? ui.fmt(Math.round(ceiling * f)) : show(ceiling * f))))),
          mode === 'area' && h(Area, { id: 'ts-area', data }),
          h('div', { className: 'targets', onMouseLeave: () => setHover(null) }, series.map((point, i) => {
            const v = samples[i]
            return h('button', { key: point.key, className: 'bar', 'aria-label': `${point.key} · ${label} ${show(v, true)}`,
              'aria-pressed': (hourly ? hour : day) === point.key, 'aria-disabled': !point.calls && !point.missing,
              tabIndex: i === (active >= 0 ? active : series.length - 1) ? 0 : -1, onKeyDown: move,
              onClick: () => { if (point.calls || point.missing) select(point.key) },
              onMouseEnter: () => setHover(point.key), onFocus: () => setHover(point.key), onBlur: () => setHover(null) },
            mode === 'bars' && v != null && h('span', { className: 'column', style: { height: `${v / ceiling * 100}%` } }),
            labels.has(i) && h('small', null, xLabel(point.key)))
          })),
          row && h('span', { className: 'cursor', style: { left: `${position}%` } },
            samples[active] != null && h('i', { style: { bottom: `${samples[active] / ceiling * 100}%` } })),
          hover && row && h('div', { className: 'bubble', style: position >= 50 ? { left: 4 } : { right: 4 } },
            h('small', null, row.key), h('b', null, metric === 'usd' && row.calls ? priceText(row, ui)
              : samples[active] == null ? t('none') : `${label} ${show(samples[active], true)}`),
            row.calls > 0 && h('span', null, `${t('metered')} ${exact(row.calls)} · ${ui.fmt(row.tokens)} tokens`))),
        h('div', { className: 'under' }, peak >= 0 && h('button', { className: 'peak', onClick: () => select(series[peak].key), title: series[peak].key },
          t('peak'), h('b', null, `${xLabel(series[peak].key)} · ${show(samples[peak])}`)),
        hourly && hour ? h('span', null, hour, h('b', null, show(valueOf(series.find(r => r.key === hour), metric)))) :
          h('span', null, t('active'), h('b', null, report.days.filter(r => r.calls).length)),
        series.length > 1 && h('select', { 'aria-label': t(hourly ? 'byHour' : 'chooseDay'), value: (hourly ? hour : day) ?? '',
          onChange: e => hourly ? setHour(e.target.value || null) : pickDay(e.target.value || null) },
          h('option', { value: '' }, t(hourly ? 'byHour' : 'chooseDay')),
          series.filter(item => item.calls || item.missing).map(item => h('option', { key: item.key, value: item.key }, item.key))),
        report.timedHours && h('span', { className: 'partial-time' }, `${t('timed')} ${exact(report.totals.calls - report.importedCalls)} / ${exact(report.totals.calls)}`),
        report.from === report.to && report.from && !hourly && h('span', null, t('dateOnly'))))
    }

    function CostLine({ report, ui, open, chart }) {
      const { t, usd, exact, pct } = ui
      const a = report.totals
      const entry = (key, value) => h('span', null, t(key), h('b', null, usd(value)))
      return h('div', { className: 'cost-line' },
        h('button', { className: 'prices-open', 'aria-haspopup': 'dialog', onClick: () => open('used'), title: t('priceSettings') },
          h(Icon, { name: 'dollar', size: 14 }), t('rates')),
        report.pricing.peak && a.pricedCalls > 0 && h(React.Fragment, null,
          entry('peakCost', a.peakUsd), entry('valleyCost', a.valleyUsd),
          a.flatUsd > 0 && entry('flatCost', a.flatUsd),
          a.unknownBandCalls > 0 && h('span', { title: `${exact(a.unknownBandCalls)}${t('callsUnit')} · ${t('estimateNote')}` },
            t('noBand'), h('b', null, usd(a.unknownUsd)))),
        !report.pricing.peak && h('span', null, t('base')),
        h('span', { title: `${exact(a.pricedTokens)} / ${exact(a.tokens)} tokens` },
          `${t('priced')} ${pct(a.tokens ? a.pricedTokens / a.tokens : null)}`),
        a.unpricedCalls > 0 && h('button', { className: 'price-gap', title: `${exact(a.tokens - a.pricedTokens)} tokens`, onClick: () => open('gaps') },
          `${t('unpriced')} ${exact(a.unpricedCalls)}${t('callsUnit')}`),
        h('span', { className: 'price-note', title: t('priceInfo') }, t(chart && hasRange(a) ? 'lowInfo' : 'listed')),
        report.pricing.failed && h('span', { role: 'alert' }, t('priceError')))
    }

    function Dashboard({ report, ui, day, choose, focus, dim, setDim, metric, setMetric, modelColors, grouping, openPrices, dailyView, setDailyView }) {
      const [basis, setBasis] = useState('tokens')
      const series = useMemo(() => seriesFor(report), [report])
      const { t, exact, fmt, pct } = ui
      const a = report.totals
      const scope = day && report.detail?.day === day ? report.detail : report
      const active = report.days.filter(r => r.calls).length
      const parts = components(a).filter(([key, , v]) => key !== 'other' || v)
      return h(React.Fragment, null,
        h(Summary, { report, ui, series, metric, setMetric: key => {
          setMetric(key)
          if (key === 'usd') setBasis('usd')
          else if (basis === 'usd') setBasis(key === 'calls' ? 'calls' : 'tokens')
        } }),
        h(CostLine, { report, ui, open: openPrices, chart: metric === 'usd' || basis === 'usd' }),
        h('div', { className: 'pair' },
          h(Trend, { key: `${report.from}:${report.to}`, report, series, metric, ui, day, choose, dailyView, setDailyView }),
          h(Mix, { scope, ui, focus, basis, setBasis, modelColors, grouping })),
        scope.day && h('div', { className: 'details', role: 'status' },
          h('strong', null, `${t('detail')} · ${scope.day}`), h('span', null, `${exact(valueOf(scope.totals, 'tokens'))} tokens`),
          h('span', null, `${t('usd')} ${priceText(scope.totals, ui)}`),
          h('span', null, `${t('calls')} ${exact(scope.totals.calls)}`),
          scope.totals.missing > 0 && h('span', null, `${t('missing')} ${exact(scope.totals.missing)}${t('callsUnit')}`),
          h('span', null, `${t('input')} ${fmt(valueOf(scope.totals, 'input'))}`),
          h('span', null, `${t('output')} ${fmt(valueOf(scope.totals, 'output'))}`),
          h('span', null, `${labelOf('measuredRate', scope.totals, t)} ${pct(scope.totals.measuredRate)}`),
          scope.totals.unknownCache > 0 && h('span', null, `${t('coverage')} ${pct(scope.totals.input ? scope.totals.measuredInput / scope.totals.input : null)}`),
          tool('close', t('close'), () => choose(null))),
        h(Ranking, { key: scope.day ?? 'period', scope, dim, setDim, ui, focus, modelColors }),
        h('details', { className: 'foot' },
          h('summary', null, `${t('structure')} · ${t('data')} ${pct(a.calls + a.missing ? a.calls / (a.calls + a.missing) : null)} · ${t('missing')} ${exact(a.missing)}`),
          h('div', { className: 'parts' }, parts.map(([key, tint, value]) => h('span', { key, style: { flex: value, background: color(tint) } }))),
          h('div', { className: 'measures' }, parts.map(([key, tint, value]) => h('span', { key, className: 'measure', style: { '--accent': color(tint) } },
            h('i', { className: 'dot' }), t(key), h('b', { title: exact(value) }, fmt(value))))),
          h('div', { className: 'note' }, h('span', null, `${t('avg')} ${fmt(active ? a.tokens / active : null)}`),
            h('span', null, `${t('partial')} ${exact(a.partial)}`), h('span', null, `${t('imported')} ${exact(report.importedCalls)}`),
            h('span', null, `${t('extraCost')} ${exact(a.approximateCalls)}`),
            h('span', null, `${t('noBand')} ${exact(a.unknownBandCalls)}${t('callsUnit')}`))))
    }

    function Page({ locale }) {
      const active = useSyncExternalStore(fn => locale.subscribe(fn), () => locale.getLocale().active)
      const ui = useMemo(() => display(active.startsWith('zh')), [active])
      const { t } = ui
      const [span, setSpan] = useState('all')
      const [dates, setDates] = useState({ from: '', to: '' })
      const [today, setToday] = useState('')
      const [day, setDay] = useState(null)
      const [dim, setDim] = useState('models')
      const [filters, setFilters] = useState({})
      const [prefs, setPrefs] = useState(preferences)
      const [editing, setEditing] = useState(false)
      const [pricing, setPricing] = useState(pricePreferences)
      const [priceTab, openPrices] = useState(null)
      const [autoFailed, setAutoFailed] = useState(false)
      const [unsaved, setUnsaved] = useState(false)
      const [metric, setMetric] = useState('tokens')
      const [dailyView, setDailyView] = useState('area')
      const [tick, refresh] = useState(0)
      const [fileType, setFileType] = useState('json')
      const range = span === 'custom' ? dates : preset(span, today)
      const valid = span !== 'custom' || (range.from >= '1900-01-01' && range.to <= '2199-12-31' && range.from <= range.to)
      const selected = day && (!range.from || day >= range.from && day <= range.to) ? day : null
      const query = valid ? new URLSearchParams({ ...range, ...filters, grouping: prefs.mode,
        tariff: pricing.peak ? 'peak' : 'base', ...(selected && { day: selected }) }).toString() : null
      const aliases = prefs.mode === 'manual' ? encodeRules(prefs.rules) : ''
      const rates = encodeRules(pricing.rows)
      const result = useReport(query, tick, aliases, rates)
      const report = result.report
      const checkedAt = report?.pricing?.checkedAt ?? 0
      useEffect(() => {
        if (!pricing.auto || !report?.pricing) return
        const ctl = new AbortController()
        let timer, pending = false
        async function tickCatalog() {
          clearTimeout(timer)
          if (document.hidden || pending || ctl.signal.aborted) return
          const remaining = checkedAt + 6 * 3600_000 - Date.now()
          if (remaining > 0) { timer = setTimeout(tickCatalog, remaining); return }
          pending = true
          try {
            const latest = await loadPrices('auto', ctl.signal)
            if (!ctl.signal.aborted) {
              setAutoFailed(latest.failed)
              if (latest.checkedAt !== checkedAt) refresh(n => n + 1)
            }
          } catch { if (!ctl.signal.aborted) setAutoFailed(true) }
          finally {
            pending = false
            if (!ctl.signal.aborted && !document.hidden) timer = setTimeout(tickCatalog, 600000)
          }
        }
        void tickCatalog()
        document.addEventListener('visibilitychange', tickCatalog)
        return () => {
          ctl.abort()
          clearTimeout(timer)
          document.removeEventListener('visibilitychange', tickCatalog)
        }
      }, [pricing.auto, checkedAt, !!report?.pricing])
      // Assign a color once per model, independently of the visible ranking.
      const [assigned, setAssigned] = useState(() => new Map())
      const modelColors = useMemo(() => {
        const next = new Map(assigned)
        for (const { key } of report?.models ?? []) if (!next.has(key)) next.set(key, hue(next.size))
        return next.size === assigned.size ? assigned : next
      }, [report, assigned])
      useEffect(() => { if (modelColors !== assigned) setAssigned(modelColors) }, [modelColors, assigned])
      useEffect(() => { if (report) setToday(report.today) }, [report])
      const busy = result.query !== query || result.refresh !== tick || result.aliases !== aliases || result.rates !== rates
      const progress = report?.progress
      const indexing = progress?.running && progress.done < progress.total
      function selectSpan(value) {
        if (value === 'custom' && !dates.from && today) setDates({ from: shift(today, -6), to: today })
        setSpan(value)
        setDay(null)
      }
      function focus(field, value, model) {
        if (model) {
          setFilters(filters.provider === value && filters.model === model ? { model } : { model, provider: value })
          return
        }
        const next = { ...filters }
        if (next[field] === value) delete next[field]
        else next[field] = value
        setFilters(next)
      }
      function applyGrouping(next) {
        setEditing(false)
        if (next.mode !== prefs.mode || (next.mode === 'manual' && encodeRules(next.rules) !== aliases)) {
          setFilters(current => current.provider ? { provider: current.provider } : {})
        }
        setPrefs(next)
        try { localStorage.setItem(preferenceKey, JSON.stringify(next)); setUnsaved(false) }
        catch { setUnsaved(true) }
      }
      function applyPricing(next) {
        setPricing(next)
        openPrices(null)
        setAutoFailed(false)
        try { localStorage.setItem(priceKey, JSON.stringify(next)); setUnsaved(false) }
        catch { setUnsaved(true) }
      }
      const isCurrentRange = valid && (span === 'all' || today || span === 'custom') && report && result.aliases === aliases && report.grouping === prefs.mode
        && result.rates === rates && report.pricing?.peak === pricing.peak
        && report.from === (range.from ?? null) && report.to === (range.to ?? null)
        && report.filters?.model === (filters.model ?? null) && report.filters?.provider === (filters.provider ?? null)
      const bounds = report?.days?.length ? [report.from ?? report.days[0].key, report.to ?? report.days.at(-1).key] : []
      return h('main', { className: 'tscope', 'aria-label': 'TokenScope' }, h('style', null, styles),
        editing && report && h(AliasDialog, { ui, prefs, report, apply: applyGrouping, dismiss: () => setEditing(false) }),
        priceTab && report && h(PriceDialog, { ui, report, settings: pricing, initialTab: priceTab, onApply: applyPricing,
          dismiss: () => openPrices(null), onSync: () => { setAutoFailed(false); refresh(n => n + 1) } }),
        h('article', null,
          h('header', { className: 'line' }, h('h1', { className: 'brand' }, h(Icon, { size: 20 }), `TokenScope · ${t('title')}`),
            h('div', { className: 'controls' }, segments(['today', 'thisWeek', 'thisMonth', 'all', 'week', 'month', 'custom'], span, selectSpan, t('range'), t),
              h('div', { className: 'actions' },
                tool('refresh', t('refresh'), () => refresh(n => n + 1), !valid),
                h('select', { 'aria-label': t('export'), value: fileType, onChange: e => setFileType(e.target.value) },
                  h('option', { value: 'json' }, 'JSON'), h('option', { value: 'csv' }, 'CSV')),
                tool('export', t('export'), () => download(report, fileType), !report || busy || !valid)))),
          span === 'custom' && h('div', { className: 'controls dates' }, ['from', 'to'].map(k =>
            h('label', { key: k }, t(k), ' ', h('input', { type: 'date', min: '1900-01-01', max: '2199-12-31', value: dates[k], onChange: e => {
              setDay(null); setDates({ ...dates, [k]: e.target.value })
            } })))),
          Object.keys(filters).length > 0 && h('div', { className: 'filters short' },
            Object.entries(filters).map(([field, value]) => h('button', { key: field, title: t('reset'), onClick: () => focus(field, value) },
              `${t(field + 's')} · ${labelFor(field + 's', value, t)}`, h(Icon, { name: 'close', size: 13 })))),
          !valid ? h('p', { className: 'note', role: 'alert' }, t('invalid')) :
            result.error && !report && !busy ? h('p', { className: 'note', role: 'alert' }, t(result.error)) :
            !isCurrentRange ? h('div', { className: 'placeholder', role: 'status' }, t('loading')) :
            h(React.Fragment, null,
              h('div', { className: 'note status', role: 'status' },
                unsaved && h('span', { role: 'alert' }, t('unsaved')),
                autoFailed && !report.pricing.failed && h('span', { role: 'alert' }, t('priceError')),
                result.error === 'stale' && h('span', { role: 'alert' }, t('stale')),
                busy && h('span', null, t('loading')),
                h('span', { className: `signal${progress.errors || result.error ? ' warn' : ''}` }, `${t('updated')} ${new Date(report.updatedAt).toLocaleTimeString(active, { timeZone: report.zone })} · ${report.zone}`),
                indexing && h('span', null, `${t('indexing')} ${progress.done}/${progress.total}`),
                indexing && h('progress', { value: progress.done, max: progress.total || 1, 'aria-label': t('indexing') }),
                progress.errors > 0 && h('span', null, `${t('errors')} ${progress.errors}`),
                report.previous && report.previous.recordedDays < report.previous.length && h('span', null,
                  `${t('priorDays')} ${report.previous.recordedDays}/${report.previous.length}`),
                h('span', { className: 'scope' }, bounds[0] === bounds[1] ? bounds[0] : bounds.join(' – '),
                  report.previous && report.to === today ? ` · ${t('partialDay')}` : null)),
              report.days.length ? h(Dashboard, { report, ui, day: selected, choose: setDay, dim, setDim, focus, metric, setMetric, modelColors, openPrices, dailyView, setDailyView,
                grouping: { mode: prefs.mode, count: prefs.rules.length, open: () => setEditing(true) } }) :
                h(React.Fragment, null, h(CostLine, { report, ui, open: openPrices }),
                  h('div', { className: 'placeholder' }, t(progress.running ? 'indexing' : 'empty'))))))
    }

    return {
      name: 'dsh-tokenscope', inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'tokenscope' },
          () => h(Page, { locale: ctx.locale })))
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist',
          id: 'tokenscope', order: 22, label: () => ctx.locale.getLocale().active.startsWith('zh') ? '用量洞察' : 'TokenScope' }, Icon))
      },
    }
  },
})
