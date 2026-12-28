// @ts-check
/**
 * Git 命令代执行。
 *
 * 本项目的原则：**不直接读写工作区里的文件**，所有对仓库的操作都通过 git 命令行完成。
 * 这里封装统一的子进程调用，输出集中记录到日志，失败时抛 GIT_FAILED 并带上 stderr。
 *
 * 注意：pull/push 的 git 操作在本项目里**永远表现为 git pull**：
 *   - 本机 pull：对端开只读通道 → 本机 `git pull <通道 URL> <branch>`；
 *   - 本机 push：对端开只读通道 → **对端** `git pull <本机通道 URL> <branch>`。
 * 也就是说 push 只是"请对方从我这里 pull"，并不使用 git push（receive-pack 全程关闭）。
 *
 * 状态：骨架。
 */

import { NotImplementedError } from "../core/errors.js";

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

/**
 * 在指定目录执行 git 命令。
 *
 * @param {string[]} args git 子命令与参数，例如 ["rev-parse", "--is-inside-work-tree"]
 * @param {{ cwd: string, timeoutMs?: number, env?: Record<string, string> }} options 执行选项
 * @returns {Promise<GitResult>} 执行结果
 */
export async function runGit(args, options)
{
    void args;
    void options;
    throw new NotImplementedError("git.runGit");
}

/**
 * 判断一个目录是否是 Git 工作区。
 *
 * @param {string} directory 目录路径
 * @returns {Promise<boolean>} 是工作区时返回 true
 */
export async function isGitWorkTree(directory)
{
    void directory;
    throw new NotImplementedError("git.isGitWorkTree");
}

/**
 * 读取仓库摘要：当前分支、HEAD 提交、origin 地址、是否有未提交改动。
 *
 * @param {string} directory 工作区路径
 * @returns {Promise<{ branch: string, head: string, remoteUrl: string | null, dirty: boolean }>} 摘要
 */
export async function readRepoSummary(directory)
{
    void directory;
    throw new NotImplementedError("git.readRepoSummary");
}

/**
 * 从只读通道拉取。等价于 `git pull <url> <branch>`，但会禁止交互式提示。
 *
 * 不做任何同步前检查（不比较历史、不看分支是否分叉）：
 * git 自己拒绝的情况就让 git 报错，错误原样转给调用方。
 *
 * @param {HostedWorkspace} workspace 本机托管的工作区
 * @param {string} channelUrl 对端提供的只读通道 URL
 * @param {{ branch?: string, timeoutMs?: number }} [options] 选项
 * @returns {Promise<GitResult>} 执行结果
 */
export async function pullFromChannel(workspace, channelUrl, options)
{
    void workspace;
    void channelUrl;
    void options;
    throw new NotImplementedError("git.pullFromChannel");
}
