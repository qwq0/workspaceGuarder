// @ts-check
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createAppContext } from "../src/core/context.js";
import { ErrorCode } from "../src/core/errors.js";
import { ipcEndpointOf, sendRequest } from "../src/service/ipc.js";
import { ServiceHost } from "../src/service/serviceHost.js";

test("ServiceHost：IPC 能跑 status；忙时回 WG_SERVICE_BUSY；stop 之后端点消失", { timeout: 30_000 }, async () =>
{
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "wg-host-"));
    const context = await createAppContext({ homeDir: path.join(root, "home"), logLevel: "silent" });
    await context.identity.ensure();
    context.config.mdnsEnabled = false;
    context.config.listenPort = 0;

    const host = new ServiceHost({ context });
    await host.start();

    try
    {
        const endpoint = ipcEndpointOf(context.paths);

        const before = await sendRequest({ endpoint, request: { command: "status", args: [] } });
        assert.equal(before.exitCode, 0);
        assert.equal(/** @type {any} */ (before.data).fingerprint, context.identity.fingerprint());
        assert.equal(/** @type {any} */ (before.data).service.busy, false);

        // 让服务忙着（discover 至少要睡 1 秒），这期间来的请求要被回 WG_SERVICE_BUSY
        const slow = host.handleRequest({ command: "discover", args: ["--timeout", "1"] });
        await new Promise((resolve) => setTimeout(resolve, 100));

        const busy = await sendRequest({ endpoint, request: { command: "status", args: [] } });
        assert.equal(busy.error?.code, ErrorCode.SERVICE_BUSY);

        await slow;

        const after = await sendRequest({ endpoint, request: { command: "status", args: [] } });
        assert.equal(/** @type {any} */ (after.data).service.busy, false);
        assert.equal(/** @type {any} */ (after.data).service.lastRequest.command, "discover");
    }
    finally
    {
        await host.stop();
    }

    const endpoint = ipcEndpointOf(context.paths);
    const closed = await sendRequest({ endpoint, request: { command: "status", args: [] } }).catch((error) => error);
    assert.equal(closed.code, ErrorCode.SERVICE_UNAVAILABLE);
});
