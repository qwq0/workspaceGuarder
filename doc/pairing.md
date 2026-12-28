# 配对

配对是建立信任的唯一途径：**双方各自动手确认一次**，谁也不能替对方按确认键。

## 前置条件

- 双方都能在 mDNS 里看到对方（见 [discovery.md](discovery.md)）；
- 双方都有本机身份（`wguard init` 生成）；
- 双方本机时钟大致同步（误差应小于 1 分钟，见 [identity.md](identity.md) 的注意事项）。

## 参与者与状态

| 参与者 | 做什么 |
| --- | --- |
| 发起方 A | 从候选列表里选 B 的指纹 → 输入 B 屏幕上显示的短哈希 → 等待并确认 |
| 应答方 B | 收到请求后在终端看到 A 的指纹 → 确认「就是这台」→ 选 A 的指纹 → 输入 A 的短哈希 |

「选对方的指纹」与「输入对方的短哈希」**两边都要做**，缺一不可。

## 时序

```
A（发起方）                                          B（应答方）
   │                                                   │
   │  ① 用户选 B 的指纹                                  │
   │  ── pair.begin { fingerprint: fp(A), alias } ──►   │  ② 终端提示：A 请求配对
   │                                                   │    用户确认「这台就是 A」
   │                                                   │
   │  ◄── pair.challenge { nonce: nB } ─────────────   │  ③ B 发随机挑战
   │  ── pair.challenge { nonce: nA } ─────────────►   │
   │                                                   │
   │  （双方各自输入对方屏幕上的短哈希）                     │
   │                                                   │
   │  ◄── pair.publicKey { publicKey: kB } ─────────   │  ④ B 发公钥
   │  ── pair.publicKey { publicKey: kA } ──────────►   │
   │                                                   │
   │  ⑤ 双方各自校验：                                   │
   │     · fp(k) == 先前选中的指纹                       │
   │     · shortHash(k, now) 或 shortHash(k, now-1) 命中用户输入的短哈希
   │                                                   │
   │  ── pair.confirm { sigA } ─────────────────────►   │  ⑥ 用私钥签对方给的 nonce
   │  ◄── pair.confirm { sigB } ─────────────────────   │
   │                                                   │
   │  ⑦ 双方验签通过 → 各自写入 peers.json → 配对完成        │
```

## 五个阶段（对应 `PairingState.phase`）

1. `awaiting-local-hash`
   A 已经选了 B 的指纹并发起 `pair.begin`；界面要求 A 输入 B 的短哈希。
   此时 A 手里还没有 B 的公钥，输入的短哈希先存进 `localShortHashInput`。
2. `awaiting-remote-hash`
   对端答应配对（`PAIR_BEGIN` 被接受）并给出自己的挑战；界面要求输入对端短哈希。
3. `awaiting-key`
   双方交换 `pair.publicKey`。收到公钥后立刻做**三重校验**：
   - 公钥的指纹 == 用户一开始选中的那个指纹；
   - 公钥短哈希命中用户输入的 8 位十六进制（当前时间片或允许的上一片）；
   - 公钥格式可被解析为 Ed25519 SPKI。
   任一不通过 → 立刻 `PAIR_REJECT` 并终止。
4. `awaiting-proof`
   双方用各自私钥对对方给的 `nonce` 签名，发 `pair.confirm`。
   收到后验签，证明对面确实持有对应私钥（不是只知道公钥的中转）。
5. `done`
   写入 `peers.json`：`{ fingerprint, publicKey, alias, pairedAt }`，清掉内存状态。

## 失败处理

| 失败点 | 处理 |
| --- | --- |
| 短哈希对不上 | `PAIR_REJECT { reason: "short-hash-mismatch" }`，双方清理状态，**不写入** peers |
| 短哈希过期（对得上但超出时间窗） | 同上，reason `"short-hash-expired"`，提示重新看一眼对方屏幕 |
| 指纹与公钥不一致 | `PAIR_REJECT { reason: "fingerprint-mismatch" }` |
| 验签失败 | `PAIR_REJECT { reason: "bad-signature" }` |
| 对端拒绝 | `WG_PAIRING_DECLINED` |
| 超时（默认 120 秒无进展） | `WG_PAIRING_TIMEOUT`，清理状态 |
| 已配对的设备再次发起 | `WG_PAIRING_ALREADY_PAIRED`，需要先 `wguard peers remove` |

**不留下半配对状态**：任何失败路径都会调用 `pairingService.abort()`，
内存状态清空、`peers.json` 不变、临时会话关闭。

## 落盘内容

配对成功后 `peers.json` 里多一条：

```json
{
    "fingerprint": "WG-7K2M4-QXA9R-3TFVE-8NZBD",
    "publicKey": "-----BEGIN PUBLIC KEY-----\n…\n-----END PUBLIC KEY-----\n",
    "alias": "笔记本",
    "pairedAt": "2025-01-02T03:04:05.000Z"
}
```

字段定义见 `src/types.js` 的 `PairedDevice`。

## 安全性质

- **抗中间人**：中间人若想冒充 B，必须让 A 输入的短哈希命中「B 的公钥」——
  但 A 输入的短哈希是 B 屏幕上念出来的，中间人拿不到；
  时间窗把一条短哈希的可用期压到最多 105 秒。
- **双向确认**：B 也要选 A 的指纹并输入 A 的短哈希，单向同意不算成功。
- **持有私钥**：第 6 步的签名证明对方真的持有私钥，不只是复制了一份公钥。
- **可撤销**：`wguard peers remove <指纹>` 之后本机不再接受该设备的任何请求，
  也不会再为它开通道。

## 交互要点（CLI）

- A 端：`wguard pair` 列出候选设备 → 选择 → 终端打印「我的短哈希：`A1B2C3D4`（60 秒内有效）」
  → 提示输入对方短哈希。
- B 端：先 `wguard identity hash`（或直接把 `wguard pair` 打开）看着屏幕上的值，
  再在确认弹窗里选 A 并输入 A 的短哈希。
- 双方都会看到「对方指纹」与「对方短哈希」，任何一位对不上就直接按 `n` 取消。
