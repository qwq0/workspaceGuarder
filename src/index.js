// @ts-check
/**
 * workspaceGuarder 公共库入口。
 *
 * CLI 只负责参数解析与结果渲染；全部业务能力都由这里的导出模块提供，
 * 因此别的 Node.js 程序可以把本项目当作库来用（见 doc/api.md）。
 */

export { createAppContext } from "./core/context.js";
export { ErrorCode, WgError, NotImplementedError, isWgError } from "./core/errors.js";
export { createLogger } from "./core/logger.js";
export { DEFAULT_CONFIG, PROTOCOL_VERSION, loadConfig, normalizeConfig, saveConfig } from "./core/config.js";

export { DEFAULT_HOME_DIR_NAME, HOME_DIR_ENV, resolvePaths } from "./storage/paths.js";
export { readJson, writeJson } from "./storage/jsonStore.js";

export { computeFingerprint, formatFingerprint, isValidFingerprint, normalizeFingerprint } from "./identity/fingerprint.js";
export { SHORT_HASH_HEX_LENGTH, SHORT_HASH_LOOKBACK_MAX_SECONDS, SHORT_HASH_TIME_STEP_SECONDS, computeShortHash, currentShortHash, isShortHashShaped, stepStartMs, timeStepAt, verifyShortHash } from "./identity/shortHash.js";
export { exportPublicKeyDer, generateKeyPair, importPrivateKey, importPublicKey, normalizePublicKeyBytes, signMessage, verifyMessage } from "./identity/keys.js";
export { IdentityService } from "./identity/identityService.js";

export { MdnsAdvertiser, MdnsBrowser } from "./discovery/mdns.js";
export { PeerRegistry } from "./discovery/peerRegistry.js";
export { DiscoveryService } from "./discovery/discoveryService.js";

export { MessageType, assertMessage, createErrorMessage, createMessage } from "./protocol/messages.js";
export { decodeMessage, encodeMessage, readMessages } from "./protocol/framing.js";

export { ChannelService } from "./transport/channelService.js";
export { Session, connectSession, listenSessions } from "./transport/session.js";
export { createClientTlsOptions, createDeviceCertificate, createServerTlsOptions, verifyPeerCertificate } from "./transport/tls.js";

export { dispatch, toErrorResult } from "./service/kernel.js";
export { ipcEndpointOf, isServiceRunning, sendRequest, startIpcServer } from "./service/ipc.js";
export { ServiceHost } from "./service/serviceHost.js";
export { invoke, tryInvokeOverIpc } from "./service/serviceClient.js";

export { buildSystemServiceRequest, detectBackend, installSystemService, planSystemServiceInstall, systemServiceStatus, uninstallSystemService } from "./system/index.js";

export { PairingService } from "./pairing/pairingService.js";

export { WorkspaceRegistry } from "./repos/workspaceRegistry.js";
export { isGitWorkTree, pullFromChannel, readRepoSummary, runGit } from "./repos/gitRunner.js";

export { classifyCandidates, selectCandidate } from "./sync/peerSelector.js";
export { PullService } from "./sync/pullService.js";
export { PushService } from "./sync/pushService.js";
