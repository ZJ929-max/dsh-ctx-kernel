// Semantic vocabulary shared by every layer.
// Host tool names NEVER appear here: the adapter maps them to these kinds.
// Zero imports. Adding a value is an API change and requires an ADR.

export const EVENT_KIND = Object.freeze({
  USER: "user",
  ASSISTANT: "assistant",
  TOOL_RESULT: "tool-result",
  CHECKPOINT: "checkpoint",
  SYSTEM: "system",
});

export const TOOL_KIND = Object.freeze({
  READ: "read",
  WRITE: "write",
  SEARCH: "search",
  OTHER: "other",
});

export const RULE = Object.freeze({
  STALE_READ: "stale-read",
  SUPERSEDED_REREAD: "superseded-reread",
  DUPLICATE_BYTES: "duplicate-bytes",
  EMPTY_SEARCH: "empty-search-episode",
  CALL_ECHO: "call-echo",
});

// Why a rule removes a unit:
//   redundancy — the bytes survive elsewhere (dedupe / reread), so a group must keep one copy;
//   validity   — the bytes are proven worthless (stale / empty search), so deleting all copies is correct.
export const RULE_TRAIT = Object.freeze({
  [RULE.SUPERSEDED_REREAD]: Object.freeze({ requiresSurvivingCopy: true }),
  [RULE.DUPLICATE_BYTES]: Object.freeze({ requiresSurvivingCopy: true }),
  [RULE.STALE_READ]: Object.freeze({ requiresSurvivingCopy: false }),
  [RULE.EMPTY_SEARCH]: Object.freeze({ requiresSurvivingCopy: false }),
  [RULE.CALL_ECHO]: Object.freeze({ requiresSurvivingCopy: false }),
});

export const PLAN_STATUS = Object.freeze({
  OK: "ok",
  EMPTY: "empty",
  BLOCKED: "blocked",
});

export const BLOCK = Object.freeze({
  COMPACTION_IN_FLIGHT: "compaction-in-flight",
  LEASE_HELD: "lease-held",
  NO_POLICY: "no-policy",
  INVALID_SNAPSHOT: "invalid-snapshot",
  INVALID_DECISION: "invalid-decision",
  PROTECTED_UNIT: "protected-unit",
  UNIT_LIMIT: "unit-limit",
  FREED_RATIO: "freed-ratio",
});
