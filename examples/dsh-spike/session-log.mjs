// Read a DSH session log (multi-frame zstd + JSONL) into records.
// Structure only; callers decide what to print.
import { readFileSync } from "node:fs";
import { zstdDecompressSync } from "node:zlib";

const MAGIC = [0x28, 0xb5, 0x2f, 0xfd];

export function readRecords(path) {
  const raw = readFileSync(path);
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
      // keep the frames that decode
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
  return records;
}
