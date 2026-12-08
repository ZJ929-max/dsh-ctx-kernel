import test from "node:test";
import assert from "node:assert/strict";
import { buildSnapshotFromSession, commitPlanToSession, createSessionToolResolver } from "../../src/adapter/host/dsh.mjs";
import { createToolTable, createPathNormalizer } from "../../src/adapter/mapping.mjs";
import { createMemoryLedger } from "../../src/ledger/memory.mjs";
import { planPass } from "../../src/core/engine.mjs";
import { mergePolicy } from "../../src/policy/defaults.mjs";
import { EVENT_KIND, TOOL_KIND } from "../../src/contracts/vocabulary.mjs";

const policy = mergePolicy();
const bytes = (text) => Buffer.byteLength(text, "utf8");
const hash = (text) => "h" + text.length;
const table = createToolTable([
  { name: "Read", kind: TOOL_KIND.READ, pathFrom: (args) => args?.file },
  { name: "Write", kind: TOOL_KIND.WRITE, pathFrom: (args) => args?.file },
]);

function fakeSession(records) {
  const bySeq = new Map(records.map((record) => [record.seq, record]));
  const appends = [];
  return {
    surface: { nodes: records.map((record) => record.seq) },
    seq: records.at(-1)?.seq ?? 0,
    eventAt: (seq) => bySeq.get(seq) ?? null,
    append: (type, data, options) => { appends.push({ type, data, options }); },
    appends,
  };
}

function toolResult(seq, callId, text, isError = false) {
  return {
    type: "tool/result",
    seq,
    data: {
      message: {
        role: "tool",
        toolCallId: callId,
        isError,
        content: [{ type: "text", text }],
        source: { kind: "tool", callId },
      },
    },
  };
}

const calls = new Map([
  ["c1", { name: "Read", args: { file: "src/a.ts" } }],
  ["c2", { name: "Write", args: { file: "src/a.ts" } }],
]);
const resolveTool = (callId) => calls.get(callId) ?? null;

test("builds a snapshot from a real-shaped session and finds stale reads", () => {
  const session = fakeSession([
    { type: "user/message", seq: 1, data: { message: { content: [] } } },
    toolResult(2, "c1", "a".repeat(600)),
    toolResult(3, "c2", "written"),
  ]);
  const snapshot = buildSnapshotFromSession({
    session, table, resolveTool, estimateBytes: bytes, hashText: hash,
    normalizePath: createPathNormalizer(), usage: { promptTokens: 50000, windowTokens: 1000000 },
  });
  assert.equal(snapshot.events[0].kind, EVENT_KIND.USER);
  assert.equal(snapshot.events[1].tool.outcome, "ok");
  const plan = planPass(snapshot, policy);
  assert.equal(plan.status, "ok");
  assert.equal(plan.decisions[0].unitSeq, 2);
});

test("isError maps to outcome=error and is never a candidate", () => {
  const session = fakeSession([
    toolResult(1, "c1", "boom", true),
    toolResult(2, "c2", "written"),
  ]);
  const snapshot = buildSnapshotFromSession({ session, table, resolveTool, estimateBytes: bytes, usage: { promptTokens: 50000, windowTokens: 1000000 } });
  assert.equal(snapshot.events[0].tool.outcome, "error");
  assert.equal(planPass(snapshot, policy).status, "empty");
});

test("unknown tools are protected, not guessed", () => {
  const session = fakeSession([toolResult(1, "zzz", "x".repeat(600))]);
  const snapshot = buildSnapshotFromSession({ session, table, resolveTool, estimateBytes: bytes, usage: { promptTokens: 50000, windowTokens: 1000000 } });
  assert.equal(snapshot.events[0].kind, EVENT_KIND.SYSTEM);
  assert.equal(snapshot.events[0].protected, true);
});

test("commit writes ledger first, then ordered replace appends preserving callId", async () => {
  const session = fakeSession([
    toolResult(1, "c1", "a".repeat(600)),
    toolResult(2, "c2", "written"),
  ]);
  const snapshot = buildSnapshotFromSession({ session, table, resolveTool, estimateBytes: bytes, hashText: hash, usage: { promptTokens: 50000, windowTokens: 1000000 } });
  const plan = planPass(snapshot, policy);
  const ledger = createMemoryLedger();
  const result = await commitPlanToSession({ session, plan, ledger });
  assert.equal(result.ops.length, 1);
  assert.equal(session.appends.length, 1);
  assert.equal(session.appends[0].type, "tool/result");
  assert.equal(session.appends[0].data.message.toolCallId, "c1");
  assert.match(session.appends[0].data.message.content[0].text, /not retained/);
  assert.match(session.appends[0].data.message.content[0].text, /recall id recall:/);
  assert.equal(session.appends[0].options.surfaceOp.op, "replace");
  assert.equal(ledger.list().length, 1);
});

test("commit refuses a decision that points at a non tool/result event", async () => {
  const session = fakeSession([toolResult(1, "c1", "a".repeat(600)), toolResult(2, "c2", "w")]);
  const snapshot = buildSnapshotFromSession({ session, table, resolveTool, estimateBytes: bytes, hashText: hash, usage: { promptTokens: 50000, windowTokens: 1000000 } });
  const plan = planPass(snapshot, policy);
  const forged = { ...plan, decisions: [{ ...plan.decisions[0], unitSeq: 999 }] };
  await assert.rejects(commitPlanToSession({ session, plan: forged, ledger: createMemoryLedger() }), /non tool\/result/);
});
