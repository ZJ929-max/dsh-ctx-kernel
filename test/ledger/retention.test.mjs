import test from "node:test";
import assert from "node:assert/strict";
import { createSqliteLedger } from "../../src/ledger/sqlite.mjs";

test("drops the oldest entries beyond maxEntries", () => {
  let tick = 0;
  const ledger = createSqliteLedger({ path: ":memory:", maxEntries: 2, now: () => (tick += 1) });
  const first = ledger.put({ unitSeq: 1, bytes: 10, text: "a" });
  const second = ledger.put({ unitSeq: 2, bytes: 10, text: "b" });
  ledger.put({ unitSeq: 3, bytes: 10, text: "c" });
  assert.equal(ledger.count(), 2);
  assert.equal(ledger.get(first), null);
  assert.ok(ledger.get(second));
});

test("maxEntries 0 means unlimited", () => {
  const ledger = createSqliteLedger({ path: ":memory:", maxEntries: 0 });
  for (let i = 0; i < 5; i += 1) ledger.put({ unitSeq: i, bytes: 1, text: "x" + i });
  assert.equal(ledger.count(), 5);
});
