// @ts-check
import test from "node:test";
import assert from "node:assert/strict";
import { ErrorCode } from "../src/core/errors.js";
import { detectBackend, planSystemServiceInstall } from "../src/system/index.js";
import { buildPlistContent, LABEL } from "../src/system/launchd.js";
import { buildUnitContent } from "../src/system/systemd.js";
import { TASK_NAME, buildTaskCommand } from "../src/system/winschtasks.js";

/** @type {import("../src/types.js").SystemServiceRequest} */
const request =
{
    nodePath: "/usr/bin/node",
    entryPath: "/opt/wg/src/cli/main.js",
    home: "/home/u/.workspaceguarder"
};

test("平台映射：linux → systemd，darwin → launchd，win32 → winschtasks", () =>
{
    assert.equal(detectBackend("linux"), "systemd");
    assert.equal(detectBackend("darwin"), "launchd");
    assert.equal(detectBackend("win32"), "winschtasks");
    assert.equal(detectBackend("freebsd"), "unsupported");
});

test("systemd unit：ExecStart 用绝对路径 + serve --home，且带自动重启", () =>
{
    const unit = buildUnitContent(request);

    assert.match(unit, /\[Unit\]/);
    assert.match(unit, /\[Service\]/);
    assert.match(unit, /\[Install\]/);
    assert.ok(unit.includes(`ExecStart=/usr/bin/node /opt/wg/src/cli/main.js serve --home /home/u/.workspaceguarder`));
    assert.match(unit, /Restart=on-failure/);
    assert.match(unit, /WantedBy=default\.target/);
});

test("systemd unit：含空格的路径会被双引号包起来", () =>
{
    const unit = buildUnitContent({ ...request, home: "/home/u/My Data" });

    assert.ok(unit.includes(`--home "/home/u/My Data"`));
});

test("launchd plist：Label、ProgramArguments、KeepAlive、日志路径", () =>
{
    const plist = buildPlistContent(request);

    assert.ok(plist.includes(`<string>${LABEL}</string>`));
    assert.ok(plist.includes("<string>/usr/bin/node</string>"));
    assert.ok(plist.includes("<string>--home</string>"));
    assert.ok(plist.includes("<key>KeepAlive</key>"));
    assert.ok(plist.includes("/home/u/.workspaceguarder/run/serve.log"));
});

test("Windows 计划任务：命令行带 --home，路径含空格会加引号", () =>
{
    assert.equal(buildTaskCommand(request), "/usr/bin/node /opt/wg/src/cli/main.js serve --home /home/u/.workspaceguarder");

    const spaced = buildTaskCommand({ ...request, home: "/home/u/My Data" });
    assert.ok(spaced.includes(`--home "/home/u/My Data"`));
    assert.equal(TASK_NAME, "workspaceGuarder");
});

test("install 计划：每个平台都给出 file / commands；不支持的平台抛 WG_PLATFORM_UNSUPPORTED", () =>
{
    assert.ok(planSystemServiceInstall(request, "linux").commands.length > 0);
    const darwinPlan = planSystemServiceInstall(request, "darwin");
    assert.ok(typeof darwinPlan.file === "string" && darwinPlan.file.endsWith(".plist"));
    assert.equal(planSystemServiceInstall(request, "win32").file, null);
    assert.ok(planSystemServiceInstall(request, "win32").commands[0].includes("schtasks"));

    assert.throws(
        () => planSystemServiceInstall(request, "freebsd"),
        (error) => /** @type {any} */ (error).code === ErrorCode.PLATFORM_UNSUPPORTED
    );
});
