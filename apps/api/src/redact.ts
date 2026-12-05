import type { Header } from "@api-sherlock/shared";
import type { ParsedInput } from "./parse/input";

export const REDACTED = "<REDACTED>";

const SENSITIVE_HEADER = /token|secret|key|auth|session|cookie/i;
const CHALLENGE_HEADER = /^(www-authenticate|proxy-authenticate)$/i;
const SCHEME_VALUE = /^(Bearer|Basic|Token|Digest|Negotiate)\s+\S/i;
const SENSITIVE_PARAM = /token|api[_-]?key|apikey|secret|passw|signature|session|^sig$|^key$|^code$|^auth$/i;

const JSON_SECRET_FIELD =
  /(["'])([^"'\\\n]*(?:password|passwd|pwd|secret|token|api[_-]?key|apikey|authorization|credential|private[_-]?key|session)[^"'\\\n]*)\1(\s*:\s*)(["'])((?:\\.|(?!\4)[^\\])*)\4/gi;
const FORM_SECRET_FIELD =
  /(^|[&?])([\w.\-[\]]*(?:password|passwd|pwd|secret|token|api[_-]?key|apikey)[\w.\-[\]]*)=([^&\s]*)/gi;
const QUERY_PARAM = /([?&])([^=&#\s]*)=([^&#\s]*)/g;
const URL_USERINFO = /(\/\/[^/:@\s]+:)([^@/\s]+)(@)/;

const GENERIC_PATTERNS: RegExp[] = [
  /\bBearer\s+[A-Za-z0-9._~+/-]{8,}=*/g,
  /\beyJ[\w-]{5,}\.[\w-]{5,}\.[\w-]*/g,
  /\b(?:sk|xai|ghp|gho|ghs|pk|rk)[-_][A-Za-z0-9_-]{16,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
];

class Redactor {
  count = 0;

  private hit(): string {
    this.count++;
    return REDACTED;
  }

  /** Redact well-known secret shapes anywhere in free text. */
  scrub(text: string): string {
    let out = text;
    for (const re of GENERIC_PATTERNS) {
      out = out.replace(re, (m) => {
        if (/^Bearer/i.test(m)) {
          this.count++;
          return `Bearer ${REDACTED}`;
        }
        return this.hit();
      });
    }
    return out;
  }

  header(h: Header): Header {
    const sensitive = SENSITIVE_HEADER.test(h.name) && !CHALLENGE_HEADER.test(h.name);
    if (!sensitive) return { name: h.name, value: this.scrub(h.value) };
    if (h.value === "" || h.value.endsWith(REDACTED)) return h;
    const m = SCHEME_VALUE.exec(h.value);
    if (m) {
      this.count++;
      return { name: h.name, value: `${m[1]} ${REDACTED}` };
    }
    return { name: h.name, value: this.hit() };
  }

  url(url: string): string {
    let out = url.replace(URL_USERINFO, (m, pre: string, pass: string, at: string) =>
      pass === REDACTED ? m : `${pre}${this.hit()}${at}`,
    );
    out = out.replace(QUERY_PARAM, (m, sep: string, name: string, val: string) =>
      SENSITIVE_PARAM.test(name) && val !== "" && val !== REDACTED ? `${sep}${name}=${this.hit()}` : m,
    );
    return this.scrub(out);
  }

  body(body: string): string {
    let out = body.replace(JSON_SECRET_FIELD, (m, q1: string, key: string, colon: string, q2: string, val: string) => {
      if (val === "" || val === REDACTED || /token_?type/i.test(key)) return m;
      return `${q1}${key}${q1}${colon}${q2}${this.hit()}${q2}`;
    });
    if (!/^\s*[{[]/.test(out) && !out.includes("\n")) {
      out = out.replace(FORM_SECRET_FIELD, (m, sep: string, name: string, val: string) =>
        val === "" || val === REDACTED || /token_?type/i.test(name) ? m : `${sep}${name}=${this.hit()}`,
      );
    }
    return this.scrub(out);
  }
}

/** Pure: returns a redacted copy of the parsed input and the number of replacements made. */
export function redact(input: ParsedInput): { value: ParsedInput; count: number } {
  const r = new Redactor();
  const request = input.request && {
    ...input.request,
    url: r.url(input.request.url),
    headers: input.request.headers.map((h) => r.header(h)),
    body: input.request.body === null ? null : r.body(input.request.body),
  };
  const response = input.response && {
    ...input.response,
    headers: input.response.headers.map((h) => r.header(h)),
    body: r.body(input.response.body),
  };
  return { value: { request, response }, count: r.count };
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n…[truncated ${text.length - max} chars]`;
}
