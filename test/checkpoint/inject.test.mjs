import test from "node:test";
import assert from "node:assert/strict";
import { injectAnchors } from "../../src/checkpoint/inject.mjs";

test("appends a section with seq pointers", () => {
  const result = injectAnchors("## 1. 概要\n- 做了 A", [
    { text: "src/core/engine.mjs", seq: 5 },
    { text: "MAX_RETRIES", seq: 9 },
  ]);
  assert.equal(result.added, 2);
  assert.match(result.text, /## 5\. 可召回锚点/);
  assert.match(result.text, /\- \(seq 5\) src\/core\/engine\.mjs/);
  assert.match(result.text, /\- \(seq 9\) MAX_RETRIES/);
});

test("skips anchors already present in the checkpoint text", () => {
  const result = injectAnchors("already mentions src/core/engine.mjs", [{ text: "src/core/engine.mjs", seq: 5 }]);
  assert.equal(result.added, 0);
  assert.equal(result.skipped, 1);
  assert.equal(result.text, "already mentions src/core/engine.mjs");
});

test("respects the character budget", () => {
  const anchors = Array.from({ length: 20 }, (_, i) => ({ text: "src/file-" + i + ".mjs", seq: i }));
  const result = injectAnchors("base", anchors, { maxChars: 120 });
  assert.ok(result.added > 0);
  assert.ok(result.added < 20);
  assert.ok(result.section.length <= 160);
});
