# TokenScope · 用量洞察

**DSH 的本地 Token 分析面板，由 [lili-luo](https://github.com/lili-luo) 开发。** 读取 DeepSeek Harness 已记录的模型用量，在同一页对比模型、供应商、工作区、会话、智能体和请求类型。无外部计费服务、API Key、遥测或安装脚本。

TokenScope is a local usage explorer for DeepSeek Harness Web. It indexes provider-reported usage directly from session events. Open **TokenScope** in the sidebar, choose a date range, select a day for its model breakdown, or download the current report as JSON or CSV. It reports tokens, not prices or account balances.

## 安装

在 DSH 插件市场添加索引 `https://github.com/lili-luo/dsh-plugin-bundle`，搜索 **TokenScope**。也可单独安装：

```sh
dsh plugin --profile web add "git+https://github.com/lili-luo/dsh-plugin-bundle.git#main&path:/dsh-tokenscope"
```

适用 DSH Web，`engines.dsh` 为 `^0.2.3-alpha.4`，Node.js ≥ 24.22.3（需要内置 `node:sqlite`）。实测环境为 DSH 0.2.3-alpha.4、Node.js 26.13.1、macOS。使用本机 localhost 或 HTTPS 打开 DSH，浏览器需发送 `Sec-Fetch-Site`。插件运行时直接加载仓库内的 JavaScript，界面使用宿主 React。

首次启用后点击侧栏 **用量洞察**，索引未完成时显示进度和已处理部分的结果。

- **时间和对照**：今天、近 7 天、近 30 天、全部或自定义日期，包含首尾，按报表标注的宿主时区划分。非比率指标与紧邻的同天数自然日比较；本期可能含尚未结束的今天。全部历史、上期有缺日或对照基数为零时省略变化率。
- **趋势**：点选顶部指标切换总量、调用、未缓存输入、输出和缓存命中率。面积图、柱状图可切换。单日按当地钟点展示原生记录；若混入历史日汇总，标出可定位到小时的调用数，全天合计仍包含历史数据。仅有日汇总时保留日视图。超过 366 天的长区间仅展示有记录的日期。
- **追踪峰值**：点击峰值或某日数据点，模型占比与六维明细切换到当日，顶部和趋势保持整个区间。环图可按 Token 或调用次数比较，前四名以外合为其他。点模型或供应商名称可筛选全页，再点顶部条件即可移除。
- **明细和导出**：搜索和排序只作用于当前明细表。JSON 包含本次报表和选中日明细；CSV 包含总计、时间和各维度的独立汇总。各维度是同一批调用的不同分组，不能相加。会话只列出并导出按 Token 排序的前 100 名，总计涵盖全部会话。

## 计量规则

- **一次计数**：同一请求的流式用量取最后一个样本，最终消息优先；跨页结算按该请求首个事件序号更新。重试边界后另计。带用量的独立尝试和压缩摘要单列。跳过分叉继承的事件，子智能体自己的请求照常计入。
- **总量**：未缓存输入 + 缓存读 + 缓存写 + 输出。缓存字段不完整且存在可信总量时，用总量扣除输出得到输入，未能分桶的差值单列。缺少完整字段且没有可信总量时，只统计已知项。推理属于输出，避免重复累加。
- **覆盖率**：`已上报调用 / (已上报调用 + 未上报)`。缺失或无效用量记录单独显示，不据文本长度推算。无事件的调用和宿主之外的消费不在范围内。
- **缓存命中率**：按输入 Token 加权。只有部分调用上报缓存读取时，显示已知样本命中率和其输入覆盖率；导出中的 `cacheRate` 为空，`measuredRate` 是已知部分的比率。旧汇总仅反映历史文件已保存的字段，不能还原当时的缺报情况。
- **归因**：保留供应商和模型标识，合并形如 `[context=...,fast=...]` 的参数后缀。已知的 DeepSeek V4.1 Flash 版本标签和旧账中的 `flash` 在报表中合并；原生的短名 `flash` 保持原样。供应商指日志记录的路由标识，不识别其背后的私有网关或账户。

## 架构与隐私

代码按 [DSH](https://github.com/deepseek-ai/deepseek-harness) 公开会话契约独立实现。旧工作流使用过 [KenZ 的用量计费看板](https://github.com/kenz1117/dsh-ui-usage-billing)，这里将旧账作为可选的数据交换格式。TokenScope 常规运行无需加载该插件、使用其接口或改动其界面。

| 模块 | 职责 |
| --- | --- |
| [engine](src/engine.js) | 将会话事件折算为计量行，保留可恢复的请求状态 |
| [sync](src/sync.js) | 只读历史回放、分叉边界、合并实时通知与定期核对 |
| [ledger](src/ledger.js) | SQLite 事务内同时提交计量行和读取位置，按会话与序号去重 |
| [report](src/report.js) | 独立只读线程生成报表，同一查询合并请求，按账本版本失效缓存 |
| [host](src/index.js) / [client](src/client.js) | DSH 所有者访问检查、原生侧栏、双语面板、浏览器本地导出 |

存储位置为 `<当前 DSH 配置目录>/data/dsh-tokenscope/usage.sqlite`。目录内还可能有 SQLite 的 WAL 和共享内存文件。只保存计数、时间、过滤后的路由标识、匿名化显示用的哈希、游标及必要的归因状态；不复制消息、标题、工具参数、完整目录或凭据。哈希只用于减少标识暴露，并非加密。导出仍包含模型、供应商和使用模式，分享前请检查。

只读报表沿用 DSH 的所有者身份与同源策略。`openAccess` 等宿主设置会影响谁被视为所有者；请求头检查不是额外的登录机制。宿主通报新事件时合并同步，另每 5 分钟检查存储变化。面板可见时自动刷新，刷新只读索引。坏会话保留最后一次有效进度并在下轮重试。

关闭或卸载插件并不会主动清除本地索引。已删除源日志的用量会保留。若要重建，请先停用插件并将整个索引目录移出配置目录，再启用。重建仅恢复 DSH 仍可读取的会话，历史汇总需另行导入。旧数据确认无误后再自行处理原目录。

## 可选：迁移历史汇总

仅适用于已有 v1 会话账本的用户。先让原生索引跑完，确认没有索引异常。等待写入稳定后在本插件目录执行，`--db` 必须指向已有的 TokenScope 索引。默认只读预览，工具不会改写旧文件。

```sh
node tools/reconcile.mjs --db /path/to/usage.sqlite --source /path/to/ledger.json
```

支持 `version: 1`、`sessions[].id`、`fold.total`、`fold.byDayModels`。同名 `.changes` 存在时自动读取，也可用 `--changes` 指定。只接受与主账本时间匹配的变更集，按会话替换，绝不把两个总数相加。历史文件可能很大，工具在独立进程一次读取；无需在插件启动时导入。

检查 `overlap`（同源会话）、`onlyHistory`（仅旧账可见）、`candidateTokens`（候选历史量）、`attemptDifference`（尝试口径差异）和 `residualDifference`（剩余差额）。两边统计截点不同时，活跃会话可能继续增长。`unresolvedSessions` 非零时会阻止写入。确认预览后，使用同一命令追加 `--apply`。

旧数据只导入原生索引缺少的会话，按日和模型保存；缺少的项目、路由和智能体归属标注为「历史导入」。没有请求级时间戳的旧数据保留原日期。重复导入相同记录会跳过，已有键的数据冲突则整批回滚。原生会话再次出现时，查询自动排除同一会话的汇总。预览中的候选量是相对原生日志的差异，不是下一次写入的净增量。

## 验证

在仓库的 `dsh-tokenscope` 子目录执行：

```sh
node --test tests/*.test.mjs
```

测试使用合成事件和隔离数据库，覆盖分叉、重试、缺报、游标恢复、读取冲突、历史导入、日期边界、权限与敏感字段过滤。规模用例生成 240 个会话、44 天、61,440 次调用，验证 11,673,600,000 Token 的各维度守恒，并检查未变化的重放不会产生新提交。输出耗时用于本机比较，不代表真实日志解压速度。

MIT © lili-luo · [界面图标许可](THIRD_PARTY.md)
