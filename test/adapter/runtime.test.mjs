import test from "node:test";
import assert from "node:assert/strict";
import { runPass } from "../../src/adapter/host/runtime.mjs";
import { createToolTable, createPathNormalizer } from "../../src/adapter/mapping.mjs";
import { createMemoryLedger } from "../../src/ledger/memory.mjs";
import { createSqliteLedger } from "../../src/ledger/sqlite.mjs";
import { mergePolicy } from "../../src/policy/defaults.mjs";
import { TOOL_KIND } from "../../src/contracts/vocabulary.mjs";

const policy = mergePolicy();
const bytes = (text) => Buffer.byteLength(text, "utf8");
const hash = (text) => "h" + text.length;
const table = createToolTable([
  { name: "Read", kind: TOOL_KIND.READ, pathFrom: (args) => args?.file },
  { name: "Write", kind: TOOL_KIND.WRITE, pathFrom: (args) => args?.file },
]);
const calls = new Map([["c1", { name: "Read", args: { file: "a.ts" } }], ["c2", { name: "Write", args: { file: "a.ts" } }]]);
const resolveTool = (id) => calls.get(id) ?? null;

function fakeSession() {
  const records = [
    { type: "tool/result", seq: 1, data: { message: { toolCallId: "c1", content: [{ type: "text", text: "a".repeat(600) }], source: { callId: "c1" } } } },
    { type: "tool/result", seq: 2, data: { message: { toolCallId: "c2", content: [{ type: "text", text: "w" }], source: { callId: "c2" } } } },
  ];
  const appends = [];
  return {
    surface: { nodes: [1, 2] },
    seq: 2,
    eventAt: (seq) => records.find((record) => record.seq === seq) ?? null,
    append: (type, data, options) => appends.push({ type, data, options }),
    appends,
  };
}

const deps = (session, ledger) => ({
  session, ledger, policy, table, resolveTool, estimateBytes: bytes, hashText: hash,
  normalizePath: createPathNormalizer(), usage: { promptTokens: 50000, windowTokens: 1000000 },
});

test("observe mode never writes", async () => {
  const session = fakeSession();
  const result = await runPass({ ...deps(session, createMemoryLedger()), mode: "observe" });
  assert.equal(result.status, "ok");
  assert.equal(result.applied, false);
  assert.equal(session.appends.length, 0);
});

test("apply mode writes replacements and mints receipts", async () => {
  const session = fakeSession();
  const ledger = createMemoryLedger();
  const result = await runPass({ ...deps(session, ledger), mode: "apply" });
  assert.equal(result.applied, true);
  assert.equal(session.appends.length, 1);
  assert.equal(ledger.list().length, 1);
});

test("blocked plans never write even in apply mode", async () => {
  const session = fakeSession();
  const result = await runPass({ ...deps(session, createMemoryLedger()), mode: "apply", compactionInFlight: true });
  assert.equal(result.status, "blocked");
  assert.equal(result.applied, false);
  assert.equal(session.appends.length, 0);
});

test("sqlite ledger round-trips entries", () => {
  const ledger = createSqliteLedger({ path: ":memory:" });
  const id = ledger.put({ unitSeq: 7, bytes: 3, text: "abc" });
  const row = ledger.get(id);
  assert.equal(row.text, "abc");
  assert.equal(row.unitSeq, 7);
  assert.equal(ledger.count(), 1);
});

test("runtime rejects an unknown mode", async () => {
  await assert.rejects(runPass({ ...deps(fakeSession(), createMemoryLedger()), mode: "yolo" }), /invalid mode/);
});
