import test from "node:test";
import assert from "node:assert/strict";
import { compareRecords } from "../../src/replay/compare.mjs";

const step = (seq, input, cacheRead, total) => ({ type: "assistant/message", seq, data: { usage: { inputTokens: input, cacheReadTokens: cacheRead, totalTokens: total, outputTokens: 1 } } });

test("reports totals and per-step deltas", () => {
  const left = [step(2, 100, 900, 1000), step(5, 50, 950, 1000)];
  const right = [step(2, 80, 900, 980), step(5, 40, 950, 990)];
  const result = compareRecords(left, right);
  assert.equal(result.left.totalTokens, 2000);
  assert.equal(result.right.totalTokens, 1970);
  assert.equal(result.deltas[0].deltaTotal, -20);
  assert.equal(result.deltas[1].deltaCacheRead, 0);
});

test("handles different step counts", () => {
  const result = compareRecords([step(2, 1, 1, 2)], []);
  assert.equal(result.deltas.length, 1);
  assert.equal(result.deltas[0].right, null);
});
