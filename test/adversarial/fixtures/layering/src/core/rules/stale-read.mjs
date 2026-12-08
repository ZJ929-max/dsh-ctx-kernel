// Cross-rule import: rule modules must never import each other.
import { id as duplicateId } from "./duplicate-bytes.mjs";

export const id = "stale-read";
export const other = duplicateId;
