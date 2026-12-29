# workspaceGuarder 文档

只做一件事：把「同一份 Git 仓库如何在可信设备之间互相搬运」讲清楚。
文档按主题拆分，代码里的 JSDoc 与这里的描述是同一套东西的两面。

## 起步

| 文档 | 内容 |
| --- | --- |
| [overview.md](overview.md) | 项目目标、核心概念、术语表、关键规则速查 |
| [architecture.md](architecture.md) | 分层架构、模块清单、依赖方向、进程模型 |

## 身份与发现

| 文档 | 内容 |
| --- | --- |
| [identity.md](identity.md) | 密钥对、设备指纹、带时间窗的公钥短哈希 |
| [discovery.md](discovery.md) | mDNS 服务类型、TXT 记录、离线判定 |
| [pairing.md](pairing.md) | 配对的状态机、消息时序、失败处理 |

## 运行形态

| 文档 | 内容 |
| --- | --- |
| [service.md](service.md) | 常驻服务：开关、IPv4/IPv6 监听、只收局域网的访问控制、TLS、生命周期 |

## 工作区与同步

| 文档 | 内容 |
| --- | --- |
| [workspaces.md](workspaces.md) | 托管 Git 工作区的含义、校验规则、代执行的 git 命令 |
| [pull.md](pull.md) | pull 的完整流程、候选判定、错误码 |
| [push.md](push.md) | push 的真实语义（git 层面只发生 pull） |
| [protocol.md](protocol.md) | 传输方式、消息信封、全部消息类型、时序图 |

## 安全、接口与规范

| 文档 | 内容 |
| --- | --- |
| [security.md](security.md) | 威胁模型、只读通道的保证、已知限制 |
| [cli.md](cli.md) | `wguard` 命令参考与退出码 |
| [data.md](data.md) | 数据目录、配置文件字段、文件权限 |
| [api.md](api.md) | 作为库使用时的编程接口 |
| [conventions.md](conventions.md) | 代码风格、JSDoc 类型约定、命名约定 |
| [roadmap.md](roadmap.md) | 状态总览、待实现清单、决策记录、未决问题 |

## 一句话版本

> 设备有指纹；指纹靠 mDNS 广播；配对靠双方互选指纹 + 核对方短哈希；
> 仓库靠托管路径提供；同步只有 pull，通道永远只读；候选不是唯一就报错或让用户选。
