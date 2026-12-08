// Negative fixture for scripts/audit-layering.mjs. Never imported by tests.
import { readFile } from "node:fs/promises";
import { POLICY_DEFAULTS } from "../policy/defaults.mjs";
import * as staleRead from "./rules/stale-read.mjs";
import { createCoordinator } from "../adapter/coordinator.mjs";

export const engine = { readFile, POLICY_DEFAULTS, staleRead, createCoordinator };
