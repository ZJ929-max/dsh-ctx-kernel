import test from "node:test";
import assert from "node:assert/strict";
import { planPass, applyTo } from "../../src/core/engine.mjs";
import { EVENT_KIND, TOOL_KIND } from "../../src/contracts/vocabulary.mjs";
import { ctxOf, policy, readEvent, snapshot, toolEvent } from "./_helpers.mjs";
import * as rule from "../../src/core/rules/empty-search-episode.mjs";

function searchEvent(seq, overrides = {}, toolOverrides = {}) {
  return toolEvent(
    seq,
    { name: "Grep", kind: TOOL_KIND.SEARCH, path: "src/a.mjs", ...toolOverrides },
    { matches: 0 },
    overrides,
  );
}

test("empty-search-episode drops a search that returned zero matches", () => {
  const events = [searchEvent(1)];
  const decision = rule.evaluate(events[0], ctxOf(events));
  assert.equal(decision.rule, "empty-search-episode");
  assert.equal(decision.unitSeq, 1);
  assert.equal(decision.freedBytes, 900);
  assert.deepEqual(decision.evidence, { path: "src/a.mjs", matches: 0 });
  assert.equal(decision.receipt.text, "[not retained] search src/a.mjs — 0 matches; target not found");
});

test("empty-search-episode does not drop when matches is undefined", () => {
  const events = [searchEvent(1, { content: {} })];
  assert.equal(rule.evaluate(events[0], ctxOf(events)), null);
});

test("empty-search-episode does not drop when matches is non-zero", () => {
  const events = [searchEvent(1, { content: { matches: 3 } })];
  assert.equal(rule.evaluate(events[0], ctxOf(events)), null);
});

test("empty-search-episode does not drop a protected search", () => {
  const events = [searchEvent(1, { protected: true })];
  assert.equal(rule.evaluate(events[0], ctxOf(events)), null);
});

test("empty-search-episode does not drop a search below barBytes", () => {
  const events = [searchEvent(1, { bytes: 10 })];
  assert.equal(rule.evaluate(events[0], ctxOf(events)), null);
});

test("empty-search-episode ignores non-search results", () => {
  const events = [readEvent(1, { content: { matches: 0 } })];
  assert.equal(rule.evaluate(events[0], ctxOf(events)), null);
});

test("empty-search-episode omits the path when the tool has none", () => {
  const events = [searchEvent(1, {}, { path: undefined })];
  const decision = rule.evaluate(events[0], ctxOf(events));
  assert.equal(decision.receipt.text, "[not retained] search — 0 matches; target not found");
});

test("planPass applies the empty search as a negative fact", () => {
  const events = [
    readEvent(1, { content: { hash: "h-keep" } }),
    searchEvent(2, { bytes: 600 }),
  ];
  const result = planPass(snapshot(events), policy);
  assert.equal(result.status, "ok");
  assert.deepEqual(result.decisions.map((d) => d.unitSeq), [2]);
  const applied = applyTo(result, snapshot(events));
  assert.deepEqual(applied.events.map((e) => e.seq), [1]);
  assert.match(applied.receipts[0].text, /0 matches; target not found/);
});

test("empty-search-episode keeps non-search events in the plan prefix", () => {
  const events = [
    { seq: 1, kind: EVENT_KIND.USER, bytes: 5 },
    searchEvent(2, { bytes: 600 }),
  ];
  const applied = applyTo(planPass(snapshot(events), policy), snapshot(events));
  assert.deepEqual(applied.events.map((e) => e.seq), [1]);
});
