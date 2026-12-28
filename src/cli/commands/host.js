// @ts-check
/**
 * `wguard host` —— 管理本机托管的 Git 工作区。
 */

import { parseCommandArgs } from "../args.js";
import { renderTable } from "../format.js";
import { ErrorCode, WgError } from "../../core/errors.js";

/** @type {import("./index.js").CliCommand} */
export const hostCommand =
{
    name: "host",
    summary: "托管本机 Git 工作区（add / list / remove）",
    usage: "wguard host <add <路径> | list | remove <仓库名>>",
    details:
    [
        "add     把一个 Git 工作区加入托管列表；repoName 默认取目录名，可用 --name 覆盖。",
        "list    列出全部托管项。",
        "remove  从托管列表移除（只改名单，不动磁盘上的任何文件）。",
        "",
        "托管只是「允许对端来只读拉取这个仓库」，本项目不会主动读写工作区中的文件。"
    ],
    options:
    [
        { flag: "add <路径>", description: "加入托管列表" },
        { flag: "--name <仓库名>", description: "指定对外仓库名（默认取目录名）" },
        { flag: "--description <说明>", description: "备注" },
        { flag: "list", description: "列出托管项" },
        { flag: "remove <仓库名>", description: "从托管列表移除" }
    ],
    /**
     * @param {import("../../types.js").AppContext} context 应用上下文
     * @param {string[]} args 命令参数
     * @param {import("../router.js").GlobalOptions} global 全局参数
     * @returns {Promise<import("../../types.js").CommandResult>} 命令结果
     */
    async run(context, args, global)
    {
        void global;
        const parsed = parseCommandArgs(args, { values: ["name", "description"] });
        const subcommand = parsed.positionals[0] ?? "list";

        await context.repos.load();

        if (subcommand === "add")
        {
            const target = parsed.positionals[1];
            if (target === undefined)
            {
                throw new WgError(ErrorCode.USAGE, "用法：wguard host add <路径> [--name <仓库名>]");
            }
            const workspace = await context.repos.add(
                target,
                {
                    repoName: parsed.values.name,
                    description: parsed.values.description
                }
            );
            const origin = workspace.remoteUrl === undefined ? "" : `（origin: ${workspace.remoteUrl}）`;
            return {
                exitCode: 0,
                lines: [`已托管 ${workspace.repoName} → ${workspace.path}${origin}`],
                data: workspace
            };
        }

        if (subcommand === "list")
        {
            const workspaces = await context.repos.list();
            if (workspaces.length === 0)
            {
                return { exitCode: 0, lines: ["还没有托管任何仓库（wguard host add <路径>）"], data: [] };
            }
            const rows = workspaces.map((workspace) =>
            {
                return [
                    workspace.repoName,
                    workspace.path,
                    workspace.remoteUrl ?? "-",
                    workspace.addedAt
                ];
            });
            return {
                exitCode: 0,
                lines: [renderTable(["仓库名", "路径", "origin", "加入时间"], rows)],
                data: workspaces
            };
        }

        if (subcommand === "remove")
        {
            const repoName = parsed.positionals[1];
            if (repoName === undefined)
            {
                throw new WgError(ErrorCode.USAGE, "用法：wguard host remove <仓库名>");
            }
            await context.repos.remove(repoName);
            return {
                exitCode: 0,
                lines: [`已取消托管：${repoName}（磁盘上的文件没有动）`],
                data: { removed: repoName }
            };
        }

        throw new WgError(ErrorCode.USAGE, `host 的子命令只有 add / list / remove，收到：${subcommand}`);
    }
};
