// @ts-check
/**
 * `wguard push` —— 把本机仓库的提交推给某台设备。
 */

import { NotImplementedError } from "../../core/errors.js";

/** @type {import("./index.js").CliCommand} */
export const pushCommand =
{
    name: "push",
    summary: "把本机仓库的提交推给其它设备",
    usage: "wguard push <仓库名> [--to <指纹>] [--branch <分支>]",
    details:
    [
        "push 在本项目里不是 git push：本机开一条只读通道，然后请对端从本机 pull。",
        "本机会询问所有已配对且可达的设备「是否托管了同名仓库」：",
        "  · 只有一台有  → 直接用它；",
        "  · 有多台都有  → 列出列表让你选；",
        "  · 一台都没有  → 报错退出。",
        "git 层面全程只发生 pull，receive-pack 从不开放（详见 doc/push.md）。"
    ],
    options:
    [
        { flag: "<仓库名>", description: "要推送的仓库名（托管时登记的名字）" },
        { flag: "--to <指纹>", description: "直接指定对端，跳过询问与选择" },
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
        throw new NotImplementedError("cli.push");
    }
};
