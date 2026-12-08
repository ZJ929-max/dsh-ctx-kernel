// Adversarial property tests for the pure engine (planPass + applyTo).
//
// A self-written xorshift32 PRNG drives snapshot generation. Math.random is
// never used: the same seed must reproduce the same snapshot forever, and a
// failure prints the seed plus the snapshot JSON needed to replay it.
//
// Asserted invariants:
//   a. for an ok plan, applyTo preserves every non-tool event byte-for-byte and
//      the whole prefix before revertToSeq;
//   b. the dropped seq set equals the decision unitSeq set, in strictly
//      increasing order;
//   c. freedBytes equals the sum of the dropped events' bytes;
//   d. re-planning the applied snapshot yields an empty plan (no oscillation);
//   e. every decision has revertToSeq <= unitSeq;
//   f. any invalid rule decision blocks the entire pass with zero partial
//      application.

import test from "node:test";
import assert from "node:assert/strict";
import { planPass, applyTo } from "../../src/core/engine.mjs";
import { mergePolicy } from "../../src/policy/defaults.mjs";
import { EVENT_KIND, TOOL_KIND, RULE, PLAN_STATUS } from "../../src/contracts/vocabulary.mjs";

const POLICY = mergePolicy();
const BASE_SEED = 0x9e3779b9;
const CASE_COUNT = 240;

const PATH_POOL = [
  "src/a.mjs",
  "src/b.mjs",
  "docs/adr/0001.md",
  "README.md",
  "test/one.test.mjs",
];
const HASH_POOL = ["h-alpha", "h-beta", "h-gamma", "h-delta", "h-epsilon"];

function makeRng(seed) {
  let state = (seed >>> 0) || 0x6d2b79f5;
  function next() {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state;
  }
  return {
    next,
    int(maxExclusive) {
      return next() % maxExclusive;
    },
    pick(list) {
      return list[next() % list.length];
    },
  };
}

function pickToolKind(rng) {
  const roll = rng.int(10);
  if (roll < 5) return TOOL_KIND.READ;
  if (roll < 7) return TOOL_KIND.WRITE;
  if (roll < 9) return TOOL_KIND.SEARCH;
  return TOOL_KIND.OTHER;
}

function toolNameFor(kind) {
  if (kind === TOOL_KIND.READ) return "Read";
  if (kind === TOOL_KIND.WRITE) return "Write";
  if (kind === TOOL_KIND.SEARCH) return "Grep";
  return "Other";
}

function generateSnapshot(seed) {
  const rng = makeRng(seed);
  const eventCount = rng.int(41); // 0..40 events
  const events = [];
  for (let seq = 0; seq < eventCount; seq += 1) {
    const kindRoll = rng.int(100);
    let kind;
    if (kindRoll < 20) kind = EVENT_KIND.USER;
    else if (kindRoll < 40) kind = EVENT_KIND.ASSISTANT;
    else if (kindRoll < 50) kind = EVENT_KIND.CHECKPOINT;
    else if (kindRoll < 55) kind = EVENT_KIND.SYSTEM;
    else kind = EVENT_KIND.TOOL_RESULT;

    if (kind !== EVENT_KIND.TOOL_RESULT) {
      events.push({ seq, kind, bytes: rng.int(200) });
      continue;
    }

    const toolKind = pickToolKind(rng);
    const event = { seq, kind, bytes: rng.int(3000) };
    const tool = { name: toolNameFor(toolKind), kind: toolKind };
    if (rng.int(100) < 85) tool.path = rng.pick(PATH_POOL);
    if (toolKind === TOOL_KIND.SEARCH && rng.int(100) < 70) tool.query = "needle-" + rng.int(4);
    event.tool = tool;

    if (rng.int(100) < 80) {
      const content = { hash: rng.pick(HASH_POOL) };
      if (toolKind === TOOL_KIND.SEARCH) {
        const matchesRoll = rng.int(100);
        if (matchesRoll < 45) content.matches = 0;
        else if (matchesRoll < 80) content.matches = 1 + rng.int(5);
        // else: matches stays undefined on purpose (must not be treated as empty)
      }
      event.content = content;
    } else if (toolKind === TOOL_KIND.SEARCH) {
      event.content = { text: "no structured result" };
    }

    if (rng.int(100) < 10) event.protected = true;
    events.push(event);
  }
  return {
    events,
    headSeq: events.length === 0 ? 0 : events[events.length - 1].seq,
    usage: { promptTokens: rng.int(5000), windowTokens: 5000 + rng.int(5000) },
    host: {},
  };
}

function serialize(value) {
  return JSON.stringify(value);
}

function eventsBySeq(events) {
  const map = new Map();
  for (const event of events) map.set(event.seq, event);
  return map;
}

function contextFor(seed, snapshot, extra) {
  return "seed=" + seed
    + "\n" + (extra ? extra + "\n" : "")
    + "snapshot=" + serialize(snapshot);
}

function checkPlanInvariants(result, snapshot, original, seed) {
  const decisions = result.decisions;
  const unitSeqs = decisions.map((decision) => decision.unitSeq);

  // e) revertToSeq <= unitSeq, for every decision in every status.
  for (const decision of decisions) {
    assert.ok(
      decision.revertToSeq <= decision.unitSeq,
      contextFor(seed, original, "decision revertToSeq > unitSeq: " + serialize(decision)),
    );
  }

  // b) strictly increasing decision order, no duplicates.
  for (let index = 1; index < unitSeqs.length; index += 1) {
    assert.ok(
      unitSeqs[index] > unitSeqs[index - 1],
      contextFor(seed, original, "decisions are not strictly increasing: " + serialize(unitSeqs)),
    );
  }

  if (result.status !== PLAN_STATUS.OK) {
    // The engine's all-or-nothing contract: non-ok plans decide nothing.
    assert.equal(decisions.length, 0, contextFor(seed, original, "non-ok plan carried decisions"));
    assert.equal(result.freedBytes, 0, contextFor(seed, original, "non-ok plan freed bytes"));
    return null;
  }

  const applied = applyTo(result, snapshot);
  const surviving = eventsBySeq(applied.events);
  const droppedSeqSet = snapshot.events
    .filter((event) => !surviving.has(event.seq))
    .map((event) => event.seq)
    .sort((a, b) => a - b);
  const decisionSeqSet = [...unitSeqs].sort((a, b) => a - b);

  // b) dropped seq set === decision unitSeq set.
  assert.deepEqual(
    droppedSeqSet,
    decisionSeqSet,
    contextFor(seed, original, "dropped seqs differ from decision unitSeqs"),
  );

  // c) freedBytes === sum of dropped event bytes.
  const expectedFreed = snapshot.events
    .filter((event) => decisionSeqSet.includes(event.seq))
    .reduce((sum, event) => sum + event.bytes, 0);
  assert.equal(
    result.freedBytes,
    expectedFreed,
    contextFor(seed, original, "freedBytes mismatch"),
  );
  assert.equal(applied.freedBytes, result.freedBytes, contextFor(seed, original, "applied freedBytes mismatch"));

  // a) non-tool events are preserved byte-for-byte.
  const originalNonTool = original.events.filter((event) => event.kind !== EVENT_KIND.TOOL_RESULT);
  const appliedNonTool = applied.events.filter((event) => event.kind !== EVENT_KIND.TOOL_RESULT);
  assert.equal(
    appliedNonTool.length,
    originalNonTool.length,
    contextFor(seed, original, "non-tool event count changed"),
  );
  assert.equal(
    serialize(appliedNonTool),
    serialize(originalNonTool),
    contextFor(seed, original, "non-tool events are not byte-identical"),
  );

  // a) prefix before revertToSeq is byte-identical.
  const originalPrefix = original.events.filter((event) => event.seq < result.revertToSeq);
  const appliedPrefix = applied.events.filter((event) => event.seq < result.revertToSeq);
  assert.equal(
    serialize(appliedPrefix),
    serialize(originalPrefix),
    contextFor(seed, original, "prefix before revertToSeq changed"),
  );
  assert.equal(applied.revertToSeq, result.revertToSeq, contextFor(seed, original, "applied revertToSeq mismatch"));

  // Order is preserved and every surviving event is byte-identical.
  for (let index = 1; index < applied.events.length; index += 1) {
    assert.ok(
      applied.events[index].seq > applied.events[index - 1].seq,
      contextFor(seed, original, "applied events are out of order"),
    );
  }
  const originalBySeq = eventsBySeq(original.events);
  for (const event of applied.events) {
    assert.equal(
      serialize(event),
      serialize(originalBySeq.get(event.seq)),
      contextFor(seed, original, "surviving event changed: seq " + event.seq),
    );
  }

  // d) re-planning the applied snapshot must be empty.
  const appliedSnapshot = {
    events: applied.events,
    headSeq: applied.events.length === 0 ? 0 : applied.events[applied.events.length - 1].seq,
    usage: snapshot.usage,
    host: snapshot.host,
  };
  const second = planPass(appliedSnapshot, POLICY);
  assert.equal(
    second.status,
    PLAN_STATUS.EMPTY,
    contextFor(seed, original, "second plan status=" + second.status + " decisions=" + serialize(second.decisions)),
  );
  assert.equal(second.decisions.length, 0, contextFor(seed, original, "second plan still drops events"));

  return applied;
}

test("random snapshots satisfy the engine invariants (seeded, reproducible)", () => {
  let okCases = 0;
  let blockedCases = 0;
  let emptyCases = 0;
  let decisionsSeen = 0;
  const rulesSeen = new Set();

  for (let index = 0; index < CASE_COUNT; index += 1) {
    const seed = (BASE_SEED + Math.imul(index, 0x9e3779b1)) >>> 0;
    let snapshot = null;
    try {
      snapshot = generateSnapshot(seed);
      const original = structuredClone(snapshot);
      const result = planPass(snapshot, POLICY);
      decisionsSeen += result.decisions.length;
      for (const decision of result.decisions) rulesSeen.add(decision.rule);
      if (result.status === PLAN_STATUS.OK) okCases += 1;
      else if (result.status === PLAN_STATUS.BLOCKED) blockedCases += 1;
      else emptyCases += 1;
      checkPlanInvariants(result, snapshot, original, seed);
    } catch (error) {
      throw new Error(contextFor(seed, snapshot, error.message));
    }
  }

  assert.ok(okCases > 0, "expected at least one ok plan, got " + okCases);
  assert.ok(decisionsSeen > 0, "expected at least one decision across all cases");
  assert.ok(rulesSeen.size > 0, "expected at least one rule to fire");
  assert.equal(okCases + blockedCases + emptyCases, CASE_COUNT);
});

test("the generator is deterministic for the same seed", () => {
  for (const seed of [1, 42, BASE_SEED, 0xffffffff]) {
    assert.deepEqual(generateSnapshot(seed), generateSnapshot(seed));
  }
});

test("any invalid rule decision blocks the whole pass with zero partial application", () => {
  const snapshot = {
    events: [
      { seq: 0, kind: EVENT_KIND.TOOL_RESULT, bytes: 900, tool: { name: "Read", kind: TOOL_KIND.READ, path: "src/a.mjs" } },
      { seq: 1, kind: EVENT_KIND.TOOL_RESULT, bytes: 900, tool: { name: "Write", kind: TOOL_KIND.WRITE, path: "src/a.mjs" } },
      { seq: 2, kind: EVENT_KIND.TOOL_RESULT, bytes: 900, tool: { name: "Read", kind: TOOL_KIND.READ, path: "src/b.mjs" } },
      { seq: 3, kind: EVENT_KIND.TOOL_RESULT, bytes: 900, tool: { name: "Read", kind: TOOL_KIND.READ, path: "src/c.mjs" } },
      { seq: 4, kind: EVENT_KIND.TOOL_RESULT, bytes: 900, tool: { name: "Read", kind: TOOL_KIND.READ, path: "src/d.mjs" } },
    ],
    headSeq: 4,
    usage: { promptTokens: 100, windowTokens: 1000 },
    host: {},
  };

  function baseDecision(unit) {
    return {
      rule: RULE.STALE_READ,
      unitSeq: unit.seq,
      action: "drop",
      freedBytes: unit.bytes,
      revertToSeq: unit.seq,
      evidence: { path: unit.tool.path },
      receipt: { text: "[not retained] synthetic" },
    };
  }

  const mutations = [
    ["freedBytes does not match the unit", (unit) => ({ ...baseDecision(unit), freedBytes: unit.bytes + 1 })],
    ["unitSeq does not match the unit", (unit) => ({ ...baseDecision(unit), unitSeq: unit.seq + 1 })],
    ["revertToSeq is after unitSeq", (unit) => ({ ...baseDecision(unit), revertToSeq: unit.seq + 1 })],
    ["receipt is empty", (unit) => ({ ...baseDecision(unit), receipt: { text: "" } })],
    ["rule id is unknown", (unit) => ({ ...baseDecision(unit), rule: "not-a-rule" })],
  ];

  for (const [label, mutate] of mutations) {
    const badRules = [{
      id: RULE.STALE_READ,
      evaluate(unit) {
        if (unit.kind !== EVENT_KIND.TOOL_RESULT) return null;
        return mutate(unit);
      },
    }];
    const result = planPass(snapshot, POLICY, { rules: badRules });
    assert.equal(result.status, PLAN_STATUS.BLOCKED, label + ": expected blocked");
    assert.ok(result.reasons.includes("invalid-decision"), label + ": expected invalid-decision reason, got " + serialize(result.reasons));
    assert.equal(result.decisions.length, 0, label + ": blocked pass must decide nothing");
    assert.equal(result.freedBytes, 0, label + ": blocked pass must free nothing");
  }
});

test("an invalid snapshot is blocked with zero partial application", () => {
  const result = planPass({
    events: [
      { seq: 2, kind: EVENT_KIND.USER, bytes: 1 },
      { seq: 1, kind: EVENT_KIND.USER, bytes: 1 },
    ],
    headSeq: 2,
    usage: { promptTokens: 1, windowTokens: 10 },
  }, POLICY);
  assert.equal(result.status, PLAN_STATUS.BLOCKED);
  assert.ok(result.reasons.includes("invalid-snapshot"));
  assert.equal(result.decisions.length, 0);
});
