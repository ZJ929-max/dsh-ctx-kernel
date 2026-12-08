// Anchor noise calibration: extract anchors from recorded tool results and print
// ONLY aggregate statistics (counts by kind, duplicate rate). No text output.
//
// Usage: node examples/dsh-spike/anchor-stats.mjs <session.v4.jsonl.zstd> [...]

import { readRecords } from "./session-log.mjs";
import { extractAnchors } from "../../src/checkpoint/anchors.mjs";

const paths = process.argv.slice(2);
if (paths.length === 0) {
  console.error("usage: node anchor-stats.mjs <session> [...]");
  process.exit(2);
}

const wide = { limits: { maxAnchors: Number.MAX_SAFE_INTEGER } };

for (const path of paths) {
  const records = readRecords(path);
  const events = [];
  let toolResults = 0;
  for (const record of records) {
    if (record.type !== "tool/result") continue;
    const parts = record.data?.message?.content;
    if (!Array.isArray(parts)) continue;
    const text = parts.filter((part) => part?.type === "text" && typeof part.text === "string").map((part) => part.text).join("");
    if (text.length === 0) continue;
    toolResults += 1;
    events.push({ seq: record.seq, content: { text } });
  }

  const anchors = extractAnchors(events, wide);
  const byKind = {};
  for (const anchor of anchors) byKind[anchor.kind] = (byKind[anchor.kind] ?? 0) + 1;

  let rawOccurrences = 0;
  for (const event of events) rawOccurrences += extractAnchors([event], wide).length;
  const duplicateRate = rawOccurrences === 0 ? 0 : Math.round((1 - anchors.length / rawOccurrences) * 100) / 100;

  console.log(JSON.stringify({
    session: path.split("\\").slice(-3, -2)[0]?.slice(0, 20) ?? "unknown",
    toolResults,
    anchors: anchors.length,
    anchorsByKind: byKind,
    rawOccurrences,
    duplicateRate,
  }));
}
