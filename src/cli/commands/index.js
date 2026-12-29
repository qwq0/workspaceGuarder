// @ts-check
/**
 * 命令清单。
 *
 * 新增命令只需在 commands/ 目录里加一个文件，导出命令对象，然后在这里注册。
 */

import { initCommand } from "./init.js";
import { identityCommand } from "./identity.js";
import { discoverCommand } from "./discover.js";
import { pairCommand } from "./pair.js";
import { peersCommand } from "./peers.js";
import { hostCommand } from "./host.js";
import { serveCommand } from "./serve.js";
import { serviceCommand } from "./service.js";
import { pullCommand } from "./pull.js";
import { pushCommand } from "./push.js";
import { statusCommand } from "./status.js";

/**
 * 命令对象的形状。
 *
 * @typedef {Object} CliCommand
 * @property {string} name 命令名
 * @property {string} summary 一句话说明（显示在总帮助里）
 * @property {string} usage 用法行
 * @property {string[]} [details] 详细说明（显示在命令帮助里）
 * @property {{ flag: string, description: string }[]} [options] 参数列表
 * @property {(context: import("../../types.js").AppContext, args: string[], global: import("../router.js").GlobalOptions) => Promise<import("../../types.js").CommandResult>} run 命令实现，返回命令结果
 */

/**
 * 全部命令（顺序即帮助里的顺序）。
 *
 * @type {CliCommand[]}
 */
export const commands =
[
    initCommand,
    identityCommand,
    discoverCommand,
    pairCommand,
    peersCommand,
    hostCommand,
    serveCommand,
    serviceCommand,
    pullCommand,
    pushCommand,
    statusCommand
];
