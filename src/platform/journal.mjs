// Append-only JSONL evidence journal. Failure to write must never break the host.
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export function createJournal(path) {
  let ready = false;
  return (record) => {
    if (!path) return;
    try {
      if (!ready) {
        mkdirSync(dirname(path), { recursive: true });
        ready = true;
      }
      appendFileSync(path, JSON.stringify({ at: Date.now(), ...record }) + "\n");
    } catch {
      // evidence is best-effort by design
    }
  };
}
