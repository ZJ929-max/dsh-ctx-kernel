import test from "node:test";
import assert from "node:assert/strict";
import { planPass, applyTo } from "../../src/core/engine.mjs";
import { EVENT_KIND, TOOL_KIND } from "../../src/contracts/vocabulary.mjs";
import { ctxOf, policy, readEvent, snapshot, toolEvent } from "./_helpers.mjs";
import * as rule from "../../src/core/rules/duplicate-bytes.mjs";

function writeEvent(seq, overrides = {}) {
  return toolEvent(
    seq,
    { name: "Write", kind: TOOL_KIND.WRITE, path: "src/a.mjs" },
    { hash: "h-dup" },
    overrides,
  );
}

test("duplicate-bytes drops the later copy of identical bytes", () => {
  const events = [
    toolEvent(1, { name: "Read", kind: TOOL_KIND.READ, path: "src/a.mjs" }, { hash: "h-dup" }),
    toolEvent(3, { name: "Read", kind: TOOL_KIND.READ, path: "src/b.mjs" }, { hash: "h-dup" }),
  ];
  const decision = rule.evaluate(events[1], ctxOf(events));
  assert.equal(decision.rule, "duplicate-bytes");
  assert.equal(decision.unitSeq, 3);
  assert.equal(decision.freedBytes, 900);
  assert.deepEqual(decision.evidence, { hash: "h-dup", keptSeq: 1 });
  assert.equal(decision.receipt.text, "[not retained] Read src/b.mjs — duplicate of seq 1 (identical bytes)");
});

test("duplicate-bytes keeps the earliest when a write and a read share bytes", () => {
  const events = [writeEvent(1), readEvent(3, { content: { hash: "h-dup" } })];
  const decision = rule.evaluate(events[1], ctxOf(events));
  assert.equal(decision.unitSeq, 3);
  assert.equal(decision.evidence.keptSeq, 1);
  assert.equal(rule.evaluate(events[0], ctxOf(events)), null);
});

test("duplicate-bytes does not drop when the candidate seq equals the keeper seq", () => {
  const events = [toolEvent(5, { name: "Read", kind: TOOL_KIND.READ, path: "src/a.mjs" }, { hash: "h-dup" })];
  assert.equal(rule.evaluate(events[0], ctxOf(events)), null);
});

test("duplicate-bytes does not drop a protected result", () => {
  const events = [writeEvent(1), readEvent(3, { content: { hash: "h-dup" }, protected: true })];
  assert.equal(rule.evaluate(events[1], ctxOf(events)), null);
});

test("duplicate-bytes does not drop a result below barBytes", () => {
  const events = [writeEvent(1), readEvent(3, { content: { hash: "h-dup" }, bytes: 10 })];
  assert.equal(rule.evaluate(events[1], ctxOf(events)), null);
});

test("duplicate-bytes does not drop when the hash is missing or empty", () => {
  const missing = [writeEvent(1), readEvent(3, { content: {} })];
  assert.equal(rule.evaluate(missing[1], ctxOf(missing)), null);
  const empty = [writeEvent(1), readEvent(3, { content: { hash: "" } })];
  assert.equal(rule.evaluate(empty[1], ctxOf(empty)), null);
});

test("duplicate-bytes defers a reread pair to superseded-reread", () => {
  const events = [readEvent(1), readEvent(2)];
  assert.equal(rule.evaluate(events[1], ctxOf(events)), null);
});

test("duplicate-bytes drops only the later copy in a plan", () => {
  const events = [
    { seq: 1, kind: EVENT_KIND.USER, bytes: 5 },
    writeEvent(2),
    readEvent(4, { content: { hash: "h-dup" } }),
  ];
  const result = planPass(snapshot(events), policy);
  assert.equal(result.status, "ok");
  assert.deepEqual(result.decisions.map((d) => d.unitSeq), [4]);
  assert.equal(result.freedBytes, 900);
  const applied = applyTo(result, snapshot(events));
  assert.deepEqual(applied.events.map((e) => e.seq), [1, 2]);
});
