import test from "node:test";
import assert from "node:assert/strict";
import { mount } from "../../src/adapter/host/mount.mjs";
import { createToolTable } from "../../src/adapter/mapping.mjs";
import { createMemoryLedger } from "../../src/ledger/memory.mjs";
import { mergePolicy } from "../../src/policy/defaults.mjs";
import { TOOL_KIND } from "../../src/contracts/vocabulary.mjs";

const policy = mergePolicy();
const bytes = (text) => Buffer.byteLength(text, "utf8");
const table = createToolTable([{ name: "Read", kind: TOOL_KIND.READ, pathFrom: (args) => args?.file }]);

function fakeCtx() {
  const handlers = new Map();
  const options = new Map();
  return {
    on: (name, fn, opts) => { handlers.set(name, fn); options.set(name, opts); },
    options,
    logger: { warnings: [], warn(message) { this.warnings.push(message); } },
    handlers,
  };
}

function fakeSession() {
  const records = [
    { type: "tool/call", seq: 1, data: { callId: "c1", name: "Read", arguments: "{}" } },
    { type: "tool/result", seq: 2, data: { message: { toolCallId: "c1", content: [{ type: "text", text: "a".repeat(600) }] } } },
  ];
  return { surface: { nodes: [2] }, seq: 2, eventAt: (seq) => records.find((r) => r.seq === seq) ?? null };
}

const options = (overrides = {}) => ({
  policy, table, ledger: createMemoryLedger(),
  resolveTool: () => ({ name: "Read", args: { file: "a" } }),
  estimateBytes: bytes,
  usageOf: () => ({ promptTokens: 50000, windowTokens: 1000000 }),
  mode: "observe",
  ...overrides,
});

test("mount registers a pre-step handler and always calls next()", async () => {
  const ctx = fakeCtx();
  mount(ctx, options());
  const handler = ctx.handlers.get("agent/pre-step");
  assert.equal(typeof handler, "function");
  let called = false;
  const result = await handler({ agent: { session: fakeSession() } }, () => { called = true; });
  assert.equal(called, true);
  assert.equal(result, undefined);
});

test("mount rejects missing required options", () => {
  assert.throws(() => mount(fakeCtx(), { policy }), /requires option: usageOf/);
});

test("a throwing usageOf is swallowed and next() still runs", async () => {
  const ctx = fakeCtx();
  mount(ctx, options({ usageOf: () => { throw new Error("meter down"); } }));
  let called = false;
  await ctx.handlers.get("agent/pre-step")({ agent: { session: fakeSession() } }, () => { called = true; });
  assert.equal(called, true);
  assert.match(ctx.logger.warnings[0], /meter down/);
});

test("missing usage skips the pass without writing", async () => {
  const ctx = fakeCtx();
  const ledger = createMemoryLedger();
  mount(ctx, options({ usageOf: () => null, ledger }));
  let called = false;
  await ctx.handlers.get("agent/pre-step")({ agent: { session: fakeSession() } }, () => { called = true; });
  assert.equal(called, true);
  assert.equal(ledger.list().length, 0);
});
