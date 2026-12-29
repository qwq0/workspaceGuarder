# workspaceGuarder

局域网内的多设备工作区守护者：让同一份 Git 仓库在多台设备之间**只读地**互相拉取。

> 状态：**v0.2**。阶段 1~8 已实现并跑通端到端（身份、mDNS 发现、TLS 会话、常驻服务 + IPC、
> 配对、托管工作区、只读通道、pull / push、系统服务注册、`--peer` 手动地址、测试与 CI）。
> 阶段 1~9 全部完成，进度见 [doc/roadmap.md](doc/roadmap.md)。
> 进度见 [doc/roadmap.md](doc/roadmap.md)。

## 它做什么

- **设备身份**：每台设备自动生成 Ed25519 密钥对与可读指纹，通过 mDNS 广播自身指纹。
- **常驻服务**（`wguard serve`）：一直在线，负责 mDNS 应答、TLS 监听与处理别人发来的请求；
  可独立开关。默认 IPv4 + IPv6 都监听，且只接受局域网来源的连接（可在配置里改）。
- **登录自启**：`wguard service install` 把它注册成用户级系统服务（Linux systemd / macOS launchd / Windows 计划任务）。
- **传输一律 TLS**：自签证书，证书公钥就是设备公钥，不用 CA。
- **设备配对**：双方各自选择对方的指纹、各自核对对方屏幕上的「公钥短哈希」（带 60 秒时间窗），
  然后互换公钥并互相验证，最后互相签名挑战，全部通过才算配对成功。
- **托管工作区**：每台设备可以托管多个 Git 工作区路径。本项目**不直接读写**这些目录里的文件，
  只代它们执行 `git` 命令。
- **pull**：向所有「已配对且可达」的设备询问，只有唯一一台托管了目标仓库时才自动同步；
  多台都有时由用户选择；一台都没有则报错。
- **push**：语义与 pull 相反，但 git 层面**始终是 pull** —— 本机开只读通道，请对方从他的工作区执行
  `git pull`。本项目从不执行 `git push`，也从不开放 `receive-pack`。
- **只读通道**：一次性令牌 + 绑定对方指纹 + 有存活时间，且只提供 `upload-pack`（fetch 一侧）。

## 快速开始

```bash
npm install                 # 安装 bonjour-service、@peculiar/x509、typescript、@types/node
node ./src/cli/main.js --help
node ./src/cli/main.js pull --help
npm run typecheck           # 用 tsc --noEmit 检查 JSDoc 类型（不是 lint）
npm test                    # node:test，跑 test/*.test.js
```

想直接用 `wguard` 命令，可执行 `npm link`（或在 shell 里给 `src/cli/main.js` 建一个别名）。

## 目录结构

```
workspaceGuarder/
├── package.json            包配置（type: module，bin: wguard）
├── jsconfig.json           JSDoc 类型检查配置（checkJs + strict）
├── README.md               本文件
├── doc/                    全部文档，入口 doc/README.md
├── test/                   node:test 测试（单元 + 回环集成）
├── .github/workflows/      CI（typecheck + npm test，Node 20/22/24）
└── src/
    ├── index.js            库入口：对外导出全部公共 API
    ├── types.js            集中 JSDoc 类型定义（无运行时代码）
    ├── core/               基础设施：错误、日志、配置、上下文装配
    ├── storage/            数据目录路径、JSON 原子读写
    ├── identity/           密钥、指纹、短哈希（时间因子）、身份服务
    ├── discovery/          mDNS 广播/浏览、设备注册表、发现服务
    ├── protocol/           消息类型常量、消息信封、JSON Lines 分帧
    ├── transport/          会话（握手/收发）、只读通道服务、TLS 证书与 mTLS
    ├── pairing/            配对状态机
    ├── repos/              托管仓库注册表、git 命令代执行
    ├── sync/               pull / push 服务、候选选择规则
    ├── service/            统一入口 kernel、本地 IPC、常驻服务主体、CLI 调用口
    ├── system/             系统服务注册：systemd / launchd / 计划任务
    └── cli/                命令行入口、路由、帮助、交互、各命令
```

## 文档

- [doc/README.md](doc/README.md) — 文档索引（从这里开始）
- [doc/overview.md](doc/overview.md) — 概念与术语
- [doc/architecture.md](doc/architecture.md) — 架构与模块划分
- [doc/identity.md](doc/identity.md) — 指纹与带时间因子的公钥短哈希
- [doc/service.md](doc/service.md) — 常驻服务：开关、监听策略、TLS、生命周期
- [doc/pairing.md](doc/pairing.md) — 配对流程
- [doc/pull.md](doc/pull.md) / [doc/push.md](doc/push.md) — 同步语义
- [doc/protocol.md](doc/protocol.md) — 消息协议
- [doc/security.md](doc/security.md) — 安全模型
- [doc/cli.md](doc/cli.md) — 命令行参考
- [doc/conventions.md](doc/conventions.md) — 代码规范

## 代码规范

- 4 空格缩进；左大括号独占一行（Allman，对象字面量除外）
- 一律双引号；全部 ES 模块
- 类型用 JSDoc（`// @ts-check` + `src/types.js`），不引入 ESLint 等 lint 工具
- 详细约定见 [doc/conventions.md](doc/conventions.md)
