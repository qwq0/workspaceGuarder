# 协议

设备之间的一切通信都跑在同一套消息协议上：TLS + JSON Lines，一条消息一行。

## 传输

| 项目 | 约定 |
| --- | --- |
| 载体 | TLS（`tls.TLSSocket`），端口 `config.listenPort`（默认 47811） |
| 分帧 | JSON Lines：一行一个 JSON 对象，`\n` 结尾，UTF-8 |
| 大小上限 | 单条消息 64 KiB（`MAX_MESSAGE_BYTES`） |
| 超时 | 建连 5 秒，单次请求 30 秒，配对整个流程 120 秒 |
| 加密 | TLS（自签证书，证书公钥 = 设备公钥），详见 [security.md](security.md) |
| 来源限制 | 默认只接受局域网地址；名单外的连接在 TLS 握手前断开（见 [service.md](service.md)） |

分帧实现：`src/protocol/framing.js`（`encodeMessage` / `decodeMessage` / `readMessages`）。

## 信封

```json
{
    "type": "channel.open",
    "id": "0e6c7a8e-3a58-4c0e-9a52-6b1f1f3f6a11",
    "from": "WG-7A2B4-C9D1E-3F5A6-B8C0D",
    "to": "WG-1B9CE-8F12A-4D3E7-0C5B2",
    "payload": { "repoName": "demo" },
    "sentAt": 1720000000000
}
```

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `type` | string | 是 | 消息类型，必须在 `MessageType` 枚举内 |
| `id` | string | 是 | uuid，用于把应答配回请求 |
| `from` | string | 是 | 发送方指纹 |
| `to` | string | 否 | 接收方指纹（单播时可省） |
| `payload` | object | 是 | 消息体 |
| `sentAt` | number | 是 | 毫秒时间戳 |

构造与校验：`src/protocol/messages.js` 的 `createMessage()` / `assertMessage()`。
`assertMessage()` 对非法结构一律抛 `WG_PROTOCOL_ERROR`，调用方应立刻断开连接。

## 消息类型

| 类型 | 方向 | payload | 说明 |
| --- | --- | --- | --- |
| `hello` | 双向 | `{ fingerprint, alias, protocolVersion, challenge, deviceId }` | 连接后第一条；带一段随机 challenge |
| `hello.ack` | 双向 | `{ fingerprint, alias, protocolVersion, challengeResponse, challenge }` | 确认收到，并签名对方的 challenge |
| `pair.begin` | A→B | `{ fingerprint, alias }` | 发起配对（不带公钥） |
| `pair.challenge` | 双向 | `{ nonce }` | 一次性随机数，供对方签名 |
| `pair.publicKey` | 双向 | `{ publicKey }` | PEM 公钥 |
| `pair.confirm` | 双向 | `{ signature }` | 对 `pair.challenge` 的 nonce 的签名 |
| `pair.reject` | 双向 | `{ reason }` | 拒绝/中止配对（reason 见 pairing.md） |
| `repo.query` | 双向 | `{ repoName }` | 「你托管了 repoName 吗」 |
| `repo.queryResult` | 双向 | `{ repoName, hosted }` | 应答 |
| `channel.open` | 双向 | `{ repoName }` | 请求一条只读通道 |
| `channel.grant` | 双向 | `{ token, url, mode, expiresAt }` | 通道已开，`mode` 恒为 `"read-only"` |
| `channel.deny` | 双向 | `{ reason }` | 拒绝开通道 |
| `channel.close` | 双向 | `{ token }` | 用完即销 |
| `sync.pullRequest` | 双向 | `{ repoName, url, branch }` | 「请从我的通道拉一下」（push 用） |
| `sync.pullResult` | 双向 | `{ ok, updated, message }` | 对端执行结果 |
| `error` | 双向 | `{ code, message }` | 这一条请求失败（连接可继续；握手/版本错才断开） |

> 说明：`channel.open` / `channel.grant` 与 `sync.pullRequest` 在两端都可以用来表示方向，
> 具体语义由谁先发决定 —— 谁需要数据，谁就发 `channel.open`。

## 握手（每条连接必做）

```
客户端                                              服务端
  │ ── hello { fingerprint, alias, ver, challenge } ──► │
  │                                                    │ 校验：指纹在 peers.json 里？
  │                                                    │ 验签对方 challenge 应答（下一包）
  │ ◄── hello.ack { fingerprint, alias, ver, ... } ─── │
  │ ── hello.ack（带 challengeResponse）─────────────►  │
  │                                                    │
  │  双方验签通过 → 会话可用                              │
```

- 版本不一致 → 回 `error { code: WG_UNSUPPORTED_VERSION }` 并断开；
- 指纹不在 `peers.json` 里 → 回 `error { code: WG_PEER_NOT_PAIRED }` 并断开；
- 验签失败 → 回 `error { code: WG_PAIRING_VERIFY_FAILED }` 并断开。

挑战应答的原文：`wg-hello:<challenge>:<发起挑战方指纹>:<回应方指纹>`（防止跨会话重放）。
实现见 `src/transport/session.js` 的 `handshakePayload()`。

## 一次 pull 的完整消息流

```
本机                                   对端（托管了 demo）
 │ ── hello ───────────────────────────► │
 │ ◄──────────────────────── hello.ack ─ │
 │ ── repo.query { repoName: "demo" } ──► │
 │ ◄── repo.queryResult { hosted: true } │
 │ ── channel.open { repoName: "demo" } ► │
 │ ◄── channel.grant { token, url, … } ── │
 │                                       │   （本机现在 git pull url）
 │ ── channel.close { token } ─────────► │
```

多个设备的询问是**逐个**进行的（全局不允许并发）：一条连接接一条连接地问；
选中的那台沿用原来的连接发 `channel.open`。询问期间服务处于「忙」，其它请求会被回 `WG_SERVICE_BUSY`。

## 一次 push 的完整消息流

```
本机（仓库提供方）                      对端（托管了 demo）
 │ ── hello ───────────────────────────► │
 │ ── repo.query { repoName: "demo" } ──► │
 │ ◄── repo.queryResult { hosted: true } │
 │   （本机 channels.openReadOnlyChannel）
 │ ── sync.pullRequest { repoName, url, branch } ─► │
 │                                                  │  git pull --ff-only url branch
 │ ◄── sync.pullResult { ok: true, updated: true }  │
 │ ── channel.close { token } ─────────────────────► │
```

## 错误消息

`error` 消息的 `payload`：

```json
{ "code": "WG_CHANNEL_DENIED", "message": "对端未托管该仓库" }
```

服务正忙时，任何请求都可以立刻得到 `error { code: "WG_SERVICE_BUSY" }`
（同一时刻只处理一个请求，不排队，见 [service.md](service.md)）。

收到 `error` 就把 `code` 映射成本机的 `WgError` 抛给调用方。普通请求失败**不强制断开**
（同一连接可以接着用）；只有握手阶段的版本 / 身份错误才关连接。

## 版本演进

- 协议版本在 `hello` 里交换，当前为 `"1"`（`PROTOCOL_VERSION`）；
- 新增可选字段（接收方忽略未知字段）→ 不升版本；
- 删除字段、改语义 → 升主版本，并在握手时拒绝旧版本；
- 所有类型常量集中在 `MessageType`，新增消息必须同步更新本文件的消息表。
