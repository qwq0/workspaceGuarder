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
import { ANSWER_ID, CHOICE_CANCEL, CHOICE_HOST, CHOICE_ONCE, resolveTargetRepo } from "../src/cli/commands/targetRepo.js";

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

/**
 * 在指定目录里执行一段代码（结束后切回原目录）。
 *
 * @template T
 * @param {string} directory 目录
 * @param {() => Promise<T>} fn 要执行的代码
 * @returns {Promise<T>} 返回值
 */
async function inDir(directory, fn)
{
    const before = process.cwd();
    process.chdir(directory);
    try
    {
        return await fn();
    }
    finally
    {
        process.chdir(before);
    }
}

/**
 * 造一个空 git 仓库目录。
 *
 * @param {string} directory 目录
 * @returns {Promise<void>} 完成
 */
async function makeRepo(directory)
{
    await fs.mkdir(directory, { recursive: true });
    execFileSync("git", ["init", "-q", directory]);
}

/**
 * 准备一套「根目录 + 两个仓库 + registry」。
 *
 * @returns {Promise<{ root: string, home: string, repo: string, other: string, registry: WorkspaceRegistry }>} 材料
 */
async function setup()
{
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "wg-target-"));
    const home = path.join(root, "home");
    const repo = path.join(root, "demo");
    const other = path.join(root, "other");
    await makeRepo(repo);
    await makeRepo(other);

    const registry = new WorkspaceRegistry({ paths: resolvePaths(home), logger });
    await registry.load();
    return { root, home, repo, other, registry };
}

test("缺省仓库名：当前目录不是 Git 仓库时报可读错误", { timeout: 20_000 }, async (t) =>
{
    if (!hasGit())
    {
        t.skip("系统里没有 git");
        return;
    }

    const { root, registry } = await setup();
    const plain = path.join(root, "plain");
    await fs.mkdir(plain);

    await inDir(plain, async () =>
    {
        await assert.rejects(
            () => resolveTargetRepo({ repos: registry }, { commandName: "pull" }),
            (error) =>
            {
                const wg = /** @type {any} */ (error);
                return wg.code === "WG_USAGE" && wg.message.includes("当前目录也不是 Git 仓库");
            }
        );
    });
});

test("缺省仓库名：当前目录没托管且没回答时提出托管问题", { timeout: 20_000 }, async (t) =>
{
    if (!hasGit())
    {
        t.skip("系统里没有 git");
        return;
    }

    const { repo, registry } = await setup();

    await inDir(repo, async () =>
    {
        const target = await resolveTargetRepo({ repos: registry }, { commandName: "pull" });
        assert.equal(target.repoName, null);
        assert.equal(target.cancelled, false);
        assert.equal(target.cleanup, null);
        assert.ok(target.needs !== null);
        assert.equal(target.needs.id, ANSWER_ID);
        assert.equal(target.needs.kind, "text");
        assert.ok(target.needs.message.includes(`${CHOICE_HOST} 托管`));
        assert.ok(target.needs.message.includes(`${CHOICE_ONCE} 仅本次执行`));
        assert.ok(target.needs.message.includes(`${CHOICE_CANCEL} 取消`));

        // 回答别的东西 → 还是提问，并提示输入无效
        const again = await resolveTargetRepo(
            { repos: registry },
            { commandName: "pull", answers: { [ANSWER_ID]: "x" } }
        );
        assert.ok(again.needs !== null);
        assert.ok(again.needs.message.includes("输入无效"));

        // 这会儿什么都没写进托管列表
        assert.deepEqual(await registry.names(), []);
    });
});

test("缺省仓库名：回答 t → 托管当前目录；回答 o → 执行完立刻取消；回答 c → 取消", { timeout: 20_000 }, async (t) =>
{
    if (!hasGit())
    {
        t.skip("系统里没有 git");
        return;
    }

    const { repo, home, registry } = await setup();

    await inDir(repo, async () =>
    {
        // t：托管，落盘
        const hosted = await resolveTargetRepo(
            { repos: registry },
            { commandName: "pull", answers: { [ANSWER_ID]: CHOICE_HOST } }
        );
        assert.equal(hosted.repoName, "demo");
        assert.equal(hosted.cleanup, null);
        assert.ok(/** @type {string} */ (hosted.lines[0]).includes("已托管当前目录"));
        assert.deepEqual(await registry.names(), ["demo"]);

        const reloaded = new WorkspaceRegistry({ paths: resolvePaths(home), logger });
        await reloaded.load();
        assert.deepEqual(await reloaded.names(), ["demo"]);

        // 已托管之后不再提问，直接用记录里的仓库名
        const again = await resolveTargetRepo({ repos: registry }, { commandName: "pull" });
        assert.equal(again.repoName, "demo");
        assert.equal(again.needs, null);
        assert.deepEqual(again.lines, []);

        // o：临时托管 —— 执行前在列表里，cleanup 之后消失
        await registry.remove("demo");
        const once = await resolveTargetRepo(
            { repos: registry },
            { commandName: "push", answers: { [ANSWER_ID]: CHOICE_ONCE } }
        );
        assert.equal(once.repoName, "demo");
        assert.ok(once.cleanup !== null);
        assert.deepEqual(await registry.names(), ["demo"]);
        await once.cleanup();
        assert.deepEqual(await registry.names(), []);

        const afterTemp = new WorkspaceRegistry({ paths: resolvePaths(home), logger });
        await afterTemp.load();
        assert.deepEqual(await afterTemp.names(), []);

        // c：取消执行
        const cancelled = await resolveTargetRepo(
            { repos: registry },
            { commandName: "pull", answers: { [ANSWER_ID]: CHOICE_CANCEL } }
        );
        assert.equal(cancelled.cancelled, true);
        assert.equal(cancelled.repoName, null);
        assert.deepEqual(await registry.names(), []);
    });
});

test("缺省仓库名：同名仓库已托管在别的路径时直接报错", { timeout: 20_000 }, async (t) =>
{
    if (!hasGit())
    {
        t.skip("系统里没有 git");
        return;
    }

    const { repo, other, registry } = await setup();
    // 把 other 目录托管成 demo
    await registry.add(other, { repoName: "demo" });

    await inDir(repo, async () =>
    {
        await assert.rejects(
            () => resolveTargetRepo({ repos: registry }, { commandName: "pull" }),
            (error) =>
            {
                const wg = /** @type {any} */ (error);
                return wg.code === "WG_WORKSPACE_EXISTS" && wg.message.includes(other);
            }
        );
    });
});

test("缺省仓库名：只认当前目录本身有 .git，子目录不算", { timeout: 20_000 }, async (t) =>
{
    if (!hasGit())
    {
        t.skip("系统里没有 git");
        return;
    }

    const { repo, registry } = await setup();
    const sub = path.join(repo, "sub");
    await fs.mkdir(sub);

    await inDir(sub, async () =>
    {
        await assert.rejects(
            () => resolveTargetRepo({ repos: registry }, { commandName: "push" }),
            (error) => /** @type {any} */ (error).code === "WG_USAGE"
        );
    });
});

test("显式仓库名：当前目录是另一个仓库时只提示一行", { timeout: 20_000 }, async (t) =>
{
    if (!hasGit())
    {
        t.skip("系统里没有 git");
        return;
    }

    const { repo, other, registry } = await setup();
    await registry.add(repo);
    await registry.add(other);

    await inDir(repo, async () =>
    {
        // 和当前目录一致 → 不提示
        const same = await resolveTargetRepo({ repos: registry }, { commandName: "pull", repoName: "demo" });
        assert.equal(same.repoName, "demo");
        assert.deepEqual(same.lines, []);

        // 不一致 → 提示一行，仍然以显式名为准
        const diff = await resolveTargetRepo({ repos: registry }, { commandName: "pull", repoName: "other" });
        assert.equal(diff.repoName, "other");
        assert.equal(diff.lines.length, 1);
        assert.ok(diff.lines[0].includes("不是同一个"));
        assert.ok(diff.lines[0].includes("demo"));
        assert.ok(diff.lines[0].includes("other"));
    });
});
