// Live spike plugin (NOT shipped). Two jobs:
//   1. prove handler registration order on the real event bus;
//   2. prove a single-node surfaceOp:replace works and can be read back.
// Mode "observe" never writes; mode "apply-once" writes exactly one replace.

import { appendFileSync } from "node:fs";

export const name = "ctx-kernel-live-spike";

export function apply(ctx, config = {}) {
  const logPath = process.env.CTXK_SPIKE_LOG || "";
  const mode = config.mode ?? "observe";
  const seen = new Set();
  const log = (record) => {
    if (!logPath) return;
    try {
      appendFileSync(logPath, JSON.stringify({ at: Date.now(), ...record }) + "\n");
    } catch {
      // evidence must never break the host
    }
  };

  const findUsage = (session) => {
    try {
      for (let seq = (session.seq ?? 0); seq >= 0; seq -= 1) {
        const event = session.eventAt(seq);
        if (event?.type === "assistant/message" && event.data?.usage) return { seq, usage: event.data.usage };
      }
    } catch {
      return null;
    }
    return null;
  };

  const tryApplyOnce = async (session) => {
    if (seen.has("applied")) return;
    const nodes = session.surface?.nodes ?? [];
    for (const seq of nodes) {
      const event = session.eventAt(seq);
      if (event?.type !== "tool/result") continue;
      const message = event.data?.message;
      if (!message || !Array.isArray(message.content)) continue;
      seen.add("applied");
      const receipt = "[ctx-kernel spike] replaced by evidence run";
      const nextData = { ...event.data, message: { ...message, content: [{ type: "text", text: receipt }] } };
      try {
        const appended = await session.append("tool/result", nextData, {
          surfaceOp: { op: "replace", startSeq: seq, endSeq: seq },
          sourceEventSeqs: [seq],
        });
        const readback = session.eventAt(appended?.seq ?? -1);
        log({
          kind: "apply",
          ok: true,
          targetSeq: seq,
          appendedSeq: appended?.seq ?? null,
          appendedType: appended?.type ?? null,
          readbackText: readback?.data?.message?.content?.[0]?.text ?? null,
          readbackCallId: readback?.data?.message?.toolCallId ?? null,
          nodesAfter: [...(session.surface?.nodes ?? [])],
        });
      } catch (error) {
        log({ kind: "apply", ok: false, targetSeq: seq, message: String(error?.message ?? error), code: error?.code ?? null });
      }
      return;
    }
  };

  // Two handlers: their order in the log is the bus order for same-event handlers.
  ctx.on("agent/pre-step", async (payload, next) => {
    try {
      const session = payload?.agent?.session;
      log({
        kind: "order-a",
        sessionId: session?.id ?? null,
        payloadKeys: Object.keys(payload ?? {}),
        surfaceNodes: Array.isArray(session?.surface?.nodes) ? session.surface.nodes.length : null,
        usage: findUsage(session),
        configMode: mode,
      });
    } catch (error) {
      log({ kind: "order-a-error", message: String(error?.message ?? error) });
    }
    return next();
  });

  ctx.on("agent/pre-step", async (payload, next) => {
    try {
      const session = payload?.agent?.session;
      log({ kind: "order-b", sessionId: session?.id ?? null });
      if (mode === "apply-once" && session) await tryApplyOnce(session);
    } catch (error) {
      log({ kind: "order-b-error", message: String(error?.message ?? error) });
    }
    return next();
  });
}
