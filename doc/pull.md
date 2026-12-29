# pull

目标：把「别人那里更新」的提交拿到本机工作区。

## 一句话流程

问一圈「谁托管了 `repoName`」 → 选出唯一一台 → 对方开只读通道 → 本机 `git pull`。

## 详细步骤

```
1. 准备
   · 读取本机托管列表，确认 repoName 是已托管的仓库
   · 取候选池：PeerRegistry.listReachable()  —— 已配对 + 最近见过

2. 询问（对候选池里每一台，依次进行）
   · 建会话：connectSession(host, port) → HELLO 握手（用已配对公钥验证签名）
   · 发 REPO_QUERY { repoName }
   · 收 REPO_QUERY_RESULT { repoName, hosted: true|false }
   · hosted = false 或连不上 → 跳过并写到 notes
   · 注意：没有回声的请求不重试，超时直接当「不可达」

3. 选择：sync/peerSelector.selectCandidate(candidates, { choose })
   · 0 个  → 抛 WG_NO_PEER_HAS_REPO
   · 1 个  → 直接用
   · 多个 → 调 choose(候选列表)：CLI 弹列表让用户选，选完返回该候选；
            没有 choose 回调 → 抛 WG_AMBIGUOUS_PEER（extra.candidates 带候选）

4. 申请通道
   · 向选中的设备发 CHANNEL_OPEN { repoName }
   · 成功 → CHANNEL_GRANT { token, url, mode: "read-only", expiresAt }
   · 失败 → CHANNEL_DENY { reason }（对方没托管、被策略拒绝、服务正忙等）

5. 拉取
   · repos/gitRunner.pullFromChannel(workspace, url, { branch })
   · 实际命令：git -C <path> pull --ff-only <url> <branch>
   · 成功/失败都带回 stdout/stderr

6. 收尾
   · 发 CHANNEL_CLOSE { token }；对方立即吊销通道
   · 返回 PullReport
```

## 通道的生命周期

| 事件 | 行为 |
| --- | --- |
| `CHANNEL_GRANT` | 通道开始计时，默认 `config.channelTtlSeconds`（120 秒） |
| 到 `expiresAt` | 通道自动失效，`requireGrant()` 抛 `WG_CHANNEL_EXPIRED`，端点回 403 |
| `CHANNEL_CLOSE` 或对端断开 | 立即吊销，URL 立刻不可用 |
| 进程退出 | 内存表清空，全部失效 |

通道 URL 形如 `http://<本机地址>:<端口>/ch/<token>/<repoName>.git` —— 地址取「对端连进来时
用的本地地址」（`socket.localAddress`），这样对方才够得着；端口是临时随机端口（`listen(0)`）。
服务端监听所有地址，但**来源过滤与主服务一致**（默认只收局域网、`allowExternal` 才放开），
再加一次性 token 保护；对端通过 SSH/隧道之类的转发不在本项目范围内。

## 只读是怎么做到的（实现要求）

- 只实现两个接口：
  - `GET /ch/<token>/<repo>.git/info/refs?service=git-upload-pack`
  - `POST /ch/<token>/<repo>.git/git-upload-pack`
- 任何 `git-receive-pack` / `service=git-receive-pack` / 未知路径 → 403；
- token 必须同时满足：存在、未过期、`peerFingerprint` 与当前会话一致、`repoName` 匹配；
- 每个 token 只能服务一条连接（用完即销）；
- 文件系统只以 `git upload-pack` 的方式访问仓库，不做任意路径读取。

## 错误码

| 错误码 | 触发场景 |
| --- | --- |
| `WG_NO_PEER_HAS_REPO` | 所有可达设备都答「没有」 |
| `WG_AMBIGUOUS_PEER` | 多台都有，但没有提供选择回调 |
| `WG_PEER_NOT_PAIRED` | 想连的设备不在 `peers.json` |
| `WG_PEER_UNREACHABLE` | 握手失败/超时 |
| `WG_CHANNEL_DENIED` | 对方拒绝开通道 |
| `WG_CHANNEL_EXPIRED` | 通道过期 |
| `WG_GIT_FAILED` | `git pull --ff-only` 失败（分叉、dirty、无此分支…；错误原样上报） |
| `WG_SERVICE_BUSY` | 常驻服务正忙（同一时刻只处理一个请求） |
| `WG_WORKSPACE_NOT_FOUND` | 本机没有托管该 repoName |

## 返回结构

`PullReport`（`src/sync/pullService.js`）：

| 字段 | 含义 |
| --- | --- |
| `repoName` | 仓库名 |
| `peerFingerprint` | 实际提供仓库的对端 |
| `updated` | 是否真的拿到了新提交 |
| `filesChanged` | 变更文件数（取不到时为 0） |
| `notes` | 过程提示（例如「跳过 3 台不可达设备」） |

## 串行与幂等

- 服务同一时刻只处理一个请求（见 [service.md](service.md) 的串行模型）：本命令执行期间，
  新到的请求（不论来自 CLI 还是别的设备）会被回 `WG_SERVICE_BUSY`；
- 一次 pull 内部对多台设备**逐个**询问，不并发；某一台失败只记一条 note，不影响其它设备；
- 不做任何事前检查（不比较两边历史）：`git pull --ff-only` 失败就把 git 的 stderr 交给调用方；
- pull 本身可重复执行：没有新提交时 `git pull` 输出 "Already up to date"，`updated = false`。

## 与其他部分的关系

- 通道安全边界见 [security.md](security.md)；
- 消息定义见 [protocol.md](protocol.md)；
- 候选规则来自需求「当且仅当只有一个可达设备有该仓库才允许自动 pull」，
  实现集中在 `src/sync/peerSelector.js` 的 `classifyCandidates()`。
