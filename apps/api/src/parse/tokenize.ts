export class ParseError extends Error {
  constructor(
    public code: "unterminated_quote" | "not_curl",
    message?: string,
  ) {
    super(message ?? code);
    this.name = "ParseError";
  }
}

const ANSI_SIMPLE: Record<string, string> = {
  n: "\n", t: "\t", r: "\r", a: "\x07", b: "\b", e: "\x1b", f: "\f", v: "\v",
  "\\": "\\", "'": "'", '"': '"', "?": "?",
};

/**
 * Shell-style tokenizer for the first command in `input`.
 * Handles '...', "...", $'...', backslash escapes and backslash-newline
 * continuations. Stops at the first unquoted, unescaped newline.
 */
export function readCommand(input: string): { tokens: string[]; rest: string } {
  const tokens: string[] = [];
  let cur = "";
  let inToken = false;
  let i = 0;
  const n = input.length;

  const push = () => {
    if (inToken) tokens.push(cur);
    cur = "";
    inToken = false;
  };

  // Skip leading whitespace/newlines so a stray blank line does not end the command.
  while (i < n && /\s/.test(input[i]!)) i++;

  while (i < n) {
    const c = input[i]!;

    if (c === "\n") {
      push();
      return { tokens, rest: input.slice(i + 1) };
    }
    if (c === " " || c === "\t" || c === "\r") {
      push();
      i++;
      continue;
    }
    if (c === "\\") {
      const next = input[i + 1];
      if (next === "\n") { i += 2; continue; }
      if (next === "\r" && input[i + 2] === "\n") { i += 3; continue; }
      if (next === undefined) { i++; continue; }
      cur += next;
      inToken = true;
      i += 2;
      continue;
    }
    if (c === "'") {
      const end = input.indexOf("'", i + 1);
      if (end === -1) throw new ParseError("unterminated_quote", "Unterminated single quote");
      cur += input.slice(i + 1, end);
      inToken = true;
      i = end + 1;
      continue;
    }
    if (c === '"') {
      i++;
      let closed = false;
      while (i < n) {
        const d = input[i]!;
        if (d === '"') { closed = true; i++; break; }
        if (d === "\\") {
          const e = input[i + 1];
          if (e === undefined) { i++; continue; }
          if (e === "\n") { i += 2; continue; }
          if (e === '"' || e === "\\" || e === "$" || e === "`") { cur += e; i += 2; continue; }
          cur += d;
          i++;
          continue;
        }
        cur += d;
        i++;
      }
      if (!closed) throw new ParseError("unterminated_quote", "Unterminated double quote");
      inToken = true;
      continue;
    }
    if (c === "$" && input[i + 1] === "'") {
      i += 2;
      let closed = false;
      while (i < n) {
        const d = input[i]!;
        if (d === "'") { closed = true; i++; break; }
        if (d !== "\\") { cur += d; i++; continue; }
        const e = input[i + 1];
        if (e === undefined) { i++; continue; }
        if (e in ANSI_SIMPLE) { cur += ANSI_SIMPLE[e]; i += 2; continue; }
        if (e === "x") {
          const m = /^[0-9a-fA-F]{1,2}/.exec(input.slice(i + 2, i + 4));
          if (m) { cur += String.fromCharCode(parseInt(m[0], 16)); i += 2 + m[0].length; continue; }
        }
        if (e === "u" || e === "U") {
          const len = e === "u" ? 4 : 8;
          const m = new RegExp(`^[0-9a-fA-F]{1,${len}}`).exec(input.slice(i + 2, i + 2 + len));
          if (m) { cur += String.fromCodePoint(parseInt(m[0], 16)); i += 2 + m[0].length; continue; }
        }
        const oct = /^[0-7]{1,3}/.exec(input.slice(i + 1, i + 4));
        if (oct) { cur += String.fromCharCode(parseInt(oct[0], 8)); i += 1 + oct[0].length; continue; }
        cur += d + e;
        i += 2;
      }
      if (!closed) throw new ParseError("unterminated_quote", "Unterminated $'...' string");
      inToken = true;
      continue;
    }
    cur += c;
    inToken = true;
    i++;
  }
  push();
  return { tokens, rest: "" };
}
