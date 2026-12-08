// One pass over the snapshot, producing read-only lookup tables.
// Pure: no I/O, no policy, no host imports.

import { EVENT_KIND, TOOL_KIND } from "../contracts/vocabulary.mjs";

export function buildIndex(snapshot) {
  const byPath = new Map();
  const byHash = new Map();
  const bySeq = new Map();

  const bucket = (path) => {
    let entry = byPath.get(path);
    if (!entry) {
      entry = { reads: [], writes: [], searches: [] };
      byPath.set(path, entry);
    }
    return entry;
  };

  for (const event of snapshot.events) {
    bySeq.set(event.seq, event);
    if (event.kind !== EVENT_KIND.TOOL_RESULT || !event.tool) continue;
    // Failed tool results never prove anything about file state and are never candidates.
    if (event.tool.outcome === "error") continue;
    const path = event.tool.path;
    if (event.tool.kind === TOOL_KIND.READ && path) bucket(path).reads.push(event.seq);
    else if ((event.tool.kind === TOOL_KIND.WRITE) && path) bucket(path).writes.push(event.seq);
    else if (event.tool.kind === TOOL_KIND.SEARCH && path) bucket(path).searches.push(event.seq);
    const hash = event.content?.hash;
    if (typeof hash === "string" && hash.length > 0) {
      const list = byHash.get(hash) ?? [];
      list.push(event.seq);
      byHash.set(hash, list);
    }
  }
  return { byPath, byHash, bySeq };
}
