// @ts-check
/**
 * `wguard host` —— 管理本机托管的 Git 工作区。
 */

import { NotImplementedError } from "../../core/errors.js";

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
        void context;
        void args;
        void global;
        throw new NotImplementedError("cli.host");
    }
};
