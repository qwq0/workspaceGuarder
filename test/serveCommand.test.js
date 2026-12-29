// @ts-check
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createAppContext } from "../src/core/context.js";
import { ErrorCode } from "../src/core/errors.js";
import { dispatch } from "../src/service/kernel.js";

test("serviceEnabled=false：serve 与 service install 都被拒绝，status 显示已禁用", { timeout: 20_000 }, async () =>
{
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "wg-svc-"));
    const context = await createAppContext({ homeDir: path.join(root, "home"), logLevel: "silent" });
    context.config.serviceEnabled = false;

    const serve = await dispatch(context, { command: "serve", args: [] });
    assert.equal(serve.error?.code, ErrorCode.SERVICE_DISABLED);

    const install = await dispatch(context, { command: "service", args: ["install"] });
    assert.equal(install.error?.code, ErrorCode.SERVICE_DISABLED);

    const status = await dispatch(context, { command: "status", args: [] });
    assert.equal(status.exitCode, 0);
    assert.ok((status.lines ?? []).some((line) => line.includes("已禁用")));
});
