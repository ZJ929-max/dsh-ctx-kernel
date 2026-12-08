// Cross-check: every recall id recorded in evidence must still exist in the ledger.
// Catches broken receipts (id typo, trimmed entry, wrong ledger file).

export function verifyRecall(evidenceRows, ledgerIds) {
  const known = new Set(ledgerIds);
  const referenced = new Set();
  for (const row of evidenceRows) {
    if (!Array.isArray(row?.recallIds)) continue;
    for (const id of row.recallIds) {
      if (typeof id === "string" && id.length > 0) referenced.add(id);
    }
  }
  const missing = [...referenced].filter((id) => !known.has(id));
  return {
    referenced: referenced.size,
    present: referenced.size - missing.length,
    missing: missing.slice(0, 20),
    missingCount: missing.length,
    ok: missing.length === 0,
  };
}
