import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { KNOWN_CONFIG_KEYS } from "../../src/plugin.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));

test("INSTALL.md documents every supported config key", () => {
  const text = readFileSync(join(root, "docs", "INSTALL.md"), "utf8");
  for (const key of KNOWN_CONFIG_KEYS) {
    assert.ok(text.includes(key), "docs/INSTALL.md is missing config key: " + key);
  }
});
