// @ts-check
import test from "node:test";
import assert from "node:assert/strict";
import { parseCommandArgs } from "../src/cli/args.js";
import { parseHostPort } from "../src/cli/endpoint.js";
import { parseGlobalOptions } from "../src/cli/router.js";

test("命令参数：位置参数、值参数（空格 / 等号）、布尔开关、--no-xxx", () =>
{
    const parsed = parseCommandArgs(
        ["demo", "--branch", "main", "--name=仓库", "--yes", "--no-ipv6", "--dry-run"],
        { flags: ["yes", "ipv6", "dry-run"], values: ["branch", "name"] }
    );

    assert.deepEqual(parsed.positionals, ["demo"]);
    assert.deepEqual(parsed.values, { branch: "main", name: "仓库" });
    assert.equal(parsed.flags.yes, true);
    assert.equal(parsed.flags.ipv6, false);
    assert.equal(parsed.flags["dry-run"], true);
});

test("命令参数：值参数缺值 → WG_USAGE", () =>
{
    assert.throws(
        () => parseCommandArgs(["--branch"], { values: ["branch"] }),
        (error) => /** @type {any} */ (error).code === "WG_USAGE"
    );
});

test("host:port 解析：IPv4 / 主机名 / 方括号 IPv6 / 裸 IPv6", () =>
{
    assert.deepEqual(parseHostPort("192.168.1.5:47811"), { host: "192.168.1.5", port: 47811 });
    assert.deepEqual(parseHostPort("nas.local:1234"), { host: "nas.local", port: 1234 });
    assert.deepEqual(parseHostPort("[::1]:47811"), { host: "::1", port: 47811 });
    assert.deepEqual(parseHostPort("::1:47811"), { host: "::1", port: 47811 });
});

test("host:port 解析：缺端口 / 端口非法 / 缺主机名 → WG_USAGE", () =>
{
    for (const text of ["192.168.1.5", ":47811", "host:0", "host:99999", "host:abc", "[::1]"])
    {
        assert.throws(
            () => parseHostPort(text),
            (error) => /** @type {any} */ (error).code === "WG_USAGE",
            `应该拒绝：${text}`
        );
    }
});

test("全局参数：摘出 --json / --client-only / --home，其余留给命令", () =>
{
    const options = parseGlobalOptions(
        ["pull", "demo", "--json", "--client-only", "--home", "/tmp/wg", "--from", "WG-AAAAA-AAAAA-AAAAA-AAAAA", "-v"]
    );

    assert.equal(options.json, true);
    assert.equal(options.clientOnly, true);
    assert.equal(options.verbose, true);
    assert.equal(options.home, "/tmp/wg");
    assert.deepEqual(options.rest, ["pull", "demo", "--from", "WG-AAAAA-AAAAA-AAAAA-AAAAA"]);
});
