// Clean fixture for scripts/audit-no-hardcode.mjs. Never imported by tests.
// Proves the audit allows 0/1/-1, array indexes, and never reads comments or
// string bodies as code.

import { EVENT_KIND } from "../../contracts/vocabulary.mjs";

export function pick(items) {
  // A comment with 2 and 3 must be invisible to the audit.
  const label = "numbers 2, 3 and 4 inside a string are data, not code";
  const first = items[0];
  const second = items[1];
  const third = items[2];
  const floor = -1;
  const clamped = Math.max(floor, Math.min(first, 1));
  return { label, first, second, third, clamped, EVENT_KIND };
}
