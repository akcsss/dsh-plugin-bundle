globalThis.__ModuleLoader__.load({
  id: 'dsh-tokenscope',
  factory(require) {
    const React = require('react')
    const { createElement: h, useState, useEffect, useSyncExternalStore } = React
    const endpoint = 'api/tokenscope/v1/report'
    const dimensions = ['models', 'providers', 'projects', 'sessions', 'agents', 'kinds']
    const words = {
      title: ['用量洞察', 'Usage insights'], all: ['全部', 'All time'], week: ['近 7 天', '7 days'],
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
    }
    // Lucide, ISC / MIT. Geometry and notices: see THIRD_PARTY.md.
    const paths = {
      chart: 'M5 21v-6 M12 21V3 M19 21V9',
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
      --purple:var(--dsw-alias-chart-tools); --gold:var(--dsw-alias-state-warn-primary);
      height:100%; min-height:0; min-width:0; width:100%; overflow:auto; container-type:inline-size;
      font:inherit; font-size:14px; color:var(--ink); background:var(--paper); font-variant-numeric:tabular-nums; letter-spacing:0 }
    .tscope * { box-sizing:border-box }
    .tscope article { margin:auto; padding:32px 36px 64px; max-width:1180px }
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
    .tscope .stats { display:grid; grid-template-columns:1.4fr 1fr 1fr 1fr 1fr; margin:28px 0 24px; gap:20px 12px }
    .tscope .metric { min-width:0; display:grid; gap:5px; align-content:start; overflow-wrap:anywhere }
    .tscope .metric b { font-size:22px; font-weight:600; line-height:32px }
    .tscope .metric:first-child b { font-size:28px }
    .tscope .stripe { display:flex; width:100%; height:8px; overflow:hidden; border-radius:4px; background:var(--soft) }
    .tscope .legend { display:flex; gap:8px 20px; flex-wrap:wrap; font-size:12px; margin-top:10px; color:var(--sub) }
    .tscope .legend i { display:inline-block; width:8px; height:8px; border-radius:2px; margin-right:6px }
    .tscope section { border-top:1px solid var(--line); margin-top:22px; padding-top:20px }
    .tscope .days { overflow-x:auto; scrollbar-width:thin; margin:14px 0 0; padding:4px 3px; direction:rtl }
    .tscope .plot { display:flex; align-items:stretch; direction:ltr; height:174px; width:100%; position:relative }
    .tscope .grid { position:absolute; inset:0 0 24px; display:grid; grid-template-rows:repeat(3,1fr); border-bottom:1px solid var(--line) }
    .tscope .grid i { border-top:1px dashed var(--line) }
    .tscope .bar { position:relative; flex:1 0 0; min-width:0; display:flex; justify-content:flex-end; align-items:center;
      flex-direction:column; border:0; padding:0; background:transparent; gap:0; border-radius:4px }
    .tscope .bar .stack { width:66%; max-width:52px; border-radius:4px 4px 0 0; display:flex; flex-direction:column-reverse;
      overflow:hidden; opacity:.84; flex-shrink:0 }
    .tscope .bar:hover .stack,.tscope .bar[aria-pressed=true] .stack { opacity:1 }
    .tscope .bar[aria-pressed=true] { background:color-mix(in srgb,var(--blue) 9%,transparent) }
    .tscope .bar small { font-size:11px; line-height:24px; height:24px; white-space:nowrap }
    .tscope .bar:last-child small { align-self:flex-end }
    .tscope .bar:first-of-type:not(:last-child) small { align-self:flex-start }
    .tscope .bar[aria-pressed=true] small { font-weight:600; color:var(--ink) }
    .tscope .bar em { font-size:11px; font-style:normal; margin-bottom:4px; color:var(--sub); white-space:nowrap }
    .tscope .hint { min-height:21px; color:var(--sub); font-size:12px; overflow-wrap:anywhere }
    .tscope .details { padding:14px 0 0; border-top:1px solid var(--line); margin-top:8px }
    .tscope .rank { display:grid; grid-template-columns:minmax(100px,1.9fr) 1fr .8fr 1fr .85fr 1.15fr; gap:12px;
      align-items:center; text-align:right; padding:11px 0; border-bottom:1px solid var(--line); font-size:13px }
    .tscope .rank>span { min-width:0; overflow-wrap:anywhere }
    .tscope .rank>span:first-child { text-align:left; font-weight:500 }
    .tscope .rank.label { font-size:12px; padding-top:14px }
    .tscope .meter { display:flex; gap:10px; align-items:center; justify-content:flex-end }
    .tscope .meter i { height:5px; background:var(--soft); border-radius:3px; flex:1; max-width:110px; overflow:hidden }
    .tscope .meter i b { display:block; height:100%; background:var(--blue) }
    .tscope .meter span { min-width:52px }
    .tscope .placeholder { min-height:130px; display:grid; place-items:center; color:var(--sub) }
    .tscope .dates { justify-content:flex-end; margin-top:12px }
    .tscope .pager { margin-top:12px }
    .tscope progress { width:110px; height:7px; accent-color:var(--blue); align-self:center }
    @container (max-width:780px) {
      .tscope article { padding:24px }
      .tscope .stats { grid-template-columns:repeat(3,1fr) }
      .tscope .rank { grid-template-columns:1.4fr .8fr .9fr .85fr }
      .tscope .rank .split { display:none }
    }
    @container (max-width:510px) {
      .tscope article { padding:18px 14px 44px }
      .tscope header.line { display:grid; gap:12px 6px; grid-template-columns:1fr auto }
      .tscope header h1 { font-size:16px }
      .tscope header .controls { display:contents }
      .tscope header .pieces { grid-row:2; grid-column:1/-1; justify-content:space-between }
      .tscope header .pieces button { flex:auto }
      .tscope header select { padding-inline:5px }
      .tscope .stats { grid-template-columns:repeat(2,minmax(0,1fr)); margin-top:20px }
      .tscope .metric:first-child { grid-column:1/-1 }
      .tscope .rank { grid-template-columns:1.45fr 1fr .8fr; gap:8px }
      .tscope .rank .count,.tscope .meter i { display:none }
      .tscope .pieces button { padding-inline:7px }
      .tscope .bar em { display:none }
      .tscope .dates { justify-content:flex-start }
    }`

    function download(report, format) {
      let text
      if (format === 'csv') {
        const fields = Object.keys(report.totals)
        const lines = [['dimension', 'key', ...fields], ['total', 'all', ...fields.map(k => report.totals[k])]]
        for (const dim of ['days', ...dimensions]) {
          for (const item of report[dim]) lines.push([dim, item.key, ...fields.map(key => item[key])])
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
      return {
        t: key => words[key]?.[zh ? 0 : 1] ?? key,
        exact: value => value == null ? '–' : full.format(value),
        fmt: value => value == null ? '–' : compact.format(value),
        pct: value => value == null ? '–' : ratio.format(value),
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

    function blocks(row) {
      return components(row).filter(([, , amount]) => amount > 0).map(([key, color, amount]) =>
        h('span', { key, style: { flex: `${amount} 0 0`, background: `var(--${color})` } }))
    }

    function Summary({ report, ui }) {
      const { totals: a, days } = report
      const { t, fmt, exact, pct } = ui
      const active = days.filter(row => row.calls > 0).length
      const sample = a.unknownCache > 0
      const measured = a.calls + a.missing
      function metric(key, value, note, title) {
        return h('div', { className: 'metric' }, h('span', { className: 'label' }, t(key)),
          h('b', { title }, value), h('small', null, note))
      }
      return h(React.Fragment, null,
        h('div', { className: 'stats' },
          metric('tokens', fmt(a.tokens), `${exact(a.tokens)} tokens`),
          metric('input', fmt(a.input), `${t('uncached')} ${fmt(a.uncached)}`, exact(a.input)),
          metric('output', fmt(a.output), `${t(a.unknownReasoning && a.unknownReasoning < a.calls ? 'reportedReasoning' : 'reasoning')} ${fmt(a.unknownReasoning === a.calls ? null : a.reasoning)}`, exact(a.output)),
          metric(sample ? 'sample' : 'cacheRate', pct(a.measuredRate), sample
            ? `${t('coverage')} ${pct(a.input ? a.measuredInput / a.input : null)}` : `${t('read')} ${fmt(a.read)}`),
          metric('calls', exact(a.calls), `${t('missing')} ${exact(a.missing)}`)),
        h('div', { className: 'stripe', 'aria-hidden': true }, blocks(a)),
        h('div', { className: 'legend' }, components(a).filter(([key, , v]) => key !== 'other' || v).map(([key, color, v]) =>
          h('span', { key, title: exact(v) }, h('i', { style: { background: `var(--${color})` } }),
            `${(key === 'read' && sample && a.unknownCache < a.calls) || (key === 'write' && a.partial && v) ? t('known') : ''}${t(key)} ${key === 'read' && a.unknownCache === a.calls || key === 'write' && a.partial && !v ? '–' : fmt(v)}`))),
        h('div', { className: 'note' }, h('span', null, `${t('active')} ${active}`),
          h('span', null, `${t('avg')} ${fmt(active ? a.tokens / active : null)}`),
          h('span', null, `${t('data')} ${pct(measured ? a.calls / measured : null)}`),
          a.partial > 0 && h('span', null, `${t('partial')} ${exact(a.partial)}`),
          report.importedCalls > 0 && h('span', null, `${t('imported')} ${exact(report.importedCalls)}`)))
    }

    function Ranking({ rows, total, dim, ui, count }) {
      const { t, exact, pct, fmt } = ui
      const [limit, setLimit] = useState(10)
      return h('div', { role: 'table', 'aria-label': t(dim) },
        h('div', { className: 'rank label', role: 'row' },
          [dim, 'calls', 'input', 'output', 'tokens', 'ratio'].map((col, i) => h('span', {
            key: col, role: 'columnheader', className: ['', 'count', 'split', 'split', '', ''][i],
          }, t(col), i === 0 && count > rows.length ? ` · ${t('top')}` : null))),
        rows.slice(0, limit).map(row => {
          const fraction = total ? row.tokens / total : 0
          const label = dim === 'agents' || dim === 'kinds' || ['unknown', 'imported'].includes(row.key) ? t(row.key) : row.key
          return h('div', { key: row.key, role: 'row', className: 'rank' },
            h('span', { role: 'cell' }, label),
            h('span', { role: 'cell', className: 'count' }, exact(row.calls)),
            h('span', { role: 'cell', className: 'split', title: exact(row.input) }, fmt(row.input)),
            h('span', { role: 'cell', className: 'split', title: exact(row.output) }, fmt(row.output)),
            h('span', { role: 'cell', title: exact(row.tokens) }, fmt(row.tokens)),
            h('span', { role: 'cell', className: 'meter' }, h('i', null, h('b', { style: { width: `${fraction * 100}%` } })),
              h('span', null, pct(fraction))))
        }),
        rows.length > 10 && h('button', { className: 'pager', onClick: () => setLimit(limit >= rows.length ? 10 : limit + 25) },
          t(limit >= rows.length ? 'less' : 'more')))
    }

    function Trend({ report, ui, day, choose }) {
      const { t, exact, fmt } = ui
      const [hover, setHover] = useState(null)
      const peak = report.days.reduce((max, item) => Math.max(max, item.tokens), 1)
      const focused = report.days.find(row => row.key === (hover || day)) ?? report.days.at(-1)
      const caption = row => `${row.key}  ·  ${exact(row.tokens)} tokens  ·  ${t('calls')} ${exact(row.calls)}`
      const sparse = report.days.length <= 8
      return h('section', null,
        h('div', { className: 'line' }, h('h2', null, t('daily')),
          h('span', { className: 'hint' }, focused && caption(focused))),
        h('div', { className: 'days' }, h('div', { className: 'plot', style: { minWidth: report.days.length * (sparse ? 56 : 18) } },
          h('div', { className: 'grid', 'aria-hidden': true }, h('i'), h('i'), h('i')),
          report.days.map((row, i) => h('button', { key: row.key, className: 'bar', 'aria-label': caption(row),
            'aria-pressed': day === row.key, onClick: () => choose(day === row.key ? null : row.key),
            onMouseEnter: () => setHover(row.key), onFocus: () => setHover(row.key), onBlur: () => setHover(null),
            onMouseLeave: () => setHover(null) },
          sparse && h('em', null, fmt(row.tokens)),
          h('span', { className: 'stack', style: { height: `${Math.max(2, row.tokens / peak * (sparse ? 122 : 146))}px`,
            background: 'var(--line)' } }, blocks(row)),
          h('small', null, sparse || (report.days.length - 1 - i) % 4 === 0 ? row.key.slice(5) : ''))))),
        report.detail && report.detail.day === day && h('div', { className: 'details' },
          h('div', { className: 'line' }, h('h2', null, `${t('detail')}  ·  ${day}`),
            h('span', { className: 'tools' }, `${exact(report.detail.totals.tokens)} tokens`, tool('close', t('close'), () => choose(null)))),
          h('div', { className: 'note' }, ['input', 'output', 'cacheRate', 'calls'].map(k => h('span', { key: k },
            k === 'cacheRate' && report.detail.totals.unknownCache ? `${t('sample')} ${ui.pct(report.detail.totals.measuredRate)} · ${t('coverage')} ${ui.pct(report.detail.totals.input ? report.detail.totals.measuredInput / report.detail.totals.input : null)}` :
              `${t(k)} ${k === 'cacheRate' ? ui.pct(report.detail.totals[k]) : exact(report.detail.totals[k])}`))),
          h(Ranking, { key: day, dim: 'models', rows: report.detail.models, total: report.detail.totals.tokens, ui })))
    }

    function Page({ locale }) {
      const active = useSyncExternalStore(fn => locale.subscribe(fn), () => locale.getLocale().active)
      const ui = display(active.startsWith('zh'))
      const { t } = ui
      const [span, setSpan] = useState('all')
      const [dates, setDates] = useState({ from: '', to: '' })
      const [today, setToday] = useState('')
      const [day, setDay] = useState(null)
      const [dim, setDim] = useState('models')
      const [tick, refresh] = useState(0)
      const [format, setFormat] = useState('json')
      const range = span === 'all' ? {} : span === 'custom' ? dates : today ?
        { from: shift(today, span === 'week' ? -6 : -29), to: today } : {}
      const valid = span !== 'custom' || (range.from && range.to && range.from <= range.to)
      const query = valid ? new URLSearchParams({ ...range, ...(day && { day }) }).toString() : null
      const result = useReport(query, tick)
      const report = result.report
      useEffect(() => { if (report) setToday(report.today) }, [report])
      const busy = result.query !== query || result.refresh !== tick
      const progress = report?.progress
      function selectSpan(value) {
        if (value === 'custom' && !dates.from && today) setDates({ from: shift(today, -6), to: today })
        setSpan(value)
        setDay(null)
      }
      const isCurrentRange = valid && report && new URLSearchParams(result.query).get('from') === (range.from || null)
        && new URLSearchParams(result.query).get('to') === (range.to || null)
      return h('main', { className: 'tscope', 'aria-label': 'TokenScope' }, h('style', null, styles),
        h('article', null,
          h('header', { className: 'line' }, h('h1', null, `TokenScope · ${t('title')}`),
            h('div', { className: 'controls' }, segments(['week', 'month', 'all', 'custom'], span, selectSpan, t('range'), t),
              h('div', { className: 'actions' },
                tool('refresh', t('refresh'), () => refresh(n => n + 1), !valid),
                h('select', { 'aria-label': t('export'), value: format, onChange: e => setFormat(e.target.value) },
                  h('option', { value: 'json' }, 'JSON'), h('option', { value: 'csv' }, 'CSV')),
                tool('export', t('export'), () => download(report, format), !report || busy || !valid)))),
          span === 'custom' && h('div', { className: 'controls dates' }, ['from', 'to'].map(k =>
            h('label', { key: k }, t(k), ' ', h('input', { type: 'date', value: dates[k], onChange: e => {
              setDay(null); setDates({ ...dates, [k]: e.target.value })
            } })))),
          !valid ? h('p', { className: 'note', role: 'alert' }, t('invalid')) :
            result.error && !report && !busy ? h('p', { className: 'note', role: 'alert' }, t(result.error)) :
            !isCurrentRange ? h('div', { className: 'placeholder', role: 'status' }, t('loading')) :
            h(React.Fragment, null,
              h('div', { className: 'note', role: 'status' },
                result.error === 'stale' && h('span', { role: 'alert' }, t('stale')),
                busy && h('span', null, t('loading')),
                h('span', null, `${t('updated')} ${new Date(report.updatedAt).toLocaleTimeString(active, { timeZone: report.zone })} · ${report.zone}`),
                progress.running && h('span', null, `${t('indexing')} ${progress.done}/${progress.total}`),
                progress.running && h('progress', { value: progress.done, max: progress.total || 1, 'aria-label': t('indexing') }),
                progress.errors > 0 && h('span', null, `${t('errors')} ${progress.errors}`)),
              report.days.length ? h(React.Fragment, null,
                h(Summary, { report, ui }), h(Trend, { report, ui, day, choose: setDay }),
                h('section', null, h('div', { className: 'line' }, h('h2', null, t('by')),
                  segments(dimensions, dim, setDim, t('by'), t)),
                h(Ranking, { key: dim, dim, rows: report[dim], total: report.totals.tokens, ui,
                  count: dim === 'sessions' ? report.sessionsTotal : null }))) :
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
