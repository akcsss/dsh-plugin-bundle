# dsh-plugin-bundle

基于 DeepSeek Harness（DSH）的插件组合包。每个目录可以用 `path:` 单独安装。

本仓库和 LINUX DO 上的介绍帖已经公开。插件默认采用原生 `native`（Antigravity 执行）与 `cli` 额度查询以对齐官方合规边界，在 `bridge`（DSH 执行）模式下默认开启「提示词混淆」（可在设置页关闭）。封号已经出现，请谨慎使用：目前付费套餐暂时还没有封号，活动、赠送一类套餐封号比较集中。细节见 [dsh-llm-antigravity-acp](./dsh-llm-antigravity-acp)。

| 目录 | 内容 |
|---|---|
| [`dsh-llm-antigravity-acp`](./dsh-llm-antigravity-acp) | 用本机官方 `agy acp` 把 Antigravity 接成 DSH 一级模型。登录态留在官方进程里，插件不保存钥匙，也不把请求转到别的网关。 |
| [`dsh-llm-devin-acp`](./dsh-llm-devin-acp) | Cognition Devin 一级模型提供方：支持 ACP（`devin acp` 原生执行）与反代（直连 `GetChatMessage`、DSH 执行工具、双上下文 Proxy Fusion、历史图片前缀保活及轻量缓存续期）双引擎、账号全量模型与推理强度、多账号池（浏览器登录 / API Key / 本机登录）与自动换号、实时周配额监控。 |
| [`dsh-llm-dumate`](./dsh-llm-dumate) | 百度搭子（DuMate）一级模型提供方：精简呈现 12 款真实模型 ID（按输出费率 `pt/k` 排序、全部支持思考控制、底层透明路由与双通道 429 自动切换、图文与工具回图）、浏览器一键登录 / Cookie 校验 / 桌面端只读会话、积分余额监控、每日签到及成长计划自动化。 |
| [`dsh-mistral-pool`](./dsh-mistral-pool) | Mistral Vibe 一级模型供应商与多 Key 池插件：支持官方 `vibe-acp`（`$300` Vibe 池）与直连 HTTP（`$30` Studio 池）一键切换、优先级/权重调度、图形化 Key 管理与 9 款主流模型开箱即用。 |
| [`agy-context-unlock`](./agy-context-unlock) | 可选的本地解锁脚本。把官方客户端默认的 256K 上下文放到约 1M。它会改写本机 `agy` 二进制，不随插件一起安装。 |

安装插件：

```sh
dsh plugin --profile web add "git+https://github.com/lili-luo/dsh-plugin-bundle.git#main&path:/dsh-llm-antigravity-acp"
dsh plugin --profile web add "git+https://github.com/lili-luo/dsh-plugin-bundle.git#main&path:/dsh-llm-devin-acp"
dsh plugin --profile web add "git+https://github.com/lili-luo/dsh-plugin-bundle.git#main&path:/dsh-llm-dumate"
dsh plugin --profile web add "git+https://github.com/lili-luo/dsh-plugin-bundle.git#main&path:/dsh-mistral-pool"
```

协议说明：[Agent Client Protocol](https://agentclientprotocol.com/get-started/introduction)。`agy acp` 的产品说明：[Antigravity CLI ACP](https://antigravity.google/docs/cli/acp/)。

## 社区

本项目在 [LINUX DO](https://linux.do) 社区进行开源推广，感谢社区佬友的交流、反馈与建议。
