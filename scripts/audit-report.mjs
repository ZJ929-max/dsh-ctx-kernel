// Render the audit trail to Markdown.
// Usage: node scripts/audit-report.mjs <evidence.jsonl> <ledger.sqlite> [out.md]

import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { buildAuditTrail } from "../src/report/audit-trail.mjs";
import { renderTrailMarkdown } from "../src/report/render-trail.mjs";

const [evidencePath, ledgerPath, outPath] = process.argv.slice(2);
if (!evidencePath || !ledgerPath) {
  console.error("usage: node scripts/audit-report.mjs <evidence.jsonl> <ledger.sqlite> [out.md]");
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
const markdown = renderTrailMarkdown(buildAuditTrail(evidence, ledger));
if (outPath) {
  writeFileSync(outPath, markdown + "\n");
  console.log("wrote " + outPath);
} else {
  process.stdout.write(markdown + "\n");
}
