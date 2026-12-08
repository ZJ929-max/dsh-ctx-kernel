// Host-neutral pass runtime: snapshot -> plan -> optional commit.
// The Cordis mount is a thin wrapper over this; keeping it pure makes ordering
// and failure behaviour testable without booting a host.

import { PLAN_STATUS } from "../../contracts/vocabulary.mjs";
import { planPass } from "../../core/engine.mjs";
import { buildSnapshotFromSession, commitPlanToSession } from "./dsh.mjs";

export async function runPass(input) {
  const mode = input.mode ?? "observe";
  if (mode !== "observe" && mode !== "apply") throw new Error("invalid mode: " + String(mode));
  const snapshot = buildSnapshotFromSession({
    session: input.session,
    table: input.table,
    resolveTool: input.resolveTool,
    estimateBytes: input.estimateBytes,
    hashText: input.hashText,
    normalizePath: input.normalizePath,
    usage: input.usage,
    compactionInFlight: input.compactionInFlight === true,
    leaseHeld: input.leaseHeld === true,
  });
  const plan = planPass(snapshot, input.policy);
  if (mode === "observe" || plan.status !== PLAN_STATUS.OK) {
    return { mode, status: plan.status, plan, applied: false };
  }
  const committed = await commitPlanToSession({
    session: input.session,
    plan,
    ledger: input.ledger,
    makeReplaceOp: input.makeReplaceOp,
    annotateRecall: input.annotateRecall,
  });
  return { mode, status: plan.status, plan, applied: true, ops: committed.ops, receipts: committed.receipts };
}
