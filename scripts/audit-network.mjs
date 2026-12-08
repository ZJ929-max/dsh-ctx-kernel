// Security audit: the kernel must never talk to the network or spawn processes.
// It may only read/write local files through the platform/ledger layers.
//
// Usage: node scripts/audit-network.mjs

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

const FORBIDDEN_MODULES = ["node:http", "node:https", "node:net", "node:tls", "node:dgram", "node:child_process", "node:worker_threads"];
const FORBIDDEN_GLOBALS = [/\bfetch\s*\(/, /\bXMLHttpRequest\b/, /\bWebSocket\b/];

const files = await walk(srcRoot);
const violations = [];

for (const file of files) {
  const text = await readFile(file, "utf8");
  const rel = relative(srcRoot, file).split("\\").join("/");
  for (const specifier of FORBIDDEN_MODULES) {
    if (text.includes("from \"" + specifier + "\"") || text.includes("from '" + specifier + "'") || text.includes("import(" + "\"" + specifier + "\")")) {
      violations.push(rel + " imports " + specifier);
    }
  }
  for (const pattern of FORBIDDEN_GLOBALS) {
    if (pattern.test(text)) violations.push(rel + " uses " + pattern);
  }
}

console.log("scanned " + files.length + " source file(s)");
if (violations.length === 0) {
  console.log("OK: no network or process-spawn usage");
  console.log("RESULT: PASS");
} else {
  for (const violation of violations) console.log("  " + violation);
  console.log("RESULT: FAIL");
  process.exitCode = 1;
}
