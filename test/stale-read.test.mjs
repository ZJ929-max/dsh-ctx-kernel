import test from "node:test";
import assert from "node:assert/strict";
import { planPass, applyTo } from "../src/core/engine.mjs";
import { mergePolicy } from "../src/policy/defaults.mjs";
import { EVENT_KIND, TOOL_KIND } from "../src/contracts/vocabulary.mjs";

const policy = mergePolicy();

function event(seq, overrides = {}) {
  return { seq, kind: EVENT_KIND.TOOL_RESULT, bytes: 900, tool: { name: "Read", kind: TOOL_KIND.READ, path: "a.ts" }, ...overrides };
}

function snapshot(events) {
  return {
    events,
    headSeq: events.at(-1)?.seq ?? 0,
    usage: { promptTokens: 50000, windowTokens: 1000000 },
    host: {},
  };
}

test("drops a read that a later write superseded", () => {
  const snap = snapshot([
    event(1),
    event(2, { tool: { name: "Write", kind: TOOL_KIND.WRITE, path: "a.ts" } }),
    { seq: 3, kind: EVENT_KIND.USER, bytes: 10 },
  ]);
  const result = planPass(snap, policy);
  assert.equal(result.status, "ok");
  assert.equal(result.decisions.length, 1);
  assert.equal(result.decisions[0].rule, "stale-read");
  assert.equal(result.decisions[0].unitSeq, 1);
});

test("keeps a read with no later write", () => {
  const result = planPass(snapshot([event(1), { seq: 2, kind: EVENT_KIND.USER, bytes: 10 }]), policy);
  assert.equal(result.status, "empty");
});

test("applyTo keeps the prefix byte-identical and never drops non-tool events", () => {
  const snap = snapshot([
    { seq: 1, kind: EVENT_KIND.USER, bytes: 5 },
    event(2),
    event(3, { tool: { name: "Write", kind: TOOL_KIND.WRITE, path: "a.ts" } }),
  ]);
  const result = planPass(snap, policy);
  const applied = applyTo(result, snap);
  assert.equal(applied.events.length, 2);
  assert.deepEqual(applied.events.map((e) => e.seq), [1, 3]);
  assert.equal(applied.receipts.length, 1);
  assert.match(applied.receipts[0].text, /not retained/);
});

test("blocks while a compaction pass is in flight", () => {
  const snap = snapshot([event(1), event(2, { tool: { name: "Write", kind: TOOL_KIND.WRITE, path: "a.ts" } })]);
  snap.host.compactionInFlight = true;
  const result = planPass(snap, policy);
  assert.equal(result.status, "blocked");
  assert.ok(result.reasons.includes("compaction-in-flight"));
});
