# 架构与模块划分

## 分层

```
                     ┌────────────────────────────┐
  用户入口            │  src/cli  （命令行 / 交互）  │
                     └─────────────┬──────────────┘
                                   │ 只做参数解析 + 结果渲染
                     ┌─────────────▼──────────────┐
  领域服务            │  identity / discovery /     │
                     │  pairing / repos /          │
                     │  transport / sync           │
                     └─────────────┬──────────────┘
                                   │
                     ┌─────────────▼──────────────┐
  基础设施            │  core（错误/日志/配置/上下文）│
                     │  storage（路径/JSON 读写）    │
                     │  protocol（消息/分帧）        │
                     └────────────────────────────┘
```

三条硬规则：

1. **依赖只能向下**：`cli → 服务 → 基础设施`。基础设施不得 import 服务。
   （唯一例外：`service/kernel.js` 是命令分发入口，会 import `cli/commands` 的命令表 —— 入口层内部的事。）
2. **服务之间靠注入**：服务实例在 `src/core/context.js` 里统一装配，构造函数注入依赖，
   模块内部不写单例、不 import 彼此的实例。
3. **cli 不含业务规则**：cli 只负责「问用户」「打印结果」「把错误翻译成退出码」。

## 模块清单

| 路径 | 职责 | 状态 |
| --- | --- | --- |
| `src/index.js` | 库入口，导出全部公共 API | 已写好 |
| `src/types.js` | 集中 JSDoc 类型定义，无运行时代码 | 已写好 |
| `src/core/errors.js` | `WgError`、`NotImplementedError`、错误码表 | 已实现 |
| `src/core/logger.js` | 写 stderr 的极简日志器（可 `child` 加前缀） | 已实现 |
| `src/core/config.js` | 配置默认值、归一化校验、读写 | 已实现 |
| `src/core/context.js` | 装配所有服务，产出 `AppContext` | 已实现 |
| `src/storage/paths.js` | 数据目录与各文件路径解析 | 已实现 |
| `src/storage/jsonStore.js` | JSON 原子读写（临时文件 + rename） | 已实现 |
| `src/identity/keys.js` | Ed25519 密钥生成、PEM 导入导出、签名校验 | 已实现 |
| `src/identity/fingerprint.js` | 指纹计算、格式化、归一化、合法性判断 | 已实现 |
| `src/identity/shortHash.js` | 带时间片的公钥短哈希与校验 | 已实现 |
| `src/identity/identityService.js` | 本机身份的生成/载入/查询/签名 | 已实现 |
| `src/discovery/mdns.js` | mDNS 广播器与浏览器（bonjour-service 封装） | 已实现 |
| `src/discovery/peerRegistry.js` | 已配对（持久化）+ 已发现（内存）两张表 | 已实现 |
| `src/discovery/discoveryService.js` | 组合广播、浏览与注册表，对外提供设备查询 | 已实现 |
| `src/protocol/messages.js` | 消息类型常量、信封构造与校验 | 已实现 |
| `src/protocol/framing.js` | JSON Lines 分帧的编码与异步读取 | 已实现 |
| `src/transport/session.js` | 会话：HELLO 握手、请求/应答、消息迭代 | 已实现 |
| `src/transport/channelService.js` | 只读通道：Git HTTP（只 upload-pack）、令牌、吊销 | 已实现 |
| `src/transport/tls.js` | 设备自签证书（Ed25519）、mTLS 选项、对端证书指纹校验 | 已实现 |
| `src/pairing/pairingService.js` | 配对状态机（候选、校验、落盘） | 已实现 |
| `src/repos/workspaceRegistry.js` | 托管列表的增删查（`workspaces.json`） | 已实现 |
| `src/repos/gitRunner.js` | 代执行 git 命令，统一结果与错误 | 已实现 |
| `src/sync/peerSelector.js` | 候选分类与选择规则（纯函数，已实现） | 已实现 |
| `src/sync/pullService.js` | pull 流程编排 | 已实现 |
| `src/sync/pushService.js` | push 流程编排 | 已实现 |
| `src/core/interactive.js` | 交互开关：常驻服务进程禁止读终端（forbidInteractive） | 已实现 |
| `src/system/exec.js` | 系统服务模块的外部命令封装（可执行文件缺失作为结果返回） | 已实现 |
| `src/cli/args.js` | 命令行参数解析（--flag / --name value / --no-xxx） | 已实现 |
| `src/cli/endpoint.js` | `--peer host:port` 的解析（含 IPv6 方括号） | 已实现 |
| `src/service/kernel.js` | **统一入口**：`dispatch(context, request)`，两条运行方式共用 | 已实现 |
| `src/service/serviceClient.js` | CLI 侧 `invoke()`：有常驻服务走 IPC，没有就本地 dispatch | 已实现 |
| `src/service/ipc.js` | 本地 IPC：Unix socket（Windows 回环端口）+ JSON Lines | 已实现 |
| `src/service/serviceHost.js` | 常驻服务主体：mDNS + TLS 监听 + 入站会话 + IPC | 已实现 |
| `src/system/systemd.js` | Linux systemd 用户服务（unit 生成、enable / disable） | 已实现 |
| `src/system/launchd.js` | macOS launchd LaunchAgent（plist 生成） | 已实现 |
| `src/system/winschtasks.js` | Windows 计划任务（schtasks） | 已实现 |
| `src/system/index.js` | 平台分发：install / uninstall / status / plan | 已实现 |
| `src/cli/main.js` | 进程入口，把 argv 交给 router | 已实现 |
| `src/cli/router.js` | 全局参数解析 → ServiceRequest → 调用 invoke → 渲染 CommandResult | 已实现 |
| `src/cli/help.js` | 帮助文本渲染（读命令元数据） | 已实现 |
| `src/cli/prompt.js` | readline 交互：提问/确认/单选 | 已实现 |
| `src/cli/format.js` | 表格与键值列表渲染 | 已实现 |
| `src/cli/commands/*.js` | 11 个命令（含 `serve` / `service`）的元数据与入口；`targetRepo.js` 是 pull/push 共用的「当前目录仓库」解析 | 已实现 |

> v0.1 时这里标过一批「骨架」；v0.2 之后全部模块都已实现，所以只剩「已实现」一种状态。
> 清单与阶段划分见 [roadmap.md](roadmap.md)。

## 依赖方向示例

```
cli/commands/pull.js
        └── core/context.js ──► core/config.js ──► storage/jsonStore.js
                            ├──► identity/identityService.js ──► identity/keys.js ──► identity/fingerprint.js
                            ├──► discovery/discoveryService.js ──► discovery/mdns.js
                            │                                  └──► discovery/peerRegistry.js
                            ├──► pairing/pairingService.js
                            ├──► repos/workspaceRegistry.js
                            ├──► transport/channelService.js
                            └──► sync/pullService.js ──► sync/peerSelector.js
```

任何服务都可以用 `Pick<AppContext, "…">` 声明自己需要的那几个依赖，
例如 `IdentityService` 只拿 `paths`、`config`、`logger`。

命令侧的另一条链（不经过 context）：

```
cli/router.js ──► service/serviceClient.invoke()
                        ├──► service/ipc.js          （常驻服务在跑时）
                        └──► core/context.js ──► service/kernel.dispatch()
                                                     └──► cli/commands/*.js 的 command.run()
```

## 上下文装配

`src/core/context.js` 的 `createAppContext()` 是唯一的装配点：

```js
const identity = new IdentityService({ paths, config, logger });
const registry = new PeerRegistry({ paths, logger });
const discovery = new DiscoveryService({ config, logger, identity, registry });
const pairing = new PairingService({ config, logger, paths, identity, discovery, registry });
const repos = new WorkspaceRegistry({ paths, logger });
const channels = new ChannelService({ config, logger, identity, repos });
const pull = new PullService({ config, logger, identity, discovery, registry, repos, channels });
const push = new PushService({ config, logger, identity, discovery, registry, repos, channels });
```

这样做的好处：单测里可以只替换掉一个服务（例如用假的 `channels` 测试 `PullService`）。

## 一次 pull 的数据流

```
用户: wguard pull demo
  │
  ▼
cli/commands/pull.js
  │ 组装 PullRequest { repoName: "demo", choose: <终端选择回调> }
  ▼
sync/pullService.pull()
  ├─► discovery/peerRegistry.listReachable()        列出「已配对且可达」的设备
  ├─► transport/session（对每台设备）REPO_QUERY     问「你托管了 demo 吗」
  ├─► sync/peerSelector.selectCandidate()           0 报错 / 1 直接用 / 多台问用户
  ├─► transport/session CHANNEL_OPEN                向选中的设备申请通道
  │     └─ 对端 transport/channelService.openReadOnlyChannel() → CHANNEL_GRANT
  ├─► repos/gitRunner.pullFromChannel()             本机执行 git pull <通道 URL> <分支>
  └─► transport/session CHANNEL_CLOSE               用完即弃
  │
  ▼
cli 打印 PullReport { repoName, peerFingerprint, updated, filesChanged, notes }
```

push 的数据流与之镜像对称，只是 `git pull` 发生在对端，见 [push.md](push.md)。

## 进程模型

- **常驻服务（必须有）**：`wguard serve` 是一个常驻进程，负责全部「别人来找我」的能力 ——
  mDNS 广播与应答、TLS 监听、入站会话、只读通道端点。
  没有它，其它设备既看不到你，也连不上你（见 [service.md](service.md)）。
- **两种运行方式，同一个入口**：
  `cli/router` 把 argv 变成 `ServiceRequest`，交给 `service/serviceClient.invoke()`：
  有常驻服务在跑 → 通过本地 IPC 发给它，服务端再交给 `kernel.dispatch()`；
  没人在听 → CLI 建好上下文，自己交给同一个 `kernel.dispatch()`。
  两条路查同一张命令表、调同一个 `command.run()`、返回同一种 `CommandResult`。
- **可独立开关**：配置项 `serviceEnabled`（默认 `true`）决定常驻服务是否启用；
  关掉它不影响本地命令，只是这台设备对别人「隐身且不可连」。
- **网络访问策略**：默认同时监听 IPv4 与 IPv6，只接受局域网来源（私有网段、link-local、回环）；
  地址族与是否接受局域网外连接都可在配置里改。
- **交互留在 CLI**：常驻服务里不碰终端。需要用户输入时（例如多个候选选一台），
  服务端返回带候选的错误码，CLI 提问后再发一次请求（两阶段）。
- **串行**：常驻服务同一时刻只处理一个请求（IPC 来的与对端来的共用同一条规则），
  忙时回 `WG_SERVICE_BUSY`；`wguard status` 只显示「是否忙 / 正在请求哪个项目 / 最近请求」。
- **纯客户端断言**：全局参数 `--client-only` 要求「必须由常驻服务执行」，
  连不上就回 `WG_SERVICE_UNAVAILABLE` 退出，不降级到自行处理。

## 目录约定

```
workspaceGuarder/
├── package.json            包配置（type: module，bin: wguard）
├── jsconfig.json           JSDoc 类型检查配置（checkJs + strict）
├── README.md               项目首页（功能、安全、快速开始）
├── doc/                    全部文档，入口 doc/README.md
├── test/                   node:test 测试（单元 + 回环集成）
├── skills/                 Kelivo 技能：skills/workspace-guarder/（教其它 agent 用本项目）
├── .github/workflows/      CI（typecheck + npm test，Node 20/22/24）
└── src/
    ├── index.js            库入口：对外导出全部公共 API
    ├── types.js            集中 JSDoc 类型定义（无运行时代码）
    ├── core/               基础设施：错误、日志、配置、上下文装配、交互开关
    ├── storage/            数据目录路径、JSON 原子读写
    ├── identity/           密钥、指纹、短哈希（时间因子）、身份服务
    ├── discovery/          mDNS 广播/浏览、设备注册表、发现服务
    ├── protocol/           消息类型常量、消息信封、JSON Lines 分帧
    ├── transport/          会话（握手/收发）、只读通道服务、TLS 证书与 mTLS、来源过滤
    ├── pairing/            配对状态机
    ├── repos/              托管仓库注册表、git 命令代执行
    ├── sync/               pull / push 服务、候选选择规则
    ├── service/            统一入口 kernel、本地 IPC、常驻服务主体、CLI 调用口
    ├── system/             系统服务注册：systemd / launchd / 计划任务
    └── cli/                命令行入口、路由、帮助、参数解析、交互、各命令
```

- `src/` 只放源码，禁止放文档、测试数据；
- `doc/` 只放文档，一篇文档对应一个主题，不复制代码逻辑，只做解释与指向；
- 新增模块时要同步更新本文件的模块清单与 [roadmap.md](roadmap.md) 的状态。
