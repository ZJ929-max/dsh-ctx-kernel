import test from "node:test";
import assert from "node:assert/strict";
import { createSqliteLedger } from "../../src/ledger/sqlite.mjs";
import { createMemoryLedger } from "../../src/ledger/memory.mjs";

for (const [name, factory] of [["sqlite", () => createSqliteLedger({ path: ":memory:" })], ["memory", () => createMemoryLedger()]]) {
  test(name + ": same seq+text in different sessions gets different recall ids", () => {
    const ledger = factory();
    const a = ledger.put({ unitSeq: 7, bytes: 3, text: "abc", scope: "session-a" });
    const b = ledger.put({ unitSeq: 7, bytes: 3, text: "abc", scope: "session-b" });
    assert.notEqual(a, b);
    assert.equal(ledger.get(a).text, "abc");
    assert.equal(ledger.get(b).text, "abc");
  });
}
