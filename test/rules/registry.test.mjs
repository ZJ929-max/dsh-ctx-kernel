import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_RULES } from "../../src/core/registry.mjs";
import { planPass } from "../../src/core/engine.mjs";
import { EVENT_KIND, TOOL_KIND } from "../../src/contracts/vocabulary.mjs";
import { policy, snapshot } from "./_helpers.mjs";

test("registry lists the rules in precedence order", () => {
  assert.deepEqual(DEFAULT_RULES.map((rule) => rule.id), [
    "stale-read",
    "superseded-reread",
    "empty-search-episode",
    "duplicate-bytes",
  ]);
});

test("every registered rule exposes id and evaluate(unit, ctx)", () => {
  for (const rule of DEFAULT_RULES) {
    assert.equal(typeof rule.evaluate, "function");
    assert.equal(typeof rule.id, "string");
  }
});

test("a rule switched off in the policy is not applied", () => {
  const events = [
    { seq: 1, kind: EVENT_KIND.USER, bytes: 5 },
    {
      seq: 2,
      kind: EVENT_KIND.TOOL_RESULT,
      bytes: 600,
      tool: { name: "Grep", kind: TOOL_KIND.SEARCH, path: "src/a.mjs" },
      content: { matches: 0 },
    },
  ];
  const muted = planPass(snapshot(events), {
    ...policy,
    rules: { ...policy.rules, "empty-search-episode": false },
  });
  assert.equal(muted.status, "empty");
});
