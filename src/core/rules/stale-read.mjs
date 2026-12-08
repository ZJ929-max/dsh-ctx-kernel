// Rule: a read whose path was written later is provably outdated.
// Ported semantics from Agent-Memory-CREMATOR (stale-read proof), Apache-2.0.
// Pure function; no I/O, no host imports, no policy defaults.

import { EVENT_KIND, TOOL_KIND, RULE } from "../../contracts/vocabulary.mjs";

export const id = RULE.STALE_READ;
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
  if (!path) return null;

  const laterWrite = (ctx.index.byPath.get(path)?.writes ?? []).find((seq) => seq > unit.seq);
  if (laterWrite === undefined) return null;

  return {
    rule: RULE.STALE_READ,
    unitSeq: unit.seq,
    action: "drop",
    freedBytes: unit.bytes,
    revertToSeq: unit.seq,
    evidence: { path, readSeq: unit.seq, writeSeq: laterWrite },
    receipt: {
      text: "[not retained] " + path + " — read superseded by a later write (seq " + laterWrite + ")",
    },
  };
}

