// Compare two recorded sessions structurally: per-step usage and totals.
// No message text; no host; safe to run on archives.

export function compareRecords(left, right) {
  const usageOf = (records) => records
    .filter((record) => record.type === "assistant/message" && record.data?.usage)
    .map((record) => {
      const usage = record.data.usage;
      return {
        seq: record.seq,
        input: usage.inputTokens ?? 0,
        cacheRead: usage.cacheReadTokens ?? 0,
        output: usage.outputTokens ?? 0,
        total: usage.totalTokens ?? 0,
      };
    });

  const leftSteps = usageOf(left);
  const rightSteps = usageOf(right);
  const sum = (steps, key) => steps.reduce((total, step) => total + step[key], 0);

  const stepCount = Math.max(leftSteps.length, rightSteps.length);
  const deltas = [];
  for (let i = 0; i < stepCount; i += 1) {
    const a = leftSteps[i];
    const b = rightSteps[i];
    deltas.push({
      step: i,
      left: a ?? null,
      right: b ?? null,
      deltaTotal: (b?.total ?? 0) - (a?.total ?? 0),
      deltaCacheRead: (b?.cacheRead ?? 0) - (a?.cacheRead ?? 0),
    });
  }

  return {
    left: { steps: leftSteps.length, totalTokens: sum(leftSteps, "total"), cacheRead: sum(leftSteps, "cacheRead") },
    right: { steps: rightSteps.length, totalTokens: sum(rightSteps, "total"), cacheRead: sum(rightSteps, "cacheRead") },
    deltas,
  };
}
