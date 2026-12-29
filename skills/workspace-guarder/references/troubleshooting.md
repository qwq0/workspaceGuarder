# 排错

## 先确认三件事

1. `wguard --version` 有输出 → 已安装。
2. `wguard status --json` 的 `data.fingerprint` 非空 → 已 `init`。
3. `wguard status --json` 的 `data.service` 非 null → 常驻服务在跑；否则 `wguard serve` 或 `wguard service install`。

## 常驻服务

| 现象 | 处理 |
| --- | --- |
| `status` 显示「常驻服务：未运行」 | `wguard serve`（前台）或 `wguard service install`（登录后自启） |
| 「常驻服务：已禁用（serviceEnabled=false）」 | 把 `config.json` 的 `serviceEnabled` 改成 `true` |
| `WG_SERVICE_BUSY` | 串行服务正忙（一次只处理一个请求）：等上一次结束再重试 |
| `WG_SERVICE_UNAVAILABLE` | 没有常驻服务在跑（`--client-only` 断言时）：先起服务 |
| `--client-only` 一直失败 | 服务没起，或两次调用用了不同的数据目录（`--home` / `WG_HOME` 要一致） |
| `WG_SERVICE_RUNNING` | 已经有常驻服务在跑，不用再启动 |
| `WG_PLATFORM_UNSUPPORTED`（`wguard service`） | 机器没有 systemd / launchctl / schtasks：只能手动 `wguard serve` |

## 设备与配对

| 现象 | 处理 |
| --- | --- |
| `discover` 看不到对方 | 确认同一局域网、对方 `serve` 在跑，等 2~5 秒；实在不行用 `--peer host:port`（配 `--device`） |
| `WG_PEER_NOT_PAIRED` | 还没配对：`wguard pair`（双方都要操作） |
| `WG_FINGERPRINT_INVALID` | 指纹抄错了：从 `--json` 里取，格式 `WG-XXXXX-XXXXX-XXXXX-XXXXX` |
| `WG_SHORT_HASH_MISMATCH` / `WG_SHORT_HASH_EXPIRED` | 短哈希对不上或过期：让对方重新 `wguard identity hash`，60 秒内用 |
| `WG_PAIRING_DECLINED` / `WG_PAIRING_TIMEOUT` | 对方拒绝或没确认：重新来一遍 |
| `WG_PAIRING_ALREADY_PAIRED` | 已配对；要重配先 `wguard peers remove <指纹>` |

## 同步（pull / push）

| 现象 | 处理 |
| --- | --- |
| `WG_NO_PEER_HAS_REPO` | 对方没托管同名仓库（`wguard host list` 看）；或对方服务没跑；或 mDNS 不通（加 `--peer`） |
| `WG_AMBIGUOUS_PEER` | 多台都有：加 `--from <指纹>`（pull）/ `--to <指纹>`（push） |
| `WG_PEER_UNREACHABLE` | `wguard discover` 确认；仍不行 `--from <指纹> --peer host:port` |
| `WG_WORKSPACE_NOT_FOUND` | 本机没托管该 repoName：`wguard host add <路径> --name <repoName>` |
| `WG_CHANNEL_DENIED` / `WG_CHANNEL_EXPIRED` | 对方没开成通道 / 通道过期：重试 |
| `WG_GIT_FAILED` | git 自己拒绝（分叉、dirty、分支不存在…）：把 message 里的 git 输出交给用户 |
| 两边 `repoName` 不一样 | pull / push 按名字匹配：`wguard host add <路径> --name <同名>` 重新托管 |
| 分叉了怎么办 | 本项目只 `git pull --ff-only`、不 `--force`：按 git 的提示在各自仓库里手动合并 / 重置 |

## 其他

| 现象 | 处理 |
| --- | --- |
| `WG_IDENTITY_MISSING` | 还没 `wguard init` |
| `WG_CONFIG_INVALID` | `config.json` 字段不合法（端口、日志级别、`mdnsServiceType` 等） |
| `WG_WORKSPACE_EXISTS` / `WG_WORKSPACE_NOT_A_REPOSITORY` | 托管重名 / 目录不是 git 工作区 |
| 数据目录不是默认的 | 全局加 `--home <目录>`，或设置环境变量 `WG_HOME` |
