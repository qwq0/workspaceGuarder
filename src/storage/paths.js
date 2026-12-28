// @ts-check
/**
 * 数据目录解析。
 *
 * 默认数据目录为 ~/.workspaceguarder，可用环境变量 WG_HOME 覆盖，
 * 也可由调用方显式传入 homeDir（测试与多实例场景需要）。
 */

import os from "node:os";
import path from "node:path";

/**
 * @typedef {import("../types.js").AppPaths} AppPaths
 */

/** 默认的数据目录名（位于用户主目录下）。 */
export const DEFAULT_HOME_DIR_NAME = ".workspaceguarder";

/** 覆盖数据目录的环境变量名。 */
export const HOME_DIR_ENV = "WG_HOME";

/**
 * 解析某个数据根目录下的全部路径，不做任何磁盘操作。
 *
 * @param {string} [homeDir] 数据根目录；不传时依次尝试 WG_HOME、~/.workspaceguarder
 * @returns {AppPaths} 绝对路径集合
 */
export function resolvePaths(homeDir)
{
    const explicit = homeDir ?? process.env[HOME_DIR_ENV];
    const home = path.resolve(explicit ?? path.join(os.homedir(), DEFAULT_HOME_DIR_NAME));

    return {
        home,
        configFile: path.join(home, "config.json"),
        identityFile: path.join(home, "identity.json"),
        privateKeyFile: path.join(home, "private.key.pem"),
        peersFile: path.join(home, "peers.json"),
        workspacesFile: path.join(home, "workspaces.json"),
        runtimeDir: path.join(home, "run")
    };
}
