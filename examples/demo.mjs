// Five-minute offline demo: no host, no model, no network.
// Shows plan -> apply -> recall on a synthetic session.
//
// Usage: node examples/demo.mjs

import { planPass, applyTo } from "../src/core/engine.mjs";
import { mergePolicy } from "../src/policy/defaults.mjs";
import { createMemoryLedger } from "../src/ledger/memory.mjs";
import { EVENT_KIND, TOOL_KIND } from "../src/contracts/vocabulary.mjs";
import { summarize } from "../src/report/summary.mjs";

const policy = mergePolicy();
const bytes = (text) => Buffer.byteLength(text, "utf8");
const text = "fixture line for the demo: quick brown fox.\n";

const events = [
  { seq: 1, kind: EVENT_KIND.TOOL_RESULT, bytes: bytes(text.repeat(20)), content: { text: text.repeat(20), hash: "h-a" }, tool: { name: "read", kind: TOOL_KIND.READ, path: "a.ts", outcome: "ok" } },
  { seq: 2, kind: EVENT_KIND.USER, bytes: 5 },
  { seq: 3, kind: EVENT_KIND.TOOL_RESULT, bytes: bytes(text.repeat(20)), content: { text: text.repeat(20), hash: "h-a" }, tool: { name: "read", kind: TOOL_KIND.READ, path: "a.ts", outcome: "ok" } },
  { seq: 4, kind: EVENT_KIND.ASSISTANT, bytes: 10 },
];

const snapshot = {
  events,
  headSeq: 4,
  usage: { promptTokens: 5000, windowTokens: 1000000 },
  host: {},
};

const plan = planPass(snapshot, policy);
console.log("plan:", plan.status, "decisions:", plan.decisions.length);
for (const decision of plan.decisions) {
  console.log("  - rule=" + decision.rule + " seq=" + decision.unitSeq + " freedBytes=" + decision.freedBytes);
}

const applied = applyTo(plan, snapshot);
console.log("after apply: nodes =", applied.events.map((event) => event.seq).join(","));

const ledger = createMemoryLedger();
const receipts = plan.decisions.map((decision) => {
  const removed = events.find((event) => event.seq === decision.unitSeq)?.content?.text ?? "";
  const recallId = ledger.put({ unitSeq: decision.unitSeq, bytes: decision.freedBytes, text: removed, scope: "demo" });
  return { atSeq: decision.unitSeq, text: decision.receipt.text, recallId };
});
console.log("receipts:", receipts.map((receipt) => receipt.text + " (" + receipt.recallId + ")").join(" | "));

const restored = ledger.get(receipts[0].recallId);
console.log("recall bytes:", restored.bytes, "text length:", restored.text.length);

const summary = summarize([{ kind: "pass", applied: true, decisions: plan.decisions.length, freedBytes: plan.freedBytes }], ledger.list());
console.log("summary:", JSON.stringify(summary));
