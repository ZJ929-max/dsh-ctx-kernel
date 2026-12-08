// In-process test runner.
// Why not "node --test": the harness spawns one child per file with piped stdio,
// which the Windows sandbox denies (EPERM). Importing the files here keeps the
// same node:test semantics without spawning.

import { readdir } from "node:fs/promises";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";

const root = new URL("..", import.meta.url).pathname.replace(/^\//, "");
const testRoot = join(root, "test");
const files = [];

async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) await walk(full);
    else if (entry.name.endsWith(".test.mjs")) files.push(full);
  }
}

await walk(testRoot);
files.sort();
if (files.length === 0) {
  console.error("no test files found under test/");
  process.exit(1);
}
// The Electron runtime does not expose a process exit code to the parent shell,
// so print a machine-checkable result line as well.
process.on("exit", (code) => {
  process.stdout.write(code === 0 ? "RESULT: PASS\n" : "RESULT: FAIL\n");
});

for (const file of files) {
  await import(pathToFileURL(file).href);
}
