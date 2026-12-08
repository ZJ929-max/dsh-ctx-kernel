// Offline replay: rebuild the surface from a recorded session log, run the
// kernel's planner, and compare the plan with what was actually applied.
// Structural output only (no message text).
//
// Usage: node examples/dsh-spike/replay.mjs <session.v4.jsonl.zstd> [--pre-apply]

import { readRecords } from "./session-log.mjs";
import { planFromRecords } from "../../src/replay/plan-from-records.mjs";
import { estimateSavings } from "../../src/replay/estimate.mjs";
import { mergePolicy } from "../../src/policy/defaults.mjs";

const path = process.argv[2];
if (!path) {
  console.error("usage: node replay.mjs <session.v4.jsonl.zstd> [--pre-apply]");
  process.exit(2);
}
const preApply = process.argv[3] === "--pre-apply";
const records = readRecords(path);
const result = planFromRecords(records, {
  preApply,
  policy: mergePolicy(),
  bytes: (text) => Buffer.byteLength(text, "utf8"),
  hash: (text) => "h" + text.length,
  windowTokens: 200000,
});

console.log(JSON.stringify({
  records: records.length,
  surfaceNodes: result.surface.length,
  usage: result.usage,
  plan: {
    status: result.plan.status,
    reasons: result.plan.reasons,
    decisions: result.plan.decisions.map((decision) => ({ rule: decision.rule, seq: decision.unitSeq, freedBytes: decision.freedBytes })),
  },
  applied: result.applied,
  estimate: estimateSavings(records, result.plan, { bytesPerToken: 4 }),
}, null, 2));
