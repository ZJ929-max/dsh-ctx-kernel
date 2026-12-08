// Static audit: ADR-0003 (strict one-way layering) for src/**/*.mjs.
//
// Enforced:
//   - contracts/ imports only contracts/ (and no node: builtins);
//   - policy/ imports only contracts/;
//   - core/ never imports policy/defaults.mjs, adapters, host packages or
//     node: builtins; it may depend on contracts/ and core/ only;
//   - core/rules/ modules import only contracts/ and never each other;
//   - core/registry.mjs is the only aggregation point (it imports every rule,
//     and nothing else may import a rule module);
//   - ledger/ and platform/ are the only layers allowed to import node: builtins.
//
// Usage: node scripts/audit-layering.mjs [project-root]   (exit 0 = clean, 1 = violations)

import { readdir, readFile } from "node:fs/promises";
import { join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { collectImports } from "./lib/source-scan.mjs";

const defaultRoot = fileURLToPath(new URL("..", import.meta.url));
const root = process.argv[2] ? resolve(process.argv[2]) : defaultRoot;
const srcRoot = join(root, "src");
const RULE_DIR = "core/rules/";
const RULES_AGGREGATOR = "core/registry.mjs";
const CORE_ALLOWED_LAYERS = new Set(["contracts", "core"]);
const LAYER_ALLOWED_TARGETS = Object.freeze({
  contracts: new Set(["contracts"]),
  policy: new Set(["contracts"]),
  ledger: new Set(["contracts", "ledger"]),
});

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

function violation(file, line, code, message) {
  return { file, line, code, message };
}

function printViolations(violations) {
  const sorted = [...violations].sort((a, b) => {
    if (a.file !== b.file) return a.file < b.file ? -1 : 1;
    if (a.line !== b.line) return a.line - b.line;
    return a.code < b.code ? -1 : 1;
  });
  for (const item of sorted) {
    process.stdout.write(item.file + ":" + item.line + "  [" + item.code + "] " + item.message + "\n");
  }
  return sorted;
}

async function main() {
  process.stdout.write("ctx-kernel / audit-layering\n");
  let files;
  try {
    files = (await walk(srcRoot)).sort();
  } catch (error) {
    process.stderr.write("cannot scan " + srcRoot + ": " + error.message + "\n");
    process.exitCode = 1;
    return;
  }

  const violations = [];
  const registryImports = new Set();
  let importCount = 0;

  for (const full of files) {
    const rel = toPosix(relative(srcRoot, full));
    const layer = rel.split("/")[0];
    const source = await readFile(full, "utf8");
    for (const item of collectImports(source)) {
      importCount += 1;
      const specifier = item.specifier;
      const where = { file: rel, line: item.line };

      if (specifier.startsWith("node:")) {
        if (layer === "ledger" || layer === "platform") continue;
        violations.push(violation(where.file, where.line, "no-node-builtin",
          "node: builtin is only allowed in src/ledger (found in " + layer + "/): " + specifier));
        continue;
      }

      if (!specifier.startsWith(".") && !specifier.startsWith("/")) {
        violations.push(violation(where.file, where.line, "no-bare-import",
          "bare import is a host/adapter dependency: " + specifier));
        continue;
      }

      const target = posix.normalize(posix.join(posix.dirname(rel), specifier));
      if (target === ".." || target.startsWith("../") || target.startsWith("/")) {
        violations.push(violation(where.file, where.line, "escapes-src",
          "import escapes src/ (adapters and host code must sit outside the kernel): " + specifier));
        continue;
      }

      const targetLayer = target.split("/")[0];
      const targetIsRule = target.startsWith(RULE_DIR);

      if (targetIsRule && rel !== RULES_AGGREGATOR) {
        if (rel.startsWith(RULE_DIR)) {
          violations.push(violation(where.file, where.line, "cross-rule-import",
            "rule modules must not import each other: " + specifier));
        } else {
          violations.push(violation(where.file, where.line, "rules-aggregation-only",
            "only core/registry.mjs may import rule modules: " + specifier));
        }
      }
      if (rel === RULES_AGGREGATOR && targetIsRule) registryImports.add(target);

      if (layer === "core") {
        if (target === "policy/defaults.mjs") {
          violations.push(violation(where.file, where.line, "no-policy-defaults",
            "core must receive Policy values; importing policy/defaults.mjs is forbidden"));
          continue;
        }
        if (targetLayer === "adapter" || targetLayer === "adapters"
            || target.includes("/adapter/") || target.includes("/adapters/")) {
          violations.push(violation(where.file, where.line, "no-adapter-import",
            "core must never import adapters: " + specifier));
          continue;
        }
        if (!CORE_ALLOWED_LAYERS.has(targetLayer)) {
          violations.push(violation(where.file, where.line, "core-dependency",
            "core may only depend on contracts/ and core/, not " + targetLayer + "/: " + specifier));
          continue;
        }
        if (rel.startsWith(RULE_DIR) && targetLayer !== "contracts") {
          violations.push(violation(where.file, where.line, "rule-dependency",
            "rules may only depend on contracts/: " + specifier));
        }
        continue;
      }

      const allowed = LAYER_ALLOWED_TARGETS[layer];
      if (allowed && !allowed.has(targetLayer)) {
        violations.push(violation(where.file, where.line, "layer-dependency",
          layer + "/ may not depend on " + targetLayer + "/: " + specifier));
      }
    }
  }

  for (const full of files) {
    const rel = toPosix(relative(srcRoot, full));
    if (!rel.startsWith(RULE_DIR) || rel === RULES_AGGREGATOR) continue;
    if (!registryImports.has(rel)) {
      violations.push(violation(rel, 1, "orphan-rule",
        "rule module is not imported by core/registry.mjs (registry is the only aggregation point)"));
    }
  }

  const sorted = printViolations(violations);
  process.stdout.write("scanned " + files.length + " source file(s); imports: " + importCount
    + "; registered rules: " + registryImports.size + "\n");
  if (sorted.length === 0) {
    process.stdout.write("OK: layering is clean\n");
    process.stdout.write("RESULT: PASS\n");
    process.exitCode = 0;
    return;
  }
  process.stdout.write("FAIL: " + sorted.length + " layering violation(s)\n");
  process.stdout.write("RESULT: FAIL\n");
  process.exitCode = 1;
}

await main();
