// @ts-check
/**
 * `wguard pull` —— 从某台托管了同名仓库的设备拉取提交。
 */

import { NotImplementedError } from "../../core/errors.js";

/** @type {import("./index.js").CliCommand} */
export const pullCommand =
{
    name: "pull",
    summary: "从其它设备拉取同名仓库的提交",
    usage: "wguard pull <仓库名> [--from <指纹>] [--branch <分支>]",
    details:
    [
        "本机会询问所有已配对且可达的设备「是否托管了这个仓库」：",
        "  · 只有一台有  → 直接用它；",
        "  · 有多台都有  → 列出列表让你选；",
        "  · 一台都没有  → 报错退出。",
        "选定后对方为这个仓库开一条一次性只读通道，本机用 git pull 从通道拉取。"
    ],
    options:
    [
        { flag: "<仓库名>", description: "要拉取的仓库名（托管时登记的名字）" },
        { flag: "--from <指纹>", description: "直接指定对端，跳过询问与选择" },
        { flag: "--branch <分支>", description: "分支名，默认取当前分支" }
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
        throw new NotImplementedError("cli.pull");
    }
};
