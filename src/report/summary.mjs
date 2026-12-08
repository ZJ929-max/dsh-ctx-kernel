// Pure aggregation over a ledger snapshot and an evidence journal.
// Structural numbers only; never returns removed text.

export function summarize(evidenceRows, ledgerRows) {
  const rules = {};
  let passes = 0;
  let appliedPasses = 0;
  let decisions = 0;
  let freedBytes = 0;
  let lastAt = null;

  for (const row of evidenceRows) {
    if (row?.kind !== "pass") continue;
    passes += 1;
    if (row.applied === true) appliedPasses += 1;
    decisions += Number(row.decisions ?? 0);
    freedBytes += Number(row.freedBytes ?? 0);
    if (typeof row.at === "number" && (lastAt === null || row.at > lastAt)) lastAt = row.at;
    if (Array.isArray(row.rules)) {
      for (const rule of row.rules) rules[rule] = (rules[rule] ?? 0) + 1;
    }
  }

  let recallBytes = 0;
  for (const row of ledgerRows) {
    recallBytes += Number(row.bytes ?? 0);
  }

  return {
    passes,
    appliedPasses,
    decisions,
    freedBytes,
    recallEntries: ledgerRows.length,
    recallBytes,
    lastAt,
    rules,
  };
}
