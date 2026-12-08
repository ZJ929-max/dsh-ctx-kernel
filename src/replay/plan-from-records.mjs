// Pure replay: rebuild a surface from recorded session events and run the
// planner. No I/O, no host imports — testable with synthetic records.

import { createToolTable } from "../adapter/mapping.mjs";
import { buildSnapshotFromSession } from "../adapter/host/dsh.mjs";
import { planPass } from "../core/engine.mjs";

const DEFAULT_TOOLS = Object.freeze([
  { name: "read", kind: "read", pathFrom: "file_path" },
  { name: "write", kind: "write", pathFrom: "file_path" },
]);

export function rebuildSurface(records, { preApply = false } = {}) {
  const surface = [];
  for (const record of records) {
    if (record.seq === undefined) continue;
    const op = record.surfaceOp;
    if (op === "append") surface.push(record.seq);
    else if (op && op.op === "replace" && !preApply) {
      for (let i = surface.length - 1; i >= 0; i -= 1) {
        if (surface[i] >= op.startSeq && surface[i] <= op.endSeq) surface.splice(i, 1);
      }
      surface.push(record.seq);
    }
  }
  surface.sort((a, b) => a - b);
  return surface;
}

export function planFromRecords(records, options = {}) {
  const { preApply = false, policy, table, bytes, hash } = options;
  const bySeq = new Map(records.map((record) => [record.seq, record]));
  const surface = rebuildSurface(records, { preApply });

  let callByName = new Map();
  for (const record of records) {
    if (record.type !== "tool/call" || typeof record.data?.callId !== "string") continue;
    let args;
    try {
      args = JSON.parse(record.data.arguments);
    } catch {
      args = undefined;
    }
    callByName.set(record.data.callId, { name: record.data.name, args });
  }

  const session = {
    surface: { nodes: surface },
    seq: records.at(-1)?.seq ?? 0,
    eventAt: (seq) => bySeq.get(seq) ?? null,
  };
  const usageRecord = [...records].reverse().find((record) => record.type === "assistant/message" && record.data?.usage);
  const usage = usageRecord
    ? {
        promptTokens: (usageRecord.data.usage.inputTokens ?? 0) + (usageRecord.data.usage.cacheReadTokens ?? 0),
        windowTokens: options.windowTokens ?? usageRecord.data.usage.totalTokens ?? 1,
      }
    : { promptTokens: 0, windowTokens: options.windowTokens ?? 1 };

  const snapshot = buildSnapshotFromSession({
    session,
    table: table ?? createToolTable(DEFAULT_TOOLS),
    resolveTool: (callId) => callByName.get(callId) ?? null,
    estimateBytes: bytes ?? ((text) => text.length),
    hashText: hash,
    usage,
  });
  const plan = planPass(snapshot, policy);
  const applied = records
    .filter((record) => record.surfaceOp?.op === "replace")
    .map((record) => ({ seq: record.seq, target: record.surfaceOp.startSeq, end: record.surfaceOp.endSeq }));
  return { surface, snapshot, plan, applied, usage };
}
