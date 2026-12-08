import test from "node:test";
import assert from "node:assert/strict";
import { assertEvent, assertSnapshot } from "../src/contracts/types.mjs";
import { EVENT_KIND, TOOL_KIND } from "../src/contracts/vocabulary.mjs";

const baseEvent = { seq: 1, kind: EVENT_KIND.TOOL_RESULT, bytes: 900, tool: { name: "Read", kind: TOOL_KIND.READ, path: "a.ts" } };

test("accepts a well-formed tool result", () => {
  assert.equal(assertEvent({ ...baseEvent }).seq, 1);
});

test("rejects unknown event kind", () => {
  assert.throws(() => assertEvent({ ...baseEvent, kind: "mystery" }), /kind is unknown/);
});

test("rejects tool-result without tool metadata", () => {
  assert.throws(() => assertEvent({ seq: 1, kind: EVENT_KIND.TOOL_RESULT, bytes: 10 }), /requires tool metadata/);
});

test("rejects unsorted snapshot", () => {
  assert.throws(
    () => assertSnapshot({
      events: [{ ...baseEvent, seq: 2 }, { ...baseEvent, seq: 1 }],
      headSeq: 2,
      usage: { promptTokens: 10, windowTokens: 100 },
    }),
    /sorted by seq/,
  );
});
