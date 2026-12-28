# 托管 Git 工作区

## 「托管」是什么意思

托管 = 本机对外声明「我这里有一个叫 `demo` 的 Git 工作区，路径是 `/home/me/code/demo`」。

仅此而已：

- 项目**不读取、不写入、不解析**工作区里的文件；
- 只在需要时**代它执行 `git` 命令**（`rev-parse`、`remote get-url`、`status`、`pull` 等）；
- 托管不会让对端能改你的文件 —— 对外永远只开**只读**通道（见 [security.md](security.md)）。

## 数据

`<数据目录>/workspaces.json`：

```json
{
    "workspaces": [
        {
            "repoName": "demo",
            "path": "/home/me/code/demo",
            "addedAt": "2025-01-02T03:04:05.000Z",
            "description": "主项目",
            "remoteUrl": "git@github.com:me/demo.git"
        }
    ]
}
```

字段定义见 `src/types.js` 的 `HostedWorkspace`。

## repoName 规则

- 默认取工作区目录名（`basename(path)`）；
- 可以用 `--name` 显式指定；
- 必须在本机唯一（重名抛 `WG_WORKSPACE_EXISTS`）；
- 建议只用 `[A-Za-z0-9._-]`，因为要出现在通道 URL 里（实现时做一次 URL 编码即可，但可读性更好）。

**跨设备的约定**：pull / push 是按 `repoName` 匹配的，所以两台设备上托管同一个项目时要用同一个名字。

## 加入托管时的校验（`WorkspaceRegistry.add`）

1. 路径存在且是目录；
2. 是一个 Git 工作区：`git -C <path> rev-parse --is-inside-work-tree` 返回 `true`；
3. 解析为绝对路径（保存绝对路径，避免相对路径随 cwd 漂移）；
4. `repoName` 不与已有条目冲突；
5. 顺手用 `git -C <path> remote get-url origin` 记下 `remoteUrl`（失败则留空，不影响托管）。

任何一步失败抛对应错误码：`WG_WORKSPACE_NOT_A_REPOSITORY`、`WG_WORKSPACE_EXISTS`、`WG_WORKSPACE_NOT_FOUND`。

## 移除托管（`remove`）

只从名单里删一条，**不动磁盘上的任何文件**；正在使用该仓库的通道会被吊销。

## 代执行的 git 命令

| 用途 | 命令 | 位置 |
| --- | --- | --- |
| 判断是不是工作区 | `git -C <path> rev-parse --is-inside-work-tree` | `isGitWorkTree()` |
| 读仓库摘要 | `git -C <path> rev-parse --abbrev-ref HEAD`、`rev-parse HEAD`、`remote get-url origin`、`status --porcelain` | `readRepoSummary()` |
| 拉取 | `git -C <path> pull --ff-only <通道 URL> <分支>` | `pullFromChannel()` |

统一的执行细节：

- `execFile("git", args, { cwd, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_ASKPASS: "" } })`；
- 环境变量禁止 git 弹交互提示（否则会卡住命令行）；
- 加超时（默认 120 秒），超时杀进程；
- 失败包装成 `WgError(WG_GIT_FAILED)`，`extra` 里带 `args`、`code`、`stderr`；
- git 输出交给日志（debug 级别），不直接打印给用户。

## 为什么只做 `git pull`，不做 `git push`

`git push` 需要接收方运行 `receive-pack`，也就是允许对方改动自己仓库的引用。
本项目的安全模型要求**通道只读**，所以：

- pull：本机从对端的只读通道 `git pull`；
- push：本机开只读通道，**请对方**在它的工作区 `git pull`。

两条路径最终都只用到 `upload-pack`，见 [push.md](push.md)。

## 不做同步前检查

同步前**不做**任何额外检查，也不比较两边历史是否分叉（同名仓库分叉不特殊处理）：

- 直接执行 `git -C <path> pull --ff-only <通道 URL> <分支>`；
- git 自己会拒绝的情况（工作区有未提交改动、未完成的 merge/rebase、目标分支不存在、
  历史分叉不能快进……）就让 git 报错；
- 失败信息原样转给调用方：`WgError(WG_GIT_FAILED)`，`extra` 里带 `args` / `code` / `stderr`，
  CLI 把 git 的 stderr 直接显示给用户。

`--ff-only` 是唯一策略：只做快进合并，不产生合并提交，也不提供 `--force`。

## 与对端仓库的关系

- 对端的仓库是**同名但独立**的一份克隆：有各自的 HEAD、索引和工作区文件；
- 本项目不假设两边历史一致，也不做预检；`--ff-only` 失败时把 git 的输出原样呈现；
- 两边都不需要配置彼此的 remote（通道 URL 每次都是一次性的，不写进 `.git/config`）。
