globalThis.__ModuleLoader__.load({
  id: 'dsh-tokenscope',
  factory(require) {
    const React = require('react')
    const { createElement: h, useState, useEffect, useMemo, useSyncExternalStore } = React
    const endpoint = 'api/tokenscope/v1/report'
    const dimensions = ['models', 'providers', 'projects', 'sessions', 'agents', 'kinds']
    const words = {
      title: ['用量洞察', 'Usage insights'], all: ['全部', 'All time'], week: ['近 7 天', '7 days'], today: ['今天', 'Today'],
      month: ['近 30 天', '30 days'], custom: ['自定义', 'Custom'], from: ['开始日期', 'From'], to: ['结束日期', 'To'],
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
    }
    // Lucide, ISC / MIT. Geometry and notices: see THIRD_PARTY.md.
    const paths = {
      chart: 'M5 21v-6 M12 21V3 M19 21V9',
      area: 'M3 3v16a2 2 0 0 0 2 2h16 M7 11.207a.5.5 0 0 1 .146-.353l2-2a.5.5 0 0 1 .708 0l3.292 3.292a.5.5 0 0 0 .708 0l4.292-4.292a.5.5 0 0 1 .854.353V16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1z',
      sort: 'M12 5v14 M19 12l-7 7-7-7',
      refresh: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8 M21 3v5h-5 M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16 M8 16H3v5',
      export: 'M12 15V3 M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10l5 5 5-5',
      close: 'M18 6 6 18 M6 6l12 12',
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
    .tscope .stats { display:grid; grid-template-columns:1.12fr repeat(4,minmax(0,1fr)); border-block:1px solid var(--line) }
    .tscope .metric { position:relative; min-width:0; display:grid; gap:4px; align-content:start; overflow-wrap:anywhere; text-align:left;
      padding:15px 15px 10px; background:transparent; border:0; border-radius:0 }
    .tscope .metric+.metric { border-left:1px solid var(--line) }
    .tscope .metric[aria-pressed=true] { box-shadow:inset 0 -2px var(--accent); background:color-mix(in srgb,var(--accent) 5%,transparent) }
    .tscope .metric .label { font-weight:500; display:flex; align-items:center; gap:6px }
    .tscope .metric b { font-size:22px; font-weight:620; line-height:30px }
    .tscope .metric:first-child b { font-size:25px }
    .tscope .metric small { font-size:11.5px; line-height:17px }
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
    .tscope .details { display:flex; align-items:center; flex-wrap:wrap; gap:6px 16px; font-size:12px; margin-top:14px; padding:8px 12px; border-left:3px solid var(--blue); background:var(--soft) }
    .tscope .details .tool { margin-left:auto; background:none; border:none }
    .tscope .breakdown { padding-top:18px }
    .tscope .breakdown .pieces { gap:0; background:none; padding:0; border-radius:0; border-bottom:1px solid var(--line) }
    .tscope .breakdown .pieces button { border-radius:0; border:0; padding:6px 10px 9px }
    .tscope .breakdown .pieces button[aria-pressed=true] { color:var(--ink); box-shadow:inset 0 -2px var(--blue); background:none }
    .tscope .search { width:142px; padding:4px 9px; min-height:30px }
    .tscope .rank { display:grid; grid-template-columns:minmax(110px,1.95fr) .85fr .88fr .86fr 1fr 1.28fr; gap:12px;
      align-items:center; text-align:right; padding:10px 0; border-bottom:1px solid var(--line); font-size:13px }
    .tscope .rank>span { min-width:0; overflow-wrap:anywhere }
    .tscope .rank>span:first-child { text-align:left; font-weight:500; display:flex; align-items:center; gap:8px }
    .tscope .rank.label { font-size:12px; padding-top:10px }
    .tscope .rank button { border:0; padding:0; min-height:22px; border-radius:0; background:none; color:inherit; font-size:inherit; text-align:inherit; overflow-wrap:anywhere; min-width:0 }
    .tscope .rank button:hover { text-decoration:underline }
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
    @container (max-width:800px) {
      .tscope article { padding:20px }
      .tscope .metric { padding:12px 8px }
      .tscope .metric b,.tscope .metric:first-child b { font-size:19px }
      .tscope .pair { grid-template-columns:minmax(0,1.5fr) minmax(224px,1fr) }
      .tscope .trend { padding-right:14px }
      .tscope .mix { padding-left:14px }
      .tscope .rank { grid-template-columns:1.4fr .8fr .9fr .85fr }
      .tscope .rank .split { display:none }
    }
    @container (max-width:690px) {
      .tscope .pair { display:block }
      .tscope .mix { border-left:0; border-top:1px solid var(--line); padding:14px 0 }
      .tscope .trend { padding-right:0 }
      .tscope .wheel { display:grid; grid-template-columns:120px minmax(0,1fr); gap:14px; align-items:center; margin-top:8px }
      .tscope .stats { grid-template-columns:repeat(4,minmax(0,1fr)) }
      .tscope .metric:first-child { grid-column:1/-1; grid-template-columns:1fr 1fr; border-bottom:1px solid var(--line) }
      .tscope .metric:first-child svg { grid-area:1/2/4/3; height:56px; align-self:center }
      .tscope .metric:nth-child(2) { border:0 }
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
      .tscope .metric:nth-child(4) { border-left:0 }
      .tscope .metric:nth-child(n+4) { border-top:1px solid var(--line) }
      .tscope .metric:not(:first-child) svg { display:none }
      .tscope .wheel { grid-template-columns:106px minmax(0,1fr); gap:10px }
      .tscope .donut { width:104px; height:104px; padding:12px }
      .tscope .hole b { font-size:16px }
      .tscope .slice { gap:5px; padding-inline:2px }
      .tscope .slice b { display:none }
      .tscope .breakdown .pieces { width:100%; flex-wrap:nowrap; overflow:auto; scrollbar-width:thin }
      .tscope .breakdown .pieces button { flex:none; padding-inline:8px }
      .tscope .search { width:100% }
      .tscope .rank { grid-template-columns:1.45fr 1fr .8fr; gap:8px }
      .tscope .rank .count,.tscope .meter i { display:none }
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
        const lines = [['dimension', 'key', ...fields], ['total', 'all', ...fields.map(k => report.totals[k])]]
        for (const dim of ['days', 'hours', 'timedHours', ...dimensions]) {
          for (const item of report[dim] ?? []) lines.push([dim, item.key, ...fields.map(key => item[key])])
          if (report.detail && dimensions.includes(dim)) {
            for (const item of report.detail[dim]) lines.push([`${report.detail.day}:${dim}`, item.key, ...fields.map(key => item[key])])
          }
        }
        const cell = value => {
          const safe = String(value ?? '').replace(/^(?=[\s=+@-])/, "'")
          return `"${safe.replaceAll('"', '""')}"`
        }
        text = '\ufeff' + lines.map(line => line.map(cell).join(',')).join('\r\n')
      } else text = JSON.stringify(report, null, 2)
      const url = URL.createObjectURL(new Blob([text], { type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `tokenscope-${report.today}.${format}`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }

    function useReport(query, refresh) {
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
              headers: { 'X-TokenScope': '1' }, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]) })
            if (!response.ok) throw new Error(response.status === 401 ? 'expired' : response.status === 403 ? 'denied' : 'failed')
            const report = await response.json()
            if (report.progress.running) delay = 3000
            if (!stopped) set({ query, report, refresh })
          } catch (error) {
            if (!stopped) set(last => {
              if (['expired', 'denied'].includes(error.message)) return { query, error: error.message, refresh }
              if (last.query === query && last.report) return { ...last, error: 'stale', refresh }
              return { query, error: 'failed', refresh }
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
      }, [query, refresh])
      return state
    }

    function shift(iso, days) {
      const date = new Date(`${iso}T12:00:00Z`)
      date.setUTCDate(date.getUTCDate() + days)
      return date.toISOString().slice(0, 10)
    }

    function display(zh) {
      const locale = zh ? 'zh-CN' : 'en-US'
      const compact = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 2 })
      const full = new Intl.NumberFormat(locale)
      const ratio = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 })
      const share = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 })
      return {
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

    const accents = { tokens: 'blue', calls: 'green', uncached: 'gold', output: 'purple', measuredRate: 'sea' }
    const color = name => `var(--${name})`
    const labelOf = (metric, a, t) => t(metric === 'measuredRate' ? (a.unknownCache ? 'sample' : 'cacheRate') : metric)
    const valueOf = (row, key) => row?.calls ? row[key] : null
    const format = (ui, key, value, exact = false) => key === 'measuredRate' ? ui.pct(value)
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
      const maximum = Math.max(1, samples[peak] ?? 0)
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
        tokens: `${exact(a.tokens)} tokens`, calls: `${t('perCall')} ${fmt(a.calls ? a.tokens / a.calls : null)}`,
        uncached: `${t('input')} ${fmt(a.input)}`, output: `${t(a.unknownReasoning ? 'reportedReasoning' : 'reasoning')} ${fmt(a.unknownReasoning === a.calls ? null : a.reasoning)}`,
        measuredRate: `${t('coverage')} ${pct(a.input ? a.measuredInput / a.input : null)}`,
      }
      return h('div', { className: 'stats', role: 'group', 'aria-label': t('group') }, Object.keys(accents).map(key => {
        const name = labelOf(key, a, t), value = valueOf(a, key), before = valueOf(previous?.totals, key)
        const delta = value != null && before > 0 && key !== 'measuredRate' && previous.recordedDays === previous.length
          ? (value - before) / before : null
        const note = delta == null ? notes[key] : `${t('previous')} ${delta > 0 ? '+' : ''}${ui.share(delta)}`
        const title = [`${name} · ${format(ui, key, value, true)}`, notes[key]]
        if (delta != null) title.push(`${previous.from} – ${previous.to} · ${format(ui, key, before, true)}`, t('priorFull'))
        return h('button', { key, type: 'button', className: 'metric', 'data-metric': key, 'aria-label': name,
          'aria-pressed': metric === key, title: title.join('\n'), onClick: () => setMetric(key), style: { '--accent': color(accents[key]) } },
          h('span', { className: 'label' }, h('i', { className: 'dot' }), name), h('b', null, format(ui, key, value)),
          h('small', null, note), h(Area, { data: graph(series, key, true), id: `ts-mini-${key}`, mini: true }))
      }))
    }

    const palette = ['blue', 'green', 'purple', 'gold']
    const hue = i => palette[i] ? color(palette[i]) : `oklch(from var(--blue) l c calc(h + ${i * 137.5}))`
    const neutral = 'var(--dsw-alias-chart-system)'
    function labelFor(dim, key, t) {
      return dim === 'agents' || dim === 'kinds' || ['unknown', 'imported'].includes(key) ? t(key) : key
    }

    function Mix({ scope, ui, focus, basis, setBasis, modelColors }) {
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
        h('div', { className: 'line' }, h('h2', null, t('mix'), scope.day && h('small', { className: 'label' }, scope.day.slice(5))),
          segments(['tokens', 'calls'], basis, key => { setHover(null); setBasis(key) }, t('mix'), key => key === 'calls' ? t('metered') : 'Token')),
        !sum ? h('div', { className: 'placeholder' }, t('none')) : h('div', { className: 'wheel' },
          h('div', { className: 'donut', style: { background: `conic-gradient(${fill.join(',')})` }, 'aria-hidden': true },
            h('div', { className: 'hole' }, h('b', null, share(active.value / sum)),
              h('small', null, active.key == null ? t('rest') : `Top ${slices.indexOf(active) + 1}`))),
          h('div', { className: 'slices' }, slices.map(({ key, value }, i) => {
            const label = key == null ? t('rest') : labelFor('models', key, t)
            const title = `${label} · ${exact(value)} ${basis === 'tokens' ? 'tokens' : t('metered')}`
            return h(key == null ? 'div' : 'button', { key: key ?? 'other-slice', className: 'slice',
              title, style: { '--accent': modelColors.get(key) ?? neutral }, onMouseEnter: () => setHover(i), onMouseLeave: () => setHover(null),
              ...(key == null ? {} : { onClick: () => focus('model', key), onFocus: () => setHover(i), onBlur: () => setHover(null),
                'aria-label': `${t('focus')} ${title}` }) }, h('i', { className: 'dot' }),
            h('span', null, label), h('b', null, fmt(value)), h('em', null, share(value / sum)))
          }))))
    }

    function Ranking({ scope, dim, setDim, ui, focus, modelColors }) {
      const { t, exact, pct, fmt } = ui
      const [limit, setLimit] = useState(10)
      const [query, setQuery] = useState('')
      const [sort, setSort] = useState({ field: 'tokens', sign: -1 })
      const field = dim === 'models' ? 'model' : dim === 'providers' ? 'provider' : null
      const rows = scope[dim], total = scope.totals.tokens
      const matches = rows.filter(row => labelFor(dim, row.key, t).toLowerCase().includes(query.trim().toLowerCase()))
      matches.sort((a, b) => sort.sign * (a[sort.field] - b[sort.field]) || b.tokens - a.tokens || a.key.localeCompare(b.key))
      const changeSort = key => setSort({ field: key, sign: key === sort.field ? -sort.sign : -1 })
      const head = (key, cls = '') => {
        const current = sort.field === key
        return h('span', { className: cls, role: 'columnheader', 'aria-sort': current ? sort.sign === 1 ? 'ascending' : 'descending' : 'none' },
          h('button', { onClick: () => changeSort(key), title: t(key) }, t(key), current && h(Icon, { name: 'sort', size: 12 })))
      }
      return h('section', { className: 'breakdown' },
        h('div', { className: 'line' }, segments(dimensions, dim, value => { setDim(value); setQuery(''); setLimit(10) }, t('distribution'), t),
          h('input', { type: 'search', className: 'search', value: query, placeholder: `${t('find')} · ${t(dim)}`,
            'aria-label': `${t('find')} ${t(dim)}`, onChange: e => { setLimit(10); setQuery(e.target.value) } })),
        h('div', { role: 'table', 'aria-label': t(dim) },
          h('div', { className: 'rank label', role: 'row' },
            h('span', { role: 'columnheader' }, `${t(dim)} · ${dim === 'sessions' && scope.sessionsTotal > rows.length ? t('top') : matches.length}`),
            head('calls', 'count'), head('input', 'split'), head('output', 'split'), head('tokens'),
            h('span', { role: 'columnheader' }, `Token ${t('ratio')}`)),
          matches.slice(0, limit).map((row, index) => {
            const fraction = total > 0 ? row.tokens / total : null
            const label = labelFor(dim, row.key, t)
            const tint = dim === 'models' ? modelColors.get(row.key) ?? neutral : color('blue')
            return h('div', { key: row.key, role: 'row', className: 'rank', style: { '--accent': tint } },
              h('span', { role: 'cell' }, h('span', { className: 'order' }, index + 1), dim === 'models' && h('i', { className: 'dot' }),
                field ? h('button', { className: 'filter-name', onClick: () => focus(field, row.key), title: `${t('focus')} · ${label}` }, label) : label),
              h('span', { role: 'cell', className: 'count' }, exact(row.calls)),
              h('span', { role: 'cell', className: 'split', title: exact(row.input) }, fmt(valueOf(row, 'input'))),
              h('span', { role: 'cell', className: 'split', title: exact(row.output) }, fmt(valueOf(row, 'output'))),
              h('span', { role: 'cell', title: exact(row.tokens) }, h('b', null, fmt(valueOf(row, 'tokens')))),
              h('span', { role: 'cell', className: 'meter' }, h('i', null, h('b', { style: { width: `${(fraction ?? 0) * 100}%` } })),
                h('span', null, pct(fraction))))
          })),
        !matches.length && h('div', { className: 'placeholder' }, t('noMatch')),
        matches.length > 10 && h('button', { className: 'pager', onClick: () => setLimit(limit >= matches.length ? 10 : limit + 25) },
          t(limit >= matches.length ? 'less' : 'more')))
    }

    function Trend({ report, series, metric, ui, day, choose }) {
      const { t, exact } = ui
      const [hover, setHover] = useState(null)
      const [mode, setMode] = useState(() => report.hours || report.timedHours ? 'bars' : 'area')
      const [hour, setHour] = useState(null)
      const data = useMemo(() => graph(series, metric), [series, metric])
      const { peak, samples, ceiling } = data
      const hourly = !!(report.hours || report.timedHours)
      const label = labelOf(metric, report.totals, t)
      const show = (v, full) => format(ui, metric, v, full)
      const active = series.findIndex(row => row.key === (hover || (hourly ? hour : day)))
      const row = series[active]
      const position = (active + .5) * 100 / series.length
      const xLabel = key => hourly ? key : key.slice(5)
      const labels = new Set(Array.from({ length: Math.min(series.length, 5) }, (_, i) =>
        Math.round((series.length - 1) * i / Math.max(1, Math.min(4, series.length - 1)))))
      const select = key => hourly ? setHour(hour === key ? null : key) : choose(day === key ? null : key)
      function move(e) {
        const el = e.currentTarget
        const next = { ArrowRight: el.nextElementSibling, ArrowLeft: el.previousElementSibling,
          Home: el.parentElement.firstElementChild, End: el.parentElement.lastElementChild }[e.key]
        if (next) { e.preventDefault(); next.focus() }
      }
      return h('section', { className: 'trend', style: { '--accent': color(accents[metric]) } },
        h('div', { className: 'line' }, h('h2', null, t('trend'), h('span', { className: 'label' }, hourly ? `${label} · ${t('hourly')}` : label)),
          h('div', { className: 'pieces', role: 'group', 'aria-label': t('trend') }, ['area', 'bars'].map(key =>
            h('button', { key, className: 'tool', title: t(key), 'aria-label': t(key), 'aria-pressed': mode === key, onClick: () => setMode(key) },
              h(Icon, { name: key === 'area' ? 'area' : 'chart' }))))),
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
            h('small', null, row.key), h('b', null, samples[active] == null ? t('none') : `${label} ${show(samples[active], true)}`),
            row.calls > 0 && h('span', null, `${t('metered')} ${exact(row.calls)} · ${ui.fmt(row.tokens)} tokens`))),
        h('div', { className: 'under' }, peak >= 0 && h('button', { className: 'peak', onClick: () => select(series[peak].key), title: series[peak].key },
          t('peak'), h('b', null, `${xLabel(series[peak].key)} · ${show(samples[peak])}`)),
        hourly && hour ? h('span', null, hour, h('b', null, show(valueOf(series.find(r => r.key === hour), metric)))) :
          h('span', null, t('active'), h('b', null, report.days.filter(r => r.calls).length)),
        series.length > 1 && h('select', { 'aria-label': t(hourly ? 'byHour' : 'chooseDay'), value: (hourly ? hour : day) ?? '',
          onChange: e => hourly ? setHour(e.target.value || null) : choose(e.target.value || null) },
          h('option', { value: '' }, t(hourly ? 'byHour' : 'chooseDay')),
          series.filter(item => item.calls || item.missing).map(item => h('option', { key: item.key, value: item.key }, item.key))),
        report.timedHours && h('span', { className: 'partial-time' }, `${t('timed')} ${exact(report.totals.calls - report.importedCalls)} / ${exact(report.totals.calls)}`),
        report.from === report.to && report.from && !hourly && h('span', null, t('dateOnly'))))
    }

    function Dashboard({ report, ui, day, choose, focus, dim, setDim, metric, setMetric, modelColors }) {
      const [basis, setBasis] = useState('tokens')
      const series = useMemo(() => seriesFor(report), [report])
      const { t, exact, fmt, pct } = ui
      const a = report.totals
      const scope = day && report.detail?.day === day ? report.detail : report
      const active = report.days.filter(r => r.calls).length
      const parts = components(a).filter(([key, , v]) => key !== 'other' || v)
      return h(React.Fragment, null,
        h(Summary, { report, ui, series, metric, setMetric }),
        h('div', { className: 'pair' },
          h(Trend, { report, series, metric, ui, day, choose }),
          h(Mix, { scope, ui, focus, basis, setBasis, modelColors })),
        scope.day && h('div', { className: 'details', role: 'status' },
          h('strong', null, `${t('detail')} · ${scope.day}`), h('span', null, `${exact(valueOf(scope.totals, 'tokens'))} tokens`),
          h('span', null, `${t('metered')} ${exact(scope.totals.calls)}`),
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
            h('span', null, `${t('partial')} ${exact(a.partial)}`), h('span', null, `${t('imported')} ${exact(report.importedCalls)}`))))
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
      const [metric, setMetric] = useState('tokens')
      const [tick, refresh] = useState(0)
      const [fileType, setFileType] = useState('json')
      const range = span === 'all' ? {} : span === 'custom' ? dates : today ?
        { from: shift(today, span === 'today' ? 0 : span === 'week' ? -6 : -29), to: today } : {}
      const valid = span !== 'custom' || (range.from >= '1900-01-01' && range.to <= '2199-12-31' && range.from <= range.to)
      const selected = day && (!range.from || day >= range.from && day <= range.to) ? day : null
      const query = valid ? new URLSearchParams({ ...range, ...filters, ...(selected && { day: selected }) }).toString() : null
      const result = useReport(query, tick)
      const report = result.report
      // Assign a color once per model, independently of the visible ranking.
      const [assigned, setAssigned] = useState(() => new Map())
      const modelColors = useMemo(() => {
        const next = new Map(assigned)
        for (const { key } of report?.models ?? []) if (!next.has(key)) next.set(key, hue(next.size))
        return next.size === assigned.size ? assigned : next
      }, [report, assigned])
      useEffect(() => { if (modelColors !== assigned) setAssigned(modelColors) }, [modelColors, assigned])
      useEffect(() => { if (report) setToday(report.today) }, [report])
      const busy = result.query !== query || result.refresh !== tick
      const progress = report?.progress
      const indexing = progress?.running && progress.done < progress.total
      function selectSpan(value) {
        if (value === 'custom' && !dates.from && today) setDates({ from: shift(today, -6), to: today })
        setSpan(value)
        setDay(null)
      }
      function focus(field, value) {
        const next = { ...filters }
        if (next[field] === value) delete next[field]
        else next[field] = value
        setFilters(next)
      }
      const isCurrentRange = valid && report && report.from === (range.from ?? null) && report.to === (range.to ?? null)
        && report.filters?.model === (filters.model ?? null) && report.filters?.provider === (filters.provider ?? null)
      const bounds = report?.days?.length ? [report.from ?? report.days[0].key, report.to ?? report.days.at(-1).key] : []
      return h('main', { className: 'tscope', 'aria-label': 'TokenScope' }, h('style', null, styles),
        h('article', null,
          h('header', { className: 'line' }, h('h1', { className: 'brand' }, h(Icon, { size: 20 }), `TokenScope · ${t('title')}`),
            h('div', { className: 'controls' }, segments(['today', 'week', 'month', 'all', 'custom'], span, selectSpan, t('range'), t),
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
              report.days.length ? h(Dashboard, { report, ui, day: selected, choose: setDay, dim, setDim, focus, metric, setMetric, modelColors }) :
                h('div', { className: 'placeholder' }, t(progress.running ? 'indexing' : 'empty')))))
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
