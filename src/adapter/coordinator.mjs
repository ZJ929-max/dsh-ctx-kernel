// Adapter-facing coordinator: the only component allowed to order side effects.
// It is host-agnostic: the host supplies "apply" and a durable ledger.
//
// Ordering contract (ADR-0002):
//   1. acquire lease (refuse if held or a compaction pass is in flight)
//   2. write every receipt byte into the ledger FIRST
//   3. apply the rewritten events exactly once
//   4. release the lease in every outcome
// If step 3 fails, bytes stay in the ledger (safe orphan) and the adapter is
// marked recovery-pending; the session is never half-rewritten by this layer.

import { PLAN_STATUS, BLOCK } from "../contracts/vocabulary.mjs";
import { planPass, applyTo } from "../core/engine.mjs";

/**
 * @param {{
 *   ledger: {put: Function, get: Function},
 *   policy: object,
 *   clock?: () => number,
 *   rules?: ReadonlyArray<{id: string, evaluate: Function}>
 * }} deps
 */
export function createCoordinator({ ledger, policy, clock = () => Date.now(), rules }) {
  let lease = null;
  let recoveryPending = false;

  function begin(snapshot) {
    if (lease !== null) {
      return { status: PLAN_STATUS.BLOCKED, reasons: [BLOCK.LEASE_HELD], plan: null, lease: lease.token };
    }
    if (recoveryPending) {
      return { status: PLAN_STATUS.BLOCKED, reasons: ["recovery-pending"], plan: null, lease: null };
    }
    const plan = planPass(snapshot, policy, { rules });
    if (plan.status !== PLAN_STATUS.OK) return { ...plan, plan };
    const token = "lease:" + clock() + ":" + plan.revertToSeq;
    lease = { token, startedAt: clock(), revertToSeq: plan.revertToSeq };
    return { status: PLAN_STATUS.OK, plan, lease: token, reasons: [] };
  }

  /**
   * @param {{plan: object, snapshot: object, apply: (input: {events: object[], receipts: object[], revertToSeq: number}) => Promise<void> | void}} cmd
   */
  async function commit({ plan, snapshot, apply }) {
    if (!lease) throw coordinatorError("no-lease", "begin() must succeed before commit()");
    if (plan !== undefined && plan.status !== PLAN_STATUS.OK) throw coordinatorError("invalid-plan", "only an ok plan can be committed");
    try {
      const bySeq = new Map(snapshot.events.map((event) => [event.seq, event]));
      const receipts = [];
      for (const decision of plan.decisions) {
        const unit = bySeq.get(decision.unitSeq);
        if (!unit) throw coordinatorError("invalid-decision", "decision points at a missing unit: " + decision.unitSeq);
        const recallId = ledger.put({ unitSeq: unit.seq, bytes: unit.bytes, text: unit.content?.text ?? "" });
        receipts.push({ atSeq: unit.seq, text: decision.receipt.text, recallId });
      }
      // Apply from the engine's pure projection, with ledger minted recall ids.
      const { events, revertToSeq, freedBytes } = applyTo(plan, snapshot);
      await apply({ events, receipts, revertToSeq, freedBytes });
      return { ok: true, receipts, revertToSeq, freedBytes };
    } catch (error) {
      recoveryPending = true;
      return { ok: false, error: error.message, recoveryPending };
    } finally {
      lease = null;
    }
  }

  function status() {
    return { lease, recoveryPending };
  }

  return { begin, commit, status };
}

function coordinatorError(code, message) {
  const error = new Error(code + ": " + message);
  error.code = code;
  return error;
}
