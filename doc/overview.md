# 概述与术语

## 一句话

workspaceGuarder 让局域网内的多台设备共用同一份 Git 仓库：
**身份靠指纹识别，信任靠配对建立，搬运靠只读通道完成。**

## 要解决的问题

同一份代码常常要在台式机、笔记本、另一台开发机上并行修改，但：

- 别人云托管未必愿意用，或者压根没有网；
- 直接 `git push` 到对方的工作区需要对方开放可写接口，权限过大；
- 手动 `git bundle` / U 盘拷贝太麻烦，也记不住哪些设备有哪些仓库。

workspaceGuarder 的做法是：

1. 每台设备有自己的身份（密钥对 + 指纹）；
2. 设备之间先配对，配对需要双方在物理上都做一次确认（选指纹 + 核短哈希）；
3. 每台设备把本机的 Git 工作区「托管」出来；
4. 需要时向所有已配对设备问一句「谁有这个仓库」，按既定规则选出唯一来源，用只读通道拉过来；
5. 「推」也走只读通道，只是方向反过来：由对方来拉本机。

## 核心概念

| 概念 | 说明 | 定义位置 |
| --- | --- | --- |
| 设备身份 | 一对 Ed25519 密钥 + 指纹，保存在 `identity.json` 与 `private.key.pem` | `src/identity/identityService.js` |
| 指纹 | 公钥 SHA-256 的前 20 位十六进制，格式 `WG-XXXXX-XXXXX-XXXXX-XXXXX` | `src/identity/fingerprint.js` |
| 公钥短哈希 | `SHA-256(公钥 ‖ 时间片)` 的前 8 位十六进制，用于配对时核对公钥 | `src/identity/shortHash.js` |
| 配对 | 双方互选指纹、互核短哈希、互换公钥、互签挑战，全部通过才写入 `peers.json` | `src/pairing/pairingService.js` |
| 托管工作区 | 本机对外声明「我这里有这个 Git 工作区」，只登记路径与仓库名 | `src/repos/workspaceRegistry.js` |
| 常驻服务 | `wguard serve`：一直在线的进程，别人靠它才能找到你、连上你；可独立开关 | `src/cli/commands/serve.js` |
| 只读通道 | 一次性、限时、只提供 `upload-pack` 的 Git HTTP 端点 | `src/transport/channelService.js` |
| pull | 本机从对方的只读通道 `git pull` | `src/sync/pullService.js` |
| push | 本机开只读通道，请对方从他的工作区 `git pull` | `src/sync/pushService.js` |

## 术语表

- **repoName（仓库名）**：托管时给工作区起的对外名字，默认取目录名。pull / push 全靠它匹配，两端必须一致。
- **可达设备**：已配对、且最近一次 mDNS 发现或成功握手仍在有效期内的设备。
- **候选**：被询问过「是否托管了目标仓库」并回答「是」的可达设备。
- **通道令牌（token）**：只读通道的一次性凭据，绑定对端指纹、仓库名与过期时间，只存在内存里。
- **时间片（step）**：短哈希使用的时间单位，60 秒一格，步号 `floor(unixMs / 60000)`。
- **时间窗（lookback）**：对上一步时间片短哈希的宽容期，从该时间片开始算不超过 105 秒。

## 关键规则速查

| 场景 | 规则 |
| --- | --- |
| 短哈希校验 | 允许当前时间片，或上一时间片且距其开始 ≤ 105 秒；其余一律失败 |
| pull / push 的候选数为 0 | 报错 `WG_NO_PEER_HAS_REPO` |
| 候选数为 1 | 直接用，不打扰用户 |
| 候选数 > 1 | 列出候选让用户选；不提供选择回调时报 `WG_AMBIGUOUS_PEER` |
| 通道方向 | 永远是「数据提供方」开通道，「需要数据的一方」用它 |
| 通道权限 | 只允许 `git-upload-pack`；任何 `git-receive-pack` 请求直接 403 |
| 传输 | 一律 TLS（自签证书，证书公钥 = 设备公钥） |
| 网络监听 | IPv4 / IPv6 默认都监听，各自可关；默认只收局域网来源，`allowExternal` 才放开 |
| 常驻服务 | 需要长期在线（响应 mDNS 与已配对设备的请求），可独立开关 |
| 运行方式 | 有常驻服务 → CLI 发 IPC；没有 → CLI 自行处理；两条路都进 `kernel.dispatch()` |
| 并发 | 全部不允许并发：同一时刻只处理一个请求，忙时回 `WG_SERVICE_BUSY` |
| 同步前检查 | 不做。直接 `git pull --ff-only`，失败就把 git 的错误交给调用方 |
| 本项目对工作区文件的操作 | 零。只用 `git` 命令，且只读场景下只用 `fetch/pull` |
| git 层面的动作 | 只有 `pull`（或等价的 `fetch`），永不执行 `git push` |

## 非目标（明确不做）

- 不做通用文件同步（不替代 Syncthing / rsync）；
- 不做 Git 托管服务（不替代 Gitea / GitHub）；
- 不做 NAT 穿透 / 中继服务器：默认只接受局域网连接；打开 `allowExternal` 可以让外部地址直接连进来，
  但能否被公网可达仍要自己解决（端口映射、VPN、隧道）；
- 不修改、不解析、不合并仓库里的任何文件内容（冲突交给 git 与用户）。

## 阅读顺序建议

1. [architecture.md](architecture.md) —— 先把模块摆明白；
2. [identity.md](identity.md) → [discovery.md](discovery.md) → [pairing.md](pairing.md) —— 信任是怎么建立的；
3. [workspaces.md](workspaces.md) → [pull.md](pull.md) → [push.md](push.md) —— 数据是怎么走的；
4. [security.md](security.md) 与 [roadmap.md](roadmap.md) —— 边界在哪里、还差什么。
