// Platform encoding: the only place that knows how to measure bytes.
// (Layering: node: builtins are allowed in platform/ and ledger/ — see audit.)
export function utf8Bytes(text) {
  return Buffer.byteLength(text, "utf8");
}
