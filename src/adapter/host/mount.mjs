// Cordis mount: the only place that knows about the host event bus.
// All risky inputs are injected, and every failure is swallowed into a warning
// so the host never fails a model step because of this plugin.

import { runPass } from "./runtime.mjs";

const REQUIRED = ["usageOf", "estimateBytes", "ledger", "policy", "table"];

export function mount(ctx, options) {
  for (const key of REQUIRED) {
    if (options?.[key] === undefined) throw new Error("ctx-kernel mount requires option: " + key);
  }
  if (options.resolveTool === undefined && options.resolveToolFor === undefined) {
    throw new Error("ctx-kernel mount requires option: resolveTool or resolveToolFor");
  }
  if (typeof ctx?.on !== "function") throw new Error("ctx-kernel mount requires ctx.on");
  const mode = options.mode ?? "observe";
  if (mode !== "observe" && mode !== "apply") throw new Error("invalid mode: " + String(mode));
  const warn = (message) => {
    try {
      ctx.logger?.warn?.("ctx-kernel: " + message);
    } catch {
      // logging must never throw
    }
  };

  // Stage-0.5 must run before the compaction engine's own pre-step handler.
  // Cordis supports listener options: a boolean is shorthand for `prepend`.
  const listenerOptions = options.prepend === false ? {} : { prepend: true };
  ctx.on("agent/pre-step", async (payload, next) => {
    try {
      const session = payload?.agent?.session;
      if (!session) return next();
      const usage = await options.usageOf(session);
      if (!usage) return next();
      const result = await runPass({
        session,
        usage,
        policy: options.policy,
        table: options.table,
        resolveTool: options.resolveToolFor ? options.resolveToolFor(session) : options.resolveTool,
        estimateBytes: options.estimateBytes,
        hashText: options.hashText,
        normalizePath: options.normalizePath,
        ledger: options.ledger,
        mode,
        makeReplaceOp: options.makeReplaceOp,
        annotateRecall: options.annotateRecall,
        compactionInFlight: options.compactionInFlight?.(session) === true,
        leaseHeld: options.leaseHeld?.(session) === true,
      });
      options.onResult?.(result, session);
    } catch (error) {
      warn("pass skipped: " + (error?.message ?? String(error)));
    }
    return next();
  }, listenerOptions);
  return { mode, prepend: listenerOptions.prepend === true };
}
