// @ts-check
import test from "node:test";
import assert from "node:assert/strict";
import { isAllowedSource } from "../src/transport/access.js";

test("来源过滤：回环与私有网段放行", () =>
{
    for (const address of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.254", "192.168.1.9", "169.254.1.1", "::1", "fc00::1", "fd12::1", "fe80::1", "::ffff:192.168.1.5"])
    {
        assert.equal(isAllowedSource(address), true, `应该放行：${address}`);
    }
});

test("来源过滤：公网地址、垃圾输入被拒绝", () =>
{
    for (const address of ["8.8.8.8", "172.32.0.1", "2001:db8::1", "::ffff:8.8.8.8", "not-an-ip", "", undefined])
    {
        assert.equal(isAllowedSource(address), false, `应该拒绝：${String(address)}`);
    }
});

test("来源过滤：allowExternal 打开后全部放行", () =>
{
    assert.equal(isAllowedSource("8.8.8.8", true), true);
    assert.equal(isAllowedSource("2001:db8::1", true), true);
});
