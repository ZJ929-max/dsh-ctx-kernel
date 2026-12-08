// In-memory ledger used by tests and offline examples.
// Production adapters inject a durable implementation with the same shape.

import { createHash } from "node:crypto";

export function createMemoryLedger() {
  const entries = new Map();
  return {
    put({ unitSeq, bytes, text, scope = "" }) {
      const digest = createHash("sha256").update(String(scope) + "\u0000" + String(unitSeq) + "\u0000" + text).digest("hex").slice(0, 24);
      const recallId = "recall:" + digest;
      entries.set(recallId, { recallId, unitSeq, bytes, text, scope, sha256: digest });
      return recallId;
    },
    get(recallId) {
      return entries.get(recallId) ?? null;
    },
    list() {
      return [...entries.values()];
    },
  };
}
