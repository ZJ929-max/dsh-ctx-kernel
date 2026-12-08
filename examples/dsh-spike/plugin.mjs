// Spike plugin (NOT shipped): read-only observation of the host around
// agent/pre-step. It proves what the host exposes before we ever rewrite history.
//
// Mounted only via --patch in an isolated profile. Uses node:fs for evidence;
// this file is outside src/ on purpose, so the layering audit does not apply.

import { appendFileSync } from "node:fs";

export const name = "ctx-kernel-spike";

export function apply(ctx, config = {}) {
  const logPath = process.env.CTXK_SPIKE_LOG || "";
  const seen = new Set();
  const startedAt = Date.now();

  function log(record) {
    if (!logPath) return;
    try {
      appendFileSync(logPath, JSON.stringify({ at: Date.now(), ...record }) + "\n");
    } catch {
      // evidence must never break the host
    }
  }

  ctx.on("agent/pre-step", (payload, next) => {
    try {
      const agent = payload?.agent;
      const session = agent?.session;
      const surface = session?.surface;
      const nodes = surface?.nodes;
      const first = !seen.has("first");
      if (first) {
        seen.add("first");
        log({
          kind: "shape",
          payloadKeys: Object.keys(payload ?? {}),
          sessionKeys: session ? Object.keys(session) : null,
          surfaceKeys: surface ? Object.keys(surface) : null,
          config,
          startedAt,
        });
      }
      log({
        kind: "pre-step",
        sessionId: session?.id ?? null,
        seq: typeof session?.seq === "number" ? session.seq : null,
        nodeCount: Array.isArray(nodes) ? nodes.length : null,
        replaceGeneration: surface?.replaceGeneration ?? null,
        messageCount: Array.isArray(payload?.messages) ? payload.messages.length : null,
        hasToolResults: Array.isArray(nodes)
          ? nodes.some((seq) => {
              try {
                return session?.eventAt?.(seq)?.type === "tool/result";
              } catch {
                return false;
              }
            })
          : null,
      });
    } catch (error) {
      log({ kind: "error", message: String(error?.message ?? error) });
    }
    return next();
  });
}
