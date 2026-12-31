---
name: workspace-guarder
description: 用 workspaceGuarder（wguard）在局域网的设备之间同步 Git 仓库，代替 git push / git pull 到中心服务器。当用户要求在本机或局域网设备间同步仓库、检查 wguard 是否在运行，或安装 / 配置 workspaceGuarder 时使用。
---

# workspaceGuarder（wguard）

在局域网内多台设备之间同步 Git 仓库。**同步一律用本项目的 `pull` / `push`，不要用 `git push`。**
本项目的 push 在 git 层面也是 pull（本机开只读通道，请对方执行 `git pull`），从不执行 `git push`。

## 适用场景

- 用户要把一台设备的提交同步到另一台设备（没有或不想用中心服务器）。
- 用户提到 wguard / workspaceGuarder，或让检查它是否在运行。
- 需要把本机提交送到别的设备，或从别的设备取提交。

不适用：跨公网同步、通用文件同步、修改对端仓库文件（本项目只有只读通道）。

## 0. 安装与就绪检查

```bash
command -v wguard || npm install -g workspace-guarder   # 没装就全局安装
wguard --version
wguard status                                            # 一眼看：身份 / 配对 / 托管 / 常驻服务
```

- 显示「尚未初始化」→ `wguard init --alias <名字>`（每台设备一次）。
- 「常驻服务：未运行」→ 起一个：`wguard serve`（前台）或 `wguard service install`（登录后自启）。
- 脚本里要断言「必须有常驻服务在跑」：`wguard --client-only status`（没有则 exit 1 + `WG_SERVICE_UNAVAILABLE`）。
- 要机器可读输出就加 `--json`：成功 stdout `{"ok":true,"data":…}`，失败 stderr `{"ok":false,"error":{"code","message"}}`。

## 1. 配对（每对设备一次，必须用户参与）

```bash
wguard discover --json --timeout 3                    # 看局域网里的设备与指纹
wguard pair --device <对方指纹> --hash <对方短哈希>   # 发起方
wguard pair --yes --hash <对方短哈希>                 # 收到请求的一方
```

- 短哈希来自 `wguard identity --json` 的 `data.shortHash`，60 秒内有效。
- **不要替用户按确认**；`--yes` 只在用户明确同意配对或明确要求自动化时用。
- 看不到对方时两端都可加 `--peer <host:port>`（和 `--device` 一起）。

## 2. 托管工作区

```bash
wguard host add /path/to/repo [--name <repoName>]   # repoName 默认是目录名
wguard host list
```

- pull / push 按 `repoName` 匹配：**两端 `host add` 的名字必须一样**。
- 项目不读写工作区文件，只代执行 git 命令。

## 3. 同步：pull / push 代替 git push / git pull

| 要做的事 | 命令 | 说明 |
| --- | --- | --- |
| 从别的设备拿提交 | `wguard pull <repoName>` | 本机执行 `git pull --ff-only <对方的只读通道>` |
| 把本机提交给对方 | `wguard push <repoName>` | 请对方执行 `git pull`；从不 `git push` |
| 指定对端 | `--from <指纹>`（pull）/ `--to <指纹>`（push） | 多台都有同名仓库时必须给，否则要交互选择 |
| 指定分支 | `--branch <分支>` | 默认取当前分支 |

- 流程：向所有已配对且可达的设备问「谁托管了 repoName」→ 唯一自动、多台要选、一台都没有则报 `WG_NO_PEER_HAS_REPO`。
- `<repoName>` 可省略：当前目录下直接有 `.git` 时用它（已托管直接用；没托管会问 `t` 托管 / `o` 仅本次 / `c` 取消）。**agent 非交互运行时要显式给 `<repoName>`，或先 `wguard host add .`。**
- `--json` 时看 `data.updated` 判断是否真的同步到了新提交。
- **不要**用 `git push` 把提交送到另一台设备（只读通道，receive-pack 一律 403）；也不要改对端文件。

## 4. 常见失败

| 错误码 | 处理 |
| --- | --- |
| `WG_NO_PEER_HAS_REPO` | 对方没 `host add` 同名仓库 / 对方 `serve` 没跑 / mDNS 没看到（试 `--peer`） |
| `WG_AMBIGUOUS_PEER` | 多台都有：加 `--from` 或 `--to` 指定 |
| `WG_PEER_NOT_PAIRED` | 还没配对：先 `wguard pair` |
| `WG_PEER_UNREACHABLE` | `wguard discover` 确认；仍不行 `--from <指纹> --peer host:port` |
| `WG_SERVICE_BUSY` | 常驻服务正忙（串行、一次一个请求），稍后重试 |
| `WG_SERVICE_UNAVAILABLE` | 没有常驻服务（或 `--client-only` 断言失败）→ `wguard serve` |
| `WG_WORKSPACE_NOT_FOUND` | 本机没托管：`wguard host add` |
| `WG_GIT_FAILED` | git 自己拒绝了（分叉 / dirty 等）：把 message 里的 git 输出给用户 |

细节：

- 命令与选项、`--json` 字段 → [references/commands.md](references/commands.md)
- 错误码全表与排错步骤 → [references/troubleshooting.md](references/troubleshooting.md)

## 不要做

- 不用 `git push` 把提交送到另一台设备。
- 不替用户确认配对；不改对方的 `peers.json` / 工作区文件。
- 不手改数据目录里的 `identity.json`、`private.key.pem`。
