# mDNS 发现

设备不需要预先知道彼此地址：启动后在局域网上广播自己，其它设备浏览即可看到。

## 服务定义

| 项目 | 值 |
| --- | --- |
| 服务类型 | `_wsguarder._tcp`（默认，可在配置里改） |
| 实例名 | `<设备别名>-<deviceId>`，`deviceId` 是 8 位随机十六进制 |
| 端口 | `config.listenPort`（默认 47811） |
| TXT 记录 | `fp`、`ver`、`alias` |

TXT 记录的键与含义：

| 键 | 必填 | 含义 |
| --- | --- | --- |
| `fp` | 是 | 设备指纹，格式 `WG-XXXXX-XXXXX-XXXXX-XXXXX`（见 [identity.md](identity.md)） |
| `ver` | 是 | 协议版本号，不一致则拒绝通信 |
| `alias` | 否 | 设备别名，用于显示 |

> TXT 记录里的指纹**不是信任来源**：任何人都能伪造广播。它只用来「知道有这台设备」，
> 真实身份要在找到设备后通过握手用公钥验证。未配对的设备出现在列表里，也只是候选而已。

## 为什么用 TXT 带指纹

- 实例名长度有限、可能被截断/转义（含非 ASCII 时要按 DNS 标签编码）；
- TXT 记录是标准做法，浏览方可以直接拿到，不需要先建立一次 TCP 连接；
- 指纹是纯十六进制，放进 TXT 不会遇到编码问题。

## 广播

`MdnsAdvertiser`（`src/discovery/mdns.js`）：

1. 创建 `Bonjour` 实例；
2. `publish({ name: instanceName, type: serviceType, port, txt })`；
3. 记录 `bonjour.on("error", …)`，网络异常只记日志不崩进程；
4. `stop()` 时先停服务再销毁 Bonjour 实例。

## 浏览

`MdnsBrowser`（同文件）：

1. `bonjour.find({ type: serviceType })`；
2. `browser.on("up", service)` → `toDeviceDescriptor(service)` → 得到 `DeviceDescriptor`；
3. `browser.on("down", service)` → 通知上层「这台设备不见了」；
4. 没有 `fp` 的服务（别的程序占用同名类型）直接忽略。

`DeviceDescriptor` 结构见 `src/types.js`，其中：

- `fingerprint` 来自 TXT 的 `fp`；
- `paired` 由 `PeerRegistry` 比对已配对列表得出；
- `seenAt` 是本次发现的毫秒时间戳。

## 可达性判定

「可达」不是一次性的发现事件，而是一段时间内的状态：

- 看到设备的 `up` 事件 → 记入 `PeerRegistry.seen` 并刷新 `seenAt`；
- 每次成功握手同样刷新 `lastSeenAt / lastHost / lastPort`；
- 超过 `REACHABLE_TTL_MS`（90 秒，约 3 个 mDNS TTL，定义在 `src/discovery/peerRegistry.js`）
  没有任何刷新 → 视为不可达；
- `PeerRegistry.listReachable()` 返回「已配对 且 可达」的设备。

## 多网卡与地址选择

- 默认 IPv4 与 IPv6 都监听（`config.listenIpv4` / `config.listenIpv6`），mDNS 上报的端口相同；
- bonjour-service 会在所有可用接口上广播；浏览侧拿到的 `service.addresses` 可能有多个地址；
- 优先选与当前默认路由同网段的 IPv4；没有就选全局 IPv6（`2000::/3`）；
  再没有就用 IPv6 link-local（`fe80::`，需要带 scope id，即接口名或接口序号）；
- 地址解析不出来时退到 `service.host`；
- `allowExternal: false`（默认）时只接受局域网来源的连接，
  即便 mDNS 报出了某个公网地址，对方也连不进来（过滤在服务端做，见 [service.md](service.md)）。

## 失败与降级

| 情况 | 行为 |
| --- | --- |
| 多播被路由器/AP 隔离 | 广播发不出去，`discover` 列表为空；后续可用 `--peer host:port` 手动指定（roadmap） |
| 端口被占用 | `start()` 抛 `WG_IO_ERROR`，命令行提示换 `--port` |
| 同名实例（两台设备都叫 `macbook`） | 实例名里带 `deviceId`，不会撞名 |

## 配置

`config.json` 里相关字段：

- `mdnsEnabled`：`false` 时**完全关闭**广播与浏览（`DiscoveryService.start()` 直接返回 false）；
- `mdnsServiceType`：默认 `_wsguarder._tcp`，格式必须是 `_名称._tcp` 或 `_名称._udp`；
- `listenPort`：广播里带的端口。
