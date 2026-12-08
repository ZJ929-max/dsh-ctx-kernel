import test from "node:test";
import assert from "node:assert/strict";
import { createToolTable, createPathNormalizer, createSnapshotBuilder } from "../../src/adapter/mapping.mjs";
import { planPass } from "../../src/core/engine.mjs";
import { mergePolicy } from "../../src/policy/defaults.mjs";
import { EVENT_KIND, TOOL_KIND } from "../../src/contracts/vocabulary.mjs";

const policy = mergePolicy();
const bytes = (text) => Buffer.byteLength(text, "utf8");
const hash = (text) => "h" + text.length;
const paths = createPathNormalizer({ caseSensitive: false });

function table() {
  return createToolTable([
    { name: "Read", kind: TOOL_KIND.READ, pathFrom: (args) => args?.file },
    { name: "Write", kind: TOOL_KIND.WRITE, pathFrom: (args) => args?.file },
    { name: "Grep", kind: TOOL_KIND.SEARCH, pathFrom: (args) => args?.path },
  ]);
}

test("unknown tools are skipped, not guessed", () => {
  const b = createSnapshotBuilder({ table: table(), hashText: hash, estimateBytes: bytes, normalizePath: paths });
  assert.deepEqual(b.addToolResult({ seq: 1, name: "Shell", args: {}, text: "x" }), { ok: false, reason: "unknown-tool" });
});

test("paths are normalized and tool kinds come from the table", () => {
  const b = createSnapshotBuilder({ table: table(), hashText: hash, estimateBytes: bytes, normalizePath: paths });
  const added = b.addToolResult({ seq: 1, name: "Read", args: { file: "SRC\\A.TS" }, text: "abc" });
  assert.equal(added.event.tool.path, "src/a.ts");
  assert.equal(added.event.tool.kind, TOOL_KIND.READ);
  assert.equal(added.event.bytes, 3);
});

test("error outcomes are preserved and never become candidates", () => {
  const b = createSnapshotBuilder({ table: table(), hashText: hash, estimateBytes: bytes, normalizePath: paths });
  b.addToolResult({ seq: 1, name: "Read", args: { file: "a.ts" }, text: "boom", outcome: "error" });
  b.addToolResult({ seq: 2, name: "Write", args: { file: "a.ts" }, text: "ok" });
  const snap = b.build({ headSeq: 2, promptTokens: 50000, windowTokens: 1000000 });
  assert.equal(snap.events[0].tool.outcome, "error");
  assert.equal(planPass(snap, policy).status, "empty");
});

test("builder rejects out-of-order or duplicate seq", () => {
  const b = createSnapshotBuilder({ table: table(), hashText: hash, estimateBytes: bytes, normalizePath: paths });
  b.addToolResult({ seq: 2, name: "Read", args: { file: "a" }, text: "x" });
  assert.throws(() => b.addToolResult({ seq: 2, name: "Read", args: { file: "b" }, text: "y" }), /strictly increasing/);
});

test("snapshot builder output is accepted by the engine", () => {
  const b = createSnapshotBuilder({ table: table(), hashText: hash, estimateBytes: bytes, normalizePath: paths });
  b.addToolResult({ seq: 1, name: "Read", args: { file: "a.ts" }, text: "a".repeat(600) });
  b.addToolResult({ seq: 2, name: "Write", args: { file: "a.ts" }, text: "b" });
  const snap = b.build({ headSeq: 2, promptTokens: 50000, windowTokens: 1000000 });
  const plan = planPass(snap, policy);
  assert.equal(plan.status, "ok");
  assert.equal(plan.decisions[0].unitSeq, 1);
});
