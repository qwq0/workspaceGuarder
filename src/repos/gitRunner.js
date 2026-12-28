// @ts-check
/**
 * Git 命令代执行。
 *
 * 本项目的原则：**不直接读写工作区里的文件**，所有对仓库的操作都通过 git 命令行完成。
 *
 * 约定：
 *   - `runGit()` 返回 { code, stdout, stderr }，非零退出**不抛错**（由调用方判断）；
 *     只有 git 起不来（找不到可执行文件）或超时才抛 `WG_GIT_FAILED`；
 *   - `pullFromChannel()` 失败时抛 `WG_GIT_FAILED`，`extra` 里带 args / code / stderr；
 *   - 不做任何同步前检查（不比较历史）：`git pull --ff-only` 失败就让 git 报错。
 *   - 环境变量 `GIT_TERMINAL_PROMPT=0`，防止 git 弹交互提示把命令行卡住。
 */

import { execFile } from "node:child_process";
import process from "node:process";
import { ErrorCode, WgError } from "../core/errors.js";

/**
 * @typedef {import("../types.js").HostedWorkspace} HostedWorkspace
 */

/**
 * git 子进程的执行结果。
 *
 * @typedef {Object} GitResult
 * @property {number} code 退出码
 * @property {string} stdout 标准输出
 * @property {string} stderr 标准错误
 */

/** 默认超时：120 秒。 */
export const DEFAULT_GIT_TIMEOUT_MS = 120 * 1000;

/**
 * 在指定目录执行 git 命令。
 *
 * @param {string[]} args git 子命令与参数，例如 ["rev-parse", "--is-inside-work-tree"]
 * @param {{ cwd: string, timeoutMs?: number, env?: Record<string, string> }} options 执行选项
 * @returns {Promise<GitResult>} 执行结果（非零退出也会正常返回）
 * @throws {WgError} git 无法启动或超时时抛 WG_GIT_FAILED
 */
export async function runGit(args, options)
{
    return await new Promise((resolve, reject) =>
    {
        execFile(
            "git",
            args,
            {
                cwd: options.cwd,
                timeout: options.timeoutMs ?? DEFAULT_GIT_TIMEOUT_MS,
                maxBuffer: 16 * 1024 * 1024,
                env:
                {
                    ...process.env,
                    GIT_TERMINAL_PROMPT: "0",
                    GIT_ASKPASS: "",
                    ...(options.env ?? {})
                }
            },
            (error, stdout, stderr) =>
            {
                const failure = /** @type {import("node:child_process").ExecFileException | null} */ (error);
                const spawnCode = failure !== null ? failure.code : undefined;

                if (failure !== null && typeof spawnCode === "string")
                {
                    reject(new WgError(ErrorCode.GIT_FAILED, `无法执行 git：${failure.message}`,
                        { cause: failure, extra: { args } }));
                    return;
                }
                if (failure !== null && failure.killed === true)
                {
                    reject(new WgError(ErrorCode.GIT_FAILED, "git 命令超时", { extra: { args } }));
                    return;
                }

                const code = failure !== null && typeof spawnCode === "number" ? spawnCode : 0;
                resolve(
                    {
                        code,
                        stdout: String(stdout ?? ""),
                        stderr: String(stderr ?? "")
                    }
                );
            }
        );
    });
}

/**
 * 判断一个目录是否是 Git 工作区。
 *
 * @param {string} directory 目录路径
 * @returns {Promise<boolean>} 是工作区时返回 true
 */
export async function isGitWorkTree(directory)
{
    try
    {
        const result = await runGit(["rev-parse", "--is-inside-work-tree"], { cwd: directory, timeoutMs: 10_000 });
        return result.code === 0 && result.stdout.trim() === "true";
    }
    catch
    {
        return false;
    }
}

/**
 * 读取仓库摘要：当前分支、HEAD 提交、origin 地址、是否有未提交改动。
 *
 * @param {string} directory 工作区路径
 * @returns {Promise<{ branch: string, head: string, remoteUrl: string | null, dirty: boolean }>} 摘要
 */
export async function readRepoSummary(directory)
{
    const branch = await runGit(["rev-parse", "--abbrev-ref", "HEAD"], { cwd: directory, timeoutMs: 10_000 });
    const head = await runGit(["rev-parse", "HEAD"], { cwd: directory, timeoutMs: 10_000 });
    const remote = await runGit(["remote", "get-url", "origin"], { cwd: directory, timeoutMs: 10_000 });
    const status = await runGit(["status", "--porcelain"], { cwd: directory, timeoutMs: 20_000 });

    return {
        branch: branch.code === 0 ? branch.stdout.trim() : "",
        head: head.code === 0 ? head.stdout.trim() : "",
        remoteUrl: remote.code === 0 && remote.stdout.trim().length > 0 ? remote.stdout.trim() : null,
        dirty: status.code === 0 ? status.stdout.trim().length > 0 : false
    };
}

/**
 * 取当前分支名；处于 detached HEAD 或拿不到时返回 null。
 *
 * @param {string} directory 工作区路径
 * @returns {Promise<string | null>} 分支名或 null
 */
export async function currentBranch(directory)
{
    const result = await runGit(["rev-parse", "--abbrev-ref", "HEAD"], { cwd: directory, timeoutMs: 10_000 });
    if (result.code !== 0)
    {
        return null;
    }
    const branch = result.stdout.trim();
    return branch.length === 0 || branch === "HEAD" ? null : branch;
}

/**
 * 从只读通道拉取。等价于 `git pull --ff-only <url> <branch>`，但会禁止交互式提示。
 *
 * 不做任何同步前检查（不比较历史、不看分支是否分叉）：
 * git 自己拒绝的情况就让 git 报错，错误原样转给调用方。
 *
 * @param {HostedWorkspace} workspace 本机托管的工作区
 * @param {string} channelUrl 对端提供的只读通道 URL
 * @param {{ branch?: string, timeoutMs?: number }} [options] 选项
 * @returns {Promise<GitResult>} 执行结果
 * @throws {WgError} git 失败时抛 WG_GIT_FAILED（extra 带 args / code / stderr）
 */
export async function pullFromChannel(workspace, channelUrl, options = {})
{
    const branch = options.branch ?? await currentBranch(workspace.path);
    if (branch === null)
    {
        throw new WgError(ErrorCode.GIT_FAILED, "当前处于 detached HEAD 或无法取到分支名，请用 --branch 指定",
            { extra: { repoName: workspace.repoName } });
    }

    const args = ["pull", "--ff-only", channelUrl, branch];
    const result = await runGit(args, { cwd: workspace.path, timeoutMs: options.timeoutMs ?? DEFAULT_GIT_TIMEOUT_MS });

    if (result.code !== 0)
    {
        const detail = result.stderr.trim().length > 0 ? result.stderr.trim() : result.stdout.trim();
        throw new WgError(ErrorCode.GIT_FAILED, `git pull 失败：${detail}`,
            { extra: { args, code: result.code, stderr: result.stderr } });
    }

    return result;
}
