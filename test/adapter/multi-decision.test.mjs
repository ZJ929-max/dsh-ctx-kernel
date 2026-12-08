import test from "node:test";
import assert from "node:assert/strict";
import { buildSnapshotFromSession, commitPlanToSession } from "../../src/adapter/host/dsh.mjs";
import { createToolTable } from "../../src/adapter/mapping.mjs";
import { createMemoryLedger } from "../../src/ledger/memory.mjs";
import { planPass } from "../../src/core/engine.mjs";
import { mergePolicy } from "../../src/policy/defaults.mjs";
import { TOOL_KIND } from "../../src/contracts/vocabulary.mjs";

const policy = mergePolicy();
const bytes = (text) => Buffer.byteLength(text, "utf8");
const table = createToolTable([{ name: "read", kind: TOOL_KIND.READ, pathFrom: "file_path" }]);

function sessionWithPairs() {
  const mk = (seq, callId, file, text) => [
    { type: "tool/call", seq: seq - 1, data: { callId, name: "read", arguments: JSON.stringify({ file_path: file }) } },
    { type: "tool/result", seq, data: { message: { toolCallId: callId, content: [{ type: "text", text }] } } },
  ];
  const records = [
    ...mk(2, "a1", "a.ts", "A".repeat(600)),
    ...mk(4, "a2", "a.ts", "A".repeat(600)),
    ...mk(6, "b1", "b.ts", "B".repeat(600)),
    ...mk(8, "b2", "b.ts", "B".repeat(600)),
    { type: "assistant/message", seq: 9, data: { usage: { inputTokens: 1000, outputTokens: 10 } } },
  ];
  const appends = [];
  return {
    id: "s-multi",
    surface: { nodes: [2, 4, 6, 8] },
    seq: 9,
    eventAt: (seq) => records.find((record) => record.seq === seq) ?? null,
    append: (type, data, options) => appends.push({ type, data, options }),
    appends,
  };
}

test("commits multiple decisions in ascending seq order with distinct receipts", async () => {
  const session = sessionWithPairs();
  const snapshot = buildSnapshotFromSession({
    session, table,
    resolveTool: (callId) => ({ name: "read", args: { file_path: callId.startsWith("a") ? "a.ts" : "b.ts" } }),
    estimateBytes: bytes, hashText: (text) => "h" + text[0] + text.length,
    usage: { promptTokens: 100000, windowTokens: 1000000 },
  });
  const plan = planPass(snapshot, policy);
  assert.equal(plan.status, "ok");
  assert.deepEqual(plan.decisions.map((decision) => decision.unitSeq), [2, 6]);

  const ledger = createMemoryLedger();
  const result = await commitPlanToSession({ session, plan, ledger });
  assert.equal(session.appends.length, 2);
  assert.deepEqual(session.appends.map((append) => append.options.surfaceOp.startSeq), [2, 6]);
  assert.notEqual(result.receipts[0].recallId, result.receipts[1].recallId);
  assert.equal(ledger.list().length, 2);
  assert.equal(ledger.get(result.receipts[0].recallId).text, "A".repeat(600));
  assert.equal(ledger.get(result.receipts[1].recallId).text, "B".repeat(600));
});
test("a failing second append leaves the first applied and both receipts in the ledger", async () => {
  const session = sessionWithPairs();
  let calls = 0;
  const originalAppend = session.append;
  session.append = (type, data, options) => {
    calls += 1;
    if (calls === 2) throw new Error("host refused second append");
    originalAppend(type, data, options);
  };
  const snapshot = buildSnapshotFromSession({
    session, table,
    resolveTool: (callId) => ({ name: "read", args: { file_path: callId.startsWith("a") ? "a.ts" : "b.ts" } }),
    estimateBytes: bytes, hashText: (text) => "h" + text[0] + text.length,
    usage: { promptTokens: 100000, windowTokens: 1000000 },
  });
  const plan = planPass(snapshot, policy);
  const ledger = createMemoryLedger();
  await assert.rejects(commitPlanToSession({ session, plan, ledger }), /host refused second append/);
  assert.equal(session.appends.length, 1, "first replace is applied");
  assert.equal(ledger.list().length, 2, "both receipts were minted before applying");
});
