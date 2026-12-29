# 作为库使用

CLI 只是薄薄一层，所有能力都在 `src/index.js` 的导出里。

```js
import
{
    createAppContext,
    computeFingerprint,
    currentShortHash,
    verifyShortHash,
    classifyCandidates,
    ErrorCode
}
from "workspace-guarder";   // 或直接 import "./src/index.js"
```

## 上下文

```js
import { createAppContext } from "./src/index.js";

const ctx = await createAppContext({ homeDir: "/tmp/wg-test", logLevel: "debug" });

ctx.paths;      // 数据目录里的各文件路径
ctx.config;     // 归一化后的配置
ctx.logger;     // 日志器（child 可以加前缀）
ctx.identity;   // IdentityService
ctx.registry;   // PeerRegistry
ctx.discovery;  // DiscoveryService
ctx.pairing;    // PairingService
ctx.repos;      // WorkspaceRegistry
ctx.channels;   // ChannelService
ctx.pull;       // PullService
ctx.push;       // PushService
```

服务之间已经互相注入好，不需要再手工连线。示例：

```js
await ctx.identity.ensure();          // 生成/加载身份
await ctx.repos.load();               // 读 workspaces.json
await ctx.discovery.start();          // 开始广播 + 浏览
const devices = await ctx.discovery.listDevices();
```

> 状态提示：除基础设施外，这些方法目前都抛 `NotImplementedError`（见 [roadmap.md](roadmap.md)）。

## 身份与短哈希

```js
import { computeFingerprint, currentShortHash, verifyShortHash, generateKeyPair } from "./src/index.js";

const pair = generateKeyPair();                 // { publicKeyDer, publicKeyPem, privateKeyPem }
const fingerprint = computeFingerprint(pair.publicKeyDer);   // WG-XXXXX-XXXXX-XXXXX-XXXXX

const shortHash = currentShortHash(pair.publicKeyDer);       // 8 位十六进制
const check = verifyShortHash(pair.publicKeyDer, shortHash);  // { ok: true, kind: "match", step }
```

`verifyShortHash(publicKey, candidate, nowMs?)` 的 `kind`：

| 值 | 含义 |
| --- | --- |
| `match` | 命中当前时间片 |
| `lookback` | 命中上一时间片，且距其开始 ≤ 105 秒 |
| `expired` | 数值能对上但已超窗 |
| `mismatch` | 数值不对 |

## 候选选择（纯函数）

```js
import { classifyCandidates, selectCandidate } from "./src/index.js";

classifyCandidates([candidateA, candidateB]);
// { status: "ambiguous", candidates: [...], selected: null }

const chosen = await selectCandidate(candidates,
    {
        choose: async (list) =>
        {
            // 自己实现选择，例如弹 UI
            return list[0];
        }
    });
```

不传 `choose` 时遇到多个候选会抛 `WG_AMBIGUOUS_PEER`；候选为空抛 `WG_NO_PEER_HAS_REPO`。

## 同步服务（设计好的调用方式）

```js
// pull：从别人那里拿
const report = await ctx.pull.pull(
    {
        repoName: "demo",
        choose: async (candidates) => candidates[0]      // 可选
    });
console.log(report.peerFingerprint, report.updated);

// push：让别人从你这里拿
const report2 = await ctx.push.push({ repoName: "demo" });
```

## 统一入口与 IPC（内部接口，也可直接用）

```js
import { invoke, dispatch, ipcEndpointOf } from "./src/index.js";

// CLI 用的调用口：有常驻服务走 IPC，没有就在本进程内 dispatch
const result = await invoke({ command: "pull", args: ["demo"] });
// result: { exitCode, lines?, data?, error? }

// 纯客户端断言：必须有常驻服务，否则直接返回 WG_SERVICE_UNAVAILABLE
const strict = await invoke({ command: "pull", args: ["demo"] }, { clientOnly: true });

// 自己建好 context 之后，直接走统一入口
const result2 = await dispatch(ctx, { command: "status", args: [] });

// IPC 端点：Linux/macOS 是 <数据目录>/run/service.sock，Windows 是 127.0.0.1 + run/service.port
const endpoint = ipcEndpointOf(ctx.paths);
```

`CommandResult` 的形状见 `src/types.js`：`exitCode` + 可选的 `lines` / `data` / `error`。
渲染由 CLI 负责（`cli/router.js` 的 `renderResult`）。

## 托管仓库

```js
await ctx.repos.load();
const workspace = await ctx.repos.add("/home/me/code/demo", { description: "主项目" });
const all = await ctx.repos.list();
await ctx.repos.remove("demo");
```

## 错误处理

```js
import { WgError, ErrorCode, isWgError } from "./src/index.js";

try
{
    await ctx.pull.pull({ repoName: "demo" });
}
catch (error)
{
    if (isWgError(error) && error.code === ErrorCode.NO_PEER_HAS_REPO)
    {
        console.error("没有设备托管这个仓库");
    }
    throw error;
}
```

- 每个 `WgError` 都有稳定的 `code`（字符串）与 `extra`（结构化细节）；
- `NotImplementedError` 是 `WgError` 的子类，`code = WG_NOT_IMPLEMENTED`，带 `feature` 字段；
- 不要根据 `message` 做分支，`message` 是给用户看的中文提示。

## 类型

类型在 `src/types.js` 里集中定义，JSDoc 引用方式：

```js
/** @typedef {import("./types.js").AppContext} AppContext */
/** @param {import("./types.js").SyncCandidate[]} candidates */
```

用 `npm run typecheck`（`tsc -p jsconfig.json`）检查整个项目；也可以用 `// @ts-check`
在自己的文件里开启。这不是 lint，只是类型检查。
