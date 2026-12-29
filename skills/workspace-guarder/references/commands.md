# 命令速查（wguard）

全局参数：`--json`（机器可读）、`--home <目录>`（覆盖数据目录，默认 `~/.workspaceguarder`，也可用环境变量 `WG_HOME`）、
`--client-only`（断言：必须由常驻服务执行，否则 exit 1 + `WG_SERVICE_UNAVAILABLE`）、`-v/--verbose`。

## 命令一览

| 命令 | 用途 | 常用选项 |
| --- | --- | --- |
| `wguard --version` / `--help` | 版本 / 帮助 | |
| `wguard init` | 初始化数据目录与身份 | `--alias <名字>`、`--port <端口>` |
| `wguard identity [show\|hash]` | 看指纹 / 公钥 / 当前短哈希 | |
| `wguard status` | 本机概况（身份、配对、托管、常驻服务） | |
| `wguard discover` | 看局域网里的设备 | `--timeout <秒>`（默认 5） |
| `wguard pair` | 配对（双方都要确认） | `--device <指纹>`、`--hash <短哈希>`、`--yes`、`--peer <host:port>` |
| `wguard peers [list\|remove <指纹>]` | 已配对设备 | |
| `wguard host add <路径>` / `list` / `remove <仓库名>` | 托管工作区 | `--name <仓库名>`、`--description <说明>` |
| `wguard serve` | 前台运行常驻服务 | `--ipv4/--no-ipv4`、`--ipv6/--no-ipv6`、`--allow-external` |
| `wguard service <install\|uninstall\|status>` | 注册/注销系统后台服务（登录自启） | `--dry-run` |
| `wguard pull <仓库名>` | 从别的设备拉取提交 | `--from <指纹>`、`--peer <host:port>`、`--branch <分支>` |
| `wguard push <仓库名>` | 让对方从你这里拉 | `--to <指纹>`、`--peer <host:port>`、`--branch <分支>` |

同机多实例（测试 / CI）用不同的 `--home` 和 `--port` 即可，互不影响。

## `--json` 输出

- 成功：stdout 输出 `{"ok": true, "data": …}`；命令没有 data 时只有 `{"ok": true}`。
- 失败：stderr 输出 `{"ok": false, "error": {"code": "WG_…", "message": "…"}}`，退出码与非 JSON 模式一致。
- `--json` 下不能交互：命令需要提问（`needs`）时直接报 `WG_USAGE`，请用参数把答案给全
  （`--from` / `--to` / `--hash` / `--yes` / `--peer`）。

常用字段：

| 命令 | `data` |
| --- | --- |
| `identity --json` | `{ fingerprint, alias, deviceId, createdAt, shortHash }` |
| `status --json` | `{ home, fingerprint, alias, pairedCount, workspaceCount, service }`；`service` 为 `null` 表示没有常驻服务在跑，否则是 `{ busy, currentRepo, lastRequest }` |
| `discover --json` | `[{ fingerprint, instanceName, alias, host, port, protocolVersion, seenAt, paired }]` |
| `peers --json` | `[{ fingerprint, publicKey, alias, pairedAt, lastSeenAt?, lastHost?, lastPort? }]` |
| `host list --json` | `[{ repoName, path, addedAt, description?, remoteUrl? }]` |
| `pull --json` | `{ repoName, peerFingerprint, updated, filesChanged, notes }` |
| `push --json` | `{ repoName, peerFingerprint, updated, notes }` |
| `service status --json` | `{ backend, file, installed, active, enabled, note }` |

## 退出码

| 退出码 | 含义 |
| --- | --- |
| `0` | 成功 |
| `1` | 业务失败（stderr 里有 `WG_…` 错误码） |
| `2` | 用法错误（未知命令、参数不对） |
| `3` | 功能未实现（目前不会出现） |
