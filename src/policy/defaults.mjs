// Every tunable value lives here, with its unit and the reason it exists.
// Core rules must never import this file; it is merged into a Policy by the adapter.

import { RULE } from "../contracts/vocabulary.mjs";

export const POLICY_DEFAULTS = Object.freeze({
  /** Tool results smaller than this are never candidates. Unit: bytes. */
  barBytes: 512,
  /** A pass that frees less than this is not worth a history rewrite. Unit: bytes. */
  floorBytes: 256,
  /** Upper bound of decisions in one pass; keeps a single rewrite reviewable. Unit: count. */
  maxUnitsPerPass: 200,
  /** Never free more than this share of the estimated prompt size in one pass. Unit: ratio 0..1. */
  maxFreedRatioPerPass: 0.5,
  /** Coarse prompt-size estimate used only by the ratio guard. Unit: bytes per token. */
  bytesPerToken: 4,
  /** Per-rule switches. Defaults follow the upstream reference semantics. */
  rules: Object.freeze({
    [RULE.STALE_READ]: true,
    [RULE.SUPERSEDED_REREAD]: true,
    [RULE.DUPLICATE_BYTES]: true,
    [RULE.EMPTY_SEARCH]: true,
    [RULE.CALL_ECHO]: false,
  }),
  /** Byte-exact comparisons are required for these rules; never fuzzy. */
  exactBytes: true,
  /** Recall ids are opaque; this prefix only aids human reading of receipts. */
  recallIdPrefix: "recall:",
  /** Oldest recall entries are dropped beyond this count. Unit: entries. 0 = unlimited. */
  recallMaxEntries: 5000,
  /** Maximum characters returned by the recall tool in one call. Unit: chars. */
  recallMaxChars: 20000,
});

const RANGES = Object.freeze({
  barBytes: [0, 10 * 1024 * 1024],
  floorBytes: [0, 10 * 1024 * 1024],
  maxUnitsPerPass: [1, 10000],
  maxFreedRatioPerPass: [0, 1],
  bytesPerToken: [1, 16],
  recallMaxEntries: [0, 1000000],
  recallMaxChars: [1, 1000000],
});

function validatePolicy(candidate) {
  const errors = [];
  for (const key of Object.keys(candidate)) {
    if (key !== "rules" && !(key in POLICY_DEFAULTS)) errors.push("unknown key: " + key);
  }
  for (const [key, [min, max]] of Object.entries(RANGES)) {
    const value = candidate[key];
    if (typeof value !== "number" || !Number.isFinite(value)) {
      errors.push(key + " must be a number");
      continue;
    }
    if (value < min || value > max) errors.push(key + " out of range [" + min + ", " + max + "]");
  }
  if (candidate.rules !== undefined) {
    if (!candidate.rules || typeof candidate.rules !== "object") errors.push("rules must be an object");
    else {
      for (const [rule, enabled] of Object.entries(candidate.rules)) {
        if (!(rule in POLICY_DEFAULTS.rules)) errors.push("unknown rule: " + rule);
        else if (typeof enabled !== "boolean") errors.push("rules." + rule + " must be boolean");
      }
    }
  }
  if (candidate.recallIdPrefix !== undefined && typeof candidate.recallIdPrefix !== "string") {
    errors.push("recallIdPrefix must be a string");
  }
  return errors;
}

export function mergePolicy(overrides = {}) {
  const merged = {
    ...POLICY_DEFAULTS,
    ...overrides,
    rules: { ...POLICY_DEFAULTS.rules, ...(overrides.rules ?? {}) },
  };
  const errors = validatePolicy(merged);
  if (errors.length > 0) {
    const error = new Error("invalid policy: " + errors.join("; "));
    error.code = "invalid-policy";
    error.details = errors;
    throw error;
  }
  return Object.freeze({ ...merged, rules: Object.freeze({ ...merged.rules }) });
}
