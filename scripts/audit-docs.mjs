// Advisory docs consistency audit: every path mentioned in Markdown must exist.
// Catches command drift after renames (e.g. a script moved but docs kept the old path).
//
// Usage: node scripts/audit-docs.mjs

import { readdir, readFile, access } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await walk(full));
    else if (entry.name.endsWith(".md")) out.push(full);
  }
  return out;
}

const docs = [join(root, "README.md"), ...(await walk(join(root, "docs"))), ...(await walk(join(root, "examples")))];
const pattern = /(?:scripts|src|examples|docs)\/[A-Za-z0-9_.\/-]+\.(?:mjs|js|md|yml)(?![A-Za-z0-9])/g;
// Paths quoted from upstream projects (weave/lcm), not files in this repo.
const UPSTREAM = new Set(["src/events.js", "src/region.js", "src/index.js", "src/summarize.js", "src/prep.js", "scripts/test.mjs"]);
const missing = [];
let checked = 0;

for (const file of docs) {
  const text = await readFile(file, "utf8");
  for (const match of text.match(pattern) ?? []) {
    checked += 1;
    if (UPSTREAM.has(match)) continue;
    if (!(await exists(join(root, match)))) {
      missing.push({ doc: relative(root, file).split("\\").join("/"), path: match });
    }
  }
}

console.log("checked " + checked + " path reference(s) in " + docs.length + " markdown file(s)");
if (missing.length === 0) {
  console.log("OK: every referenced path exists");
} else {
  console.log("MISSING:");
  for (const item of [...new Set(missing.map((entry) => JSON.stringify(entry)))]) console.log("  " + item);
}
