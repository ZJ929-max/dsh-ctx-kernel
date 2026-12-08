import test from "node:test";
import assert from "node:assert/strict";
import { planToOps, assertOps } from "../../src/adapter/ops.mjs";
import { planPass } from "../../src/core/engine.mjs";
import { mergePolicy } from "../../src/policy/defaults.mjs";
import { EVENT_KIND, TOOL_KIND } from "../../src/contracts/vocabulary.mjs";

const policy = mergePolicy();
function snap(events) {
  return { events, headSeq: events.at(-1)?.seq ?? 0, usage: { promptTokens: 50000, windowTokens: 1000000 }, host: {} };
}
const read = (seq) => ({ seq, kind: EVENT_KIND.TOOL_RESULT, bytes: 900, content: { text: "x", hash: "H" + seq }, tool: { name: "Read", kind: TOOL_KIND.READ, path: "a.ts" } });
const write = (seq) => ({ seq, kind: EVENT_KIND.TOOL_RESULT, bytes: 10, tool: { name: "Write", kind: TOOL_KIND.WRITE, path: "a.ts" } });

test("ok plan projects to ordered replace ops", () => {
  const plan = planPass(snap([read(1), write(2)]), policy);
  const projected = planToOps(plan);
  assert.equal(projected.status, "ok");
  assert.equal(projected.ops.length, 1);
  assert.equal(projected.ops[0].op, "replace");
  assert.equal(projected.ops[0].seq, 1);
  assert.match(projected.ops[0].text, /not retained/);
  assertOps(projected.ops);
});

test("ledger-minted recall ids flow into ops", () => {
  const plan = planPass(snap([read(1), write(2)]), policy);
  const projected = planToOps(plan, { receiptsBySeq: new Map([[1, { text: "minted", recallId: "recall:abc" }]]) });
  assert.equal(projected.ops[0].text, "minted");
  assert.equal(projected.ops[0].recallId, "recall:abc");
  assert.equal(projected.ops[0].receipt.recallId, "recall:abc");
});

test("non-ok plan yields no ops", () => {
  const projected = planToOps({ status: "blocked", decisions: [], reasons: ["x"] });
  assert.equal(projected.ops.length, 0);
});

test("assertOps rejects unsorted or empty receipts", () => {
  assert.throws(() => assertOps([{ op: "replace", seq: 2, text: "a" }, { op: "replace", seq: 2, text: "b" }]), /strictly increasing/);
  assert.throws(() => assertOps([{ op: "replace", seq: 1, text: "" }]), /receipt text/);
});
