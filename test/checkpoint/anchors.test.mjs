import test from "node:test";
import assert from "node:assert/strict";
import { extractAnchors, renderAnchors } from "../../src/checkpoint/anchors.mjs";

const events = [
  { seq: 2, content: { text: "read src/core/engine.mjs and --check flag" } },
  { seq: 4, content: { text: "see https://example.com/x and MAX_RETRIES" } },
  { seq: 6, content: { text: "again src/core/engine.mjs" } },
];

test("extracts paths, flags, urls, constants and pins the first seq", () => {
  const anchors = extractAnchors(events);
  const byText = Object.fromEntries(anchors.map((a) => [a.text, a]));
  assert.equal(byText["src/core/engine.mjs"].seq, 2);
  assert.equal(byText["--check"].kind, "flag");
  assert.equal(byText["https://example.com/x"].kind, "url");
  assert.equal(byText["MAX_RETRIES"].kind, "constant");
});

test("dedupes and caps deterministically", () => {
  const anchors = extractAnchors(events, { limits: { maxAnchors: 2 } });
  assert.equal(anchors.length, 2);
  const first = extractAnchors(events, { limits: { maxAnchors: 3 } });
  const second = extractAnchors(events, { limits: { maxAnchors: 3 } });
  assert.deepEqual(first, second);
});

test("renders seq pointers", () => {
  const line = renderAnchors([{ text: "a.ts", seq: 9 }]);
  assert.equal(line, "- (seq 9) a.ts");
});
