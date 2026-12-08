import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { apply } from "../../src/plugin.mjs";
import { TOOL_KIND } from "../../src/contracts/vocabulary.mjs";

function fakeCtx() {
  const handlers = new Map();
  return { on: (name, fn) => handlers.set(name, fn), handlers, logger: { warn() {} } };
}

function fakeSession() {
  const text = "x".repeat(600);
  const records = [
    { type: "tool/call", seq: 1, data: { callId: "c1", name: "read", arguments: JSON.stringify({ file_path: "a.ts" }) } },
    { type: "tool/result", seq: 2, data: { message: { toolCallId: "c1", content: [{ type: "text", text }] } } },
    { type: "tool/call", seq: 3, data: { callId: "c2", name: "read", arguments: JSON.stringify({ file_path: "a.ts" }) } },
    { type: "tool/result", seq: 4, data: { message: { toolCallId: "c2", content: [{ type: "text", text }] } } },
    { type: "assistant/message", seq: 5, data: { usage: { inputTokens: 1000, outputTokens: 10 } } },
  ];
  const appends = [];
  return {
    id: "session-apply",
    surface: { nodes: [2, 4] },
    seq: 5,
    eventAt: (seq) => records.find((record) => record.seq === seq) ?? null,
    append: (type, data, options) => appends.push({ type, data, options }),
    appends,
  };
}

test("apply mode replaces the earlier duplicate read through the plugin", async () => {
  const evidence = join(tmpdir(), "ctxk-apply-" + Date.now() + ".jsonl");
  try {
    const ctx = fakeCtx();
    const tools = [];
    ctx.tools = { register: (tool) => tools.push(tool) };
    apply(ctx, {
      mode: "apply",
      windowTokens: 1000000,
      evidencePath: evidence,
      tools: [{ name: "read", kind: TOOL_KIND.READ, pathFrom: "file_path" }],
    });
    const session = fakeSession();
    let nextCalled = false;
    await ctx.handlers.get("agent/pre-step")({ agent: { session } }, () => { nextCalled = true; });

    assert.equal(nextCalled, true);
    assert.equal(session.appends.length, 1);
    const appended = session.appends[0];
    assert.equal(appended.type, "tool/result");
    assert.deepEqual(appended.options.surfaceOp, { op: "replace", startSeq: 2, endSeq: 2 });
    assert.deepEqual(appended.options.sourceEventSeqs, [2]);
    assert.equal(appended.data.message.toolCallId, "c1");
    assert.match(appended.data.message.content[0].text, /not retained/);
    assert.match(appended.data.message.content[0].text, /recall id recall:/);

    const rows = readFileSync(evidence, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    const row = rows.find((entry) => entry.kind === "pass");
    assert.equal(row.applied, true);

    // The registered recall tool must return the bytes this pass removed.
    assert.equal(tools.length, 1);
    const recallId = row.recallIds[0];
    const recovered = await tools[0].execute({ recall_id: recallId }, { agent: { session: { id: "session-apply" } } });
    assert.equal(recovered, "x".repeat(600));
    assert.deepEqual(row.rules, ["superseded-reread"]);
    assert.equal(row.recallIds.length, 1);
    assert.match(row.recallIds[0], /^recall:/);
  } finally {
    rmSync(evidence, { force: true });
  }
});
