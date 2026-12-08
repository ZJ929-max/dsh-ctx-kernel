import test from "node:test";
import assert from "node:assert/strict";
import { apply } from "../../src/plugin.mjs";
import { TOOL_KIND } from "../../src/contracts/vocabulary.mjs";

function fakeCtx() {
  const handlers = new Map();
  return {
    on: (name, fn) => handlers.set(name, fn),
    logger: { warnings: [], warn(message) { this.warnings.push(message); } },
    handlers,
  };
}

function fakeSession({ toolText = "a".repeat(600), isError = false } = {}) {
  const records = [
    { type: "tool/call", seq: 1, data: { callId: "c1", name: "Read", arguments: JSON.stringify({ file: "a.ts" }) } },
    { type: "tool/result", seq: 2, data: { message: { toolCallId: "c1", isError, content: [{ type: "text", text: toolText }] } } },
    { type: "assistant/message", seq: 3, data: { usage: { inputTokens: 100, outputTokens: 5, cacheReadTokens: 900, totalTokens: 1005 } } },
  ];
  const appends = [];
  return {
    surface: { nodes: [2] },
    seq: 3,
    eventAt: (seq) => records.find((record) => record.seq === seq) ?? null,
    append: (type, data, options) => { appends.push({ type, data, options }); },
    appends,
  };
}

const config = {
  mode: "observe",
  windowTokens: 1000000,
  tools: [{ name: "Read", kind: TOOL_KIND.READ, pathFrom: "file" }],
};

test("plugin mounts with a YAML-shaped config", () => {
  const ctx = fakeCtx();
  const result = apply(ctx, config);
  assert.equal(result.mode, "observe");
  assert.equal(typeof ctx.handlers.get("agent/pre-step"), "function");
});

test("registers the ctx_recall tool after the tools service is injected", () => {
  const registered = [];
  const ctx = fakeCtx();
  ctx.inject = (deps, callback) => {
    assert.deepEqual(deps, ["tools"]);
    callback({ get: (name) => (name === "tools" ? { register: (tool) => registered.push(tool) } : undefined) });
  };
  apply(ctx, config);
  assert.equal(registered.length, 1);
  assert.equal(registered[0].name, "ctx_recall");
});

test("falls back to ctx.get when inject is unavailable", () => {
  const registered = [];
  const ctx = fakeCtx();
  ctx.get = (name) => (name === "tools" ? { register: (tool) => registered.push(tool) } : undefined);
  apply(ctx, config);
  assert.equal(registered.length, 1);
  assert.equal(registered[0].name, "ctx_recall");
});

test("recall tool can be disabled in config", () => {
  const registered = [];
  const ctx = fakeCtx();
  ctx.tools = { register: (tool) => registered.push(tool) };
  apply(ctx, { ...config, recallTool: false });
  assert.equal(registered.length, 0);
});

test("unknown config keys are reported but do not disable the plugin", () => {
  const ctx = fakeCtx();
  const result = apply(ctx, { ...config, unexpectedKey: true });
  assert.equal(result.mode, "observe");
  assert.ok(ctx.logger.warnings.some((line) => line.includes("unexpectedKey")));
});

test("invalid config disables the plugin without throwing", () => {
  const ctx1 = fakeCtx();
  const r1 = apply(ctx1, { ...config, windowTokens: undefined });
  assert.equal(r1.mode, "disabled");
  assert.equal(ctx1.handlers.size, 0);
  assert.match(ctx1.logger.warnings[0], /windowTokens/);

  const ctx2 = fakeCtx();
  const r2 = apply(ctx2, { ...config, tools: [] });
  assert.equal(r2.mode, "disabled");
  assert.equal(ctx2.handlers.size, 0);
});

test("handler runs a pass and observe mode never writes", async () => {
  const ctx = fakeCtx();
  apply(ctx, config);
  const session = fakeSession();
  let nextCalled = false;
  await ctx.handlers.get("agent/pre-step")({ agent: { session } }, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
  assert.equal(session.appends.length, 0);
});

test("dotted pathFrom resolves args without hardcoded keys", async () => {
  const ctx = fakeCtx();
  apply(ctx, { ...config, tools: [{ name: "Read", kind: TOOL_KIND.READ, pathFrom: "input.file" }] });
  const session = fakeSession();
  const records = [
    { type: "tool/call", seq: 1, data: { callId: "c1", name: "Read", arguments: JSON.stringify({ input: { file: "a.ts" } }) } },
    { type: "tool/result", seq: 2, data: { message: { toolCallId: "c1", content: [{ type: "text", text: "a".repeat(600) }] } } },
  ];
  const session2 = { ...session, eventAt: (seq) => records.find((r) => r.seq === seq) ?? null };
  let nextCalled = false;
  await ctx.handlers.get("agent/pre-step")({ agent: { session: session2 } }, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
});
