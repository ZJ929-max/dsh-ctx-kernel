// Static audit: ADR-0004 (no hardcoding) for src/**/*.mjs.
//
// Rules enforced here:
//   1. files under src/core/rules/ may not contain bare numeric literals,
//      except 0, 1, -1 and literals used as an array index (arr[2]);
//   2. no process.env access anywhere in src/;
//   3. no host package imports (@deepseek-ai/*, dsh-* or any bare package),
//      no import of src/policy/defaults.mjs from inside src/.
//
// policy/defaults.mjs and contracts/vocabulary.mjs are the sanctioned homes of
// constants, so the numeric-literal rule does not apply to them (they are not
// rule files, and the exemption is explicit here to keep the contract clear).
// Token-level scanning means comments and string contents can never trip it.
//
// Usage: node scripts/audit-no-hardcode.mjs [project-root]   (exit 0 = clean, 1 = violations)

import { readdir, readFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { posix } from "node:path";
import { collectImports, tokenize } from "./lib/source-scan.mjs";

const defaultRoot = fileURLToPath(new URL("..", import.meta.url));
const root = process.argv[2] ? resolve(process.argv[2]) : defaultRoot;
const srcRoot = join(root, "src");
const RULE_DIR = "core/rules/";
const CONSTANT_FILES = new Set(["policy/defaults.mjs", "contracts/vocabulary.mjs"]);
const HOST_PACKAGE = /^(?:@deepseek-ai\/|dsh-)/;
const UNARY_PREFIX_KEYWORDS = new Set([
  "return", "case", "throw", "typeof", "void", "delete", "in", "of",
  "new", "yield", "await",
]);

function toPosix(value) {
  return value.split(sep).join("/");
}

async function walk(dir) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await walk(full));
    else if (entry.name.endsWith(".mjs")) files.push(full);
  }
  return files;
}

function isUnarySign(tokens, signIndex) {
  const before = tokens[signIndex - 1];
  if (!before) return true;
  if (before.type === "punct") {
    return before.value !== ")" && before.value !== "]" && before.value !== "}";
  }
  if (before.type === "identifier") return UNARY_PREFIX_KEYWORDS.has(before.value);
  return false;
}

function isArrayIndex(tokens, index) {
  let lead = index;
  const prev = tokens[index - 1];
  if (prev && (prev.value === "-" || prev.value === "+") && isUnarySign(tokens, index - 1)) {
    lead = index - 1;
  }
  const open = tokens[lead - 1];
  const close = tokens[index + 1];
  return Boolean(open && close && open.value === "[" && close.value === "]");
}

function checkNumericLiterals(rel, tokens, violations) {
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.type !== "number") continue;
    if (token.value === 0 || token.value === 1) continue;
    if (isArrayIndex(tokens, index)) continue;
    violations.push({
      file: rel,
      line: token.line,
      code: "no-bare-number",
      message: "bare numeric literal " + token.raw
        + " (only 0, 1, -1 and array indexes are allowed in rule files)",
    });
  }
}

function checkProcessEnv(rel, tokens, violations) {
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.type !== "identifier" || token.value !== "process") continue;
    const dot = tokens[index + 1];
    const env = tokens[index + 2];
    if (dot && (dot.value === "." || dot.value === "?.") && env && env.type === "identifier" && env.value === "env") {
      violations.push({
        file: rel,
        line: token.line,
        code: "no-process-env",
        message: "process.env must never be read inside the kernel (inject Policy instead)",
      });
    }
  }
}

function checkImports(rel, source, violations) {
  for (const item of collectImports(source)) {
    const specifier = item.specifier;
    if (HOST_PACKAGE.test(specifier)) {
      violations.push({
        file: rel,
        line: item.line,
        code: "no-host-package",
        message: "host package import is forbidden: " + specifier,
      });
      continue;
    }
    if (!specifier.startsWith(".") && !specifier.startsWith("/") && !specifier.startsWith("node:")) {
      violations.push({
        file: rel,
        line: item.line,
        code: "no-external-package",
        message: "external package import is forbidden (zero-dependency kernel): " + specifier,
      });
      continue;
    }
    if (!specifier.startsWith(".")) continue;
    const resolved = posix.normalize(posix.join(posix.dirname(rel), specifier));
    if (resolved === "policy/defaults.mjs" && rel !== "plugin.mjs") {
      violations.push({
        file: rel,
        line: item.line,
        code: "no-policy-defaults-import",
        message: "only the composition root (plugin.mjs) may merge defaults; core must receive Policy values",
      });
    }
  }
}

function printViolations(violations) {
  const sorted = [...violations].sort((a, b) => {
    if (a.file !== b.file) return a.file < b.file ? -1 : 1;
    return a.line - b.line;
  });
  for (const violation of sorted) {
    process.stdout.write(violation.file + ":" + violation.line + "  [" + violation.code + "] " + violation.message + "\n");
  }
  return sorted;
}

async function main() {
  process.stdout.write("ctx-kernel / audit-no-hardcode\n");
  let files;
  try {
    files = (await walk(srcRoot)).sort();
  } catch (error) {
    process.stderr.write("cannot scan " + srcRoot + ": " + error.message + "\n");
    process.exitCode = 1;
    return;
  }
  const violations = [];
  let ruleFileCount = 0;
  for (const full of files) {
    const rel = toPosix(relative(srcRoot, full));
    const source = await readFile(full, "utf8");
    const tokens = tokenize(source);
    if (rel.startsWith(RULE_DIR) && !CONSTANT_FILES.has(rel)) {
      ruleFileCount += 1;
      checkNumericLiterals(rel, tokens, violations);
    }
    checkProcessEnv(rel, tokens, violations);
    checkImports(rel, source, violations);
  }
  const sorted = printViolations(violations);
  process.stdout.write("scanned " + files.length + " source file(s); rule files: " + ruleFileCount + "\n");
  if (sorted.length === 0) {
    process.stdout.write("OK: no hardcoding violations\n");
    process.stdout.write("RESULT: PASS\n");
    process.exitCode = 0;
    return;
  }
  process.stdout.write("FAIL: " + sorted.length + " hardcoding violation(s)\n");
  process.stdout.write("RESULT: FAIL\n");
  process.exitCode = 1;
}

await main();
