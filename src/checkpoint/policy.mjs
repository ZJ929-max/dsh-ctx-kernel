// Anchor extraction policy. Patterns are data, not logic: every rule is a named
// regex with a minimum length, and everything is overridable by the caller.
// No host-specific strings live here.

export const ANCHOR_PATTERNS = Object.freeze([
  Object.freeze({ kind: "url", pattern: "https?:\\/\\/[^\\s\"'\u0060]+" , minLength: 8 }),
  Object.freeze({ kind: "path", pattern: "(?:[A-Za-z]:\\\\|\\/)?[A-Za-z0-9_.-]+(?:[\\/\\\\][A-Za-z0-9_.-]+)+", minLength: 3 }),
  Object.freeze({ kind: "flag", pattern: "--[a-z][a-z0-9-]*", minLength: 3 }),
  Object.freeze({ kind: "constant", pattern: "\\b[A-Z][A-Z0-9_]{2,}\\b", minLength: 3 }),
  Object.freeze({ kind: "identifier", pattern: "\\b[a-z][a-z0-9]*_[a-z0-9_]+\\b", minLength: 5 }),
]);

export const ANCHOR_LIMITS = Object.freeze({
  /** Maximum anchors retained per checkpoint. Unit: count. */
  maxAnchors: 120,
  /** Maximum characters for the appended anchor section. Unit: chars. */
  maxAnchorChars: 1200,
  /** Minimum characters for any anchor, regardless of pattern. Unit: chars. */
  minLength: 3,
});
