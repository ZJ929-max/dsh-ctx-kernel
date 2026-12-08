import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { rmSync } from "node:fs";
import { createSqliteLedger } from "../../src/ledger/sqlite.mjs";
import { commitPlanToSession } from "../../src/adapter/host/dsh.mjs";

function session(id, text) {
  const records = [
    { type: "tool/call", seq: 1, data: { callId: "c1", name: "read", arguments: "{}" } },
    { type: "tool/result", seq: 2, data: { message: { toolCallId: "c1", content: [{ type: "text", text }] } } },
  ];
  const appends = [];
  return {
    id,
    surface: { nodes: [2] },
    seq: 2,
    eventAt: (seq) => records.find((record) => record.seq === seq) ?? null,
    append: (type, data, options) => appends.push({ type, data, options }),
    appends,
  };
}

const plan = {
  status: "ok",
  decisions: [{
    rule: "superseded-reread",
    unitSeq: 2,
    action: "drop",
    freedBytes: 10,
    revertToSeq: 2,
    evidence: {},
    receipt: { text: "[not retained] x" },
  }],
};

test("three sessions writing one sqlite ledger keep distinct entries", async () => {
  const path = join(tmpdir(), "ctxk-concurrent-" + Date.now() + ".sqlite");
  try {
    const ledger = createSqliteLedger({ path });
    const ids = [];
    for (const name of ["a", "b", "c"]) {
      const result = await commitPlanToSession({ session: session("session-" + name, "x".repeat(600)), plan, ledger });
      ids.push(result.receipts[0].recallId);
    }
    assert.equal(new Set(ids).size, 3);
    assert.equal(ledger.count(), 3);
    for (const id of ids) assert.ok(ledger.get(id));
    // Reopen the same file: entries are durable.
    ledger.close();
    const reopened = createSqliteLedger({ path });
    assert.equal(reopened.count(), 3);
    reopened.close();
  } finally {
    rmSync(path, { force: true });
    rmSync(path + "-wal", { force: true });
    rmSync(path + "-shm", { force: true });
  }
});
