import { createAppContext } from "./src/core/context.js";
import { createDeviceCertificate } from "./src/transport/tls.js";
import { connectSession, listenSessions } from "./src/transport/session.js";

async function makeNode(home, port)
{
    const ctx = await createAppContext({ homeDir: home, logLevel: "warn" });
    const identity = await ctx.identity.ensure();
    const material = await ctx.identity.material();
    const certificate = await createDeviceCertificate(
        { fingerprint: material.fingerprint, privateKeyPem: material.privateKeyPem, publicKeyPem: material.publicKeyPem }
    );
    const self = { fingerprint: material.fingerprint, privateKeyPem: material.privateKeyPem, deviceId: material.deviceId, alias: material.alias, protocolVersion: "1" };
    return { ctx, material, certificate, self, port };
}

const a = await makeNode("/tmp/wg-node-a", 47901);
const b = await makeNode("/tmp/wg-node-b", 47902);
console.log("A:", a.material.fingerprint, "B:", b.material.fingerprint);

const handle = await listenSessions(
    {
        port: a.port, host: "127.0.0.1", self: a.self, certificate: a.certificate, logger: a.ctx.logger,
        onSession: async (session) =>
        {
            console.log("[A] 收到会话，对端:", session.peerFingerprint, "握手信息:", session.peerInfo?.alias);
            // 回答一条 repo.query
            for await (const m of session.messages())
            {
                console.log("[A] 收到消息:", m.type, JSON.stringify(m.payload));
                if (m.type === "repo.query")
                {
                    await session.send("repo.queryResult", { repoName: m.payload.repoName, hosted: false });
                }
                if (m.type === "channel.close") { break; }
            }
            await session.close();
        }
    }
);

const session = await connectSession(
    { host: "127.0.0.1", port: a.port },
    { self: b.self, certificate: b.certificate, expectedFingerprint: a.material.fingerprint, logger: b.ctx.logger }
);
console.log("[B] 握手完成，对方:", session.peerInfo?.fingerprint, session.peerInfo?.alias);

const reply = await session.request("repo.query", { repoName: "demo" }, { expect: ["repo.queryResult"] });
console.log("[B] 收到应答:", reply.type, JSON.stringify(reply.payload));
await session.send("channel.close", { token: "x" });
await session.close();
await handle.close();
console.log("OK");
