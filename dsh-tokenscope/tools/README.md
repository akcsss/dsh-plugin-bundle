# TokenScope · 迁移对账

普通安装只使用 DSH 原生会话记录。仅当你有旧版 v1 用量汇总、需要找回已删除会话的历史时，才需要运行此工具。先等原生索引完成并检查错误数。从插件目录执行：

```sh
node tools/reconcile.mjs --db /path/to/usage.sqlite --source /path/to/ledger.json
```

默认只读。`--db` 指向已有的 TokenScope 索引，`--source` 指向旧账。存在同名 `.changes` 文件时，工具检查它的基准时间后逐会话替换旧汇总，也可以用 `--changes` 指定文件。源文件始终只读。

## 判断是否需要写入

| 字段 | 如何解读 |
| --- | --- |
| `candidateTokens` | 旧账有、原生会话索引没有的可恢复用量，含已导入部分。 |
| `matchedRows`、`matchedTokens` | 已按会话、日期、模型和全部计数核对一致。 |
| `pendingRows`、`pendingTokens` | 新的日模型记录及其用量；前提是没有下列阻塞项。 |
| `conflictingRows` | 同一会话的旧汇总出现变动、缺项或改名，整批停止，防止重复计数。 |
| `unresolvedSessions` | 日模型明细和会话输入、输出或调用次数不一致，整批停止。 |
| `retainedTokens` | 当前有效候选集之外保留的已导入记录，不会被删除。 |

若 `pendingRows`、`conflictingRows` 和 `unresolvedSessions` 都为 0，无需再次导入。确认来源和差异后，需要写入时在原命令追加 `--apply`。此命令重新计算预览，然后在写事务中复核索引版本；若中途有新记录提交，操作中止，请等写入稳定后重试。重复导入相同记录不会打开写连接。

## 解释总量差异

`oldTokens` 是旧账总量，`nativeTokens` 只算原生索引。两个数字不应直接相加。仅原生侧存在的会话用量记为 `onlyNativeTokens`。对总量不同的同源会话，按事件序号核查：

1. 单列带用量的独立尝试 `attemptDifference`。
2. 按旧账调用数取前 N 次已上报的非尝试调用。只有次数、输入、输出都吻合，后面的用量才记作 `appendedTokens`。这是汇总层面的匹配，不能证明逐次请求相同。
3. 其余净差额为 `residualDifference`，同时检查 `residualSessions`，避免多个会话的正负差额互相抵消。`firstDifferences` 最多展示 20 个会话的哈希前缀及差额。

同源会话只做核对，始终优先使用原生记录。预览中没有未解决的历史明细时，可以用以下等式复核口径：

```text
nativeTokens + candidateTokens - oldTokens
  = onlyNativeTokens + attemptDifference + appendedTokens + residualDifference
```

等式成立不代表没有冲突，也不能代替对 `pendingRows` 的检查。不要将旧账、数据库或含有私人使用记录的输出提交到公开仓库。
