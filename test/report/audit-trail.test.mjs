import test from "node:test";
import assert from "node:assert/strict";
import { buildAuditTrail } from "../../src/report/audit-trail.mjs";

test("joins passes with ledger entries per session", () => {
  const evidence = [
    { kind: "pass", sessionId: "s1", at: 2, applied: true, decisions: 1, freedBytes: 600, rules: ["superseded-reread"], recallIds: ["recall:a"] },
    { kind: "pass", sessionId: "s1", at: 1, applied: false, decisions: 0, freedBytes: 0, rules: [], recallIds: [] },
  ];
  const ledger = [{ recall_id: "recall:a", unit_seq: 3, bytes: 600 }];
  const trail = buildAuditTrail(evidence, ledger);
  assert.equal(trail.length, 1);
  assert.equal(trail[0].passes, 2);
  assert.equal(trail[0].applied, 1);
  assert.equal(trail[0].recalls, 1);
  assert.equal(trail[0].missing, 0);
  assert.deepEqual(trail[0].events.map((event) => event.at), [1, 2]);
  assert.deepEqual(trail[0].events[1].recallBytes, [600]);
});

test("counts recall ids missing from the ledger", () => {
  const trail = buildAuditTrail(
    [{ kind: "pass", sessionId: "s2", at: 1, applied: true, recallIds: ["recall:gone"] }],
    [],
  );
  assert.equal(trail[0].missing, 1);
  assert.equal(trail[0].recalls, 0);
});
