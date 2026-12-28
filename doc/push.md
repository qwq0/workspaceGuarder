# push

## 先说清楚：push 不等于 `git push`

本项目里「push」是一个**请求**：

> 本机：我把仓库给你（开只读通道）
> 对端：好，我从你这里 `pull` 到我的工作区

所以在 git 层面**永远只发生 `git pull`**，`receive-pack` 从不开放，
对端的工作区也永远只会被它自己的 git 命令改动 —— 这一点和 pull 完全对称。

## 数据流向

```
pull:  对端开只读通道  ──►  本机执行 git pull
push:  本机开只读通道  ◄──  对端执行 git pull
```

一句话对照：

| | 谁开通道 | 谁执行 `git pull` |
| --- | --- | --- |
| pull | 数据提供方（对端） | 需要数据的一方（本机） |
| push | 数据提供方（本机） | 接收数据的一方（对端） |

## 详细步骤

```
1. 准备
   · 确认 repoName 是本机托管列表里的条目
   · 候选池：PeerRegistry.listReachable()（已配对 + 最近见过）

2. 询问（对候选池里每一台，依次进行）
   · 发 REPO_QUERY { repoName }
   · 对端答 REPO_QUERY_RESULT { repoName, hosted }
   · 答「有」的才算候选

3. 选择：sync/peerSelector.selectCandidate(candidates, { choose })
   · 0 个 → WG_NO_PEER_HAS_REPO
   · 1 个 → 直接用
   · 多个 → 用户选择（CLI 列表）；无 choose 回调 → WG_AMBIGUOUS_PEER

4. 开通道（本机）
   · channels.openReadOnlyChannel({ repoName, peerFingerprint })
   · 得到 ChannelGrant { token, url, mode: "read-only", expiresAt }

5. 请对端拉取
   · 发 SYNC_PULL_REQUEST { repoName, url, branch }
   · 对端：校验 url 中的 token 是否属于本会话、repoName 是否它对口托管、
          工作区是否干净、有无未完成合并，然后执行
          git -C <对端路径> pull --ff-only <url> <branch>
   · 回 SYNC_PULL_RESULT { ok, updated, message }

6. 收尾
   · 本机吊销通道（channels.revoke(token)）
   · 返回 PushReport
```

## 对端的自我保护

对端**不会**无条件听一个 `SYNC_PULL_REQUEST` 的话（详见 [security.md](security.md)）：

| 检查 | 不通过时 |
| --- | --- |
| 会话已通过握手，且对端已配对 | 拒绝，`WG_PEER_NOT_PAIRED` |
| `repoName` 在对端托管列表里 | `REPO_QUERY_RESULT.hosted = false` / 回 `CHANNEL_DENY` |
| url 里带的 token 属于本会话（或本次配对） | 拒绝，`WG_CHANNEL_DENIED` |
| 工作区没有未完成任务、没有 dirty 冲突 | 回 `sync.pullResult.ok = false`，message 说明原因 |
| 分支存在 | 同上 |

对端执行完 `git pull` 之后不会再做任何事 —— 不会改动通道另一端的数据，因为它只能读。

## 为什么不做双向同步

- 需求里 push / pull 是两个显式命令，方向由用户选定；
- 隐式双向同步会让「谁覆盖谁」变得不可预测，而 `--ff-only` 的失败语义正好能把分叉暴露给用户；
- 如需双向同步，连续跑一次 `push` 再跑一次 `pull` 即可，行为可预期。

## 错误码

与 [pull.md](pull.md) 相同的一组，区别在失败发生在哪一侧：

| 错误码 | 触发场景（push 版） |
| --- | --- |
| `WG_NO_PEER_HAS_REPO` | 没有设备托管同名仓库 |
| `WG_AMBIGUOUS_PEER` | 多台都有，没提供选择回调 |
| `WG_CHANNEL_DENIED` | 本机开的通道被对端拒绝 / 对端条件不满足 |
| `WG_CHANNEL_EXPIRED` | 通道在对端拉取前就过期 |
| `WG_GIT_FAILED` | 对端的 `git pull` 失败（`sync.pullResult.ok = false`，git 的输出原样带回） |
| `WG_SERVICE_BUSY` | 常驻服务正忙（同一时刻只处理一个请求） |
| `WG_WORKSPACE_NOT_FOUND` | 本机没托管该 repoName（连通道都开不出来） |

## 返回结构

`PushReport`（`src/sync/pushService.js`）：

| 字段 | 含义 |
| --- | --- |
| `repoName` | 仓库名 |
| `peerFingerprint` | 实际接收提交的对端 |
| `updated` | 对端是否真的拿到了新提交 |
| `notes` | 过程提示 |

## 边界

- push 不会删除对端的任何东西，也不会强制覆盖（`--ff-only`，不提供 `--force`）；
- 对端不托管同名仓库时，本机开不出有效请求（第 2 步就筛选掉了）；
- 不做任何事前检查（不比较两边历史）：对端的 `git pull --ff-only` 失败就把 git 的输出带回来显示；
- 对端的 `git pull` 是在对端的服务进程里跑的 —— 那时对端服务处于「忙」，
  它自己收到的其它请求会被回 `WG_SERVICE_BUSY`（见 [service.md](service.md) 的串行模型）。
