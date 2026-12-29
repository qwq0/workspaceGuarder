// @ts-check
import test from "node:test";
import assert from "node:assert/strict";
import { ErrorCode } from "../src/core/errors.js";
import { createLogger } from "../src/core/logger.js";
import { computeFingerprint } from "../src/identity/fingerprint.js";
import { generateKeyPair } from "../src/identity/keys.js";
import { connectSession, listenSessions } from "../src/transport/session.js";
import { createDeviceCertificate } from "../src/transport/tls.js";

const logger = createLogger({ level: "silent" });

/**
 * 造一份身份 + 传输层材料。
 *
 * @returns {Promise<{ fingerprint: string, self: import("../src/transport/session.js").SelfMaterial, certificate: Awaited<ReturnType<typeof createDeviceCertificate>> }>} 身份
 */
async function identity()
{
    const pair = generateKeyPair();
    const fingerprint = computeFingerprint(pair.publicKeyDer);
    const certificate = await createDeviceCertificate(
        { fingerprint, privateKeyPem: pair.privateKeyPem, publicKeyPem: pair.publicKeyPem }
    );

    return {
        fingerprint,
        self:
        {
            fingerprint,
            publicKeyPem: pair.publicKeyPem,
            privateKeyPem: pair.privateKeyPem,
            deviceId: "test",
            alias: "t",
            protocolVersion: "1"
        },
        certificate
    };
}

test("TLS 会话：双向握手成功、指纹一致、能收发一条消息", { timeout: 20_000 }, async () =>
{
    const a = await identity();
    const b = await identity();

    const server = await listenSessions(
        {
            port: 0,
            host: "127.0.0.1",
            self: a.self,
            certificate: a.certificate,
            logger,
            onSession: async (session) =>
            {
                const message = await session.next(5000);
                const repoName = typeof message.payload.repoName === "string" ? message.payload.repoName : "";
                await session.send("repo.queryResult", { repoName, hosted: true });
                await session.close();
            }
        }
    );

    try
    {
        const client = await connectSession(
            { host: "127.0.0.1", port: server.port },
            { self: b.self, certificate: b.certificate, expectedFingerprint: a.fingerprint, logger }
        );

        assert.equal(client.peerInfo?.fingerprint, a.fingerprint);
        assert.equal(client.peerInfo?.alias, "t");

        await client.send("repo.query", { repoName: "demo" });
        const reply = await client.next(5000);

        assert.equal(reply.type, "repo.queryResult");
        assert.equal(reply.payload.hosted, true);

        await client.close();
    }
    finally
    {
        await server.close();
    }
});

test("TLS 会话：期望指纹和对方证书不符 → WG_PEER_IDENTITY_MISMATCH", { timeout: 20_000 }, async () =>
{
    const a = await identity();
    const b = await identity();
    const wrong = await identity();

    const server = await listenSessions(
        {
            port: 0,
            host: "127.0.0.1",
            self: a.self,
            certificate: a.certificate,
            logger,
            onSession: async (session) => await session.close()
        }
    );

    try
    {
        await assert.rejects(
            () => connectSession(
                { host: "127.0.0.1", port: server.port },
                { self: b.self, certificate: b.certificate, expectedFingerprint: wrong.fingerprint, logger }
            ),
            (error) => /** @type {any} */ (error).code === ErrorCode.PEER_IDENTITY_MISMATCH
        );
    }
    finally
    {
        await server.close();
    }
});
