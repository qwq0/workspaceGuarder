// @ts-check
import test from "node:test";
import assert from "node:assert/strict";
import { allowInteractive, assertInteractive, forbidInteractive, isInteractiveAllowed } from "../src/core/interactive.js";
import { askLine } from "../src/cli/prompt.js";

test("交互开关：forbid 之后 assertInteractive 与 askLine 都抛 WG_USAGE", async () =>
{
    assert.equal(isInteractiveAllowed(), true);

    forbidInteractive();
    try
    {
        assert.equal(isInteractiveAllowed(), false);
        assert.throws(() => assertInteractive(), (error) => /** @type {any} */ (error).code === "WG_USAGE");
        await assert.rejects(() => askLine("? "), (error) => /** @type {any} */ (error).code === "WG_USAGE");
    }
    finally
    {
        allowInteractive();
    }

    assert.equal(isInteractiveAllowed(), true);
});
