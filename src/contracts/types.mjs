// Pure data contracts. No host dependency, no policy values, no I/O.
// Every validator throws CtxContractError with a typed code.

import { EVENT_KIND, TOOL_KIND, RULE, PLAN_STATUS } from "./vocabulary.mjs";

export class CtxContractError extends Error {
  constructor(code, detail) {
    super(code + (detail ? ": " + detail : ""));
    this.name = "CtxContractError";
    this.code = code;
  }
}

/** @typedef {{name: string, kind: string, path?: string, callId?: string, outcome?: "ok"|"error"}} ToolRef %}
 *  @typedef {{hash?: string, text?: string, matches?: number}} Content %}
 *  @typedef {{
 *    seq: number,
 *    kind: string,
 *    bytes: number,
 *    tool?: ToolRef,
 *    content?: Content,
 *    protected?: boolean
 *  }} CtxEvent
 *  @typedef {{
 *    events: CtxEvent[],
 *    headSeq: number,
 *    usage: {promptTokens: number, windowTokens: number},
 *    host?: {compactionInFlight?: boolean, leaseHeld?: boolean}
 *  }} Snapshot
 *  @typedef {{
 *    rule: string,
 *    unitSeq: number,
 *    action: "drop",
 *    freedBytes: number,
 *    revertToSeq: number,
 *    evidence: Record<string, unknown>,
 *    receipt: {text: string, recallId?: string}
 *  }} Decision
 */

const EVENT_KINDS = new Set(Object.values(EVENT_KIND));
const TOOL_KINDS = new Set(Object.values(TOOL_KIND));

export function assertEvent(event, where = "event") {
  if (!event || typeof event !== "object") {
    throw new CtxContractError("invalid-event", where + " is not an object");
  }
  if (!Number.isInteger(event.seq) || event.seq < 0) {
    throw new CtxContractError("invalid-event", where + ".seq must be a non-negative integer");
  }
  if (!EVENT_KINDS.has(event.kind)) {
    throw new CtxContractError("invalid-event", where + ".kind is unknown: " + String(event.kind));
  }
  if (!Number.isFinite(event.bytes) || event.bytes < 0) {
    throw new CtxContractError("invalid-event", where + ".bytes must be a non-negative number");
  }
  if (event.tool !== undefined) {
    if (!event.tool || typeof event.tool !== "object" || typeof event.tool.name !== "string") {
      throw new CtxContractError("invalid-event", where + ".tool.name is required");
    }
    if (!TOOL_KINDS.has(event.tool.kind)) {
      throw new CtxContractError("invalid-event", where + ".tool.kind is unknown: " + String(event.tool.kind));
    }
    if (event.tool.outcome !== undefined && event.tool.outcome !== "ok" && event.tool.outcome !== "error") {
      throw new CtxContractError("invalid-event", where + ".tool.outcome must be ok or error");
    }
  }
  if (event.kind === EVENT_KIND.TOOL_RESULT && !event.tool) {
    throw new CtxContractError("invalid-event", where + ": tool-result requires tool metadata");
  }
  return event;
}

export function assertSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== "object") {
    throw new CtxContractError("invalid-snapshot", "snapshot is not an object");
  }
  if (!Array.isArray(snapshot.events)) {
    throw new CtxContractError("invalid-snapshot", "events must be an array");
  }
  if (!Number.isInteger(snapshot.headSeq) || snapshot.headSeq < 0) {
    throw new CtxContractError("invalid-snapshot", "headSeq must be a non-negative integer");
  }
  if (!snapshot.usage || !Number.isFinite(snapshot.usage.promptTokens) || !Number.isFinite(snapshot.usage.windowTokens)) {
    throw new CtxContractError("invalid-snapshot", "usage.promptTokens/windowTokens must be numbers");
  }
  let last = -1;
  for (const event of snapshot.events) {
    assertEvent(event, "events[" + event.seq + "]");
    if (event.seq <= last) {
      throw new CtxContractError("invalid-snapshot", "events must be sorted by seq with no duplicates");
    }
    last = event.seq;
  }
  return snapshot;
}

export function assertDecision(decision, where = "decision") {
  if (!decision || typeof decision !== "object") {
    throw new CtxContractError("invalid-decision", where + " is not an object");
  }
  if (!Object.values(RULE).includes(decision.rule)) {
    throw new CtxContractError("invalid-decision", where + ".rule is unknown: " + String(decision.rule));
  }
  if (!Number.isInteger(decision.unitSeq) || decision.unitSeq < 0) {
    throw new CtxContractError("invalid-decision", where + ".unitSeq must be a non-negative integer");
  }
  if (decision.action !== "drop") {
    throw new CtxContractError("invalid-decision", where + ".action must be drop");
  }
  if (!Number.isFinite(decision.freedBytes) || decision.freedBytes <= 0) {
    throw new CtxContractError("invalid-decision", where + ".freedBytes must be > 0");
  }
  if (!Number.isInteger(decision.revertToSeq) || decision.revertToSeq < 0 || decision.revertToSeq > decision.unitSeq) {
    throw new CtxContractError("invalid-decision", where + ".revertToSeq must be <= unitSeq");
  }
  if (!decision.evidence || typeof decision.evidence !== "object") {
    throw new CtxContractError("invalid-decision", where + ".evidence is required");
  }
  if (!decision.receipt || typeof decision.receipt.text !== "string" || decision.receipt.text.length === 0) {
    throw new CtxContractError("invalid-decision", where + ".receipt.text is required");
  }
  return decision;
}

export function plan({ decisions, freedBytes, revertToSeq, status, reasons = [] }) {
  const result = {
    status,
    decisions: Object.freeze([...decisions]),
    freedBytes,
    revertToSeq,
    reasons: Object.freeze([...reasons]),
  };
  if (status === PLAN_STATUS.OK) {
    for (const decision of result.decisions) assertDecision(decision);
  }
  return Object.freeze(result);
}
