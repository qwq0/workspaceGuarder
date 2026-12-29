// @ts-check
/**
 * 终端交互辅助：提问、确认、单选。
 *
 * 全部基于 Node 内置的 readline/promises，不引入第三方 prompt 库。
 * 交互逻辑集中在 cli/commands/*.js 里，业务模块（src/pairing 等）只接受
 * 回调或参数，不直接接触终端，方便被其它程序复用。
 */

import process from "node:process";
import readline from "node:readline/promises";
import { ErrorCode, WgError } from "../core/errors.js";
import { assertInteractive } from "../core/interactive.js";

/** @type {readline.Interface | null} */
let activeInterface = null;

/**
 * 懒创建共享的 readline 接口（多次提问复用同一个）。
 *
 * @returns {readline.Interface} 当前接口
 */
function getInterface()
{
    if (activeInterface === null)
    {
        activeInterface = readline.createInterface(
            {
                input: process.stdin,
                output: process.stdout
            }
        );
        activeInterface.once("close", () =>
        {
            activeInterface = null;
        });
    }
    return activeInterface;
}

/**
 * 提一个问题并读取一行回答。
 *
 * @param {string} question 问题文本
 * @returns {Promise<string>} 用户输入（已去掉首尾空白）
 * @throws {WgError} 标准输入已经结束时抛 WG_ABORTED
 */
export async function askLine(question)
{
    assertInteractive();

    if (process.stdin.readableEnded)
    {
        throw new WgError(ErrorCode.ABORTED, "标准输入已结束，无法继续交互");
    }
    const answer = await getInterface().question(question);
    return answer.trim();
}

/**
 * 是/否确认。
 *
 * @param {string} question 问题文本
 * @param {boolean} [defaultYes] 直接回车时的默认答案
 * @returns {Promise<boolean>} 用户答案
 */
export async function askConfirm(question, defaultYes = false)
{
    const suffix = defaultYes ? "[Y/n]" : "[y/N]";
    const answer = (await askLine(`${question} ${suffix} `)).toLowerCase();

    if (answer.length === 0)
    {
        return defaultYes;
    }
    return answer === "y" || answer === "yes" || answer === "是";
}

/**
 * 从若干选项里选一个，返回下标。
 *
 * @param {string} title 标题
 * @param {string[]} options 选项文本
 * @returns {Promise<number>} 选中的下标（从 0 开始）
 */
export async function chooseOne(title, options)
{
    const io = getInterface();
    io.write(`${title}\n`);
    options.forEach((option, index) => io.write(`  ${index + 1}) ${option}\n`));

    for (;;)
    {
        const answer = await askLine("请输入序号：");
        const parsed = Number.parseInt(answer, 10);
        if (Number.isInteger(parsed) && parsed >= 1 && parsed <= options.length)
        {
            return parsed - 1;
        }
        io.write("输入无效，请重新选择。\n");
    }
}

/**
 * 关闭共享的 readline 接口（命令执行完、进程退出前调用）。
 *
 * @returns {void}
 */
export function closePrompts()
{
    if (activeInterface !== null)
    {
        activeInterface.close();
        activeInterface = null;
    }
}
