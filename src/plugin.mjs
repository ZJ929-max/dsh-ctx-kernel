// Deployable Cordis entry. YAML carries data only: tool table, policy overrides,
// window size and storage path. No tool names or thresholds live in code.
//
// Invalid configuration never breaks the host: the plugin logs one warning and
// registers no handler (fail-closed, zero writes).

import { mergePolicy } from "./policy/defaults.mjs";
import { createToolTable, createPathNormalizer } from "./adapter/mapping.mjs";
import { createSqliteLedger } from "./ledger/sqlite.mjs";
import { createSessionToolResolver } from "./adapter/host/dsh.mjs";
import { mount } from "./adapter/host/mount.mjs";
import { sha256Hex } from "./platform/hash.mjs";
import { utf8Bytes } from "./platform/bytes.mjs";
import { createJournal } from "./platform/journal.mjs";
import { createRecallTool } from "./adapter/host/recall-tool.mjs";

export const name = "ctx-kernel";

export const KNOWN_CONFIG_KEYS = Object.freeze([
  "mode", "windowTokens", "storagePath", "evidencePath", "caseSensitivePaths",
  "tools", "policy", "annotateRecall", "recallTool",
]);

export function apply(ctx, config = {}) {
  const unknown = Object.keys(config).filter((key) => !KNOWN_CONFIG_KEYS.includes(key));
  if (unknown.length > 0) warn(ctx, "ignoring unknown config keys: " + unknown.join(", "));
  const invalid = validate(config);
  if (invalid) {
    warn(ctx, "disabled: " + invalid);
    return { mode: "disabled", reason: invalid };
  }
  const windowTokens = config.windowTokens;
  const policy = mergePolicy(config.policy ?? {});
  const table = createToolTable(config.tools);
  const ledger = createSqliteLedger({
    path: config.storagePath ?? ":memory:",
    recallIdPrefix: policy.recallIdPrefix,
    maxEntries: policy.recallMaxEntries,
  });
  const normalizePath = createPathNormalizer({ caseSensitive: config.caseSensitivePaths !== false });
  const journal = config.evidencePath ? createJournal(config.evidencePath) : null;
  const onResult = journal
    ? (result, session) => journal({
        kind: "pass",
        sessionId: session?.id ?? null,
        mode: result.mode,
        status: result.status,
        applied: result.applied === true,
        decisions: result.plan?.decisions?.length ?? 0,
        freedBytes: result.plan?.freedBytes ?? 0,
        rules: (result.plan?.decisions ?? []).map((decision) => decision.rule),
        recallIds: (result.receipts ?? []).map((receipt) => receipt.recallId),
        reasons: result.plan?.reasons ?? [],
      })
    : undefined;

  const recallToolEnabled = config.recallTool !== false;
  // The tools service may not be provided yet when this plugin mounts, and a
  // non-injected plugin does not see it on ctx.tools. Defer registration until
  // the service is ready; fall back to a direct read for hosts without inject.
  const registerRecallTool = (scoped) => {
    const tools = typeof scoped?.get === "function" ? scoped.get("tools") ?? scoped.tools : scoped?.tools;
    if (typeof tools?.register !== "function") {
      warn(ctx, "recall tool unavailable: tools.register is missing");
      journal?.({ kind: "mounted", recallTool: "unavailable" });
      return;
    }
    try {
      tools.register(createRecallTool({ ledger, maxChars: policy.recallMaxChars }));
      journal?.({ kind: "mounted", recallTool: "registered" });
    } catch (error) {
      warn(ctx, "recall tool registration failed: " + (error?.message ?? String(error)));
      journal?.({ kind: "mounted", recallTool: "failed", message: String(error?.message ?? error) });
    }
  };
  if (recallToolEnabled) {
    journal?.({ kind: "mounted", recallTool: "pending", hasInject: typeof ctx.inject === "function" });
    if (typeof ctx.inject === "function") {
      ctx.inject(["tools"], (scoped) => registerRecallTool(scoped ?? ctx));
    } else {
      registerRecallTool(ctx);
    }
  } else {
    journal?.({ kind: "mounted", recallTool: "disabled" });
  }

  const resolvers = new WeakMap();
  const resolveToolFor = (session) => {
    let resolver = resolvers.get(session);
    if (!resolver) {
      resolver = createSessionToolResolver(session);
      resolvers.set(session, resolver);
    }
    return resolver;
  };

  const usageOf = (session) => {
    if (!session || typeof session.eventAt !== "function") return null;
    for (let seq = session.seq ?? 0; seq >= 0; seq -= 1) {
      const event = session.eventAt(seq);
      if (event?.type !== "assistant/message") continue;
      const usage = event.data?.usage;
      if (!usage) continue;
      const promptTokens = (usage.inputTokens ?? 0) + (usage.cacheReadTokens ?? 0);
      if (promptTokens <= 0) return null;
      return { promptTokens, windowTokens };
    }
    return null;
  };

  return mount(ctx, {
    policy,
    table,
    ledger,
    mode: config.mode ?? "observe",
    estimateBytes: utf8Bytes,
    hashText: sha256Hex,
    normalizePath,
    resolveToolFor,
    usageOf,
    onResult,
    annotateRecall: config.annotateRecall !== false,
  });
}

function validate(config) {
  if (config?.mode !== undefined && config.mode !== "observe" && config.mode !== "apply") {
    return "mode must be observe or apply";
  }
  if (typeof config?.windowTokens !== "number" || config.windowTokens <= 0) {
    return "windowTokens must be a positive number";
  }
  if (!Array.isArray(config.tools) || config.tools.length === 0) {
    return "tools must be a non-empty tool table";
  }
  try {
    mergePolicy(config.policy ?? {});
  } catch (error) {
    return "policy: " + (error?.message ?? String(error));
  }
  return null;
}

function warn(ctx, message) {
  try {
    ctx?.logger?.warn?.("ctx-kernel: " + message);
  } catch {
    // logging must never throw
  }
}

export function createPlugin(config = {}) {
  return { name, apply: (ctx) => apply(ctx, config) };
}
