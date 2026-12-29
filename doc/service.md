# 常驻服务（wguard serve）

## 为什么必须有

有整类能力是「**别人主动来找你**」：

- mDNS 上的应答（别的设备在找 `_wsguarder._tcp`）；
- 已配对设备发来的 `repo.query`（问「你托管了某仓库吗」）；
- 已配对设备发来的 `channel.open`（要一条只读通道）；
- 已配对设备发来的 `sync.pullRequest`（请你执行 `git pull` 把它的提交取走）；
- 配对过程中的握手与消息。

命令行进程跑完就退，没人监听时这些请求**根本没人接**。
所以需要一个一直在线、可独立开关的常驻进程 —— 这就是 `wguard serve`。

## 开关

| 方式 | 说明 |
| --- | --- |
| `wguard serve` | 前台启动，Ctrl-C 退出 |
| `wguard service install` | 注册用户级系统服务（systemd / launchd / 计划任务），登录后自动运行 |
| `wguard service uninstall` | 注销并停止这个系统服务 |
| `wguard service status` | 看装没装、在不在跑 |
| `wguard serve --ipv4 / --no-ipv4` | 临时覆盖 `config.listenIpv4` |
| `wguard serve --ipv6 / --no-ipv6` | 临时覆盖 `config.listenIpv6` |
| `wguard serve --allow-external` | 临时覆盖 `config.allowExternal` |
| `config.serviceEnabled` | 总开关：`false` 时 `wguard serve` 与 `wguard service install` 都拒绝（`WG_SERVICE_DISABLED`），`wguard status` 显示「已禁用」 |

**独立开关的含义**：常驻服务可以单独启停，不影响只读写本机数据的命令
（`identity` / `host add|list|remove` / `status` 的一部分）。
关掉它 → 别的设备看不到你、连不上你，但本机配置与托管列表照常能改。

## 它负责什么

| 职责 | 说明 |
| --- | --- |
| mDNS 广播 | 启动即注册 `_wsguarder._tcp`（TXT 带指纹），退出即撤销 |
| mDNS 浏览 | 后台维护「谁在线」，写入 `PeerRegistry` |
| TLS 监听 | 在 `listenPort` 上监听 v4 / v6（各自可关） |
| 入站会话 | TLS 握手 → HELLO 应用层握手 → 只服务已配对设备 |
| 只读通道端点 | 为 pull / push 提供一次性只读的 Git HTTP 端点（只 `upload-pack`） |
| 出站请求 | 代表 CLI 去问对端、申请通道、发 `sync.pullRequest` |
| 本地控制接口 | 让 CLI 命令能查询状态、提交联网任务（见下文「两种运行方式」） |

## 监听与访问控制

三层，逐层收紧：

**第 1 层 · 地址族**（配置）

| 配置 | 默认 | 含义 |
| --- | --- | --- |
| `listenIpv4` | `true` | 监听 IPv4（`0.0.0.0`） |
| `listenIpv6` | `true` | 监听 IPv6（`::`，`IPV6_V6ONLY` 打开以避免与 v4 端口冲突） |
| 两者都关 | — | 配置非法，`normalizeConfig()` 抛 `WG_CONFIG_INVALID` |

**第 2 层 · 来源地址**（默认只收局域网）

`allowExternal: false`（默认）时只接受这些来源：

| 地址族 | 允许的来源 |
| --- | --- |
| IPv4 | `127.0.0.0/8`（回环）、`10.0.0.0/8`、`172.16.0.0/12`、`192.168.0.0/16`、`169.254.0.0/16`（link-local） |
| IPv6 | `::1`（回环）、`fc00::/7`（ULA）、`fe80::/10`（link-local） |

不在名单里的来源：**在 TLS 握手之前就直接断开**（不泄露任何服务信息）。
`allowExternal: true` 时放开这条限制（仍要过第 3 层）。

**第 3 层 · 身份**（永远生效）

- TLS 握手后还要做应用层 `HELLO`：对方指纹必须在 `peers.json` 里；
- 对方必须用对应私钥签出本次连接的随机 challenge；
- 未配对的设备只能走配对流程（`pair.begin`），其它请求一律拒绝。

## TLS

决定：**所有设备间通信都走 TLS + 强制双向证书（mTLS）**，没有明文 TCP。

**证书 = 设备身份**，不另生成第二套密钥：

| 项目 | 约定 |
| --- | --- |
| 公钥 / 私钥 | 就是身份那对 Ed25519 密钥（`identity.json` 的公钥、`private.key.pem` 的私钥） |
| 证书 | 自签 X.509，签名算法 Ed25519；CN = 设备指纹；365 天有效，按需重签 |
| 扩展 | basicConstraints(cA=false, critical) / keyUsage(digitalSignature, critical) / extKeyUsage(serverAuth, clientAuth) |
| 校验 | 不看 CA、不用系统信任库：对端证书公钥导 DER → 算指纹 → 与 `peers.json` 比对 |
| 双向 | **客户端也必须出示证书**；双方互相校验，任何一边不一致就断开 |
| 端口 | 与 mDNS 上报的是同一个 `listenPort` |

签发实现：用 [`@peculiar/x509`](https://www.npmjs.com/package/@peculiar/x509)。
原因：`selfsigned` 5.x 只支持 RSA / EC，没法用 Ed25519 签证书（会报 `Invalid key type`），
而 `@peculiar/x509` 正是 `selfsigned` 的底层库，可以直接用现有密钥签。
已实测：Ed25519 自签证书 + TLS 1.3 双向握手可正常完成，证书公钥与身份公钥一致。

配对中的例外：对方还没被信任时，比对的对象是**本次配对候选的指纹**（用户刚在列表里选的那个），
而不是 `peers.json` —— 校验强度相同，只是「期望值」的来源不同。

## 两种运行方式（同一个入口）

CLI 与常驻服务**共用同一个入口点** `kernel.dispatch(context, request)`：

```
wguard pull demo
        │  argv → ServiceRequest { command: "pull", args: ["demo"], options }
        ▼
  service/serviceClient.invoke()
        │
        ├─ 常驻服务在跑（run/service.sock 有人在听）
        │      └─ IPC 发 ServiceRequest ──► 常驻服务收到 ──► kernel.dispatch()
        │                                                       │
        │                                                       ▼
        │                                               command.run(context, …)
        └─ 没人在听（或连接失败/超时）
               └─ CLI 自己 createAppContext() ──► kernel.dispatch()  （同一份代码路径）
                                                       │
                                                       ▼
                                                CommandResult 回到 CLI 渲染
```

- **有常驻服务**：CLI 只负责发 IPC 命令，网络能力（mDNS、TLS、通道）都在服务里；
- **没有常驻服务**：CLI 在同一个进程里把同样的事做完 —— 需要时临时监听端口、临时开通道，做完即退出；
- 两条路返回的都是 `CommandResult`（`exitCode` + `lines` / `data` / `error`），渲染只在 CLI 做一次。

**纯客户端断言 `--client-only`**：不是配置项，只是命令行参数。带上它 = 要求「这次必须由常驻服务执行」；
`invoke()` 在自行处理之前先做这个断言，连不上常驻服务就直接回 `WG_SERVICE_UNAVAILABLE` 退出，不降级。

### 常驻服务不读终端（当前没有需要输入的场景）

`wguard serve`（前台）与后台常驻模式都**不会**使用 readline，也不会读 stdin：

- 需要用户回答的环节一律两阶段：命令返回 `needs` → **CLI 进程**提问 → 答案放进
  `ServiceRequest.answers` 重发同一条命令；
- 常驻服务只负责执行与保存状态（例如配对的 pending 会话），不向终端提问；
- 代码层面的保险：`ServiceHost.start()` 会 `forbidInteractive()`（`src/core/interactive.js`），
  服务进程里一旦有人试图提问会立刻抛 `WG_USAGE`，而不是卡在读 stdin 上；
- 系统服务方式启动的进程本来就没有终端（stdin 不是终端），同样不会读输入。

| 项目 | 约定 |
| --- | --- |
| 端点（Unix） | `<数据目录>/run/service.sock`，权限 0600，只有本机同一用户能连 |
| 端点（Windows） | `127.0.0.1` 的随机端口，端口号写在 `run/service.port`（0600） |
| 编码 | JSON Lines（一行一个 JSON），与网络协议同一套序列化 |
| 请求 | `ServiceRequest`：`{ command, args, options }` |
| 响应 | `CommandResult`：`{ exitCode, lines?, data?, error? }` |
| 连接 | 一连接一请求，读完即关；超时（默认 120 秒）或断开按「没有常驻服务」处理 |
| 鉴权 | 不做额外鉴权，靠 socket 文件权限；不跨机暴露 |

需要用户在终端补信息的环节（例如多个候选选一台、配对时确认与输入短哈希）用**两阶段**完成：

1. 命令返回 `CommandResult.needs = { id, kind, message, options? }` —— 说明要问用户什么；
2. CLI 负责提问（`cli/router.js` 的 `askNeeds`，用 readline），把答案放进
   `ServiceRequest.answers[id]`，再把**同一条命令**重发一次；
3. 命令读 `global.answers`，接着往下走（状态留在常驻服务内存里，例如配对的 pending 会话）。

所以常驻服务里不碰终端，`--json` 模式下 `needs` 会被当作用法错误（不能交互）。

## 串行模型：同一时刻只处理一个请求

**全部不允许并发**。不管请求来自 CLI 的 IPC，还是来自别的设备（`repo.query` / `channel.open` /
`sync.pullRequest`），服务一次只处理一个：

| 服务状态 | 行为 |
| --- | --- |
| 空闲 | 接单 → 置为忙 → 记下正在处理的仓库名 |
| 忙 | 新到的请求**立刻拒绝**：回 `WG_SERVICE_BUSY`（不排队、不拆分） |
| 完成 | 置为空闲 → 记下「最近请求」（命令、仓库、时间） |

- 一个请求内部的多步动作也按顺序做（例如 pull 逐个设备询问，不并发）；
- 没有常驻服务、CLI 自行处理时，本来就是单进程单请求，不需要额外限制；
- 服务里不做并发队列、不做优先级。

## 服务状态（`wguard status` 显示的全部内容）

只有三样：**是否忙**、**正在请求哪个项目**、**最近一次请求**。

```json
{
    "busy": true,
    "currentRepo": "demo",
    "lastRequest": { "command": "pull", "repoName": "demo", "at": 1720000000000 }
}
```

（`ServiceStatus`，定义在 `src/types.js` 与 `src/service/serviceHost.js` 的 `describe()`。）

## 其他限制

- **一个数据目录一个实例**：启动时写 `run/service.pid`，重复启动直接退出并提示；
- 入站会话 30 秒没有消息就关闭；
- 同时在用的只读通道最多一条（与串行模型一致）。

## 登录后自动启动：`wguard service`

| 平台 | 做法 | 写什么 / 跑什么 |
| --- | --- | --- |
| Linux | systemd **用户级**服务 | `~/.config/systemd/user/wguard.service`；`systemctl --user daemon-reload` + `enable --now wguard.service` |
| macOS | launchd LaunchAgent | `~/Library/LaunchAgents/local.workspaceguarder.serve.plist`；`launchctl bootstrap gui/<uid>` |
| Windows | 任务计划程序（登录时运行） | `schtasks /Create /TN workspaceGuarder /TR "… serve --home …" /SC ONLOGON /F` |

- 三边都是**用户级**（不需要 root / 管理员），**登录后**启动；执行的都是
  `node <入口> src/cli/main.js serve --home <数据目录>`；
- 出意外退出时 systemd 用 `Restart=on-failure`、launchd 用 `KeepAlive` 拉起（Windows 计划任务按 ONLOGON 触发）；
- `wguard service status` 看状态；`wguard service uninstall` 停止并删除；
  `wguard service install --dry-run` 只打印将写入的文件与将执行的命令；
- **不做 `--daemon`**：要后台常驻就注册系统服务；用户自己也可以 nohup / screen 之类解决。

## 生命周期

| 事件 | 行为 |
| --- | --- |
| 启动 | 读配置 → 载入身份/配对/托管 → 签证书 → 起 TLS 监听 → 起 IPC → 注册 mDNS → 写 pid |
| 退出（SIGINT/SIGTERM） | 注销 mDNS → 关 TLS 监听 → 关 IPC → 吊销所有通道 → 删 pid |
| 崩溃 | 由外部工具（systemd/launchd/PM2）负责重启；本项目不内建守护逻辑 |
| 休眠唤醒 | 重新广播并恢复监听；对端可能已经把你标记为不可达（90 秒阈值） |
| 端口被占用 | 启动失败，抛 `WG_IO_ERROR` 并提示改 `listenPort` |

## 日志

- 前台：写 stderr，级别取 `config.logLevel`；
- systemd 方式：写 journal（`journalctl --user -u wguard.service`）；
- launchd 方式：写 `<数据目录>/run/serve.log` 与 `run/serve.err.log`（plist 里指定）；
- Windows 计划任务：由任务计划程序记录，程序本身仍写 stderr；
- 记录入站请求的来源指纹与结果；**不记录**私钥、通道 token 原文。

## 与配置的关系

`config.json` 里与本服务相关的字段（详见 [data.md](data.md)）：

```json
{
    "listenPort": 47811,
    "serviceEnabled": true,
    "listenIpv4": true,
    "listenIpv6": true,
    "allowExternal": false,
    "mdnsEnabled": true,
    "mdnsServiceType": "_wsguarder._tcp"
}
```
