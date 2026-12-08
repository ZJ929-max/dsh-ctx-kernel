import test from "node:test";
import assert from "node:assert/strict";
import { planPass } from "../../src/core/engine.mjs";
import { buildSnapshotFromSession } from "../../src/adapter/host/dsh.mjs";
import { createToolTable, createPathNormalizer } from "../../src/adapter/mapping.mjs";
import { mergePolicy } from "../../src/policy/defaults.mjs";
import { EVENT_KIND, TOOL_KIND } from "../../src/contracts/vocabulary.mjs";

const policy = mergePolicy();
const bytes = (text) => Buffer.byteLength(text, "utf8");
const snap = (events) => ({ events, headSeq: events.at(-1)?.seq ?? 0, usage: { promptTokens: 50000, windowTokens: 1000000 }, host: {} });
const read = (seq, path, text) => {
  const body = text ?? path.padEnd(600, ".");
  return { seq, kind: EVENT_KIND.TOOL_RESULT, bytes: bytes(body), content: { text: body, hash: "h" + path + body.length }, tool: { name: "read", kind: TOOL_KIND.READ, path, outcome: "ok" } };
};
const write = (seq, path) => ({ seq, kind: EVENT_KIND.TOOL_RESULT, bytes: 10, content: { text: "w", hash: "hw" }, tool: { name: "write", kind: TOOL_KIND.WRITE, path, outcome: "ok" } });

test("a write to a different file does not invalidate a read", () => {
  const result = planPass(snap([read(1, "a.ts"), write(2, "b.ts")]), policy);
  assert.equal(result.status, "empty");
});

test("interleaved files only invalidate the written path", () => {
  const result = planPass(snap([
    read(1, "a.ts"), read(2, "b.ts"), write(3, "a.ts"), read(4, "c.ts"),
  ]), policy);
  assert.equal(result.status, "ok");
  assert.deepEqual(result.decisions.map((d) => d.unitSeq), [1]);
});

test("a very large single result is freed with exact byte count", () => {
  const text = "x".repeat(200000);
  const big = { ...snap([read(1, "big.bin", text), write(2, "big.bin")]), usage: { promptTokens: 1000000, windowTokens: 1000000 } };
  const result = planPass(big, policy);
  assert.equal(result.status, "ok");
  assert.equal(result.decisions[0].freedBytes, 200000);
});

test("case-insensitive path policy catches Windows-style variants", () => {
  const table = createToolTable([{ name: "read", kind: TOOL_KIND.READ, pathFrom: "file_path" }]);
  const norm = createPathNormalizer({ caseSensitive: false });
  const session = {
    surface: { nodes: [2, 4] },
    seq: 4,
    eventAt: (seq) => ({
      1: { type: "tool/call", seq: 1, data: { callId: "c1", name: "read", arguments: JSON.stringify({ file_path: "SRC\\A.TS" }) } },
      2: { type: "tool/result", seq: 2, data: { message: { toolCallId: "c1", content: [{ type: "text", text: "x".repeat(600) }] } } },
      3: { type: "tool/call", seq: 3, data: { callId: "c2", name: "read", arguments: JSON.stringify({ file_path: "src\\a.ts" }) } },
      4: { type: "tool/result", seq: 4, data: { message: { toolCallId: "c2", content: [{ type: "text", text: "x".repeat(600) }] } } },
    })[seq] ?? null,
  };
  const snapshot = buildSnapshotFromSession({
    session, table, resolveTool: (id) => ({ name: "read", args: id === "c1" ? { file_path: "SRC\\A.TS" } : { file_path: "src\\a.ts" } }),
    estimateBytes: bytes, hashText: (t) => "h" + t.length, normalizePath: norm,
    usage: { promptTokens: 50000, windowTokens: 1000000 },
  });
  const result = planPass(snapshot, policy);
  assert.equal(result.status, "ok");
  assert.equal(result.decisions[0].rule, "superseded-reread");
});

test("image-only tool results produce zero bytes and are not candidates", () => {
  const table = createToolTable([{ name: "view", kind: TOOL_KIND.OTHER }]);
  const session = {
    surface: { nodes: [1] },
    seq: 1,
    eventAt: (seq) => ({ type: "tool/result", seq, data: { message: { toolCallId: "c1", content: [{ type: "image", data: "..." }] } } }),
  };
  const snapshot = buildSnapshotFromSession({
    session, table, resolveTool: () => ({ name: "view" }), estimateBytes: bytes,
    usage: { promptTokens: 50000, windowTokens: 1000000 },
  });
  assert.equal(snapshot.events[0].bytes, 0);
  assert.equal(planPass(snapshot, policy).status, "empty");
});
