// @ts-check
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ErrorCode, NotImplementedError, WgError } from "../src/core/errors.js";
import { dispatch, toErrorResult } from "../src/service/kernel.js";
import { invoke } from "../src/service/serviceClient.js";

test("toErrorResult：NotImplementedError → 3；WgError → 1；其它 → 1 + UNEXPECTED", () =>
{
    const notImplemented = toErrorResult(new NotImplementedError("x.y"));
    assert.equal(notImplemented.exitCode, 3);
    assert.equal(notImplemented.error?.code, ErrorCode.NOT_IMPLEMENTED);

    const wgError = toErrorResult(new WgError(ErrorCode.USAGE, "用法不对"));
    assert.equal(wgError.exitCode, 1);
    assert.equal(wgError.error?.message, "用法不对");

    const other = toErrorResult(new Error("boom"));
    assert.equal(other.exitCode, 1);
    assert.equal(other.error?.code, ErrorCode.UNEXPECTED);
});

test("dispatch：未知命令 → exitCode 2 + WG_USAGE", async () =>
{
    const result = await dispatch(/** @type {any} */ (null), { command: "no-such-command", args: [] });

    assert.equal(result.exitCode, 2);
    assert.equal(result.error?.code, ErrorCode.USAGE);
});

test("invoke：--client-only 且没有常驻服务 → WG_SERVICE_UNAVAILABLE", async () =>
{
    const home = await fs.mkdtemp(path.join(os.tmpdir(), "wg-invoke-"));
    const result = await invoke({ command: "status", args: [] }, { homeDir: home, clientOnly: true });

    assert.equal(result.exitCode, 1);
    assert.equal(result.error?.code, ErrorCode.SERVICE_UNAVAILABLE);
});

test("invoke：没有常驻服务时由本进程自行处理（未知命令 → WG_USAGE）", async () =>
{
    const home = await fs.mkdtemp(path.join(os.tmpdir(), "wg-invoke-"));
    const result = await invoke({ command: "no-such-command", args: [] }, { homeDir: home, logLevel: "silent" });

    assert.equal(result.exitCode, 2);
    assert.equal(result.error?.code, ErrorCode.USAGE);
});
