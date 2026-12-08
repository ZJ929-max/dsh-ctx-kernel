import test from "node:test";
import assert from "node:assert/strict";
import { rebuildSurface, planFromRecords } from "../../src/replay/plan-from-records.mjs";
import { mergePolicy } from "../../src/policy/defaults.mjs";

const bytes = (text) => Buffer.byteLength(text, "utf8");

function records() {
  return [
    { seq: 1, type: "tool/call", data: { callId: "c1", name: "read", arguments: JSON.stringify({ file_path: "big.txt" }) } },
    { seq: 2, type: "tool/result", surfaceOp: "append", data: { message: { toolCallId: "c1", content: [{ type: "text", text: "x".repeat(600) }] } } },
    { seq: 3, type: "tool/call", data: { callId: "c2", name: "read", arguments: JSON.stringify({ file_path: "big.txt" }) } },
    { seq: 4, type: "tool/result", surfaceOp: "append", data: { message: { toolCallId: "c2", content: [{ type: "text", text: "x".repeat(600) }] } } },
    { seq: 5, type: "assistant/message", surfaceOp: "append", data: { usage: { inputTokens: 1000, cacheReadTokens: 500, totalTokens: 1500 } } },
  ];
}

test("rebuilds the surface from append/replace operations", () => {
  const withReplace = [...records(), { seq: 6, type: "tool/result", surfaceOp: { op: "replace", startSeq: 2, endSeq: 2 }, data: { message: { toolCallId: "c1", content: [{ type: "text", text: "receipt" }] } } }];
  assert.deepEqual(rebuildSurface(withReplace), [4, 5, 6]);
  assert.deepEqual(rebuildSurface(withReplace, { preApply: true }), [2, 4, 5]);
});

test("pre-apply replay reproduces the superseded-reread decision", () => {
  const result = planFromRecords(records(), { preApply: true, policy: mergePolicy(), bytes, hash: (text) => "h" + text.length });
  assert.equal(result.plan.status, "ok");
  assert.equal(result.plan.decisions.length, 1);
  assert.equal(result.plan.decisions[0].rule, "superseded-reread");
  assert.equal(result.plan.decisions[0].unitSeq, 2);
});

test("post-apply replay has nothing left to remove", () => {
  const withReplace = [...records(), { seq: 6, type: "tool/result", surfaceOp: { op: "replace", startSeq: 2, endSeq: 2 }, data: { message: { toolCallId: "c1", content: [{ type: "text", text: "receipt" }] } } }];
  const result = planFromRecords(withReplace, { policy: mergePolicy(), bytes, hash: (text) => "h" + text.length });
  assert.equal(result.plan.status, "empty");
});
