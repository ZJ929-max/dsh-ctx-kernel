// Rule: two tool results carry byte-identical content (same non-empty hash).
// The earliest seq keeps the bytes; every later copy is provably redundant.
// Semantics ported from Agent-Memory-CREMATOR (duplicate tool output), Apache-2.0.
// Pure function; no I/O, no host imports, no policy defaults.

import { EVENT_KIND, TOOL_KIND, RULE } from "../../contracts/vocabulary.mjs";

export const id = RULE.DUPLICATE_BYTES;
export const meta = Object.freeze({ needs: ["index"] });

/**
 * @param {import("../../contracts/types.mjs").CtxEvent} unit
 * @param {{index: ReturnType<import("../indexer.mjs").buildIndex>, policy: object}} ctx
 * @returns {import("../../contracts/types.mjs").Decision | null}
 */
export function evaluate(unit, ctx) {
  if (unit.kind !== EVENT_KIND.TOOL_RESULT || !unit.tool) return null;
  if (unit.protected === true) return null;
  if (unit.bytes < ctx.policy.barBytes) return null;

  const hash = unit.content?.hash;
  if (!isNonEmptyString(hash)) return null;

  const group = ctx.index.byHash.get(hash);
  if (!group || group.length === 0) return null;

  // The keeper is the earliest seq that still owns the bytes. A read superseded
  // by a later byte-identical reread is not a keeper: superseded-reread owns that
  // pair and retains the latest read, so treating the earlier one as keeper here
  // would drop both copies and lose the content entirely.
  const keeperSeq = group.find((seq) => !isSupersededRead(ctx.index, seq));
  if (keeperSeq === undefined || keeperSeq >= unit.seq) return null;

  const path = unit.tool.path;
  const label = isNonEmptyString(path) ? unit.tool.name + " " + path : unit.tool.name;

  return {
    rule: RULE.DUPLICATE_BYTES,
    unitSeq: unit.seq,
    action: "drop",
    freedBytes: unit.bytes,
    revertToSeq: unit.seq,
    evidence: { hash, keptSeq: keeperSeq },
    receipt: {
      text: "[not retained] " + label + " — duplicate of seq " + keeperSeq + " (identical bytes)",
    },
  };
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.length > 0;
}

function isSupersededRead(index, seq) {
  const event = index.bySeq.get(seq);
  if (!event || event.tool?.kind !== TOOL_KIND.READ) return false;
  const path = event.tool.path;
  const hash = event.content?.hash;
  if (!isNonEmptyString(path) || !isNonEmptyString(hash)) return false;
  const reads = index.byPath.get(path)?.reads ?? [];
  for (const laterSeq of reads) {
    if (laterSeq <= seq) continue;
    if (index.bySeq.get(laterSeq)?.content?.hash === hash) return true;
  }
  return false;
}
