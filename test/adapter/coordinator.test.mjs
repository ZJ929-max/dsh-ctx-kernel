import test from "node:test";
import assert from "node:assert/strict";
import { createCoordinator } from "../../src/adapter/coordinator.mjs";
import { createMemoryLedger } from "../../src/ledger/memory.mjs";
import { mergePolicy } from "../../src/policy/defaults.mjs";
import { EVENT_KIND, TOOL_KIND } from "../../src/contracts/vocabulary.mjs";

const policy = mergePolicy();

function snapshot(events, host = {}) {
  return { events, headSeq: events.at(-1)?.seq ?? 0, usage: { promptTokens: 50000, windowTokens: 1000000 }, host };
}

function read(seq) {
  return { seq, kind: EVENT_KIND.TOOL_RESULT, bytes: 900, content: { text: "x".repeat(900) }, tool: { name: "Read", kind: TOOL_KIND.READ, path: "a.ts" } };
}

function write(seq) {
  return { seq, kind: EVENT_KIND.TOOL_RESULT, bytes: 10, tool: { name: "Write", kind: TOOL_KIND.WRITE, path: "a.ts" } };
}

test("refuses a second pass while the lease is held", () => {
  const coordinator = createCoordinator({ ledger: createMemoryLedger(), policy });
  const snap = snapshot([read(1), write(2)]);
  const first = coordinator.begin(snap);
  assert.equal(first.status, "ok");
  const second = coordinator.begin(snap);
  assert.equal(second.status, "blocked");
  assert.ok(second.reasons.includes("lease-held"));
});

test("writes receipts to the ledger before applying", async () => {
  const ledger = createMemoryLedger();
  const coordinator = createCoordinator({ ledger, policy });
  const snap = snapshot([read(1), write(2)]);
  const { plan } = coordinator.begin(snap);
  let applied = null;
  const result = await coordinator.commit({ plan, snapshot: snap, apply: (input) => { applied = input; } });
  assert.equal(result.ok, true);
  assert.equal(ledger.list().length, 1);
  assert.equal(applied.receipts[0].recallId, ledger.list()[0].recallId);
});

test("recall restores the dropped bytes byte-exactly", async () => {
  const ledger = createMemoryLedger();
  const coordinator = createCoordinator({ ledger, policy });
  const unit = read(1);
  const snap = snapshot([unit, write(2)]);
  const { plan } = coordinator.begin(snap);
  await coordinator.commit({ plan, snapshot: snap, apply: () => {} });
  const restored = ledger.get(ledger.list()[0].recallId);
  assert.equal(restored.text, unit.content.text);
});

test("apply failure marks recovery-pending and blocks further passes", async () => {
  const coordinator = createCoordinator({ ledger: createMemoryLedger(), policy });
  const snap = snapshot([read(1), write(2)]);
  const { plan } = coordinator.begin(snap);
  const result = await coordinator.commit({ plan, snapshot: snap, apply: () => { throw new Error("host refused"); } });
  assert.equal(result.ok, false);
  assert.equal(coordinator.status().recoveryPending, true);
  assert.equal(coordinator.begin(snapshot([read(3), write(4)])).status, "blocked");
});

test("no pass while compaction is in flight", () => {
  const coordinator = createCoordinator({ ledger: createMemoryLedger(), policy });
  const result = coordinator.begin(snapshot([read(1), write(2)], { compactionInFlight: true }));
  assert.equal(result.status, "blocked");
  assert.ok(result.reasons.includes("compaction-in-flight"));
});
