// Per-session audit trail from evidence + ledger.
// Usage: node scripts/audit-trail.mjs <evidence.jsonl> <ledger.sqlite>

import { readFileSync, existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { buildAuditTrail } from "../src/report/audit-trail.mjs";

const [evidencePath, ledgerPath] = process.argv.slice(2);
if (!evidencePath || !ledgerPath) {
  console.error("usage: node scripts/audit-trail.mjs <evidence.jsonl> <ledger.sqlite>");
  process.exit(2);
}
const evidence = existsSync(evidencePath)
  ? readFileSync(evidencePath, "utf8").split("\n").filter(Boolean).map((line) => {
      try { return JSON.parse(line); } catch { return null; }
    }).filter(Boolean)
  : [];
const ledger = [];
if (existsSync(ledgerPath)) {
  const db = new DatabaseSync(ledgerPath, { readOnly: true });
  try {
    ledger.push(...db.prepare("select recall_id, unit_seq, bytes from ledger").all());
  } finally {
    db.close();
  }
}
console.log(JSON.stringify(buildAuditTrail(evidence, ledger), null, 2));
