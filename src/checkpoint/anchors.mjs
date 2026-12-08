// Deterministic anchor extraction: enumerate the literal strings a model would
// need to quote later (paths, URLs, flags, constants, identifiers), each pinned
// to the surface seq where it first appeared.
//
// This is the lcm-style "anchor list" mechanism, but deterministic instead of
// LLM-enumerated: same input -> same anchors.

import { ANCHOR_PATTERNS, ANCHOR_LIMITS } from "./policy.mjs";

export function extractAnchors(events, options = {}) {
  const patterns = options.patterns ?? ANCHOR_PATTERNS;
  const limits = { ...ANCHOR_LIMITS, ...(options.limits ?? {}) };
  const compiled = patterns.map((entry) => ({ ...entry, re: new RegExp(entry.pattern, "g") }));
  const seen = new Map();

  for (const event of events) {
    const text = event?.content?.text;
    if (typeof text !== "string" || text.length === 0) continue;
    for (const { kind, re, minLength } of compiled) {
      re.lastIndex = 0;
      let match;
      while ((match = re.exec(text)) !== null) {
        const value = match[0];
        if (value.length < Math.max(minLength ?? 0, limits.minLength)) continue;
        if (!seen.has(value)) seen.set(value, { text: value, kind, seq: event.seq });
      }
    }
  }

  return [...seen.values()]
    .sort((a, b) => a.seq - b.seq || a.text.localeCompare(b.text))
    .slice(0, limits.maxAnchors);
}

export function renderAnchors(anchors) {
  return anchors.map((anchor) => "- (seq " + anchor.seq + ") " + anchor.text).join("\n");
}
