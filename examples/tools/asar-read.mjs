// Minimal asar reader: list entries or extract one file by path.
// Usage: node asar-read.mjs <app.asar> --list [prefix]
//        node asar-read.mjs <app.asar> --extract <path-in-asar>
import { readFileSync } from "node:fs";

process.noAsar = true;
console.error("BOOT argv=" + JSON.stringify(process.argv.slice(0, 4)));
const [asarPath, mode, arg] = process.argv.slice(2);
if (!asarPath || !mode) {
  console.error("usage: asar-read.mjs <app.asar> --list [prefix] | --extract <path>");
  process.exit(2);
}
const fd = readFileSync(asarPath, { flag: "r" });
// asar header: 4-byte uint32 (=4), 4-byte uint32 headerSize, then JSON
const headerSize = fd.readUInt32LE(4);
const payloadStart = 8 + headerSize;
const jsonStart = fd.subarray(0, 64).indexOf(Buffer.from('{"files"')) + 0;
if (jsonStart < 0) throw new Error("asar header not found");
const headerText = fd.subarray(jsonStart, payloadStart).toString("utf8").replace(/\u0000+$/, "");
const header = JSON.parse(headerText);
const dataOffset = payloadStart;

function walk(node, prefix, out) {
  if (!node?.files) return;
  for (const [name, child] of Object.entries(node.files)) {
    const path = prefix ? prefix + "/" + name : name;
    if (child.files) walk(child, path, out);
    else out.push({ path, size: child.size, offset: child.offset });
  }
}

const entries = [];
walk(header, "", entries);
if (mode === "--list") {
  const prefix = arg ?? "";
  const matches = entries.filter((entry) => entry.path.startsWith(prefix));
  console.log(JSON.stringify({ total: entries.length, matches: matches.length, sample: matches.slice(0, 80) }, null, 2));
} else if (mode === "--extract-to") {
  const target = process.argv[5];
  const entry = entries.find((item) => item.path === arg);
  if (!entry || !target) {
    console.error("usage: --extract-to <path-in-asar> <local-path>");
    process.exit(2);
  }
  const buffer = fd.subarray(dataOffset + Number(entry.offset), dataOffset + Number(entry.offset) + entry.size);
  const { writeFileSync } = await import("node:fs");
  writeFileSync(target, buffer);
  console.log("wrote " + buffer.length + " bytes to " + target);
} else if (mode === "--grep") {
  const pattern = arg;
  if (!pattern) {
    console.error("usage: --grep <text> [path-prefix]");
    process.exit(2);
  }
  const prefix = process.argv[5] ?? "";
  let hits = 0;
  for (const entry of entries) {
    if (prefix && !entry.path.startsWith(prefix)) continue;
    if (entry.size > 4_000_000) continue;
    if (!/\.(js|ts|json|md)$/.test(entry.path)) continue;
    const text = fd.subarray(dataOffset + Number(entry.offset), dataOffset + Number(entry.offset) + entry.size).toString("utf8");
    if (!text.includes(pattern)) continue;
    const index = text.indexOf(pattern);
    const start = Math.max(0, index - 120);
    const end = Math.min(text.length, index + pattern.length + 160);
    console.log("=== " + entry.path + " @" + index + " ===");
    console.log(text.slice(start, end).replace(/\n/g, " "));
    hits += 1;
    if (hits >= 40) break;
  }
  console.log("hits=" + hits);
} else if (mode === "--extract") {
  const entry = entries.find((item) => item.path === arg);
  if (!entry) {
    console.error("not found: " + arg);
    process.exit(1);
  }
  const buffer = fd.subarray(dataOffset + Number(entry.offset), dataOffset + Number(entry.offset) + entry.size);
  process.stdout.write(buffer.toString("utf8"));
}
