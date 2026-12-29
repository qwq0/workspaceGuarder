// @ts-check
import test from "node:test";
import assert from "node:assert/strict";
import { ErrorCode } from "../src/core/errors.js";
import { classifyCandidates, selectCandidate } from "../src/sync/peerSelector.js";

/**
 * @param {string} fingerprint 指纹
 * @returns {import("../src/types.js").SyncCandidate} 候选
 */
function candidate(fingerprint)
{
    return { fingerprint, alias: fingerprint, repoName: "demo", host: "10.0.0.5", port: 47811 };
}

test("候选分类：0 / 1 / 多个", () =>
{
    const none = classifyCandidates([]);
    assert.equal(none.status, "none");
    assert.equal(none.selected, null);

    const single = classifyCandidates([candidate("WG-AAAAA-AAAAA-AAAAA-AAAAA")]);
    assert.equal(single.status, "single");
    assert.equal(single.selected?.fingerprint, "WG-AAAAA-AAAAA-AAAAA-AAAAA");

    const ambiguous = classifyCandidates([candidate("WG-AAAAA-AAAAA-AAAAA-AAAAA"), candidate("WG-BBBBB-BBBBB-BBBBB-BBBBB")]);
    assert.equal(ambiguous.status, "ambiguous");
    assert.equal(ambiguous.selected, null);
    assert.equal(ambiguous.candidates.length, 2);
});

test("选择：没有候选 → WG_NO_PEER_HAS_REPO", async () =>
{
    await assert.rejects(
        () => selectCandidate([]),
        (error) => error instanceof Error && "code" in error && error.code === ErrorCode.NO_PEER_HAS_REPO
    );
});

test("选择：唯一候选直接用", async () =>
{
    const only = candidate("WG-AAAAA-AAAAA-AAAAA-AAAAA");
    const chosen = await selectCandidate([only]);

    assert.deepEqual(chosen, only);
});

test("选择：多个候选且没有回调 → WG_AMBIGUOUS_PEER 且带候选列表", async () =>
{
    const list = [candidate("WG-AAAAA-AAAAA-AAAAA-AAAAA"), candidate("WG-BBBBB-BBBBB-BBBBB-BBBBB")];

    await assert.rejects(
        () => selectCandidate(list),
        (error) =>
        {
            assert.ok(error instanceof Error && "code" in error);
            assert.equal(error.code, ErrorCode.AMBIGUOUS_PEER);
            assert.equal(/** @type {any} */ (error).extra.candidates.length, 2);
            return true;
        }
    );
});

test("选择：多个候选时用回调挑一个；回调返回 null → WG_ABORTED", async () =>
{
    const list = [candidate("WG-AAAAA-AAAAA-AAAAA-AAAAA"), candidate("WG-BBBBB-BBBBB-BBBBB-BBBBB")];
    const chosen = await selectCandidate(list, { choose: async (items) => items[1] });
    assert.equal(chosen.fingerprint, "WG-BBBBB-BBBBB-BBBBB-BBBBB");

    await assert.rejects(
        () => selectCandidate(list, { choose: async () => null }),
        (error) => error instanceof Error && "code" in error && error.code === ErrorCode.ABORTED
    );
});
