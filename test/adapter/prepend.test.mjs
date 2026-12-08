import test from "node:test";
import assert from "node:assert/strict";
import { mount } from "../../src/adapter/host/mount.mjs";
import { createToolTable } from "../../src/adapter/mapping.mjs";
import { createMemoryLedger } from "../../src/ledger/memory.mjs";
import { mergePolicy } from "../../src/policy/defaults.mjs";
import { TOOL_KIND } from "../../src/contracts/vocabulary.mjs";

const base = () => ({
  policy: mergePolicy(),
  table: createToolTable([{ name: "read", kind: TOOL_KIND.READ, pathFrom: "file_path" }]),
  ledger: createMemoryLedger(),
  resolveTool: () => null,
  estimateBytes: (text) => text.length,
  usageOf: () => null,
  mode: "observe",
});

function ctxWithOptions() {
  const seen = [];
  return { seen, on: (name, fn, opts) => seen.push({ name, opts }), logger: { warn() {} } };
}

test("registers prepended by default so Stage-0.5 runs before the engine", () => {
  const ctx = ctxWithOptions();
  const result = mount(ctx, base());
  assert.deepEqual(ctx.seen[0].opts, { prepend: true });
  assert.equal(result.prepend, true);
});

test("prepend can be disabled explicitly", () => {
  const ctx = ctxWithOptions();
  const result = mount(ctx, { ...base(), prepend: false });
  assert.deepEqual(ctx.seen[0].opts, {});
  assert.equal(result.prepend, false);
});
