// Plan builder + pure applicator. The engine never mutates host state.
// Layering: contracts <- core/indexer <- core/rules <- core/engine.

import { EVENT_KIND, PLAN_STATUS, BLOCK, RULE_TRAIT } from "../contracts/vocabulary.mjs";
import {
  assertSnapshot, assertDecision, plan, CtxContractError,
} from "../contracts/types.mjs";
import { buildIndex } from "./indexer.mjs";
import { DEFAULT_RULES } from "./registry.mjs";

/**
 * Build a pass plan. All-or-nothing: any invalid decision blocks the whole pass.
 * @param {import("../contracts/types.mjs").Snapshot} snapshot
 * @param {object} policy
 * @param {{rules?: ReadonlyArray<{id: string, evaluate: Function}>}} [options]
 */
export function planPass(snapshot, policy, options = {}) {
  const rules = options.rules ?? DEFAULT_RULES;
  if (!policy || typeof policy !== "object") return blocked([BLOCK.NO_POLICY]);
  try {
    assertSnapshot(snapshot);
  } catch (error) {
    return blocked([BLOCK.INVALID_SNAPSHOT], [error.message]);
  }
  if (snapshot.host?.compactionInFlight === true) return blocked([BLOCK.COMPACTION_IN_FLIGHT]);
  if (snapshot.host?.leaseHeld === true) return blocked([BLOCK.LEASE_HELD]);

  const index = buildIndex(snapshot);
  const decisions = [];
  const claimed = new Set();
  const failures = [];

  for (const unit of snapshot.events) {
    if (unit.kind !== EVENT_KIND.TOOL_RESULT) continue;
    if (unit.tool?.outcome === "error") continue;
    if (unit.bytes < policy.barBytes) continue;
    if (unit.protected === true) continue;

    for (const rule of rules) {
      if (policy.rules?.[rule.id] !== true) continue;
      const decision = rule.evaluate(unit, { index, policy });
      if (!decision) continue;
      try {
        assertDecision(decision);
        assertUnitIntegrity(decision, unit);
        if (claimed.has(decision.unitSeq)) throw new CtxContractError("invalid-decision", "duplicate unit");
      } catch (error) {
        failures.push(error.message);
        break;
      }
      claimed.add(decision.unitSeq);
      decisions.push(decision);
      break;
    }
  }

  if (failures.length > 0) return blocked([BLOCK.INVALID_DECISION], failures);

  // Cross-rule survivor guard (ADR-0007): a redundancy deletion must leave one
  // copy of its byte group; a validity deletion may remove the whole group.
  const keptDecisions = survivorGuard(snapshot, decisions);
  const guardedAway = decisions.length - keptDecisions.length;

  if (keptDecisions.length === 0) {
    return plan({ decisions: [], freedBytes: 0, revertToSeq: snapshot.headSeq, status: PLAN_STATUS.EMPTY, reasons: guardedAway > 0 ? ["survivor-guard:" + guardedAway] : [] });
  }

  const freedBytes = keptDecisions.reduce((sum, decision) => sum + decision.freedBytes, 0);
  if (freedBytes < policy.floorBytes) {
    return plan({ decisions: [], freedBytes: 0, revertToSeq: snapshot.headSeq, status: PLAN_STATUS.EMPTY, reasons: ["below-floor"] });
  }
  if (keptDecisions.length > policy.maxUnitsPerPass) return blocked([BLOCK.UNIT_LIMIT]);
  const promptBytes = snapshot.usage.promptTokens * policy.bytesPerToken;
  if (promptBytes > 0 && freedBytes / promptBytes > policy.maxFreedRatioPerPass) {
    return blocked([BLOCK.FREED_RATIO]);
  }

  const revertToSeq = Math.min(...keptDecisions.map((decision) => decision.revertToSeq));
  return plan({
    decisions: keptDecisions,
    freedBytes,
    revertToSeq,
    status: PLAN_STATUS.OK,
    reasons: guardedAway > 0 ? ["survivor-guard:" + guardedAway] : [],
  });
}

/**
 * Pure application: returns the rewritten event list and receipts.
 * Events before the revert point are byte-identical; never touches non-tool events.
 */
export function applyTo(planValue, snapshot) {
  if (planValue.status !== PLAN_STATUS.OK) {
    throw new CtxContractError("invalid-plan", "only an ok plan can be applied");
  }
  assertSnapshot(snapshot);
  const dropped = new Map(planValue.decisions.map((decision) => [decision.unitSeq, decision]));
  const prefix = [];
  const suffix = [];
  for (const event of snapshot.events) {
    if (event.seq < planValue.revertToSeq) {
      prefix.push(event);
      continue;
    }
    if (dropped.has(event.seq)) continue;
    suffix.push(event);
  }
  const receipts = planValue.decisions
    .map((decision) => ({ atSeq: decision.unitSeq, text: decision.receipt.text, recallId: decision.receipt.recallId }))
    .sort((a, b) => a.atSeq - b.atSeq);
  return {
    events: [...prefix, ...suffix],
    receipts,
    revertToSeq: planValue.revertToSeq,
    freedBytes: planValue.freedBytes,
  };
}

function survivorGuard(snapshot, decisions) {
  if (decisions.length === 0) return decisions;
  const copies = new Map(); // hash -> seqs, in snapshot order
  for (const event of snapshot.events) {
    const hash = event.content?.hash;
    if (typeof hash !== "string" || hash.length === 0) continue;
    const list = copies.get(hash) ?? [];
    list.push(event.seq);
    copies.set(hash, list);
  }
  const dropped = new Set(decisions.map((decision) => decision.unitSeq));
  const redundancyBySeq = new Map(
    decisions
      .filter((decision) => RULE_TRAIT[decision.rule]?.requiresSurvivingCopy === true)
      .map((decision) => [decision.unitSeq, decision]),
  );
  // Only redundancy-based deletions need a surviving copy. A validity deletion
  // (stale read, empty search) is allowed to remove every copy of its group —
  // otherwise the next pass would delete the survivor again (cross-pass oscillation).
  for (let round = 0; round <= redundancyBySeq.size; round += 1) {
    let changed = false;
    for (const seqs of copies.values()) {
      if (seqs.length <= 1) continue;
      const survivors = seqs.filter((seq) => !dropped.has(seq));
      if (survivors.length > 0) continue;
      const latestRedundant = seqs
        .filter((seq) => redundancyBySeq.has(seq) && dropped.has(seq))
        .at(-1);
      if (latestRedundant !== undefined && dropped.delete(latestRedundant)) changed = true;
    }
    if (!changed) break;
  }
  return decisions.filter((decision) => dropped.has(decision.unitSeq));
}

function assertUnitIntegrity(decision, unit) {
  if (unit.kind !== EVENT_KIND.TOOL_RESULT) {
    throw new CtxContractError("invalid-decision", "only tool results may be removed");
  }
  if (decision.unitSeq !== unit.seq) {
    throw new CtxContractError("invalid-decision", "decision unitSeq does not match the unit");
  }
  if (decision.freedBytes !== unit.bytes) {
    throw new CtxContractError("invalid-decision", "v0.1 only supports whole-unit drops");
  }
}

function blocked(codes, details = []) {
  return plan({ decisions: [], freedBytes: 0, revertToSeq: 0, status: PLAN_STATUS.BLOCKED, reasons: [...codes, ...details] });
}
