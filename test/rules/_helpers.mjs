import { mergePolicy } from "../../src/policy/defaults.mjs";
import { buildIndex } from "../../src/core/indexer.mjs";
import { EVENT_KIND, TOOL_KIND } from "../../src/contracts/vocabulary.mjs";

export const policy = mergePolicy();

export function toolEvent(seq, tool, content, overrides = {}) {
  return { seq, kind: EVENT_KIND.TOOL_RESULT, bytes: 900, tool, content, ...overrides };
}

export function readEvent(seq, overrides = {}) {
  return toolEvent(
    seq,
    { name: "Read", kind: TOOL_KIND.READ, path: "src/a.mjs" },
    { hash: "h-a" },
    overrides,
  );
}

export function snapshot(events) {
  return {
    events,
    headSeq: events.at(-1)?.seq ?? 0,
    usage: { promptTokens: 10000, windowTokens: 1000 },
    host: {},
  };
}

export function ctxOf(events) {
  return { index: buildIndex(snapshot(events)), policy };
}
