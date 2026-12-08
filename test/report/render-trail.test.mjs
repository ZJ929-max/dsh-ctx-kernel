import test from "node:test";
import assert from "node:assert/strict";
import { renderTrailMarkdown } from "../../src/report/render-trail.mjs";

test("renders a summary table and per-session events", () => {
  const trail = [{
    sessionId: "s1", passes: 2, applied: 1, freedBytes: 600, recalls: 1, missing: 0,
    events: [
      { at: 0, status: "empty", applied: false, rules: [], freedBytes: 0, recallBytes: [] },
      { at: 1, status: "ok", applied: true, rules: ["superseded-reread"], freedBytes: 600, recallBytes: [600] },
    ],
  }];
  const md = renderTrailMarkdown(trail);
  assert.match(md, /# ctx-kernel 审计流水/);
  assert.match(md, /\| s1 \| 2 \| 1 \| 600 \| 1 \| 0 \|/);
  assert.match(md, /superseded-reread/);
  assert.match(md, /yes/);
});

test("empty trail renders a placeholder", () => {
  const md = renderTrailMarkdown([]);
  assert.match(md, /没有记录/);
});
