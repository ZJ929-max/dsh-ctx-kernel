// Compare two recorded sessions structurally.
// Usage: node scripts/compare.mjs <a.jsonl.zstd> <b.jsonl.zstd>

import { readRecords } from "../examples/dsh-spike/session-log.mjs";
import { compareRecords } from "../src/replay/compare.mjs";

const [leftPath, rightPath] = process.argv.slice(2);
if (!leftPath || !rightPath) {
  console.error("usage: node scripts/compare.mjs <a.jsonl.zstd> <b.jsonl.zstd>");
  process.exit(2);
}
console.log(JSON.stringify(compareRecords(readRecords(leftPath), readRecords(rightPath)), null, 2));
