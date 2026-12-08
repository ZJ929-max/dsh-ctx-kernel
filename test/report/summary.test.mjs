import test from "node:test";
import assert from "node:assert/strict";
import { summarize } from "../../src/report/summary.mjs";

test("aggregates passes and ledger entries", () => {
  const evidence = [
    { kind: "pass", applied: false, decisions: 0, freedBytes: 0, at: 1 },
    { kind: "pass", applied: true, decisions: 1, freedBytes: 2835, at: 2, rules: ["superseded-reread"] },
    { kind: "other" },
  ];
  const ledger = [{ recall_id: "recall:a", unit_seq: 23, bytes: 2835 }];
  const result = summarize(evidence, ledger);
  assert.equal(result.passes, 2);
  assert.equal(result.appliedPasses, 1);
  assert.equal(result.decisions, 1);
  assert.equal(result.freedBytes, 2835);
  assert.equal(result.recallEntries, 1);
  assert.equal(result.recallBytes, 2835);
  assert.equal(result.lastAt, 2);
  assert.deepEqual(result.rules, { "superseded-reread": 1 });
});

test("empty inputs produce zeros", () => {
  const result = summarize([], []);
  assert.deepEqual(
    { passes: result.passes, decisions: result.decisions, freedBytes: result.freedBytes },
    { passes: 0, decisions: 0, freedBytes: 0 },
  );
});
