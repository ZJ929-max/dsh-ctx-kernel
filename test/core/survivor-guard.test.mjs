import test from "node:test";
import assert from "node:assert/strict";
import { planPass, applyTo } from "../../src/core/engine.mjs";
import { mergePolicy } from "../../src/policy/defaults.mjs";
import { EVENT_KIND, TOOL_KIND } from "../../src/contracts/vocabulary.mjs";

const policy = mergePolicy();

function tool(seq, kind, path, hash, bytes = 900) {
  return { seq, kind: EVENT_KIND.TOOL_RESULT, bytes, content: { hash, text: "t" + seq }, tool: { name: kind, kind, path } };
}
function snap(events) {
  return { events, headSeq: events.at(-1)?.seq ?? 0, usage: { promptTokens: 50000, windowTokens: 1000000 }, host: {} };
}

test("never zeroes a byte-identical group; keeps the latest copy instead", () => {
  // read a@1 => stale (write a@2); read b@4 shares the hash, so duplicate-bytes
  // would drop b@4 in favour of a@1. If both dropped, H1 disappears entirely.
  const events = [
    tool(1, TOOL_KIND.READ, "a.ts", "H1"),
    tool(2, TOOL_KIND.WRITE, "a.ts", "H2", 10),
    tool(4, TOOL_KIND.READ, "b.ts", "H1"),
  ];
  const result = planPass(snap(events), policy);
  const applied = applyTo(result, snap(events));
  const surviving = applied.events.filter((e) => e.content?.hash === "H1");
  assert.ok(surviving.length >= 1, "at least one H1 copy must survive");
  assert.ok(surviving.some((e) => e.seq === 4), "the latest copy is the one kept");
  assert.equal(result.decisions.length, 1, "the stale read is still removed");
  assert.equal(result.decisions[0].unitSeq, 1);
});

test("a single copy may still be dropped by its own proof", () => {
  const events = [tool(1, TOOL_KIND.READ, "a.ts", "H1"), tool(2, TOOL_KIND.WRITE, "a.ts", "H2", 10)];
  const result = planPass(snap(events), policy);
  assert.equal(result.status, "ok");
  assert.equal(result.decisions.length, 1);
});
test("validity-only groups may be deleted entirely and reach a steady state", () => {
  // Two zero-match searches share bytes. Both are worthless, so the guard must
  // not keep one alive for the next pass to delete (no cross-pass oscillation).
  const events = [
    { seq: 0, kind: EVENT_KIND.TOOL_RESULT, bytes: 900, tool: { name: "Grep", kind: TOOL_KIND.SEARCH, path: "a" }, content: { hash: "h", matches: 0, text: "s0" } },
    { seq: 1, kind: EVENT_KIND.TOOL_RESULT, bytes: 900, tool: { name: "Grep", kind: TOOL_KIND.SEARCH, path: "a" }, content: { hash: "h", matches: 0, text: "s1" } },
  ];
  const first = planPass(snap(events), policy);
  assert.equal(first.status, "ok");
  assert.equal(first.decisions.length, 2);
  const applied = applyTo(first, snap(events));
  assert.equal(applied.events.length, 0);
  const second = planPass(snap(applied.events), policy);
  assert.equal(second.status, "empty");
});
