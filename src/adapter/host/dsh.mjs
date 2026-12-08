// DSH host adapter: turns a live session into a Snapshot and commits a Plan.
//
// It is written against the *observed* surface API (session.surface.nodes,
// session.eventAt, session.append) and deliberately takes the risky parts as
// injected collaborators, because the live spike is not authorized yet:
//   - resolveTool(callId): tool name/args come from the paired tool/call event
//   - makeReplaceOp(seq): the exact surfaceOp envelope (observed, not yet verified)
//   - estimateBytes / hashText: encoding + hashing belong to the host layer
//
// No node: imports here; keeps the layering audit honest.

import { EVENT_KIND, TOOL_KIND } from "../../contracts/vocabulary.mjs";
import { assertSnapshot, CtxContractError } from "../../contracts/types.mjs";
import { createSnapshotBuilder, createPathNormalizer } from "../mapping.mjs";
import { planToOps } from "../ops.mjs";

const KNOWN_EVENT_KIND = Object.freeze({
  "user/message": EVENT_KIND.USER,
  "assistant/message": EVENT_KIND.ASSISTANT,
  "tool/result": EVENT_KIND.TOOL_RESULT,
  "system/message": EVENT_KIND.SYSTEM,
  "compaction/summary": EVENT_KIND.CHECKPOINT,
});

/**
 * @param {{
 *   session: {surface: {nodes: number[]}, eventAt: (seq: number) => any, seq?: number},
 *   table: ReturnType<import("../mapping.mjs").createToolTable>,
 *   resolveTool: (callId: string) => {name: string, args?: unknown} | null,
 *   estimateBytes: (text: string) => number,
 *   hashText?: (text: string) => string,
 *   normalizePath?: (path: string|undefined) => string|undefined,
 *   usage: {promptTokens: number, windowTokens: number},
 *   compactionInFlight?: boolean,
 *   leaseHeld?: boolean
 * }} input
 */
/**
 * Resolve tool calls from the session log. tool/call is log-only (not on the
 * surface), so we scan with eventAt() and cache; the cursor keeps it O(new).
 * @param {{eventAt: (seq: number) => any, seq?: number}} session
 */
export function createSessionToolResolver(session) {
  const cache = new Map();
  let cursor = 0;
  function scanTo(target) {
    const head = Math.max(target, typeof session.seq === "number" ? session.seq : target);
    for (let seq = cursor; seq <= head; seq += 1) {
      const record = session.eventAt(seq);
      if (!record || record.type !== "tool/call") continue;
      const callId = record.data?.callId;
      if (typeof callId !== "string" || typeof record.data?.name !== "string") continue;
      let args;
      try {
        args = JSON.parse(record.data.arguments);
      } catch {
        args = undefined;
      }
      cache.set(callId, { name: record.data.name, args });
    }
    cursor = head + 1;
  }
  return (callId) => {
    if (cache.has(callId)) return cache.get(callId);
    scanTo(typeof session.seq === "number" ? session.seq : 0);
    return cache.get(callId) ?? null;
  };
}

export function buildSnapshotFromSession(input) {
  const {
    session, table, resolveTool, estimateBytes, hashText,
    normalizePath = createPathNormalizer(), usage, compactionInFlight = false, leaseHeld = false,
  } = input;
  if (!session?.surface || !Array.isArray(session.surface.nodes)) {
    throw new CtxContractError("invalid-session", "session.surface.nodes is required");
  }
  if (typeof session.eventAt !== "function") {
    throw new CtxContractError("invalid-session", "session.eventAt is required");
  }
  const builder = createSnapshotBuilder({ table, normalizePath, hashText, estimateBytes });
  const nodes = [...session.surface.nodes].sort((a, b) => a - b);

  for (const seq of nodes) {
    const record = session.eventAt(seq);
    if (!record) continue;
    const kind = KNOWN_EVENT_KIND[record.type] ?? EVENT_KIND.SYSTEM;
    if (kind !== EVENT_KIND.TOOL_RESULT) {
      builder.addEvent({ seq, kind, bytes: 0 });
      continue;
    }
    const message = record.data?.message ?? {};
    const text = Array.isArray(message.content)
      ? message.content.filter((part) => part?.type === "text" && typeof part.text === "string").map((part) => part.text).join("")
      : "";
    const callId = message.toolCallId ?? message.source?.callId;
    const tool = callId ? resolveTool(callId) : null;
    if (!tool) {
      // Unknown tool: opaque, non-candidate. Never guess a semantic kind.
      builder.addEvent({ seq, kind: EVENT_KIND.SYSTEM, bytes: 0, protected: true });
      continue;
    }
    builder.addToolResult({
      seq,
      name: tool.name,
      args: tool.args,
      text,
      outcome: message.isError === true ? "error" : "ok",
      protected: message.isError === true ? true : undefined,
    });
  }

  const snapshot = builder.build({
    headSeq: typeof session.seq === "number" ? session.seq : nodes.at(-1) ?? 0,
    promptTokens: usage.promptTokens,
    windowTokens: usage.windowTokens,
    compactionInFlight,
    leaseHeld,
  });
  assertSnapshot(snapshot);
  return snapshot;
}

/**
 * Commit a Plan to a session: ledger first, then ordered replace appends.
 * Returns the ops that were appended (useful for evidence and tests).
 *
 * @param {{
 *   session: {eventAt: Function, append: Function, flush?: Function},
 *   plan: object,
 *   ledger: {put: Function},
 *   makeReplaceOp?: (seq: number) => object,
 *   mintReceipt?: (decision: object) => {text: string}
 * }} input
 */
export async function commitPlanToSession(input) {
  const { session, plan, ledger, makeReplaceOp = defaultReplaceOp, mintReceipt, annotateRecall = true } = input;
  if (!session || typeof session.append !== "function") {
    throw new CtxContractError("invalid-session", "session.append is required");
  }
  const receiptsBySeq = new Map();
  for (const decision of plan.decisions) {
    const event = session.eventAt(decision.unitSeq);
    if (!event || event.type !== "tool/result") {
      throw new CtxContractError("invalid-decision", "decision points at a non tool/result event: " + decision.unitSeq);
    }
    const baseText = typeof mintReceipt === "function" ? mintReceipt(decision).text : decision.receipt.text;
    // The ledger must hold the REMOVED BYTES, not the receipt: recall exists to
    // restore what was deleted. The receipt is only the model-facing replacement.
    const originalText = textOfToolResult(event);
    const recallId = ledger.put({
      unitSeq: decision.unitSeq,
      bytes: decision.freedBytes,
      text: originalText,
      scope: typeof session.id === "string" ? session.id : "",
    });
    // The receipt is what the model sees; the recall id makes the removal
    // recoverable by a human reading the transcript (no model tool is implied).
    const text = annotateRecall
      ? baseText + " (recall id " + recallId + "; recoverable by the operator)"
      : baseText;
    receiptsBySeq.set(decision.unitSeq, { text, recallId });
  }

  const projected = planToOps(plan, { receiptsBySeq });
  const appended = [];
  for (const op of projected.ops) {
    const event = session.eventAt(op.seq);
    const message = event.data?.message;
    if (!message || typeof message !== "object") {
      throw new CtxContractError("invalid-session", "tool/result event has no message at seq " + op.seq);
    }
    const nextData = {
      ...event.data,
      message: {
        ...message,
        content: [{ type: "text", text: op.text }],
      },
    };
    await session.append("tool/result", nextData, makeReplaceOp(op.seq));
    appended.push(op);
  }
  if (typeof session.flush === "function") await session.flush();
  return { ops: appended, receipts: [...receiptsBySeq.entries()].map(([seq, value]) => ({ seq, ...value })) };
}

function textOfToolResult(event) {
  const parts = event?.data?.message?.content;
  if (!Array.isArray(parts)) return "";
  return parts
    .filter((part) => part?.type === "text" && typeof part.text === "string")
    .map((part) => part.text)
    .join("");
}

// Verified against dsh-session src/types.ts: SurfaceOp = 'append' |
// { op: 'replace', startSeq, endSeq }, and sourceEventSeqs must include every
// shadowed surface node. Single-node replace therefore cites exactly [seq].
export function defaultReplaceOp(seq) {
  return {
    surfaceOp: { op: "replace", startSeq: seq, endSeq: seq },
    sourceEventSeqs: [seq],
  };
}

