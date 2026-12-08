// Host-neutral mapping helpers. The host supplies classification and byte/hash
// functions; this module never imports host code, and never guesses tool names.
//
// Why injected: tool names, path spellings and encodings differ per host, and a
// hardcoded table is exactly the "fix one bug, break another" pattern ADR-0004 bans.

import { EVENT_KIND, TOOL_KIND } from "../contracts/vocabulary.mjs";
import { assertEvent, assertSnapshot, CtxContractError } from "../contracts/types.mjs";

const KINDS = new Set(Object.values(TOOL_KIND));

/**
 * @param {ReadonlyArray<{name: string, kind: string, pathFrom?: string | ((args: unknown) => string | undefined)}>} entries
 */
export function createToolTable(entries) {
  const byName = new Map();
  for (const entry of entries) {
    if (!entry || typeof entry.name !== "string" || entry.name.length === 0) {
      throw new CtxContractError("invalid-tool-table", "every entry needs a non-empty name");
    }
    if (!KINDS.has(entry.kind)) {
      throw new CtxContractError("invalid-tool-table", entry.name + ": unknown kind " + String(entry.kind));
    }
    if (byName.has(entry.name)) {
      throw new CtxContractError("invalid-tool-table", "duplicate tool name: " + entry.name);
    }
    byName.set(entry.name, { kind: entry.kind, pathFrom: compilePathFrom(entry.pathFrom) });
  }
  return {
    classify(name, args) {
      const entry = byName.get(name);
      if (!entry) return null;
      const path = typeof entry.pathFrom === "function" ? entry.pathFrom(args) : undefined;
      return { kind: entry.kind, path: typeof path === "string" && path.length > 0 ? path : undefined };
    },
  };
}

// YAML cannot carry functions: allow a dotted path ("file", "input.path")
// that is compiled here. No tool names or argument keys are hardcoded.
function compilePathFrom(spec) {
  if (typeof spec === "function") return spec;
  if (typeof spec !== "string" || spec.length === 0) return undefined;
  const parts = spec.split(".");
  return (args) => {
    let value = args;
    for (const part of parts) {
      if (value === null || value === undefined || typeof value !== "object") return undefined;
      value = value[part];
    }
    return typeof value === "string" && value.length > 0 ? value : undefined;
  };
}

/**
 * @param {{separator?: string, caseSensitive?: boolean}} [options]
 */
export function createPathNormalizer(options = {}) {
  const separator = options.separator ?? "/";
  const caseSensitive = options.caseSensitive ?? true;
  return (path) => {
    if (typeof path !== "string") return undefined;
    let value = path.split("\\").join("/").split(separator).join("/");
    while (value.includes("//")) value = value.split("//").join("/");
    if (value.startsWith("./")) value = value.slice(2);
    if (!caseSensitive) value = value.toLowerCase();
    return value.length > 0 ? value : undefined;
  };
}

/**
 * @param {{
 *   table: ReturnType<typeof createToolTable>,
 *   normalizePath?: (path: string|undefined) => string|undefined,
 *   hashText?: (text: string) => string,
 *   estimateBytes: (text: string) => number
 * }} deps
 */
export function createSnapshotBuilder({ table, normalizePath = (path) => path, hashText, estimateBytes }) {
  if (typeof estimateBytes !== "function") throw new CtxContractError("invalid-builder", "estimateBytes is required");
  const events = [];
  let lastSeq = -1;

  function push(event) {
    assertEvent(event);
    if (event.seq <= lastSeq) {
      throw new CtxContractError("invalid-sequence", "events must be added in strictly increasing seq order");
    }
    lastSeq = event.seq;
    events.push(event);
    return event;
  }

  function addToolResult({ seq, name, args, text, outcome = "ok", protected: pinned }) {
    if (typeof text !== "string") throw new CtxContractError("invalid-event", "tool result needs its rendered text");
    const classified = table.classify(name, args);
    if (!classified) return { ok: false, reason: "unknown-tool" };
    const bytes = estimateBytes(text);
    const path = normalizePath(classified.path);
    const event = {
      seq,
      kind: EVENT_KIND.TOOL_RESULT,
      bytes,
      tool: { name, kind: classified.kind, outcome, ...(path ? { path } : {}) },
      content: {
        text,
        ...(typeof hashText === "function" ? { hash: hashText(text) } : {}),
      },
      ...(pinned === true ? { protected: true } : {}),
    };
    return { ok: true, event: push(event) };
  }

  function addEvent({ seq, kind, bytes, protected: pinned }) {
    return push({ seq, kind, bytes, ...(pinned === true ? { protected: true } : {}) });
  }

  function build({ headSeq, promptTokens, windowTokens, compactionInFlight = false, leaseHeld = false }) {
    const snapshot = {
      events: [...events],
      headSeq,
      usage: { promptTokens, windowTokens },
      host: { compactionInFlight, leaseHeld },
    };
    assertSnapshot(snapshot);
    return snapshot;
  }

  return { addToolResult, addEvent, build, size: () => events.length };
}
