// @ts-check
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DEFAULT_CONFIG, loadConfig, normalizeConfig, saveConfig } from "../src/core/config.js";
import { resolvePaths } from "../src/storage/paths.js";

test("配置：默认值可用，空别名回落到主机名", () =>
{
    const config = normalizeConfig();

    assert.equal(config.listenPort, DEFAULT_CONFIG.listenPort);
    assert.equal(config.listenIpv4, true);
    assert.equal(config.listenIpv6, true);
    assert.equal(config.allowExternal, false);
    assert.equal(config.serviceEnabled, true);
    assert.equal(config.mdnsServiceType, "_wsguarder._tcp");
    assert.ok(config.deviceAlias.length > 0);
});

test("配置：listenIpv4 / listenIpv6 不能同时关闭", () =>
{
    assert.throws(
        () => normalizeConfig({ listenIpv4: false, listenIpv6: false }),
        (error) => /** @type {any} */ (error).code === "WG_CONFIG_INVALID"
    );
});

test("配置：端口 / 日志级别 / 服务类型 非法值被拒绝", () =>
{
    assert.throws(() => normalizeConfig({ listenPort: 0 }));
    assert.throws(() => normalizeConfig({ listenPort: 70000 }));
    assert.throws(() => normalizeConfig({ logLevel: /** @type {any} */ ("loud") }));
    assert.throws(() => normalizeConfig({ mdnsServiceType: "wsguarder" }));
    assert.throws(() => normalizeConfig({ channelTtlSeconds: 0 }));
});

test("配置：saveConfig → loadConfig 往返一致（临时目录）", async () =>
{
    const home = await fs.mkdtemp(path.join(os.tmpdir(), "wg-config-"));
    const paths = resolvePaths(home);

    const saved = await saveConfig(paths, { deviceAlias: "测试机", listenPort: 47999 });
    assert.equal(saved.deviceAlias, "测试机");
    assert.equal(saved.listenPort, 47999);

    const loaded = await loadConfig(paths);
    assert.equal(loaded.deviceAlias, "测试机");
    assert.equal(loaded.listenPort, 47999);
    assert.equal(loaded.mdnsEnabled, true);
});
