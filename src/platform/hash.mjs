// Platform hashing: byte-exact comparisons rely on this exact function.
import { createHash } from "node:crypto";

export function sha256Hex(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}
