# 配置与数据目录

## 目录位置

默认 `~/.workspaceguarder`，解析优先级：

1. `--home <目录>`（命令行参数）
2. `WG_HOME` 环境变量
3. `~/.workspaceguarder`

路径解析在 `src/storage/paths.js` 的 `resolvePaths()`，返回 `AppPaths`。

## 目录结构

```
~/.workspaceguarder/
├── config.json         设备级配置（可手改）
├── identity.json       本机身份：指纹、公钥、deviceId、创建时间
├── private.key.pem     私钥（0600），永不出网
├── peers.json          已配对设备列表
├── workspaces.json     本机托管的工作区列表
└── run/                运行期临时文件（通道状态等，可随时删除）
```

权限建议：目录 `0700`，`private.key.pem` `0600`，其余 `0600`。

## config.json

```json
{
    "deviceAlias": "笔记本",
    "listenPort": 47811,
    "serviceEnabled": true,
    "listenIpv4": true,
    "listenIpv6": true,
    "allowExternal": false,
    "mdnsEnabled": true,
    "mdnsServiceType": "_wsguarder._tcp",
    "protocolVersion": "1",
    "channelTtlSeconds": 120,
    "logLevel": "info"
}
```

| 字段 | 类型 | 默认 | 校验 |
| --- | --- | --- | --- |
| `deviceAlias` | string | 主机名 | 空字符串会回落到主机名 |
| `listenPort` | number | 47811 | 1..65535 |
| `serviceEnabled` | boolean | true | 常驻服务总开关（见 [service.md](service.md)） |
| `listenIpv4` | boolean | true | 是否监听 IPv4 |
| `listenIpv6` | boolean | true | 是否监听 IPv6；与 `listenIpv4` 不能同时为 false |
| `allowExternal` | boolean | false | false 时只接受局域网来源；true 才放行其它地址 |
| `mdnsEnabled` | boolean | true | 会被强制转成布尔 |
| `mdnsServiceType` | string | `_wsguarder._tcp` | 必须匹配 `_名称._tcp` 或 `_名称._udp` |
| `protocolVersion` | string | `"1"` | 转字符串 |
| `channelTtlSeconds` | number | 120 | 1..3600 |
| `logLevel` | string | `info` | `debug`/`info`/`warn`/`error`/`silent` |

布尔字段按 `Boolean(value)` 归一，写错类型（例如 `"false"` 字符串）会被当成 `true`，
所以改配置时请直接写 JSON 的 `true` / `false`。

读入时由 `normalizeConfig()` 补默认值并校验，非法值抛 `WG_CONFIG_INVALID`。
写回时由 `saveConfig()` 归一化后原子落盘（临时文件 + rename）。

## identity.json

```json
{
    "fingerprint": "WG-7K2M4-QXA9R-3TFVE-8NZBD",
    "publicKey": "-----BEGIN PUBLIC KEY-----\n…\n-----END PUBLIC KEY-----\n",
    "deviceId": "3f9a1c27",
    "createdAt": "2025-01-02T03:04:05.000Z"
}
```

- `fingerprint` 必须与 `publicKey` 算出来的指纹一致，否则视为身份文件损坏；
- `deviceId` 是 8 位十六进制随机值，只用于 mDNS 实例名去重；
- `createdAt` 记生成时间，改时钟不受影响。

## peers.json

```json
{
    "peers": [
        {
            "fingerprint": "WG-1P9SD-8VH2C-4KM7Q-ZX3TB",
            "publicKey": "-----BEGIN PUBLIC KEY-----\n…",
            "alias": "台式机",
            "pairedAt": "2025-01-02T03:10:00.000Z",
            "lastSeenAt": "2025-01-03T08:00:00.000Z",
            "lastHost": "192.168.1.21",
            "lastPort": 47811
        }
    ]
}
```

`lastHost` / `lastPort` 只是加速发现用的缓存，改了不影响正确性；`fingerprint` 与 `publicKey`
是信任的根据，手改会被后续验证发现（公钥指纹对不上会拒绝）。

## workspaces.json

```json
{
    "workspaces": [
        {
            "repoName": "demo",
            "path": "/home/me/code/demo",
            "addedAt": "2025-01-02T03:20:00.000Z",
            "description": "主项目",
            "remoteUrl": "git@github.com:me/demo.git"
        }
    ]
}
```

`repoName` 唯一；`path` 必须是绝对路径（add 时解析）。

## 运行期数据（run/）

| 文件 | 内容 | 可否删除 |
| --- | --- | --- |
| `service.sock` | 常驻服务的 IPC socket（Linux/macOS，权限 0600） | 服务退出后删 |
| `service.port` | Windows 回落方案：IPC 端口号 | 服务退出后删 |
| `service.pid` | 常驻服务进程号，用来做单实例检查 | 服务退出后删 |
| `channels.json` | 通道签发表的镜像（仅调试用） | 可以 |
| `*.log` | 调试日志；launchd 方式会写 `serve.log` / `serve.err.log` | 可以 |

通道授权本身**只在内存中**存在，`run/` 里只是方便排查的副本。

## 迁移与备份

- 备份 `identity.json` + `private.key.pem` 即备份了设备身份（能恢复成同一台设备）。
- 换机：整体拷贝目录即可，但注意 `peers.json` 里对方的记录仍有效（对方眼里你还是同一台）。
- 重置：删掉整个目录即回到「未初始化的新设备」——**注意这会让原有配对全部失效**。
