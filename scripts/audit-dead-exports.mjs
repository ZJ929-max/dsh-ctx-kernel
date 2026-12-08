// Advisory audit: exported names in src/ that no other file imports.
// Regex-based (zero dependency), so treat results as a review list, not a gate.
//
// Usage: node scripts/audit-dead-exports.mjs

import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const srcRoot = join(root, "src");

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
const exported = new Map(); // name -> file
for (const file of files) {
  const text = await readFile(file, "utf8");
  const rel = relative(srcRoot, file).split("\\").join("/");
  const patterns = [
    /export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g,
    /export\s+const\s+([A-Za-z_$][\w$]*)/g,
    /export\s+class\s+([A-Za-z_$][\w$]*)/g,
  ];
  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(text)) !== null) exported.set(match[1], rel);
  }
}

// Consumers: everything under src, scripts, examples, test.
const consumerRoots = ["src", "scripts", "examples", "test"].map((dir) => join(root, dir));
const consumerFiles = [];
for (const dir of consumerRoots) {
  try {
    consumerFiles.push(...await walk(dir));
  } catch {
    // optional directory
  }
}

const used = new Set();
// Exports that are intentionally public even when no other file imports them.
const INTENTIONAL = new Set(["defaultReplaceOp"]);
for (const file of consumerFiles) {
  const text = await readFile(file, "utf8");
  const importRe = /import\s+([^;]+?)\s+from\s+["']([^"']+)["']/g;
  let match;
  while ((match = importRe.exec(text)) !== null) {
    const clause = match[1];
    const specifier = match[2];
    const named = clause.match(/\{([^}]*)\}/);
    if (named) {
      for (const part of named[1].split(",")) {
        const name = part.trim().split(/\s+as\s+/)[0].trim();
        if (name) used.add(name);
      }
    }
    const ns = clause.match(/\*\s+as\s+([A-Za-z_$][\w$]*)/);
    if (ns && specifier.startsWith(".")) {
      const resolved = relative(srcRoot, join(file, "..", specifier)).split("\\").join("/").replace(/^\.\//, "");
      for (const [name, owner] of exported) if (owner === resolved) used.add(name);
    }
  }
}

const unused = [...exported.entries()]
  .filter(([name]) => !used.has(name))
  .filter(([name, file]) => file !== "plugin.mjs" && !INTENTIONAL.has(name))
  .sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]));

console.log("scanned " + files.length + " source files; exports: " + exported.size);
if (unused.length === 0) {
  console.log("OK: every export has a consumer");
} else {
  console.log("UNUSED (review):");
  for (const [name, file] of unused) console.log("  " + file + "  " + name);
}
