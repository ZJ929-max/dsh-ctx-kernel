// Rule registry: the only place that knows which rule modules exist.
// Order matters: earlier rules win ties on the same unit.
// Every entry is { id, evaluate } — pure, no I/O.

import * as staleRead from "./rules/stale-read.mjs";
import * as supersededReread from "./rules/superseded-reread.mjs";
import * as duplicateBytes from "./rules/duplicate-bytes.mjs";
import * as emptySearchEpisode from "./rules/empty-search-episode.mjs";

// Precedence: validity proofs (stale / reread / empty search) run before the
// redundancy proof (duplicate bytes). A worthless unit must be deleted for what
// it is, not kept merely because it duplicates another worthless unit (ADR-0007).
export const DEFAULT_RULES = Object.freeze([
  staleRead,
  supersededReread,
  emptySearchEpisode,
  duplicateBytes,
]);
