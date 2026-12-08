import test from "node:test";
import assert from "node:assert/strict";
import { createSessionToolResolver, buildSnapshotFromSession } from "../../src/adapter/host/dsh.mjs";
import { createToolTable } from "../../src/adapter/mapping.mjs";
import { planPass } from "../../src/core/engine.mjs";
import { mergePolicy } from "../../src/policy/defaults.mjs";
import { TOOL_KIND } from "../../src/contracts/vocabulary.mjs";

const policy = mergePolicy();
const bytes = (text) => Buffer.byteLength(text, "utf8");
const table = createToolTable([
  { name: "Read", kind: TOOL_KIND.READ, pathFrom: (args) => args?.file },
  { name: "Write", kind: TOOL_KIND.WRITE, pathFrom: (args) => args?.file },
]);

function sessionWithCalls() {
  const records = [
    { type: "tool/call", seq: 1, data: { callId: "c1", name: "Read", arguments: JSON.stringify({ file: "a.ts" }) } },
    { type: "tool/call", seq: 2, data: { callId: "c2", name: "Write", arguments: JSON.stringify({ file: "a.ts" }) } },
    { type: "tool/result", seq: 3, data: { message: { toolCallId: "c1", content: [{ type: "text", text: "a".repeat(600) }] } } },
    { type: "tool/result", seq: 4, data: { message: { toolCallId: "c2", content: [{ type: "text", text: "w" }] } } },
  ];
  return {
    surface: { nodes: [3, 4] },
    seq: 4,
    eventAt: (seq) => records.find((record) => record.seq === seq) ?? null,
  };
}

test("resolver pairs tool/result callIds with tool/call names and args", () => {
  const session = sessionWithCalls();
  const resolve = createSessionToolResolver(session);
  assert.equal(resolve("c1").name, "Read");
  assert.equal(resolve("c1").args.file, "a.ts");
  assert.equal(resolve("missing"), null);
});

test("snapshot built with the resolver finds the stale read", () => {
  const session = sessionWithCalls();
  const snapshot = buildSnapshotFromSession({
    session, table, resolveTool: createSessionToolResolver(session), estimateBytes: bytes,
    usage: { promptTokens: 50000, windowTokens: 1000000 },
  });
  assert.equal(snapshot.events.length, 2);
  assert.equal(snapshot.events[0].tool.name, "Read");
  const plan = planPass(snapshot, policy);
  assert.equal(plan.status, "ok");
  assert.equal(plan.decisions[0].unitSeq, 3);
});
