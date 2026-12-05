import type { Header, ParsedRequest } from "@api-sherlock/shared";
import { ParseError } from "./tokenize";

/** Short flags that take a value and are irrelevant to the request itself. */
const SHORT_IGNORED_VALUE = new Set(["o", "m", "x", "w", "E", "K", "y", "Y", "r", "C", "c", "D"]);
/** Short flags that take a value we cannot represent. */
const SHORT_UNSUPPORTED_VALUE = new Set(["F", "T"]);
/** Short boolean flags that do not change the request. */
const SHORT_IGNORED_BOOL = new Set(["s", "S", "v", "i", "k", "L", "f", "g", "N", "4", "6", "#", "O", "J"]);

const LONG_VALUE_IGNORED = new Set([
  "output", "max-time", "connect-timeout", "proxy", "write-out", "cacert", "cert", "key", "retry",
  "retry-delay", "limit-rate", "resolve", "dump-header", "cookie-jar", "range", "interface", "max-redirs",
]);
const LONG_VALUE_UNSUPPORTED = new Set(["form", "form-string", "upload-file"]);
const LONG_BOOL_IGNORED = new Set([
  "compressed", "silent", "show-error", "location", "insecure", "verbose", "include", "fail", "http1.1",
  "http2", "http1.0", "globoff", "no-buffer", "fail-with-body", "location-trusted", "remote-name",
  "tcp-nodelay", "ipv4", "ipv6", "progress-bar",
]);

const hasHeader = (headers: Header[], name: string) =>
  headers.some((h) => h.name.toLowerCase() === name.toLowerCase());

function urlEncodeData(v: string): string {
  const eq = v.indexOf("=");
  if (eq === -1) return encodeURIComponent(v);
  return `${v.slice(0, eq)}=${encodeURIComponent(v.slice(eq + 1))}`;
}

export function parseCurl(tokens: string[]): ParsedRequest {
  if (tokens[0] !== "curl") throw new ParseError("not_curl", "Input does not start with curl");

  let method: string | null = null;
  let head = false;
  let urlFlag: string | null = null;
  const positionals: string[] = [];
  const headers: Header[] = [];
  const dataParts: string[] = [];
  const unsupported: string[] = [];
  let jsonMode = false;

  const addHeader = (raw: string) => {
    const idx = raw.indexOf(":");
    if (idx <= 0) return;
    headers.push({ name: raw.slice(0, idx).trim(), value: raw.slice(idx + 1).trim() });
  };

  const apply = (flag: string, value: string | undefined, kind: "short" | "long") => {
    const v = value ?? "";
    const names: Record<string, string> = {
      X: "request", H: "header", d: "data", u: "user", b: "cookie", A: "user-agent", e: "referer",
    };
    const name = kind === "short" ? (names[flag] ?? flag) : flag;
    switch (name) {
      case "request": method = v.toUpperCase(); break;
      case "header": addHeader(v); break;
      case "data": case "data-ascii": case "data-raw": case "data-binary": dataParts.push(v); break;
      case "data-urlencode": dataParts.push(urlEncodeData(v)); break;
      case "json": dataParts.push(v); jsonMode = true; break;
      case "user": {
        const cred = v.includes(":") ? v : `${v}:`;
        headers.push({ name: "Authorization", value: `Basic ${Buffer.from(cred).toString("base64")}` });
        break;
      }
      case "cookie": if (v.includes("=")) headers.push({ name: "Cookie", value: v }); break;
      case "user-agent": headers.push({ name: "User-Agent", value: v }); break;
      case "referer": headers.push({ name: "Referer", value: v }); break;
      case "url": urlFlag = v; break;
      case "head": head = true; break;
    }
  };

  const takesValueLong = new Set(["request", "header", "data", "data-ascii", "data-raw", "data-binary", "data-urlencode", "json", "user", "cookie", "user-agent", "referer", "url"]);

  for (let i = 1; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t.startsWith("--") && t.length > 2) {
      const eq = t.indexOf("=");
      const name = eq === -1 ? t.slice(2) : t.slice(2, eq);
      const inline = eq === -1 ? undefined : t.slice(eq + 1);
      if (name === "head") { head = true; continue; }
      if (takesValueLong.has(name)) {
        const value = inline ?? tokens[++i];
        apply(name, value, "long");
      } else if (LONG_VALUE_UNSUPPORTED.has(name)) {
        unsupported.push(`--${name}`);
        if (inline === undefined) i++;
      } else if (LONG_VALUE_IGNORED.has(name)) {
        if (inline === undefined) i++;
      } else if (LONG_BOOL_IGNORED.has(name)) {
        // no effect on the request
      } else {
        unsupported.push(`--${name}`);
      }
      continue;
    }
    if (t.startsWith("-") && t.length > 1) {
      for (let j = 1; j < t.length; j++) {
        const c = t[j]!;
        if (c === "I") { head = true; continue; }
        if (c in { X: 1, H: 1, d: 1, u: 1, b: 1, A: 1, e: 1 }) {
          const attached = t.slice(j + 1);
          apply(c, attached !== "" ? attached : tokens[++i], "short");
          break;
        }
        if (SHORT_UNSUPPORTED_VALUE.has(c)) {
          unsupported.push(`-${c}`);
          if (t.slice(j + 1) === "") i++;
          break;
        }
        if (SHORT_IGNORED_VALUE.has(c)) {
          if (t.slice(j + 1) === "") i++;
          break;
        }
        if (SHORT_IGNORED_BOOL.has(c)) continue;
        unsupported.push(`-${c}`);
      }
      continue;
    }
    positionals.push(t);
  }

  if (jsonMode) {
    if (!hasHeader(headers, "Content-Type")) headers.push({ name: "Content-Type", value: "application/json" });
    if (!hasHeader(headers, "Accept")) headers.push({ name: "Accept", value: "application/json" });
  }

  const body = dataParts.length > 0 ? dataParts.join("&") : null;
  const url = urlFlag ?? positionals.find((p) => /^https?:\/\//i.test(p)) ?? positionals[0] ?? "";
  const resolvedMethod = method ?? (head ? "HEAD" : body !== null ? "POST" : "GET");

  return { method: resolvedMethod, url, headers, body, unsupportedFlags: unsupported };
}
