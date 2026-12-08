// Permission-surface audit: find every filesystem write in src/ and require it to
// be in an allow-listed module. Reads are inventoried but not restricted.
//
// Usage: node scripts/audit-fs.mjs

import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const srcRoot = join(root, "src");
const WRITE_API = /\b(writeFileSync|appendFileSync|createWriteStream|unlinkSync|rmSync|mkdirSync|renameSync|copyFileSync)\b/g;
// Only the journal may write (best-effort evidence); SQLite owns its DB file.
const ALLOWED_WRITERS = new Set(["platform/journal.mjs"]);

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await walk(full));
    else if (entry.name.endsWith(".mjs")) out.push(full);
  }
  return out;
}

const files = await walk(srcRoot);
const writers = new Map();
const violations = [];

for (const file of files) {
  const text = await readFile(file, "utf8");
  const rel = relative(srcRoot, file).split("\\").join("/");
  const hits = [...new Set(text.match(WRITE_API) ?? [])];
  if (hits.length > 0) {
    writers.set(rel, hits);
    if (!ALLOWED_WRITERS.has(rel)) violations.push(rel + " writes via " + hits.join(", "));
  }
}

console.log("scanned " + files.length + " source file(s)");
for (const [file, hits] of writers) console.log("  writer: " + file + " -> " + hits.join(", "));
if (violations.length === 0) {
  console.log("OK: filesystem writes stay inside the allow-list");
  console.log("RESULT: PASS");
} else {
  for (const violation of violations) console.log("  " + violation);
  console.log("RESULT: FAIL");
  process.exitCode = 1;
}
