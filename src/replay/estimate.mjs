// Upper-bound savings estimate from a replay. Deliberately coarse:
//   savedTokens ~= (freedBytes / bytesPerToken) * requestsAfterRemoval
// It ignores cache pricing, prefix reuse and re-reads, so it is an UPPER bound.
// Numbers only; no message text.

export function estimateSavings(records, plan, { bytesPerToken = 4 } = {}) {
  if (!plan || plan.status !== "ok") {
    return { decisions: 0, freedBytes: 0, estimatedSavedTokens: 0, method: "upper-bound" };
  }
  const requestSeqs = records
    .filter((record) => record.type === "assistant/message" && Number.isInteger(record.seq))
    .map((record) => record.seq);
  let estimated = 0;
  for (const decision of plan.decisions) {
    const tokens = decision.freedBytes / bytesPerToken;
    const after = requestSeqs.filter((seq) => seq > decision.unitSeq).length;
    estimated += tokens * after;
  }
  return {
    decisions: plan.decisions.length,
    freedBytes: plan.decisions.reduce((sum, decision) => sum + decision.freedBytes, 0),
    estimatedSavedTokens: Math.round(estimated),
    bytesPerToken,
    method: "upper-bound",
  };
}
