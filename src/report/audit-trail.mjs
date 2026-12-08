// Join evidence passes with ledger entries into a per-session audit trail.
// Structural numbers only: no removed text ever leaves this function.

export function buildAuditTrail(evidenceRows, ledgerRows) {
  const ledger = new Map(ledgerRows.map((row) => [row.recall_id, row]));
  const sessions = new Map();

  for (const row of evidenceRows) {
    if (row?.kind !== "pass") continue;
    const sessionId = row.sessionId ?? "<unknown>";
    if (!sessions.has(sessionId)) sessions.set(sessionId, { sessionId, passes: 0, applied: 0, freedBytes: 0, recalls: 0, missing: 0, events: [] });
    const bucket = sessions.get(sessionId);
    bucket.passes += 1;
    if (row.applied === true) bucket.applied += 1;
    bucket.freedBytes += Number(row.freedBytes ?? 0);

    const recallBytes = [];
    for (const id of Array.isArray(row.recallIds) ? row.recallIds : []) {
      const entry = ledger.get(id);
      if (entry) {
        bucket.recalls += 1;
        recallBytes.push(entry.bytes);
      } else {
        bucket.missing += 1;
      }
    }
    bucket.events.push({
      at: row.at ?? null,
      status: row.status ?? null,
      applied: row.applied === true,
      rules: Array.isArray(row.rules) ? row.rules : [],
      freedBytes: Number(row.freedBytes ?? 0),
      recallBytes,
    });
  }

  return [...sessions.values()].map((bucket) => ({
    ...bucket,
    events: bucket.events.sort((a, b) => (a.at ?? 0) - (b.at ?? 0)),
  }));
}
