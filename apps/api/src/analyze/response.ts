import type { Finding } from "@api-sherlock/shared";
import type { ParsedInput } from "../parse/input";
import { getHeader, isJsonContentType, looksLikeJson, tryParseJson } from "./util";

const MEANINGS: Record<number, [string, string]> = {
  400: ["Bad Request", "The server could not accept the request as sent: invalid JSON, a missing or invalid field, or a bad query parameter."],
  401: ["Unauthorized", "Credentials are missing, expired or invalid."],
  403: ["Forbidden", "The credentials are valid but not permitted to do this (scopes, roles, IP allow-list)."],
  404: ["Not Found", "The path or resource id does not exist. Check the base path, version prefix and ids."],
  405: ["Method Not Allowed", "This endpoint exists but does not accept this HTTP method."],
  409: ["Conflict", "The request conflicts with the current state of the resource (duplicate, stale version)."],
  415: ["Unsupported Media Type", "The server does not accept the request's Content-Type."],
  422: ["Unprocessable Content", "The body was well-formed but failed validation."],
  429: ["Too Many Requests", "Rate limit hit. Check Retry-After and slow down."],
};

function titleOf(doc: string): string | null {
  const m = /<title[^>]*>([^<]{1,100})<\/title>/i.exec(doc);
  return m ? m[1]!.trim() : null;
}

export function analyzeResponse(input: ParsedInput): Finding[] {
  const res = input.response;
  if (!res) return [];
  const out: Finding[] = [];
  const status = res.status;

  if (status !== null) {
    if (status >= 400 && status < 500) {
      const [name, detail] = MEANINGS[status] ?? ["Client error", "The server rejected the request as invalid."];
      out.push({ id: "status.client_error", severity: "error", area: "status", title: `${status} ${name}`, detail, evidence: null });
    } else if (status >= 500) {
      out.push({
        id: "status.server_error", severity: "error", area: "status", title: `${status} ${res.statusText ?? "Server error"}`,
        detail: "The server (or a proxy in front of it) failed. The request may be fine; check server logs, upstream health and retry behaviour.",
        evidence: null,
      });
    } else if (status >= 300) {
      out.push({
        id: "status.redirect", severity: "warning", area: "status", title: `${status} ${res.statusText ?? "Redirect"}`,
        detail: "The server redirected the request. curl does not follow redirects without -L, and POST bodies may be dropped when redirected.",
        evidence: getHeader(res.headers, "Location"),
      });
    }
  }

  const trimmed = res.body.trim();
  const ct = getHeader(res.headers, "Content-Type");
  const declaredJson = isJsonContentType(ct);
  const markup = trimmed.startsWith("<");

  if (trimmed === "" && status !== null && status >= 400) {
    out.push({ id: "response.empty_body", severity: "info", area: "status", title: "Error response has no body", detail: "The server gave no error message. Check response headers and server logs.", evidence: null });
  }

  const req = input.request;
  const wantsJson = req
    ? isJsonContentType(getHeader(req.headers, "Accept")) || isJsonContentType(getHeader(req.headers, "Content-Type"))
    : false;
  if (markup && ((status !== null && status >= 400) || wantsJson || declaredJson)) {
    out.push({
      id: "response.html_error_page", severity: "warning", area: "status", title: "Response body is HTML/markup, not an API error",
      detail: "An HTML page usually comes from a proxy, CDN, load balancer or wrong URL rather than the API itself.",
      evidence: titleOf(trimmed),
    });
  }
  if (markup && declaredJson) {
    out.push({
      id: "response.content_type_mismatch", severity: "warning", area: "headers", title: "Content-Type says JSON but the body is not",
      detail: "The response declares a JSON content type but the body is markup.", evidence: `Content-Type: ${ct}`,
    });
  }
  if (!markup && trimmed !== "" && (declaredJson || looksLikeJson(trimmed))) {
    const parsed = tryParseJson(trimmed);
    if (!parsed.ok) {
      out.push({
        id: "response.malformed_json", severity: "error", area: "payload", title: "Response body is not valid JSON",
        detail: "The body is truncated, not JSON, or has a syntax error. Check for a cut-off response or text before/after the JSON.",
        evidence: parsed.message,
      });
    }
  }
  return out;
}
