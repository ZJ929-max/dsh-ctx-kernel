import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { apply } from "../../src/plugin.mjs";
import { TOOL_KIND } from "../../src/contracts/vocabulary.mjs";

function fakeCtx() {
  const handlers = new Map();
  return { on: (name, fn) => handlers.set(name, fn), logger: { warn() {} }, handlers };
}

function fakeSession() {
  const records = [
    { type: "tool/call", seq: 1, data: { callId: "c1", name: "read", arguments: JSON.stringify({ file_path: "a.ts" }) } },
    { type: "tool/result", seq: 2, data: { message: { toolCallId: "c1", content: [{ type: "text", text: "a".repeat(600) }] } } },
    { type: "assistant/message", seq: 3, data: { usage: { inputTokens: 1200, cacheReadTokens: 300, totalTokens: 1500 } } },
  ];
  return { surface: { nodes: [2] }, seq: 3, eventAt: (seq) => records.find((r) => r.seq === seq) ?? null, append: () => {} };
}

test("observe pass writes a structured journal entry", async () => {
  const evidence = join(tmpdir(), "ctxk-observe-" + Date.now() + ".jsonl");
  const ctx = fakeCtx();
  try {
    apply(ctx, {
      mode: "observe",
      windowTokens: 1000000,
      evidencePath: evidence,
      tools: [{ name: "read", kind: TOOL_KIND.READ, pathFrom: "file_path" }],
    });
    let nextCalled = false;
    await ctx.handlers.get("agent/pre-step")({ agent: { session: fakeSession() } }, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
    const lines = readFileSync(evidence, "utf8").trim().split("\n").filter(Boolean);
    const rows = lines.map((line) => JSON.parse(line));
    assert.ok(rows.some((row) => row.kind === "mounted"));
    const record = rows.find((row) => row.kind === "pass");
    assert.ok(record);
    assert.equal(record.mode, "observe");
    assert.equal(record.status, "empty");
    assert.equal(record.applied, false);
  } finally {
    rmSync(evidence, { force: true });
  }
});
