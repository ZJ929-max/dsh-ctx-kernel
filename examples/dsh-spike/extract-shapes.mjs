// Offline spike: read a real DSH session log (zstd frames) and print STRUCTURE only.
// Never prints message text, tool output or arguments — only keys, counts and types.
// Usage: node examples/dsh-spike/extract-shapes.mjs <session.jsonl.zstd>

import { readFileSync } from "node:fs";
import { zstdDecompressSync } from "node:zlib";

const file = process.argv[2];
if (!file) {
  console.error("usage: node extract-shapes.mjs <session.jsonl.zstd>");
  process.exit(2);
}
const raw = readFileSync(file);
const MAGIC = [0x28, 0xb5, 0x2f, 0xfd];
const offsets = [];
for (let i = 0; i + 4 <= raw.length; i += 1) {
  if (raw[i] === MAGIC[0] && raw[i + 1] === MAGIC[1] && raw[i + 2] === MAGIC[2] && raw[i + 3] === MAGIC[3]) offsets.push(i);
}
const chunks = [];
for (let i = 0; i < offsets.length; i += 1) {
  const end = i + 1 < offsets.length ? offsets[i + 1] : raw.length;
  try {
    chunks.push(zstdDecompressSync(raw.subarray(offsets[i], end)).toString("utf8"));
  } catch {
    // keep whatever frames decode
  }
}
const records = [];
for (const line of chunks.join("").split("\n")) {
  if (line.trim().length === 0) continue;
  try {
    records.push(JSON.parse(line));
  } catch {
    // ignore non-JSON rows
  }
}
const onlyType = process.argv[3];
const typeCounts = new Map();
const samples = new Map();
const surfaceOpCounts = new Map();
for (const record of records) {
  const type = typeof record?.type === "string" ? record.type : "<no-type>";
  typeCounts.set(type, (typeCounts.get(type) ?? 0) + 1);
  const op = typeof record?.surfaceOp === "string" ? record.surfaceOp : record?.surfaceOp ? "<object>" : "<none>";
  surfaceOpCounts.set(op, (surfaceOpCounts.get(op) ?? 0) + 1);
  if (onlyType && type !== onlyType) continue;
  if (!samples.has(type)) samples.set(type, record);
}
const shapeOf = (value, depth = 0) => {
  if (depth > (onlyType ? 4 : 2)) return typeof value;
  if (Array.isArray(value)) return ["array", value.length > 0 ? shapeOf(value[0], depth + 1) : "empty"];
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).slice(0, 14).map(([k, v]) => [k, shapeOf(v, depth + 1)]));
  }
  return value === null ? "null" : typeof value;
};
if (process.argv[4] === "--raw") {
  const wanted = process.argv[5];
  for (const record of records) {
    if (wanted && record?.type !== wanted) continue;
    console.log(JSON.stringify(record));
  }
  process.exit(0);
}
console.log(JSON.stringify({
  bytes: raw.length,
  frames: offsets.length,
  records: records.length,
  typeCounts: Object.fromEntries([...typeCounts].sort((a, b) => b[1] - a[1])),
  samples: Object.fromEntries([...samples].map(([type, record]) => [type, shapeOf(record)])),
}, null, 2));
