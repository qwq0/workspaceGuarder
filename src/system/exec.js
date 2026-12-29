// @ts-check
/**
 * 系统服务模块公用的小工具：执行外部命令并把结果结构化。
 *
 * 与 repos/gitRunner.js 的 runGit 不同：这里的命令（systemctl / launchctl / schtasks）
 * 不一定存在（比如容器里没有 systemd），所以「找不到可执行文件」要作为结果返回，
 * 好让调用方给出友好提示，而不是抛异常。
 */

import { execFile } from "node:child_process";
import process from "node:process";

/**
 * 一次外部命令的执行结果。
 *
 * @typedef {Object} CommandResult
 * @property {number} code 退出码（可执行文件不存在时为 -1）
 * @property {string} stdout 标准输出
 * @property {string} stderr 标准错误
 * @property {boolean} missing 可执行文件不存在时为 true
 */

/**
 * 执行一个外部命令。
 *
 * @param {string} command 可执行文件名
 * @param {string[]} args 参数
 * @param {{ timeoutMs?: number }} [options] 选项
 * @returns {Promise<CommandResult>} 执行结果（不抛异常）
 */
export async function runCommand(command, args, options = {})
{
    return await new Promise((resolve) =>
    {
        execFile(
            command,
            args,
            {
                timeout: options.timeoutMs ?? 20_000,
                env: process.env
            },
            (error, stdout, stderr) =>
            {
                const failure = /** @type {import("node:child_process").ExecFileException | null} */ (error);
                const spawnCode = failure !== null ? failure.code : undefined;

                if (failure !== null && typeof spawnCode === "string")
                {
                    resolve(
                        {
                            code: -1,
                            stdout: String(stdout ?? ""),
                            stderr: failure.message,
                            missing: spawnCode === "ENOENT"
                        }
                    );
                    return;
                }

                const code = failure !== null && typeof spawnCode === "number" ? spawnCode : 0;
                resolve(
                    {
                        code,
                        stdout: String(stdout ?? ""),
                        stderr: String(stderr ?? ""),
                        missing: false
                    }
                );
            }
        );
    });
}

/**
 * 把几条命令拼成一行，给 --dry-run 展示用。
 *
 * @param {string} command 可执行文件名
 * @param {string[]} args 参数
 * @returns {string} 拼好的命令行
 */
export function quoteCommand(command, args)
{
    const parts = [command, ...args].map((part) => (part.includes(" ") ? `"${part}"` : part));
    return parts.join(" ");
}
