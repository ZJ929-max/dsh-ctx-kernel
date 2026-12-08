// The registry is allowed to import rule modules.
import * as staleRead from "./rules/stale-read.mjs";

export const rules = [staleRead];
