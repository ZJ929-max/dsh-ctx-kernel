// Pure projection: Plan -> ordered, host-neutral replace operations.
// The host adapter turns each op into its own append/surfaceOp call; this module
// fixes the ordering and the data shape so two adapters cannot diverge.

import { PLAN_STATUS } from "../contracts/vocabulary.mjs";
import { CtxContractError } from "../contracts/types.mjs";

/**
 * @param {object} planValue
 * @param {{receiptsBySeq?: Map<number, {text: string, recallId?: string}>}} [options]
 */
export function planToOps(planValue, options = {}) {
  if (planValue.status !== PLAN_STATUS.OK) {
    return { status: planValue.status, ops: [], reasons: planValue.reasons };
  }
  const receipts = options.receiptsBySeq;
  const ops = [...planValue.decisions]
    .sort((a, b) => a.unitSeq - b.unitSeq)
    .map((decision) => {
      const minted = receipts?.get(decision.unitSeq);
      const text = minted?.text ?? decision.receipt.text;
      const recallId = minted?.recallId;
      if (typeof text !== "string" || text.length === 0) {
        throw new CtxContractError("invalid-plan", "decision " + decision.unitSeq + " has no receipt text");
      }
      return {
        op: "replace",
        seq: decision.unitSeq,
        rule: decision.rule,
        text,
        ...(recallId ? { recallId } : {}),
        receipt: { atSeq: decision.unitSeq, text, ...(recallId ? { recallId } : {}) },
      };
    });
  return { status: PLAN_STATUS.OK, ops, reasons: planValue.reasons };
}

export function assertOps(ops) {
  let last = -1;
  for (const op of ops) {
    if (op.op !== "replace") throw new CtxContractError("invalid-op", "only replace is supported in v0.1");
    if (!Number.isInteger(op.seq) || op.seq <= last) throw new CtxContractError("invalid-op", "ops must be strictly increasing by seq");
    if (typeof op.text !== "string" || op.text.length === 0) throw new CtxContractError("invalid-op", "ops need receipt text");
    last = op.seq;
  }
  return ops;
}
