import test from "node:test";
import assert from "node:assert/strict";
import { verifyRecall } from "../../src/report/verify-recall.mjs";

test("reports missing recall ids", () => {
  const evidence = [{ recallIds: ["recall:a", "recall:b"] }, { recallIds: ["recall:c"] }];
  const result = verifyRecall(evidence, ["recall:a", "recall:c"]);
  assert.equal(result.referenced, 3);
  assert.equal(result.present, 2);
  assert.deepEqual(result.missing, ["recall:b"]);
  assert.equal(result.ok, false);
});

test("ok when every referenced id is present", () => {
  const result = verifyRecall([{ recallIds: ["recall:a"] }], ["recall:a", "recall:z"]);
  assert.equal(result.ok, true);
  assert.equal(result.missingCount, 0);
});

test("evidence without recallIds is ignored", () => {
  const result = verifyRecall([{ kind: "pass" }], []);
  assert.equal(result.referenced, 0);
  assert.equal(result.ok, true);
});
