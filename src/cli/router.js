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
import { invoke } from "../service/serviceClient.js";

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
        }
    };

    const result = await invoke(
        request,
        {
            homeDir: options.home,
            logLevel: options.verbose ? "debug" : undefined,
            clientOnly: options.clientOnly
        }
    );

    renderResult(result, options.json);
    return result.exitCode;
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
        if (result.data !== undefined)
        {
            process.stdout.write(`${JSON.stringify({ ok: result.exitCode === 0, data: result.data }, null, 4)}\n`);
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
