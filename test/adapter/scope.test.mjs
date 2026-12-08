import test from "node:test";
import assert from "node:assert/strict";
import { commitPlanToSession } from "../../src/adapter/host/dsh.mjs";
import { createMemoryLedger } from "../../src/ledger/memory.mjs";

function session(id, records) {
  const bySeq = new Map(records.map((record) => [record.seq, record]));
  const appends = [];
  return {
    id,
    surface: { nodes: records.map((record) => record.seq) },
    seq: Math.max(...records.map((record) => record.seq)),
    eventAt: (seq) => bySeq.get(seq) ?? null,
    append: (type, data) => appends.push({ type, data }),
    appends,
  };
}

function plan(targetSeq) {
  return {
    status: "ok",
    decisions: [{
      rule: "superseded-reread",
      unitSeq: targetSeq,
      action: "drop",
      freedBytes: 10,
      revertToSeq: targetSeq,
      evidence: {},
      receipt: { text: "[not retained] x" },
    }],
  };
}

test("two sessions sharing one ledger get distinct recall ids", async () => {
  const ledger = createMemoryLedger();
  const record = (seq) => ({ type: "tool/result", seq, data: { message: { toolCallId: "c", content: [{ type: "text", text: "x" }] } } });

  const a = session("session-a", [record(5)]);
  const b = session("session-b", [record(5)]);

  const first = await commitPlanToSession({ session: a, plan: plan(5), ledger });
  const second = await commitPlanToSession({ session: b, plan: plan(5), ledger });

  assert.notEqual(first.receipts[0].recallId, second.receipts[0].recallId);
  assert.equal(ledger.list().length, 2);
});
