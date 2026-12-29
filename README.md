# workspaceGuarder

在局域网内快速同步不同设备上的 Git 项目：把本机工作区托管出来，配对后就能在设备之间互相拉取仓库提交；
不需要中心服务器，也不会改动工作区里的文件（只代执行 `git`）。

## 安全声明

设备各有独立身份，配对必须双方各自确认对方的身份才建立信任；所有连接都在加密通道上双向认证，
只接受已配对设备的请求。同步只走只读通道，对方永远改不到你的仓库，本项目也从不执行 `git push`。
默认只接受局域网内的连接，日志不记录私钥等敏感信息。

## 快速开始

```bash
npm install -g workspace-guarder
```

安装后得到 `wguard` 命令：

| 命令 | 做什么 |
| --- | --- |
| `wguard init` | 初始化数据目录，生成设备身份与默认配置 |
| `wguard identity` | 查看本机指纹与当前短哈希 |
| `wguard discover` | 看看局域网里有哪些设备 |
| `wguard pair` | 与另一台设备配对（双方都要确认） |
| `wguard peers` | 列出或删除已配对设备 |
| `wguard host` | 托管 / 取消托管本机 Git 工作区（add / list / remove） |
| `wguard serve` | 前台运行常驻服务，让别人能找到你、连上你 |
| `wguard service` | 注册 / 注销系统后台服务，让 `serve` 登录后自动启动（install / uninstall / status） |
| `wguard pull` | 从其它设备拉取同名仓库的提交 |
| `wguard push` | 让其它设备从你这里拉取提交 |
| `wguard status` | 查看本机身份、配对、托管与常驻服务的状态 |

## 与Agent工具一起使用

项目里带了一个易用的 skill：在支持 skill 的 agent 工具里说「安装这个 skill」，并把本仓库的链接贴给它即可。

## 项目文档

- [doc/cli.md](doc/cli.md) — 命令行参考
- [doc/data.md](doc/data.md) — 数据目录与配置
- [doc/api.md](doc/api.md) — 作为库使用的 API
