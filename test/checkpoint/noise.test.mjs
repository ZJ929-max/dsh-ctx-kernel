import test from "node:test";
import assert from "node:assert/strict";
import { extractAnchors } from "../../src/checkpoint/anchors.mjs";

const realistic = [
  "error: cannot open C:\\repo\\src\\adapter\\host\\dsh.mjs",
  "try --strict-window and set MAX_RETRIES=3; see https://example.com/docs?x=1",
  "the tool call max_retries_exceeded came from session_store_open",
].join("\n");

test("keeps identifiers a model would need to quote", () => {
  const anchors = extractAnchors([{ seq: 3, content: { text: realistic } }]);
  const texts = new Set(anchors.map((anchor) => anchor.text));
  assert.ok(texts.has("C:\\repo\\src\\adapter\\host\\dsh.mjs"), "windows path");
  assert.ok(texts.has("--strict-window"), "flag");
  assert.ok(texts.has("MAX_RETRIES"), "constant");
  assert.ok(texts.has("https://example.com/docs?x=1"), "url");
  assert.ok(texts.has("max_retries_exceeded"), "snake identifier");
  assert.ok(texts.has("session_store_open"), "snake identifier 2");
});

test("does not emit plain prose words", () => {
  const anchors = extractAnchors([{ seq: 1, content: { text: "the quick brown fox cannot open error" } }]);
  assert.equal(anchors.length, 0);
});
