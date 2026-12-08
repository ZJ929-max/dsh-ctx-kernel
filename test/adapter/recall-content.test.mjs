import test from "node:test";
import assert from "node:assert/strict";
import { commitPlanToSession } from "../../src/adapter/host/dsh.mjs";
import { createMemoryLedger } from "../../src/ledger/memory.mjs";

test("the ledger stores the removed bytes, not the receipt", async () => {
  const original = "ORIGINAL-TOOL-OUTPUT-" + "x".repeat(600);
  const records = [
    { type: "tool/result", seq: 2, data: { message: { toolCallId: "c1", content: [{ type: "text", text: original }] } } },
  ];
  const appends = [];
  const session = {
    id: "s1",
    surface: { nodes: [2] },
    seq: 2,
    eventAt: (seq) => records.find((record) => record.seq === seq) ?? null,
    append: (type, data, options) => appends.push({ type, data, options }),
    appends,
  };
  const plan = {
    status: "ok",
    decisions: [{
      rule: "superseded-reread",
      unitSeq: 2,
      action: "drop",
      freedBytes: original.length,
      revertToSeq: 2,
      evidence: {},
      receipt: { text: "[not retained] x" },
    }],
  };
  const ledger = createMemoryLedger();
  const result = await commitPlanToSession({ session, plan, ledger });
  const recallId = result.receipts[0].recallId;

  assert.equal(ledger.get(recallId).text, original, "recall returns the removed bytes");
  assert.match(appends[0].data.message.content[0].text, /not retained/, "model sees the receipt");
  assert.match(appends[0].data.message.content[0].text, /recall id recall:/);
});
