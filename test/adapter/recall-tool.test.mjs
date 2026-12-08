import test from "node:test";
import assert from "node:assert/strict";
import { createRecallTool } from "../../src/adapter/host/recall-tool.mjs";
import { createMemoryLedger } from "../../src/ledger/memory.mjs";

function execFor(sessionId) {
  return { agent: { session: { id: sessionId } } };
}

test("returns the removed text for the current session", async () => {
  const ledger = createMemoryLedger();
  const id = ledger.put({ unitSeq: 1, bytes: 5, text: "hello", scope: "s1" });
  const tool = createRecallTool({ ledger, maxChars: 100 });
  assert.equal(await tool.execute({ recall_id: id }, execFor("s1")), "hello");
});

test("rejects unknown ids and other sessions", async () => {
  const ledger = createMemoryLedger();
  const id = ledger.put({ unitSeq: 1, bytes: 5, text: "hello", scope: "s1" });
  const tool = createRecallTool({ ledger });
  await assert.rejects(tool.execute({ recall_id: "recall:nope" }, execFor("s1")), /unknown recall id/);
  await assert.rejects(tool.execute({ recall_id: id }, execFor("s2")), /different session/);
});

test("truncates oversized entries with a notice", async () => {
  const ledger = createMemoryLedger();
  const id = ledger.put({ unitSeq: 1, bytes: 100, text: "x".repeat(100), scope: "s1" });
  const tool = createRecallTool({ ledger, maxChars: 10 });
  const value = await tool.execute({ recall_id: id }, execFor("s1"));
  assert.ok(value.startsWith("x".repeat(10)));
  assert.match(value, /truncated by ctx-kernel/);
});

test("definition shape is registry-ready", () => {
  const tool = createRecallTool({ ledger: createMemoryLedger() });
  assert.equal(tool.name, "ctx_recall");
  assert.equal(tool.parameters.required[0], "recall_id");
  assert.equal(tool.parameters.additionalProperties, undefined);
  assert.equal(tool.output.schema.type, "string");
  assert.deepEqual(tool.output.render({}, "abc"), [{ type: "text", text: "abc" }]);
});
