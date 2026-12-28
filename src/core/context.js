// @ts-check
/**
 * 应用上下文装配。
 *
 * CLI 与库调用都从这里拿到同一套服务实例：配置、路径、日志，以及
 * 身份 / 发现 / 配对 / 托管 / 通道 / pull / push 七个服务。
 * 服务之间通过构造函数注入依赖，不互相 import 单例，方便测试替换。
 */

import { resolvePaths } from "../storage/paths.js";
import { loadConfig } from "./config.js";
import { createLogger } from "./logger.js";
import { IdentityService } from "../identity/identityService.js";
import { PeerRegistry } from "../discovery/peerRegistry.js";
import { DiscoveryService } from "../discovery/discoveryService.js";
import { PairingService } from "../pairing/pairingService.js";
import { WorkspaceRegistry } from "../repos/workspaceRegistry.js";
import { ChannelService } from "../transport/channelService.js";
import { PullService } from "../sync/pullService.js";
import { PushService } from "../sync/pushService.js";

/**
 * @typedef {import("../types.js").AppContext} AppContext
 * @typedef {import("./logger.js").LogLevel} LogLevel
 */

/**
 * 创建应用上下文。
 *
 * @param {{ homeDir?: string, logLevel?: LogLevel }} [options] 选项；homeDir 覆盖默认数据目录
 * @returns {Promise<AppContext>} 装配好的上下文
 */
export async function createAppContext(options = {})
{
    const paths = resolvePaths(options.homeDir);
    const config = await loadConfig(paths);
    const logger = createLogger({ level: options.logLevel ?? config.logLevel });

    const identity = new IdentityService({ paths, config, logger });
    const registry = new PeerRegistry({ paths, logger });
    const discovery = new DiscoveryService({ config, logger, identity, registry });
    const pairing = new PairingService({ config, logger, paths, identity, discovery, registry });
    const repos = new WorkspaceRegistry({ paths, logger });
    const channels = new ChannelService({ config, logger, identity, repos });
    const pull = new PullService({ config, logger, identity, discovery, registry, repos, channels });
    const push = new PushService({ config, logger, identity, discovery, registry, repos, channels });

    return {
        config,
        paths,
        logger,
        identity,
        registry,
        discovery,
        pairing,
        repos,
        channels,
        pull,
        push,
        service: null
    };
}
