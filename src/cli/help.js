// @ts-check
/**
 * 帮助文本渲染。
 *
 * 帮助内容全部来自命令对象自己的元数据（见 cli/commands/index.js），
 * 不在这里硬编码命令列表。
 */

/**
 * @typedef {import("./commands/index.js").CliCommand} CliCommand
 */

/** 从 package.json 读取的版本号；拿不到时回落到 0.0.0。 */
const VERSION = "0.1.0";

/** 程序名。 */
export const PROGRAM_NAME = "wguard";

/**
 * 渲染全局帮助。
 *
 * @param {CliCommand[]} commands 全部命令
 * @returns {string} 帮助文本
 */
export function renderGlobalHelp(commands)
{
    /** @type {string[]} */
    const lines = [];
    lines.push(`${PROGRAM_NAME} ${VERSION} — 局域网多设备工作区守护者`);
    lines.push("");
    lines.push(`用法：${PROGRAM_NAME} <命令> [参数] [全局参数]`);
    lines.push("");
    lines.push("命令：");

    const width = Math.max(...commands.map((command) => command.name.length));
    for (const command of commands)
    {
        lines.push(`  ${command.name.padEnd(width + 2)}${command.summary}`);
    }

    lines.push("");
    lines.push("全局参数：");
    lines.push("  -h, --help      显示帮助（可跟在命令后面查看该命令的帮助）");
    lines.push("  -V, --version   显示版本号");
    lines.push("  -v, --verbose   输出调试日志");
    lines.push("      --json      以 JSON 输出结果");
    lines.push("      --client-only  纯客户端断言：必须有常驻服务在跑，否则直接报错（不自行处理）");
    lines.push("      --home <目录>  覆盖数据目录（默认 ~/.workspaceguarder）");
    lines.push("");
    lines.push("用 `wguard <命令> --help` 查看某个命令的详细用法。");

    return lines.join("\n");
}

/**
 * 渲染单个命令的帮助。
 *
 * @param {CliCommand} command 命令对象
 * @returns {string} 帮助文本
 */
export function renderCommandHelp(command)
{
    /** @type {string[]} */
    const lines = [];
    lines.push(command.summary);
    lines.push("");
    lines.push(`用法：${command.usage}`);

    if (command.details !== undefined && command.details.length > 0)
    {
        lines.push("");
        for (const detail of command.details)
        {
            lines.push(detail);
        }
    }

    if (command.options !== undefined && command.options.length > 0)
    {
        lines.push("");
        lines.push("参数：");
        for (const option of command.options)
        {
            lines.push(`  ${option.flag.padEnd(28)}${option.description}`);
        }
    }

    return lines.join("\n");
}

/**
 * 渲染版本号。
 *
 * @returns {string} 版本文本
 */
export function renderVersion()
{
    return `${PROGRAM_NAME} ${VERSION}`;
}
