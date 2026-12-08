// Human-facing recall: print the text stored under one recall id.
// Usage: node scripts/recall.mjs <ledger.sqlite> <recallId>
// This is the ONLY tool that prints removed content; it never runs inside the host.

import { DatabaseSync } from "node:sqlite";

const [ledgerPath, recallId] = process.argv.slice(2);
if (!ledgerPath || !recallId) {
  console.error("usage: node scripts/recall.mjs <ledger.sqlite> <recallId>");
  process.exit(2);
}
const db = new DatabaseSync(ledgerPath, { readOnly: true });
try {
  const row = db.prepare("select recall_id, unit_seq, bytes, text from ledger where recall_id = ?").get(recallId);
  if (!row) {
    console.error("not found: " + recallId);
    process.exit(1);
  }
  process.stdout.write(row.text);
} finally {
  db.close();
}
