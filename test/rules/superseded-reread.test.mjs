import test from "node:test";
import assert from "node:assert/strict";
import { planPass, applyTo } from "../../src/core/engine.mjs";
import { EVENT_KIND } from "../../src/contracts/vocabulary.mjs";
import { ctxOf, policy, readEvent, snapshot } from "./_helpers.mjs";
import * as rule from "../../src/core/rules/superseded-reread.mjs";

test("superseded-reread drops the earlier of two byte-identical reads", () => {
  const events = [readEvent(1), readEvent(2)];
  const decision = rule.evaluate(events[0], ctxOf(events));
  assert.equal(decision.rule, "superseded-reread");
  assert.equal(decision.unitSeq, 1);
  assert.equal(decision.freedBytes, 900);
  assert.deepEqual(decision.evidence, { path: "src/a.mjs", hash: "h-a", readSeq: 1, laterReadSeq: 2 });
  assert.equal(decision.receipt.text, "[not retained] src/a.mjs — superseded by a byte-identical reread (seq 2)");
});

test("superseded-reread keeps the latest read", () => {
  const events = [readEvent(1), readEvent(2)];
  assert.equal(rule.evaluate(events[1], ctxOf(events)), null);
});

test("superseded-reread does not drop a protected read", () => {
  const events = [readEvent(1, { protected: true }), readEvent(2)];
  assert.equal(rule.evaluate(events[0], ctxOf(events)), null);
});

test("superseded-reread does not drop a read below barBytes", () => {
  const events = [readEvent(1, { bytes: 10 }), readEvent(2)];
  assert.equal(rule.evaluate(events[0], ctxOf(events)), null);
});

test("superseded-reread does not drop when the hash is missing or empty", () => {
  const missing = [readEvent(1, { content: {} }), readEvent(2)];
  assert.equal(rule.evaluate(missing[0], ctxOf(missing)), null);
  const empty = [readEvent(1, { content: { hash: "" } }), readEvent(2, { content: { hash: "" } })];
  assert.equal(rule.evaluate(empty[0], ctxOf(empty)), null);
});

test("superseded-reread does not drop reads whose bytes differ", () => {
  const events = [readEvent(1), readEvent(2, { content: { hash: "h-b" } })];
  assert.equal(rule.evaluate(events[0], ctxOf(events)), null);
});

test("superseded-reread leaves non-read results alone", () => {
  const events = [
    readEvent(1),
    { seq: 2, kind: EVENT_KIND.USER, bytes: 900, content: { hash: "h-a" } },
  ];
  assert.equal(rule.evaluate(events[0], ctxOf(events)), null);
});

test("planPass keeps exactly the latest read of a reread pair", () => {
  const events = [readEvent(1), readEvent(2)];
  const result = planPass(snapshot(events), policy);
  assert.equal(result.status, "ok");
  assert.deepEqual(result.decisions.map((d) => d.unitSeq), [1]);
  const applied = applyTo(result, snapshot(events));
  assert.deepEqual(applied.events.map((e) => e.seq), [2]);
  assert.equal(applied.receipts.length, 1);
});
