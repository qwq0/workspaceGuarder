// @ts-check
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createLogger } from "../src/core/logger.js";
import { WorkspaceRegistry } from "../src/repos/workspaceRegistry.js";
import { resolvePaths } from "../src/storage/paths.js";

const logger = createLogger({ level: "silent" });

/**
 * @returns {boolean} 系统里是否有 git
 */
function hasGit()
{
    try
    {
        execFileSync("git", ["--version"], { stdio: "ignore" });
        return true;
    }
    catch
    {
        return false;
    }
}

test("托管列表：add / list / findByName / has / names / remove，并落盘", { timeout: 20_000 }, async (t) =>
{
    if (!hasGit())
    {
        t.skip("系统里没有 git");
        return;
    }

    const root = await fs.mkdtemp(path.join(os.tmpdir(), "wg-repos-"));
    const repo = path.join(root, "demo");
    await fs.mkdir(repo);
    execFileSync("git", ["init", "-q", repo]);

    const paths = resolvePaths(path.join(root, "home"));
    const registry = new WorkspaceRegistry({ paths, logger });
    await registry.load();

    const workspace = await registry.add(repo, { description: "测试仓" });
    assert.equal(workspace.repoName, "demo");
    assert.equal(workspace.path, repo);
    assert.equal(workspace.description, "测试仓");

    assert.equal(await registry.has("demo"), true);
    assert.deepEqual(await registry.names(), ["demo"]);
    assert.equal((await registry.findByName("demo"))?.repoName, "demo");
    assert.equal((await registry.list()).length, 1);

    // 落盘后重新载入还在
    const reloaded = new WorkspaceRegistry({ paths, logger });
    await reloaded.load();
    assert.equal((await reloaded.list()).length, 1);

    // 同名再加 → WG_WORKSPACE_EXISTS
    await assert.rejects(
        () => registry.add(repo),
        (error) => /** @type {any} */ (error).code === "WG_WORKSPACE_EXISTS"
    );

    // 不是 git 仓库的目录 → WG_WORKSPACE_NOT_A_REPOSITORY
    const plain = path.join(root, "plain");
    await fs.mkdir(plain);
    await assert.rejects(
        () => registry.add(plain),
        (error) => /** @type {any} */ (error).code === "WG_WORKSPACE_NOT_A_REPOSITORY"
    );

    // 不存在的目录 → WG_WORKSPACE_NOT_FOUND
    await assert.rejects(
        () => registry.add(path.join(root, "missing")),
        (error) => /** @type {any} */ (error).code === "WG_WORKSPACE_NOT_FOUND"
    );

    await registry.remove("demo");
    assert.equal(await registry.has("demo"), false);
    await assert.rejects(
        () => registry.remove("demo"),
        (error) => /** @type {any} */ (error).code === "WG_WORKSPACE_NOT_FOUND"
    );
});
