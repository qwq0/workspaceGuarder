// @ts-check
/**
 * 托管仓库注册表。
 *
 * 用户把自己的 Git 工作区"托管"给本项目：只登记路径和对外名字（repoName），
 * 项目本身不读写这些目录里的文件，也从不直接修改它们；
 * 同步时一律通过"代执行 git 命令"（见 repos/gitRunner.js）完成。
 *
 * 存储：<home>/workspaces.json，结构为 `{ "workspaces": HostedWorkspace[] }`。
 */

import fs from "node:fs/promises";
import path from "node:path";
import { ErrorCode, WgError } from "../core/errors.js";
import { readJson, writeJson } from "../storage/jsonStore.js";
import { isGitWorkTree, readRepoSummary } from "./gitRunner.js";

/**
 * @typedef {import("../types.js").AppContext} AppContext
 * @typedef {import("../types.js").HostedWorkspace} HostedWorkspace
 */

/**
 * 托管仓库注册表。
 */
export class WorkspaceRegistry
{
    /**
     * @param {Pick<AppContext, "paths" | "logger">} deps 依赖
     */
    constructor(deps)
    {
        /** @type {AppContext["paths"]} */
        this.paths = deps.paths;
        /** @type {AppContext["logger"]} */
        this.logger = deps.logger;
        /** @type {HostedWorkspace[]} */
        this.workspaces = [];
    }

    /**
     * 从 workspaces.json 载入托管列表。
     *
     * @returns {Promise<void>} 载入完成
     */
    async load()
    {
        const raw = await readJson(this.paths.workspacesFile, /** @type {unknown} */ (null));
        this.workspaces = [];

        if (raw === null || typeof raw !== "object")
        {
            return;
        }

        const record = /** @type {Record<string, unknown>} */ (raw);
        const list = Array.isArray(record.workspaces) ? record.workspaces : [];

        for (const item of list)
        {
            const workspace = validateWorkspace(item);
            if (workspace === null)
            {
                this.logger.warn("workspaces.json 里有一条记录不合法，已跳过");
                continue;
            }
            this.workspaces.push(workspace);
        }
    }

    /**
     * 列出全部托管仓库。
     *
     * @returns {Promise<HostedWorkspace[]>} 托管仓库列表
     */
    async list()
    {
        return [...this.workspaces];
    }

    /**
     * 把一个 Git 工作区加入托管列表。
     *
     * @param {string} repoPath 工作区路径（会被解析成绝对路径）
     * @param {{ repoName?: string, description?: string }} [options] 附加信息；repoName 默认取目录名
     * @returns {Promise<HostedWorkspace>} 新加入的条目
     * @throws {WgError} 校验失败时抛出 WORKSPACE_* 系列错误码
     */
    async add(repoPath, options = {})
    {
        const absolute = path.resolve(repoPath);

        let isDirectory = false;
        try
        {
            const stat = await fs.stat(absolute);
            isDirectory = stat.isDirectory();
        }
        catch (error)
        {
            throw new WgError(ErrorCode.WORKSPACE_NOT_FOUND, `目录不存在：${absolute}`, { cause: error });
        }
        if (!isDirectory)
        {
            throw new WgError(ErrorCode.WORKSPACE_NOT_A_REPOSITORY, `不是目录：${absolute}`);
        }
        if (!(await isGitWorkTree(absolute)))
        {
            throw new WgError(ErrorCode.WORKSPACE_NOT_A_REPOSITORY, `不是 Git 工作区：${absolute}`);
        }

        const repoName = normalizeRepoName(options.repoName ?? path.basename(absolute));
        if (this.workspaces.some((item) => item.repoName === repoName))
        {
            throw new WgError(ErrorCode.WORKSPACE_EXISTS, `已经托管过同名仓库：${repoName}`);
        }

        /** @type {HostedWorkspace} */
        const workspace =
        {
            repoName,
            path: absolute,
            addedAt: new Date().toISOString()
        };

        if (options.description !== undefined && options.description.length > 0)
        {
            workspace.description = options.description;
        }

        try
        {
            const summary = await readRepoSummary(absolute);
            if (summary.remoteUrl !== null)
            {
                workspace.remoteUrl = summary.remoteUrl;
            }
        }
        catch (error)
        {
            this.logger.debug("读取仓库摘要失败（忽略）：%s", error instanceof Error ? error.message : String(error));
        }

        this.workspaces.push(workspace);
        await this.persist();
        return workspace;
    }

    /**
     * 从托管列表移除一项（不删除磁盘上的任何文件）。
     *
     * @param {string} repoName 仓库名
     * @returns {Promise<void>} 移除完成
     */
    async remove(repoName)
    {
        const before = this.workspaces.length;
        this.workspaces = this.workspaces.filter((item) => item.repoName !== repoName);
        if (this.workspaces.length === before)
        {
            throw new WgError(ErrorCode.WORKSPACE_NOT_FOUND, `没有托管名为 ${repoName} 的仓库`);
        }
        await this.persist();
    }

    /**
     * 按仓库名查找托管项。
     *
     * @param {string} repoName 仓库名
     * @returns {Promise<HostedWorkspace | null>} 托管项或 null
     */
    async findByName(repoName)
    {
        return this.workspaces.find((item) => item.repoName === repoName) ?? null;
    }

    /**
     * 按目录路径查找托管项（两侧都解析成绝对路径再比）。
     *
     * @param {string} dirPath 目录路径
     * @returns {Promise<HostedWorkspace | null>} 托管项或 null
     */
    async findByPath(dirPath)
    {
        const absolute = path.resolve(dirPath);
        return this.workspaces.find((item) => path.resolve(item.path) === absolute) ?? null;
    }

    /**
     * 判断本机是否托管了某个仓库。
     *
     * @param {string} repoName 仓库名
     * @returns {Promise<boolean>} 托管时返回 true
     */
    async has(repoName)
    {
        return this.workspaces.some((item) => item.repoName === repoName);
    }

    /**
     * 列出本机托管的仓库名（用于应答 repo.query）。
     *
     * @returns {Promise<string[]>} 仓库名列表
     */
    async names()
    {
        return this.workspaces.map((item) => item.repoName);
    }

    /**
     * 把当前托管列表写回 workspaces.json。
     *
     * @returns {Promise<void>} 写入完成
     */
    async persist()
    {
        await writeJson(this.paths.workspacesFile, { workspaces: [...this.workspaces] });
    }
}

/**
 * 校验仓库名：非空、不含路径分隔符、不是 . 或 ..。
 *
 * @param {string} name 用户给的仓库名
 * @returns {string} 去掉首尾空白后的仓库名
 * @throws {WgError} 不合法时抛 WG_USAGE
 */
function normalizeRepoName(name)
{
    const trimmed = name.trim();
    const invalid = trimmed.length === 0
        || trimmed === "."
        || trimmed === ".."
        || /[\\/\0]/.test(trimmed);

    if (invalid)
    {
        throw new WgError(ErrorCode.USAGE, `仓库名不合法：${name}`);
    }
    return trimmed;
}

/**
 * 校验 workspaces.json 里的一条记录。
 *
 * @param {unknown} raw 原始值
 * @returns {HostedWorkspace | null} 合法记录；不合法返回 null
 */
function validateWorkspace(raw)
{
    if (raw === null || typeof raw !== "object")
    {
        return null;
    }
    const record = /** @type {Record<string, unknown>} */ (raw);
    if (typeof record.repoName !== "string" || typeof record.path !== "string" || typeof record.addedAt !== "string")
    {
        return null;
    }

    /** @type {HostedWorkspace} */
    const workspace =
    {
        repoName: record.repoName,
        path: record.path,
        addedAt: record.addedAt
    };
    if (typeof record.description === "string")
    {
        workspace.description = record.description;
    }
    if (typeof record.remoteUrl === "string")
    {
        workspace.remoteUrl = record.remoteUrl;
    }
    return workspace;
}
