// Rule: a search that provably returned nothing is a negative fact, not content.
// Only an explicit content.matches === 0 is evidence; a missing field proves nothing.
// Semantics ported from Agent-Memory-CREMATOR (empty search episode), Apache-2.0.
// Pure function; no I/O, no host imports, no policy defaults.

import { EVENT_KIND, TOOL_KIND, RULE } from "../../contracts/vocabulary.mjs";

export const id = RULE.EMPTY_SEARCH;
export const meta = Object.freeze({ needs: [] });

/**
 * @param {import("../../contracts/types.mjs").CtxEvent} unit
 * @param {{index: ReturnType<import("../indexer.mjs").buildIndex>, policy: object}} ctx
 * @returns {import("../../contracts/types.mjs").Decision | null}
 */
export function evaluate(unit, ctx) {
  if (unit.kind !== EVENT_KIND.TOOL_RESULT || unit.tool?.kind !== TOOL_KIND.SEARCH) return null;
  if (unit.protected === true) return null;
  if (unit.bytes < ctx.policy.barBytes) return null;
  if (unit.content?.matches !== 0) return null;

  const path = unit.tool.path;
  const evidence = { path, matches: 0 };
  if (typeof unit.tool.query === "string" && unit.tool.query.length > 0) evidence.query = unit.tool.query;

  const target = typeof path === "string" && path.length > 0 ? " " + path : "";

  return {
    rule: RULE.EMPTY_SEARCH,
    unitSeq: unit.seq,
    action: "drop",
    freedBytes: unit.bytes,
    revertToSeq: unit.seq,
    evidence,
    receipt: {
      text: "[not retained] search" + target + " — 0 matches; target not found",
    },
  };
}
