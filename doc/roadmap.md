# 路线图与状态

## 状态总览

> v0.1 只搭了骨架（各处抛 `NotImplementedError`）；v0.2 把阶段 1~8 全部实现后，
> 下表的状态已按现状更新。现在 `NotImplementedError` 只剩定义与处理（没人再抛）。

| 项目 | 状态 |
| --- | --- |
| 目录结构：`src/` 全源码、`doc/` 全文档 | ✅ |
| `package.json`（ESM、bin、scripts）、`jsconfig.json`、`.editorconfig` | ✅ |
| JSDoc 类型集中定义（`src/types.js`） | ✅ 已实现 |
| 错误类型与错误码表 | ✅ 已实现 |
| 日志器、配置读写、上下文装配 | ✅ 已实现 |
| 数据目录路径、JSON 原子读写 | ✅ 已实现 |
| 密钥生成、指纹、短哈希（含时间窗） | ✅ 已实现 |
| 消息信封与 JSON Lines 分帧 | ✅ 已实现 |
| 候选选择规则（0/1/多） | ✅ 已实现 |
| 服务层：identity / discovery / pairing / transport / repos / sync | ✅ 已实现（v0.2） |
| `service/`：统一入口 `kernel.dispatch`、`invoke`（含 `--client-only` 断言）、IPC、ServiceHost（串行 + 状态） | ✅ 已实现（v0.2） |
| `transport/tls.js`：Ed25519 自签证书 + mTLS 选项（`@peculiar/x509`） | ✅ 已实现（v0.2） |
| CLI：入口、路由、帮助、交互（needs / answers 两阶段）、11 个命令（含 `serve` / `service`） | ✅ 已实现 |
| 文档 17 篇（含 service.md） | ✅ |
| 阶段 1~8（身份 / 发现 / TLS 会话 / 常驻服务与 IPC / 配对 / 托管 / 只读通道 / pull・push） | ✅ 已跑通端到端 |
| 阶段 9：系统服务注册、`--peer` 手动地址、`--json` 收尾、测试与 CI | ✅ 完成 |

## 实现顺序（阶段 1~8 已完成，阶段 9 待做）

### 阶段 1：身份与配置能跑通

- [x] `IdentityService.ensure/load/create/describeSelf/sign`
- [x] `wguard init`、`wguard identity` 真实实现
- [x] `private.key.pem` 写入权限 0600，目录 0700
- [x] `wguard status`（读本地文件即可）

### 阶段 2：发现

- [x] `MdnsAdvertiser.start/stop`（bonjour-service 封装）
- [x] `MdnsBrowser.start/stop/toDeviceDescriptor`
- [x] `PeerRegistry.load/addPaired/removePaired/listPaired`
- [x] `PeerRegistry.markSeen/listReachable`（含可达 TTL）
- [x] `DiscoveryService.start/stop/listDevices/findDevice`
- [x] `wguard discover`

### 阶段 3：TLS 传输

- [x] `transport/tls.js`：用 `@peculiar/x509` + 身份 Ed25519 密钥签自签证书（CN = 指纹）
- [x] `tls.createServer`（IPv4 / IPv6 各自可开）与 `tls.connect`
- [x] **强制 mTLS**：两边都验对方证书；证书公钥指纹 == `peers.json` 里的指纹才继续
- [x] 来源地址过滤：默认只收局域网（私有网段 + link-local + 回环），`allowExternal` 放行
- [x] `transport/session.js`：`connectSession` / `listenSessions` / `Session.handshake`
- [x] `Session.send/request/messages/close`（串行：发完请求就读下一条应答，没有 id 配对表）
- [x] 握手：指纹必须已配对 / 版本匹配 / challenge 验签
- [x] 回环自连测试（`127.0.0.1` 与 `::1`）

### 阶段 4：常驻服务与本地 IPC

- [x] `wguard serve`：前台启动、SIGINT/SIGTERM 优雅退出、`run/service.pid` 单实例
- [x] 常驻服务承载：mDNS 广播与浏览 + TLS 监听 + 入站会话 + 通道端点
- [x] `service/ipc.js`：Unix socket（Windows 回落 127.0.0.1 随机端口）+ JSON Lines，权限 0600
- [x] `service/serviceClient.tryInvokeOverIpc`：接上「有常驻服务就走 IPC」这条分支
- [x] 服务端把收到的 ServiceRequest 交给 `kernel.dispatch()`，返回 CommandResult
- [x] 「两个候选」等需要用户输入的环节：走两阶段（`WG_AMBIGUOUS_PEER` + `extra.candidates`）
- [x] 串行模型：处理中把 busy 置真，新请求回 `WG_SERVICE_BUSY`；完成后写 `lastRequest`
- [x] `ServiceHost.describe()` 的三样状态：`busy` / `currentRepo` / `lastRequest`
- [x] `--client-only` 断言：连不上常驻服务回 `WG_SERVICE_UNAVAILABLE`，不降级
- [x] `config.serviceEnabled` 开关；`wguard status` 从常驻服务取实时状态

### 阶段 5：配对

- [x] `PairingService.listCandidates/begin/accept`
- [x] `submitLocalShortHash` / `acceptPending` / `finishPairing`（指纹 + 短哈希 + 验签三重校验）
- [x] `complete`（挑战验签 → 写 peers.json）
- [x] `abort` 清理状态
- [x] `wguard pair` 交互、`wguard peers`

### 阶段 6：托管与 git

- [x] `WorkspaceRegistry.load/add/remove/findByName/list/names`
- [x] `gitRunner`：`runGit`、`isGitWorkTree`、`readRepoSummary`
- [x] `pullFromChannel`（`git pull --ff-only`）
- [x] `wguard host add|list|remove`

### 阶段 7：只读通道

- [x] `ChannelService.openReadOnlyChannel`：回环 HTTP 端点 + 一次性 token
- [x] 校验：token / 指纹 / 仓库名 / 过期时间
- [x] 只实现 `upload-pack`，其它路径 403
- [x] 过期清理与 `revoke`

### 阶段 8：pull / push

- [x] `PullService.queryCandidates/pullFromCandidate/pull`
- [x] `PushService.queryCandidates/pushToCandidate/push`
- [x] 顺序询问（逐个设备，不并发）+ 单个失败不影响整体
- [x] 多候选选择走两阶段（`AMBIGUOUS_PEER` → `needs` → `answers`），CLI 用 `prompt.chooseOne` 提问

### 阶段 9：打磨

- [x] 系统后台服务注册：`wguard service install | uninstall | status`（Linux systemd 用户服务、macOS launchd、Windows 计划任务；`--dry-run` 预演）
- [x] ~~`wguard serve --daemon`~~：不做（后台常驻改用系统服务）
- [x] ~~systemd / launchd 模板~~：由 `wguard service` 直接生成并加载，不再单独提供模板文件
- [x] 手动指定对端 `--peer host:port`（`pair` 配 `--device`、`pull` 配 `--from`、`push` 配 `--to`）
- [x] `--json` 输出（成功 `{"ok":true,"data":…}` / 失败 stderr `{"ok":false,"error":…}`；交互模式下报 `WG_USAGE`）
- [x] 测试（`node:test`，`test/*.test.js` 53 个用例，`npm test`）+ CI（`.github/workflows/ci.yml`，Node 20/22/24）

## 已确定的决策

| 话题 | 决定 |
| --- | --- |
| 指纹算法 | 公钥 SPKI DER 的 SHA-256 前 20 位十六进制，`WG-` 前缀、4 组各 5 位 |
| 短哈希 | `SHA-256(公钥 ‖ ":" ‖ step)` 前 8 位十六进制，step = 60 秒 |
| 短哈希时间窗 | 当前片有效；上一片有效但需距其开始 ≤ 105 秒（等价于当前片前 45 秒） |
| push 语义 | 始终 `git pull`：本机开只读通道，请对方 `git pull` |
| 通道权限 | 只读，只实现 `upload-pack`；`receive-pack` 一律 403 |
| 候选规则 | 0 报错 / 1 自动 / 多台问用户 |
| mDNS 服务类型 | `_wsguarder._tcp`，TXT 里 `fp` / `ver` / `alias` |
| 配置位置 | `~/.workspaceguarder`，可用 `--home` 或 `WG_HOME` 覆盖 |
| 依赖策略 | 运行时 `bonjour-service` + `@peculiar/x509`；不引入 lint 工具 |
| CLI 退出码 | 0 成功 / 1 业务失败 / 2 用法错误 / 3 未实现 |
| 传输加密 | 一律 TLS；自签证书，证书公钥 = 设备公钥；不用 CA、不用系统信任库 |
| 证书签发 | `@peculiar/x509` 用身份 Ed25519 密钥自签（`selfsigned` 5.x 只支持 RSA/EC，用不了） |
| 双向认证 | **强制 mTLS**：两边都校验对方证书；指纹与 `peers.json` 一致才继续 |
| 常驻服务 | 必须有（`wguard serve`），可独立开关（`serviceEnabled`） |
| 运行方式 | 有常驻服务 → CLI 发 IPC；没有 → CLI 自行处理；两条路走同一个 `kernel.dispatch()` 入口 |
| IPC | Unix domain socket + JSON Lines（0600）；Windows 回落 `127.0.0.1` 随机端口（`run/service.port`） |
| 网络监听 | IPv4 / IPv6 默认都开、可分别关；默认只收局域网来源，`allowExternal` 放开 |
| 交互形态 | 逐行问答，不做全屏 TUI；需要用户输入的环节由 CLI 做（两阶段：错误码带候选 → 再提交） |
| 登录自启 | 不做 `--daemon`；用 `wguard service install` 注册用户级系统服务（systemd / launchd / 计划任务） |
| 并发 | **全部不允许并发**：同一时刻只处理一个请求，忙时回 `WG_SERVICE_BUSY`（不排队） |
| 同步前检查 | 不做（不比较历史）；直接 `git pull --ff-only`，失败就把 git 的错误交给调用方 |
| 服务状态 | 只有三样：是否忙、正在请求哪个项目、最近一次请求（`ServiceStatus`） |
| 纯客户端 | 只是命令行参数 `--client-only`（断言必须有常驻服务），不是配置项 |
| 同机多实例 | 允许：按数据目录区分（各自的 socket / 端口 / pid 都在自己的 `run/` 下） |

## 未决问题

当前没有待确认的问题。实现中冒出的新选择会补到这里。

## 不做的事

- 不做通用文件同步；
- 不做 Git 服务器（不提供宿主、不提供 web 界面、不做权限管理）；
- 不做 NAT 穿透 / 中继：默认只接受局域网连接，打开 `allowExternal` 也只是「不拦外网来源」，
  公网可达性要自己解决（端口映射、VPN、隧道）；
- 不自动解决 git 冲突，不强制覆盖对端任何东西。
