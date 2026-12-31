# 命令行参考

可执行名：`wguard`（`package.json` 的 `bin` 同时注册了 `workspace-guarder` 别名）。
没装到 PATH 时等价写法是 `node ./src/cli/main.js …`。

## 全局参数

| 参数 | 说明 |
| --- | --- |
| `-h, --help` | 显示帮助；放在命令后面看该命令的帮助 |
| `-V, --version` | 显示版本号 |
| `-v, --verbose` | 日志级别调到 debug |
| `--json` | 结果以 JSON 输出（错误也是 JSON，写到 stderr） |
| `--client-only` | 纯客户端断言：必须有常驻服务在跑，否则直接报 `WG_SERVICE_UNAVAILABLE`（不自行处理） |
| `--home <目录>` | 覆盖数据目录（默认 `~/.workspaceguarder`，也可用环境变量 `WG_HOME`） |

全局参数写在命令前后都可以。

## 命令在哪跑：常驻服务还是本进程

CLI 本身不做业务，它把命令包成 `ServiceRequest` 交给 `service/serviceClient.invoke()`：

| 情况 | 行为 |
| --- | --- |
| `wguard serve` 在跑 | 通过本地 IPC（`run/service.sock`，权限 0600）把请求发给常驻服务执行 |
| 没人在听 | CLI 自己建上下文，进同一个 `kernel.dispatch()` 执行（自行处理，做完即退） |
| 带 `--client-only` | 只允许第一种情况：连不上常驻服务立刻报 `WG_SERVICE_UNAVAILABLE`，不降级 |
| 服务正忙 | 请求被回 `WG_SERVICE_BUSY`（同一时刻只处理一个请求，不排队） |

两条路返回的结构相同（`exitCode` + `lines` / `data` / `error`），所以输出格式不会因为「有没有常驻服务」而变。

需要用户在终端补信息的地方（比如多个候选里选一台）走**两阶段**：
第一次返回错误码 `WG_AMBIGUOUS_PEER` 且带候选列表，CLI 提问后把选择放进参数再发一次。
常驻服务里不碰终端。

## 命令一览

| 命令 | 作用 |
| --- | --- |
| `init` | 初始化数据目录、生成密钥与身份 |
| `identity` | 显示本机指纹、公钥、当前短哈希 |
| `discover` | 浏览局域网里的设备 |
| `pair` | 与另一台设备配对 |
| `peers` | 列出 / 删除已配对设备 |
| `host` | 托管本机 Git 工作区（add / list / remove） |
| `serve` | 运行常驻服务（别人能连上你、你也一直在线） |
| `service` | 注册/注销系统后台服务（登录后自动 serve） |
| `pull` | 从其它设备拉取 |
| `push` | 推给其它设备 |
| `status` | 一屏看本机状态 |

## init

```
wguard init [--alias <别名>] [--port <端口>]
```

1. 建数据目录与默认 `config.json`；
2. 生成 Ed25519 密钥对，写 `identity.json` 与 `private.key.pem`（0600）；
3. 打印本机指纹，供配对时对方核对。

已存在身份时不覆盖（抛 `WG_IDENTITY_EXISTS`），除非显式要求重建（后续加 `--force`）。

## identity

```
wguard identity [show|hash]
```

- `show`（默认）：指纹、别名、deviceId、公钥、当前短哈希、有效期；
- `hash`：只显示当前 8 位短哈希，配对时念给对方。

## discover

```
wguard discover [--timeout <秒>]
```

输出一张表：别名 / 指纹 / 地址:端口 / 状态（`paired` 或 `new`）。
`--timeout` 默认 5 秒。

## pair

```
wguard pair [--device <指纹>] [--hash <短哈希>] [--peer <host:port>]
```

交互流程（两边都要跑）：

1. 列出候选设备（未配对的），用序号选一台；
2. 本机打印自己的当前短哈希（形如 `A1B2C3D4`，60 秒内有效）；
3. 输入对方屏幕上显示的短哈希；
4. 等待对端确认；双方都确认后完成配对，打印对端指纹与别名。

`--device` 跳过候选列表，`--hash` 跳过短哈希输入，`--yes` 收到请求时直接确认（脚本化用途）；
`--peer host:port` 手动指定对方地址（mDNS 看不到或跨网段时用，要配合 `--device`）。

## peers

```
wguard peers [list|remove <指纹>]
```

## host

```
wguard host add <路径> [--name <仓库名>] [--description <说明>]
wguard host list
wguard host remove <仓库名>
```

`add` 会校验该目录确实是 Git 工作区；`remove` 只改名单，不动磁盘文件。

## serve

```
wguard serve [--ipv4|--no-ipv4] [--ipv6|--no-ipv6] [--allow-external]
```

常驻服务：mDNS 广播与应答、TLS 监听、处理已配对设备的请求（`repo.query` /
`channel.open` / `sync.pullRequest`）。默认监听 IPv4 + IPv6 且只收局域网来源，
`--ipv4`/`--ipv6`/`--allow-external` 只是本次运行的临时覆盖，不改 `config.json`。
前台运行；想让它在登录后自动启动，用 `wguard service install`。详见 [service.md](service.md)。

## service

```
wguard service <install | uninstall | status> [--dry-run]
```

把 `wguard serve` 注册成**用户级**系统服务（不需要 root / 管理员，登录后启动）：

| 平台 | 做法 | 写什么 |
| --- | --- | --- |
| Linux | systemd 用户服务 | `~/.config/systemd/user/wguard.service` |
| macOS | launchd LaunchAgent | `~/Library/LaunchAgents/local.workspaceguarder.serve.plist` |
| Windows | 任务计划程序（`/SC ONLOGON`） | 不写文件，直接 `schtasks /Create` |

- `install` 写入并启用、立即启动；`uninstall` 停止并删除；`status` 看安装/运行状态；
- `--dry-run` 只打印将写入的文件内容和将执行的命令，什么都不改；
- 注册前要求已经 `wguard init`（没有身份会报 `WG_IDENTITY_MISSING`）。

## pull

```
wguard pull [仓库名] [--from <指纹>] [--branch <分支>]
```

行为：询问所有已配对且可达的设备 → 0 报错、1 直接用、多个弹列表让你选 → 对端开只读通道 → 本机 `git pull`。
`--peer host:port` 手动指定对端地址（mDNS 不可用时；要配合 `--from`）。

省略仓库名时用当前目录的 Git 仓库（只认当前目录下直接有 `.git`，不向上找父目录）：

- 当前目录已托管 → 用那条记录里的仓库名（`wguard host add` 的 `--name` 可能和目录名不同）；
- 当前目录没托管 → 问你要不要托管：`t` 托管 / `o` 仅本次执行（执行完立刻取消托管） / `c` 取消；
- 同名仓库已托管在别的路径 → 直接报 `WG_WORKSPACE_EXISTS`；
- 当前目录不是 Git 仓库 → 报 `WG_USAGE`（没给出仓库名，当前目录也不是 Git 仓库）。

显式给了仓库名时以显式名为准；如果当前目录本身也是另一个 Git 仓库，会多打一行提示。

## push

```
wguard push [仓库名] [--to <指纹>] [--branch <分支>]
```

行为：同上筛选对端 → 本机开只读通道 → 请对方执行 `git pull`。
`--peer host:port` 手动指定对端地址（要配合 `--to`）。详见 [push.md](push.md)。
仓库名省略规则与 `pull` 相同。

## status

```
wguard status
```

打印：数据目录、本机指纹、别名、已配对设备数、托管仓库数、mDNS 状态。

常驻服务的实时状态只显示三样：**是否忙**、**正在请求哪个项目**、**最近一次请求**
（`{ busy, currentRepo, lastRequest }`，见 [service.md](service.md)）。

## JSON 模式（`--json`）

- 成功：stdout 输出 `{"ok": true, "data": …}`；命令没有 data 时只有 `{"ok": true}`；
- 失败：stderr 输出 `{"ok": false, "error": {"code": "WG_…", "message": "…"}}`，退出码与非 JSON 模式一致；
- `--json` 下不能交互：命令需要提问（`needs`）时直接报 `WG_USAGE`，请改用参数把答案给全
  （例如 `--from`、`--hash`、`--yes`、`--peer`）。

## 退出码

| 退出码 | 含义 |
| --- | --- |
| `0` | 成功 |
| `1` | 业务失败（`WgError`，stderr 会给出错误码） |
| `2` | 用法错误（未知命令、参数不对） |
| `3` | 功能尚未实现（`NotImplementedError`；当前没有命令会走到这里，留给将来） |

约定：错误信息一律写 stderr，正常结果写 stdout；`--json` 时错误 JSON 形如
`{"ok":false,"error":{"code":"WG_…","message":"…"}}`。

## 典型会话

```
# 设备 A
$ wguard init
已生成本机身份：WG-7A2B4-C9D1E-3F5A6-B8C0D

# 设备 A
$ wguard host add ~/code/demo
已托管 demo → /home/me/code/demo

# 设备 B
$ wguard discover
别名        指纹                            地址              状态
笔记本      WG-7A2B4-C9D1E-3F5A6-B8C0D      192.168.1.20:47811 new

$ wguard pair
? 选择设备：1) 笔记本 WG-7A2B4-…
我的短哈希：A1B2C3D4（60 秒内有效）
? 输入对方屏幕上的短哈希：9F8E7D6C
… 配对完成

# 设备 B
$ wguard pull demo
来自 笔记本(WG-7A2B4-…)：已更新 12 个文件
```

> 上面的输出取自真实实现；个别文案可能随版本微调。
