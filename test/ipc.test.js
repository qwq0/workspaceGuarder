// @ts-check
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createLogger } from "../src/core/logger.js";
import { ipcEndpointOf, isServiceRunning, sendRequest, startIpcServer } from "../src/service/ipc.js";
import { resolvePaths } from "../src/storage/paths.js";

const logger = createLogger({ level: "silent" });

test("IPC：起服务 → 跑一条请求 → 关闭后端口不再可用", async () =>
{
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "wg-ipc-"));
    const paths = resolvePaths(path.join(root, "home"));
    const endpoint = ipcEndpointOf(paths);

    assert.equal(await isServiceRunning(endpoint), false);

    const server = await startIpcServer(
        {
            endpoint,
            handler: async (request) => ({ exitCode: 0, data: { echo: request.command, args: request.args } }),
            logger
        }
    );

    assert.equal(await isServiceRunning(endpoint), true);

    const result = await sendRequest({ endpoint, request: { command: "hello", args: ["a", "b"] } });
    assert.deepEqual(result, { exitCode: 0, data: { echo: "hello", args: ["a", "b"] } });

    await server.close();
    assert.equal(await isServiceRunning(endpoint), false);
});

test("IPC：没有服务在跑时 sendRequest 抛 WG_SERVICE_UNAVAILABLE", async () =>
{
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "wg-ipc-"));
    const paths = resolvePaths(path.join(root, "home"));
    const endpoint = ipcEndpointOf(paths);

    await assert.rejects(
        () => sendRequest({ endpoint, request: { command: "x", args: [] } }),
        (error) => /** @type {any} */ (error).code === "WG_SERVICE_UNAVAILABLE"
    );
});
