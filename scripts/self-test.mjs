// End-to-end self test for the reporting tools, without a host or model.
// Builds a temp ledger + evidence, then exercises trail/verify/report functions.
//
// Usage: node scripts/self-test.mjs

import { writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createSqliteLedger } from "../src/ledger/sqlite.mjs";
import { buildAuditTrail } from "../src/report/audit-trail.mjs";
import { renderTrailMarkdown } from "../src/report/render-trail.mjs";
import { verifyRecall } from "../src/report/verify-recall.mjs";
import { summarize } from "../src/report/summary.mjs";

const stamp = Date.now();
const ledgerPath = join(tmpdir(), "ctxk-selftest-" + stamp + ".sqlite");
const evidencePath = join(tmpdir(), "ctxk-selftest-" + stamp + ".jsonl");
const failures = [];

function check(name, actual, expected) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(name + ": expected " + JSON.stringify(expected) + ", got " + JSON.stringify(actual));
  }
}

try {
  const ledger = createSqliteLedger({ path: ledgerPath, recallIdPrefix: "recall:" });
  const recallId = ledger.put({ unitSeq: 3, bytes: 42, text: "removed", scope: "self" });

  const evidence = [
    { kind: "pass", sessionId: "s1", at: 1, status: "ok", applied: true, decisions: 1, freedBytes: 42, rules: ["superseded-reread"], recallIds: [recallId] },
    { kind: "pass", sessionId: "s1", at: 2, status: "empty", applied: false, decisions: 0, freedBytes: 0, rules: [], recallIds: [] },
  ];
  writeFileSync(evidencePath, evidence.map((row) => JSON.stringify(row)).join("\n") + "\n");

  const trail = buildAuditTrail(evidence, [{ recall_id: recallId, unit_seq: 3, bytes: 42 }]);
  check("trail sessions", trail.length, 1);
  check("trail passes", trail[0].passes, 2);
  check("trail applied", trail[0].applied, 1);
  check("trail recalls", trail[0].recalls, 1);
  check("trail missing", trail[0].missing, 0);

  const markdown = renderTrailMarkdown(trail);
  check("markdown has table", markdown.includes("| s1 | 2 | 1 | 42 | 1 | 0 |"), true);

  check("verify ok", verifyRecall(evidence, [recallId]).ok, true);
  check("verify missing", verifyRecall(evidence, []).missingCount, 1);

  const summary = summarize(evidence, [{ recall_id: recallId, unit_seq: 3, bytes: 42 }]);
  check("summary passes", summary.passes, 2);
  check("summary freed", summary.freedBytes, 42);
  check("summary rules", summary.rules, { "superseded-reread": 1 });

  ledger.close();
} catch (error) {
  failures.push("exception: " + (error?.message ?? String(error)));
} finally {
  rmSync(ledgerPath, { force: true });
  rmSync(ledgerPath + "-wal", { force: true });
  rmSync(ledgerPath + "-shm", { force: true });
  rmSync(evidencePath, { force: true });
}

if (failures.length > 0) {
  console.error("SELF-TEST FAIL");
  for (const failure of failures) console.error("  - " + failure);
  console.log("RESULT: FAIL");
  process.exitCode = 1;
} else {
  console.log("SELF-TEST PASS: trail / markdown / verify-recall / summary");
  console.log("RESULT: PASS");
}
