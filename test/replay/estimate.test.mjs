import test from "node:test";
import assert from "node:assert/strict";
import { estimateSavings } from "../../src/replay/estimate.mjs";

test("counts only requests after the removal point", () => {
  const records = [
    { seq: 2, type: "tool/result" },
    { seq: 5, type: "assistant/message" },
    { seq: 8, type: "assistant/message" },
    { seq: 9, type: "assistant/message" },
  ];
  const plan = { status: "ok", decisions: [{ unitSeq: 2, freedBytes: 600 }] };
  const result = estimateSavings(records, plan, { bytesPerToken: 4 });
  assert.equal(result.estimatedSavedTokens, 450);
  assert.equal(result.freedBytes, 600);
});

test("blocked or empty plans estimate zero", () => {
  assert.equal(estimateSavings([], { status: "empty", decisions: [] }).estimatedSavedTokens, 0);
  assert.equal(estimateSavings([], { status: "blocked", decisions: [] }).estimatedSavedTokens, 0);
});
