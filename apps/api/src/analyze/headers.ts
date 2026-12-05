import type { Finding } from "@api-sherlock/shared";
import type { ParsedInput } from "../parse/input";

const TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const CREDENTIAL_HEADER = /^(authorization|proxy-authorization|cookie)$|token|api[-_]?key|secret/i;
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\]|.*\.localhost)$/i;

export function analyzeHeaders(input: ParsedInput): Finding[] {
  const req = input.request;
  if (!req) return [];
  const out: Finding[] = [];

  if (req.url === "") {
    out.push({ id: "url.invalid", severity: "error", area: "url", title: "No URL found in the command", detail: "The cURL command has no URL argument.", evidence: null });
  } else if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(req.url)) {
    out.push({
      id: "url.missing_scheme", severity: "warning", area: "url", title: "URL has no scheme",
      detail: "curl assumes http:// when the scheme is missing. Use an explicit https:// URL.", evidence: null,
    });
  } else {
    try {
      const u = new URL(req.url);
      if (u.protocol === "http:" && !LOCAL_HOST.test(u.hostname) && req.headers.some((h) => CREDENTIAL_HEADER.test(h.name))) {
        out.push({
          id: "url.plain_http_with_credentials", severity: "warning", area: "url", title: "Credentials sent over plain http://",
          detail: "Credentials sent over http:// can be read on the network, and many APIs reject or redirect them. Use https://.", evidence: null,
        });
      }
    } catch {
      out.push({ id: "url.invalid", severity: "error", area: "url", title: "URL cannot be parsed", detail: "The URL is malformed (check the host, port and special characters).", evidence: null });
    }
  }

  const seen = new Map<string, number>();
  for (const h of req.headers) {
    const key = h.name.toLowerCase();
    seen.set(key, (seen.get(key) ?? 0) + 1);
    if (!TOKEN.test(h.name)) {
      out.push({
        id: "headers.invalid_name", severity: "error", area: "headers", title: "Invalid header name",
        detail: "Header names may only contain letters, digits and !#$%&'*+-.^_`|~ (no spaces).", evidence: h.name,
      });
    }
  }
  for (const [name, count] of seen) {
    if (count > 1) {
      out.push({
        id: "headers.duplicate", severity: "warning", area: "headers", title: `Header sent ${count} times`,
        detail: "Duplicate headers are combined or rejected depending on the server. Send each header once.", evidence: name,
      });
    }
  }
  return out;
}
