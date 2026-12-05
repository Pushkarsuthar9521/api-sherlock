import type { Header } from "@api-sherlock/shared";

export function getHeader(headers: Header[], name: string): string | null {
  const h = headers.find((x) => x.name.toLowerCase() === name.toLowerCase());
  return h ? h.value : null;
}

export const looksLikeJson = (text: string) => /^[\s]*[{[]/.test(text);
export const isJsonContentType = (ct: string | null) => ct !== null && /json/i.test(ct);

/**
 * Parse JSON. On failure returns a sanitized message that never echoes any
 * part of the input (Node's own messages can quote a snippet of the body).
 */
export function tryParseJson(text: string): { ok: true; value: unknown } | { ok: false; message: string } {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (e) {
    const m = /position (\d+)/.exec(e instanceof Error ? e.message : "");
    return { ok: false, message: m ? `JSON syntax error at position ${m[1]}` : "JSON syntax error (unexpected end or token)" };
  }
}
