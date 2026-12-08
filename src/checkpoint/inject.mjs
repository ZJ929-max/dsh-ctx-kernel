// Append an anchor section to a checkpoint without repeating what the checkpoint
// already contains. Pure: no I/O, caller supplies text and anchors.

import { ANCHOR_LIMITS } from "./policy.mjs";

export function injectAnchors(checkpointText, anchors, options = {}) {
  const maxChars = options.maxChars ?? ANCHOR_LIMITS.maxAnchorChars;
  const base = typeof checkpointText === "string" ? checkpointText : "";
  const lines = [];
  let used = 0;
  let skipped = 0;

  for (const anchor of anchors) {
    if (base.includes(anchor.text)) {
      skipped += 1;
      continue;
    }
    const line = "- (seq " + anchor.seq + ") " + anchor.text;
    if (used + line.length + 1 > maxChars) {
      skipped += 1;
      continue;
    }
    lines.push(line);
    used += line.length + 1;
  }

  if (lines.length === 0) {
    return { text: base, added: 0, skipped, section: "" };
  }
  const section = "\n\n## 5. 可召回锚点\n" + lines.join("\n") + "\n";
  return { text: base + section, added: lines.length, skipped, section };
}
