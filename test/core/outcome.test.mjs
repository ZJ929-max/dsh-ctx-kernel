import test from "node:test";
import assert from "node:assert/strict";
import { planPass } from "../../src/core/engine.mjs";
import { mergePolicy } from "../../src/policy/defaults.mjs";
import { EVENT_KIND, TOOL_KIND } from "../../src/contracts/vocabulary.mjs";

const policy = mergePolicy();
const snap = (events) => ({ events, headSeq: events.at(-1)?.seq ?? 0, usage: { promptTokens: 50000, windowTokens: 1000000 }, host: {} });

function read(seq, path, outcome) {
  return { seq, kind: EVENT_KIND.TOOL_RESULT, bytes: 900, content: { hash: "H" + seq, text: "t" + seq }, tool: { name: "Read", kind: TOOL_KIND.READ, path, outcome } };
}
function write(seq, path, outcome) {
  return { seq, kind: EVENT_KIND.TOOL_RESULT, bytes: 10, content: { hash: "W" + seq, text: "w" }, tool: { name: "Write", kind: TOOL_KIND.WRITE, path, outcome } };
}

test("a failed write does not make an earlier read stale", () => {
  const result = planPass(snap([read(1, "a.ts", "ok"), write(2, "a.ts", "error")]), policy);
  assert.equal(result.status, "empty");
});

test("a failed read is never a candidate", () => {
  const result = planPass(snap([read(1, "a.ts", "error"), write(2, "a.ts", "ok")]), policy);
  assert.equal(result.status, "empty");
});

test("error results can share bytes without becoming duplicate candidates", () => {
  const a = { ...read(1, "a.ts", "error") };
  const b = { ...read(2, "b.ts", "error"), content: { hash: a.content.hash, text: a.content.text } };
  const result = planPass(snap([a, b, write(3, "c.ts", "ok")]), policy);
  assert.equal(result.status, "empty");
});
