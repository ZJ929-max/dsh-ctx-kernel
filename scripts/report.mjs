// Read-only report: evidence JSONL + ledger SQLite -> structural summary.
// Usage: node scripts/report.mjs <evidence.jsonl> <ledger.sqlite>

import { readFileSync, existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { summarize } from "../src/report/summary.mjs";

const [evidencePath, ledgerPath] = process.argv.slice(2);
if (!evidencePath || !ledgerPath) {
  console.error("usage: node scripts/report.mjs <evidence.jsonl> <ledger.sqlite>");
  process.exit(2);
}

const evidenceRows = existsSync(evidencePath)
  ? readFileSync(evidencePath, "utf8").split("\n").filter(Boolean).map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    }).filter(Boolean)
  : [];

let ledgerRows = [];
if (existsSync(ledgerPath)) {
  const db = new DatabaseSync(ledgerPath, { readOnly: true });
  try {
    ledgerRows = db.prepare("select recall_id, unit_seq, bytes from ledger").all();
  } finally {
    db.close();
  }
}

console.log(JSON.stringify(summarize(evidenceRows, ledgerRows), null, 2));
