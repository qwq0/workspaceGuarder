// @ts-check
/**
 * CLI 路由：解析全局参数、找到命令、把请求交给统一入口、渲染结果。
 *
 * 这一层很薄：它不执行任何业务逻辑，只做两件事 ——
 *   1. 把 argv 变成 ServiceRequest；
 *   2. 把 ServiceRequest 交给 service/serviceClient.invoke()
 *      （有常驻服务走 IPC，没有就本进程自行处理，两条路都进 kernel.dispatch()）。
 *
 * 全局参数（写在命令前后都可以）：
 *     -h, --help      显示帮助
 *     -V, --version   显示版本
 *     -v, --verbose   把日志级别调到 debug
 *         --json      以 JSON 输出结果
 *         --client-only  纯客户端断言：必须有常驻服务，否则直接报错（不自行处理）
 *         --home <目录>  覆盖数据目录（默认 ~/.workspaceguarder）
 */

import process from "node:process";
import { commands } from "./commands/index.js";
import { renderCommandHelp, renderGlobalHelp, renderVersion } from "./help.js";
import { askConfirm, askLine, chooseOne, closePrompts } from "./prompt.js";
import { invoke } from "../service/serviceClient.js";
import { ErrorCode, WgError } from "../core/errors.js";

/**
 * @typedef {import("../types.js").ServiceRequest} ServiceRequest
 * @typedef {import("../types.js").CommandResult} CommandResult
 * @typedef {import("./commands/index.js").CliCommand} CliCommand
 */

/**
 * 解析后的全局参数。
 *
 * @typedef {Object} GlobalOptions
 * @property {boolean} help 是否请求帮助
 * @property {boolean} version 是否请求版本号
 * @property {boolean} verbose 是否开启调试日志
 * @property {boolean} json 是否以 JSON 输出
 * @property {boolean} clientOnly 纯客户端模式：断言必须有常驻服务（不自行处理）
 * @property {string | undefined} home 覆盖数据目录
 * @property {string[]} rest 剩下的位置参数（命令名 + 命令参数）
 * @property {Record<string, unknown>} [answers] 两阶段交互里已经拿到的答案
 */

/** CLI 退出码约定。 */
export const ExitCode = Object.freeze(
    {
        OK: 0,
        FAILURE: 1,
        USAGE: 2,
        NOT_IMPLEMENTED: 3
    }
);

/**
 * 入口：执行一次命令行调用。
 *
 * @param {string[]} argv 不含 node 与脚本名的参数列表
 * @returns {Promise<number>} 进程退出码
 */
export async function runCli(argv)
{
    try
    {
        return await runCliInner(argv);
    }
    catch (error)
    {
        // 兜底：交互被中断（stdin 结束）之类的意外，给一行错误，不要甩 Node 栈
        closePrompts();
        const code = error instanceof WgError ? error.code : ErrorCode.UNEXPECTED;
        const message = error instanceof Error ? error.message : String(error);
        writeError(message, code, false);
        return ExitCode.FAILURE;
    }
}

/**
 * 真正干活的部分（外层 runCli 负责兜底异常）。
 *
 * @param {string[]} argv 不含 node 与脚本名的参数列表
 * @returns {Promise<number>} 进程退出码
 */
async function runCliInner(argv)
{
    const options = parseGlobalOptions(argv);
    const commandName = options.rest[0];
    const commandArgs = options.rest.slice(1);

    if (options.version)
    {
        process.stdout.write(`${renderVersion()}\n`);
        return ExitCode.OK;
    }

    if (commandName === undefined)
    {
        process.stdout.write(renderGlobalHelp(commands));
        return options.help ? ExitCode.OK : ExitCode.USAGE;
    }

    const command = commands.find((item) => item.name === commandName) ?? null;
    if (command === null)
    {
        process.stderr.write(`未知命令：${commandName}\n\n${renderGlobalHelp(commands)}`);
        return ExitCode.USAGE;
    }

    if (options.help)
    {
        process.stdout.write(renderCommandHelp(command));
        return ExitCode.OK;
    }

    /** @type {Record<string, unknown>} */
    const answers = {};

    for (let round = 0; round < 12; round += 1)
    {
        /** @type {ServiceRequest} */
        const request =
        {
            command: commandName,
            args: commandArgs,
            options:
            {
                help: false,
                version: false,
                verbose: options.verbose,
                json: options.json,
                clientOnly: options.clientOnly,
                home: options.home,
                rest: []
            },
            answers: { ...answers }
        };

        const result = await invoke(
            request,
            {
                homeDir: options.home,
                logLevel: options.verbose ? "debug" : undefined,
                clientOnly: options.clientOnly
            }
        );

        if (result.needs === undefined)
        {
            renderResult(result, options.json);
            closePrompts();
            return result.exitCode;
        }

        // 先把已经产生的文本（例如「你的短哈希：…」）打出来，再向用户提问
        for (const line of result.lines ?? [])
        {
            process.stdout.write(`${line}\n`);
        }

        if (options.json)
        {
            renderResult(
                {
                    exitCode: ExitCode.USAGE,
                    error: { code: "WG_USAGE", message: "带 --json 时不能交互，请用参数直接给出答案" }
                },
                true
            );
            closePrompts();
            return ExitCode.USAGE;
        }

        answers[result.needs.id] = await askNeeds(result.needs);
    }

    closePrompts();
    renderResult(
        {
            exitCode: ExitCode.FAILURE,
            error: { code: "WG_USAGE", message: "交互轮次过多，已中止" }
        },
        false
    );
    return ExitCode.FAILURE;
}

/**
 * 根据命令返回的 needs 向用户提问。
 *
 * @param {import("../types.js").CommandNeeds} needs 问题描述
 * @returns {Promise<string | boolean | number>} 答案
 */
async function askNeeds(needs)
{
    if (needs.kind === "confirm")
    {
        return await askConfirm(needs.message);
    }
    if (needs.kind === "choose")
    {
        return await chooseOne(needs.message, needs.options ?? []);
    }
    return await askLine(`${needs.message} `);
}

/**
 * 把全局参数从 argv 里摘出来，剩下的原样留给命令。
 *
 * @param {string[]} argv 原始参数
 * @returns {GlobalOptions} 解析结果
 */
export function parseGlobalOptions(argv)
{
    /** @type {GlobalOptions} */
    const options =
    {
        help: false,
        version: false,
        verbose: false,
        json: false,
        clientOnly: false,
        home: undefined,
        rest: []
    };

    for (let index = 0; index < argv.length; index += 1)
    {
        const token = argv[index];

        if (token === "-h" || token === "--help")
        {
            options.help = true;
        }
        else if (token === "-V" || token === "--version")
        {
            options.version = true;
        }
        else if (token === "-v" || token === "--verbose")
        {
            options.verbose = true;
        }
        else if (token === "--json")
        {
            options.json = true;
        }
        else if (token === "--client-only")
        {
            options.clientOnly = true;
        }
        else if (token === "--home" && index + 1 < argv.length)
        {
            options.home = argv[index + 1];
            index += 1;
        }
        else if (token.startsWith("--home="))
        {
            options.home = token.slice("--home=".length);
        }
        else
        {
            options.rest.push(token);
        }
    }

    return options;
}

/**
 * 渲染命令结果：文本行打到 stdout，--json 时输出 data，错误打到 stderr。
 *
 * @param {CommandResult} result 命令结果
 * @param {boolean} asJson 是否 JSON 输出
 * @returns {void}
 */
export function renderResult(result, asJson)
{
    if (result.error !== undefined)
    {
        writeError(result.error.message, result.error.code, asJson);
    }

    if (asJson)
    {
        if (result.error === undefined)
        {
            const payload = result.data === undefined ? { ok: true } : { ok: true, data: result.data };
            process.stdout.write(`${JSON.stringify(payload, null, 4)}\n`);
        }
        return;
    }

    for (const line of result.lines ?? [])
    {
        process.stdout.write(`${line}\n`);
    }
}

/**
 * @param {string} message 错误说明
 * @param {string} code 错误码
 * @param {boolean} asJson 是否输出 JSON
 * @returns {void}
 */
function writeError(message, code, asJson)
{
    if (asJson)
    {
        process.stderr.write(`${JSON.stringify({ ok: false, error: { code, message } })}\n`);
        return;
    }
    process.stderr.write(`错误（${code}）：${message}\n`);
}
