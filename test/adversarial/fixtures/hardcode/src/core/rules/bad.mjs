// Negative fixture for scripts/audit-no-hardcode.mjs. Never imported by tests.
// It deliberately contains every violation the audit must catch.

import { hostHelper } from "@deepseek-ai/host-runtime";
import { POLICY_DEFAULTS } from "../../policy/defaults.mjs";

export function evaluate(unit, ctx) {
  // A comment with a bare 2 must not be reported.
  const label = "a string with a bare 2 must not be reported";
  const limit = process.env.CTX_LIMIT;
  const doubled = unit.bytes * 2;
  return { label, limit, doubled, policy: POLICY_DEFAULTS, hostHelper };
}
