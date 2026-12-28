// @ts-check
/**
 * 托管仓库注册表。
 *
 * 用户把自己的 Git 工作区"托管"给本项目：只登记路径和对外名字（repoName），
 * 项目本身不读写这些目录里的文件，也从不直接修改它们；
 * 同步时一律通过"代执行 git 命令"（见 repos/gitRunner.js）完成。
 *
 * 存储：<home>/workspaces.json，结构为 `{ "workspaces": HostedWorkspace[] }`。
 *
 * 状态：骨架。
 */

import { NotImplementedError } from "../core/errors.js";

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
        throw new NotImplementedError("repos.load");
    }

    /**
     * 列出全部托管仓库。
     *
     * @returns {Promise<HostedWorkspace[]>} 托管仓库列表
     */
    async list()
    {
        throw new NotImplementedError("repos.list");
    }

    /**
     * 把一个 Git 工作区加入托管列表。
     *
     * 校验内容：目录存在、是一个 Git 工作区（git rev-parse --is-inside-work-tree）、
     * repoName 不与已有项重名。
     *
     * @param {string} repoPath 工作区路径（会被解析成绝对路径）
     * @param {{ repoName?: string, description?: string }} [options] 附加信息；repoName 默认取目录名
     * @returns {Promise<HostedWorkspace>} 新加入的条目
     * @throws {import("../core/errors.js").WgError} 校验失败时抛出 WORKSPACE_* 系列错误码
     */
    async add(repoPath, options)
    {
        void repoPath;
        void options;
        throw new NotImplementedError("repos.add");
    }

    /**
     * 从托管列表移除一项（不删除磁盘上的任何文件）。
     *
     * @param {string} repoName 仓库名
     * @returns {Promise<void>} 移除完成
     */
    async remove(repoName)
    {
        void repoName;
        throw new NotImplementedError("repos.remove");
    }

    /**
     * 按仓库名查找托管项。
     *
     * @param {string} repoName 仓库名
     * @returns {Promise<HostedWorkspace | null>} 托管项或 null
     */
    async findByName(repoName)
    {
        void repoName;
        throw new NotImplementedError("repos.findByName");
    }

    /**
     * 判断本机是否托管了某个仓库。
     *
     * @param {string} repoName 仓库名
     * @returns {Promise<boolean>} 托管时返回 true
     */
    async has(repoName)
    {
        void repoName;
        throw new NotImplementedError("repos.has");
    }

    /**
     * 列出本机托管的仓库名（用于应答 repo.query）。
     *
     * @returns {Promise<string[]>} 仓库名列表
     */
    async names()
    {
        throw new NotImplementedError("repos.names");
    }
}
