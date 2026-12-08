// Cross-check evidence recall ids against the ledger.
// Usage: node scripts/verify-recall.mjs <evidence.jsonl> <ledger.sqlite>
// Structural output only.

import { readFileSync, existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { verifyRecall } from "../src/report/verify-recall.mjs";

const [evidencePath, ledgerPath] = process.argv.slice(2);
if (!evidencePath || !ledgerPath) {
  console.error("usage: node scripts/verify-recall.mjs <evidence.jsonl> <ledger.sqlite>");
  process.exit(2);
}

const evidenceRows = existsSync(evidencePath)
  ? readFileSync(evidencePath, "utf8").split("\n").filter(Boolean).map((line) => {
      try { return JSON.parse(line); } catch { return null; }
    }).filter(Boolean)
  : [];

const ids = [];
if (existsSync(ledgerPath)) {
  const db = new DatabaseSync(ledgerPath, { readOnly: true });
  try {
    for (const row of db.prepare("select recall_id from ledger").all()) ids.push(row.recall_id);
  } finally {
    db.close();
  }
}

const result = verifyRecall(evidenceRows, ids);
console.log(JSON.stringify(result, null, 2));
console.log(result.ok ? "RESULT: PASS" : "RESULT: FAIL");
