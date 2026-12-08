// Shared, dependency-free source scanner for the static audits.
// Tokenizes ESM without evaluating it, so comments and string bodies can never
// be mistaken for code. Template expressions are tokenized; template text is
// intentionally treated as data. This is a scanner, not a parser: the audits
// only need literals and import specifiers with accurate line numbers.
//
// Why a scanner instead of a regex: the audits must not downgrade into
// false positives on comments or string contents (ADR-0004).

const PUNCTUATORS = Object.freeze([
  ">>>=", "...", "===", "!==", "**=", "<<=", ">>=", "&&=", "||=", "??=",
  ">>>", "=>", "==", "!=", "<=", ">=", "&&", "||", "??", "?.",
  "++", "--", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "**", "<<", ">>",
  "{", "}", "(", ")", "[", "]", ";", ",", "<", ">", "+", "-", "*", "/", "%",
  "&", "|", "^", "!", "~", "?", ":", "=", ".",
]);

const REGEX_PREFIX_KEYWORDS = new Set([
  "return", "typeof", "case", "delete", "void", "instanceof", "in", "of",
  "new", "throw", "else", "do", "yield", "await",
]);

const ID_START = /[A-Za-z_$]/;
const ID_PART = /[A-Za-z0-9_$]/;
const DIGIT = /[0-9]/;
const BACKTICK = String.fromCharCode(96);

/**
 * @typedef {{type: string, value: any, raw: string, line: number, col: number, start: number, end: number}} Token
 */

/**
 * Tokenize JavaScript source. Comments are dropped; string and regex bodies
 * stay inside a single token, so their characters are never seen as code.
 * @param {string} source
 * @returns {Token[]}
 */
export function tokenize(source) {
  const tokens = [];
  const n = source.length;
  let i = 0;
  let line = 1;
  let lineStart = 0;

  function colAt(pos) {
    return pos - lineStart + 1;
  }

  function bump() {
    if (source[i] === "\n") {
      line += 1;
      lineStart = i + 1;
    }
    i += 1;
  }

  function bumpN(count) {
    for (let k = 0; k < count && i < n; k += 1) bump();
  }

  function push(type, value, raw, start, startLine, startCol) {
    tokens.push({ type, value, raw, line: startLine, col: startCol, start, end: i });
  }

  function lastToken() {
    return tokens[tokens.length - 1];
  }

  function decodeEscape() {
    bump(); // consume the backslash
    if (i >= n) return "";
    const c = source[i];
    if (c === "n") { bump(); return "\n"; }
    if (c === "r") { bump(); return "\r"; }
    if (c === "t") { bump(); return "\t"; }
    if (c === "b") { bump(); return "\b"; }
    if (c === "f") { bump(); return "\f"; }
    if (c === "v") { bump(); return "\v"; }
    if (c === "0") { bump(); return "\0"; }
    if (c === "\\") { bump(); return "\\"; }
    if (c === "'") { bump(); return "'"; }
    if (c === '"') { bump(); return '"'; }
    if (c === BACKTICK) { bump(); return BACKTICK; }
    if (c === "\n") { bump(); return ""; }
    if (c === "x") {
      const hex = source.slice(i + 1, i + 3);
      bumpN(3);
      return String.fromCharCode(parseInt(hex, 16) || 0);
    }
    if (c === "u") {
      if (source[i + 1] === "{") {
        const close = source.indexOf("}", i + 2);
        const end = close === -1 ? i + 2 : close;
        const hex = source.slice(i + 2, end);
        bumpN(end - i + 1);
        return String.fromCodePoint(parseInt(hex, 16) || 0);
      }
      const hex = source.slice(i + 1, i + 5);
      bumpN(5);
      return String.fromCharCode(parseInt(hex, 16) || 0);
    }
    bump();
    return c;
  }

  function scanQuoted(quote, emit) {
    const start = i;
    const startLine = line;
    const startCol = colAt(i);
    bump();
    let value = "";
    while (i < n) {
      const c = source[i];
      if (c === "\\") {
        value += decodeEscape();
        continue;
      }
      if (c === quote) {
        bump();
        break;
      }
      if (c === "\n") {
        bump();
        continue;
      }
      value += c;
      bump();
    }
    if (emit) push("string", value, source.slice(start, i), start, startLine, startCol);
  }

  function skipLineComment() {
    while (i < n && source[i] !== "\n") bump();
  }

  function skipBlockComment() {
    bumpN(2);
    while (i < n && !(source[i] === "*" && source[i + 1] === "/")) bump();
    bumpN(2);
  }

  function scanTemplate() {
    bump(); // opening backtick
    while (i < n) {
      const c = source[i];
      if (c === "\\") {
        bumpN(2);
        continue;
      }
      if (c === BACKTICK) {
        bump();
        return;
      }
      if (c === "$" && source[i + 1] === "{") {
        bumpN(2);
        scanTemplateExpression();
        continue;
      }
      bump();
    }
  }

  function scanTemplateExpression() {
    let depth = 1;
    while (i < n && depth > 0) {
      const c = source[i];
      if (c === " " || c === "\t" || c === "\r" || c === "\n") {
        bump();
        continue;
      }
      if (c === "/" && source[i + 1] === "/") { skipLineComment(); continue; }
      if (c === "/" && source[i + 1] === "*") { skipBlockComment(); continue; }
      if (c === '"' || c === "'") { scanQuoted(c, true); continue; }
      if (c === BACKTICK) { scanTemplate(); continue; }
      if (c === "{") { depth += 1; bump(); continue; }
      if (c === "}") { depth -= 1; bump(); continue; }
      scanPlainToken();
    }
  }

  function regexAllowed() {
    const prev = lastToken();
    if (!prev) return true;
    if (prev.type === "number" || prev.type === "string" || prev.type === "regex") return false;
    if (prev.type === "identifier") return REGEX_PREFIX_KEYWORDS.has(prev.value);
    return prev.value !== ")" && prev.value !== "]" && prev.value !== "++" && prev.value !== "--" && prev.value !== ".";
  }

  function scanRegex() {
    const start = i;
    const startLine = line;
    const startCol = colAt(i);
    bump();
    let inClass = false;
    while (i < n) {
      const c = source[i];
      if (c === "\\") { bumpN(2); continue; }
      if (c === "[") { inClass = true; bump(); continue; }
      if (c === "]") { inClass = false; bump(); continue; }
      if (c === "/" && !inClass) { bump(); break; }
      if (c === "\n") break;
      bump();
    }
    while (i < n && ID_PART.test(source[i])) bump();
    push("regex", source.slice(start, i), source.slice(start, i), start, startLine, startCol);
  }

  function scanNumber() {
    const start = i;
    const startLine = line;
    const startCol = colAt(i);
    let raw = "";
    const first = source[i];
    if (first === "0" && /[xXbBoO]/.test(source[i + 1] ?? "")) {
      raw += source[i];
      bump();
      raw += source[i];
      bump();
      while (i < n && /[0-9a-fA-F_]/.test(source[i])) {
        raw += source[i];
        bump();
      }
    } else {
      while (i < n && /[0-9_]/.test(source[i])) {
        raw += source[i];
        bump();
      }
      if (source[i] === ".") {
        raw += ".";
        bump();
        while (i < n && /[0-9_]/.test(source[i])) {
          raw += source[i];
          bump();
        }
      }
      if (source[i] === "e" || source[i] === "E") {
        raw += source[i];
        bump();
        if (source[i] === "+" || source[i] === "-") {
          raw += source[i];
          bump();
        }
        while (i < n && /[0-9_]/.test(source[i])) {
          raw += source[i];
          bump();
        }
      }
    }
    if (source[i] === "n") {
      raw += "n";
      bump();
    }
    const cleaned = raw.replace(/_/g, "").replace(/n$/, "");
    push("number", Number(cleaned), raw, start, startLine, startCol);
  }

  function scanIdentifier() {
    const start = i;
    const startLine = line;
    const startCol = colAt(i);
    while (i < n && ID_PART.test(source[i])) bump();
    const value = source.slice(start, i);
    push("identifier", value, value, start, startLine, startCol);
  }

  function scanPunctuator() {
    const start = i;
    const startLine = line;
    const startCol = colAt(i);
    for (const punctuator of PUNCTUATORS) {
      if (source.startsWith(punctuator, i)) {
        bumpN(punctuator.length);
        push("punct", punctuator, punctuator, start, startLine, startCol);
        return;
      }
    }
    bump();
    push("punct", source.slice(start, i), source.slice(start, i), start, startLine, startCol);
  }

  function scanPlainToken() {
    const c = source[i];
    if (c === '"' || c === "'") { scanQuoted(c, true); return; }
    if (c === BACKTICK) { scanTemplate(); return; }
    if (c === "/" && regexAllowed()) { scanRegex(); return; }
    if (DIGIT.test(c) || (c === "." && DIGIT.test(source[i + 1] ?? ""))) { scanNumber(); return; }
    if (ID_START.test(c)) { scanIdentifier(); return; }
    scanPunctuator();
  }

  while (i < n) {
    const c = source[i];
    if (c === " " || c === "\t" || c === "\r" || c === "\n" || c === "\f" || c === "\v" || c === "\uFEFF") {
      bump();
      continue;
    }
    if (c === "/" && source[i + 1] === "/") { skipLineComment(); continue; }
    if (c === "/" && source[i + 1] === "*") { skipBlockComment(); continue; }
    scanPlainToken();
  }
  return tokens;
}

/**
 * Collect static imports, re-exports and literal dynamic imports.
 * @param {string} source
 * @returns {{specifier: string, line: number, kind: string}[]}
 */
export function collectImports(source) {
  const tokens = tokenize(source);
  const imports = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.type !== "identifier") continue;
    if (token.value === "import") {
      const next = tokens[index + 1];
      if (!next) continue;
      if (next.value === ".") continue; // import.meta
      if (next.value === "(") {
        const arg = tokens[index + 2];
        if (arg && arg.type === "string") {
          imports.push({ specifier: arg.value, line: arg.line, kind: "dynamic" });
        }
        continue;
      }
      if (next.type === "string") {
        imports.push({ specifier: next.value, line: next.line, kind: "static" });
        continue;
      }
      const found = findFrom(tokens, index + 1);
      if (found) imports.push({ specifier: found.value, line: found.line, kind: "static" });
    } else if (token.value === "export") {
      const found = findFrom(tokens, index + 1);
      if (found) imports.push({ specifier: found.value, line: found.line, kind: "reexport" });
    }
  }
  return imports;
}

function findFrom(tokens, start) {
  for (let index = start; index < tokens.length && index < start + 200; index += 1) {
    const token = tokens[index];
    if (token.type === "identifier" && token.value === "from" && tokens[index + 1]?.type === "string") {
      return tokens[index + 1];
    }
    if (token.type === "punct" && token.value === ";") return null;
    if (token.type === "identifier") {
      if (token.value === "import" || token.value === "export") return null;
      if (token.value === "const" || token.value === "let" || token.value === "var" || token.value === "function" || token.value === "class" || token.value === "return") return null;
    }
  }
  return null;
}
