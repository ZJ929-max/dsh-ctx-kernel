// Rule: an earlier read is provably redundant when a later read of the same path
// returned byte-identical content. The later read is the one retained.
// Semantics ported from Agent-Memory-CREMATOR (superseded reread), Apache-2.0.
// Pure function; no I/O, no host imports, no policy defaults.

import { EVENT_KIND, TOOL_KIND, RULE } from "../../contracts/vocabulary.mjs";

export const id = RULE.SUPERSEDED_REREAD;
export const meta = Object.freeze({ needs: ["index"] });

/**
 * @param {import("../../contracts/types.mjs").CtxEvent} unit
 * @param {{index: ReturnType<import("../indexer.mjs").buildIndex>, policy: object}} ctx
 * @returns {import("../../contracts/types.mjs").Decision | null}
 */
export function evaluate(unit, ctx) {
  if (unit.kind !== EVENT_KIND.TOOL_RESULT || unit.tool?.kind !== TOOL_KIND.READ) return null;
  if (unit.protected === true) return null;
  if (unit.bytes < ctx.policy.barBytes) return null;

  const path = unit.tool.path;
  const hash = unit.content?.hash;
  if (!isNonEmptyString(path) || !isNonEmptyString(hash)) return null;

  const laterReadSeq = findLaterIdenticalRead(ctx.index, path, hash, unit.seq);
  if (laterReadSeq === null) return null;

  return {
    rule: RULE.SUPERSEDED_REREAD,
    unitSeq: unit.seq,
    action: "drop",
    freedBytes: unit.bytes,
    revertToSeq: unit.seq,
    evidence: { path, hash, readSeq: unit.seq, laterReadSeq },
    receipt: {
      text: "[not retained] " + path + " — superseded by a byte-identical reread (seq " + laterReadSeq + ")",
    },
  };
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.length > 0;
}

function findLaterIdenticalRead(index, path, hash, afterSeq) {
  const reads = index.byPath.get(path)?.reads ?? [];
  for (const seq of reads) {
    if (seq <= afterSeq) continue;
    if (index.bySeq.get(seq)?.content?.hash === hash) return seq;
  }
  return null;
}
