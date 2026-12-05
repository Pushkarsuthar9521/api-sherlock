import type { Finding } from "@api-sherlock/shared";
import type { ParsedInput } from "../parse/input";
import { getHeader, isJsonContentType, looksLikeJson, tryParseJson } from "./util";

export function analyzePayload(input: ParsedInput): Finding[] {
  const req = input.request;
  if (!req || req.body === null || req.body.trim() === "") return [];
  const out: Finding[] = [];
  const body = req.body.trim();
  const ct = getHeader(req.headers, "Content-Type");
  const declaredJson = isJsonContentType(ct);
  const method = req.method.toUpperCase();

  if (method === "GET" || method === "HEAD") {
    out.push({
      id: "payload.body_on_get", severity: "warning", area: "payload", title: `${method} request has a body`,
      detail: "Many servers and proxies ignore or reject a body on GET/HEAD. Use query parameters, or switch method.", evidence: null,
    });
  }

  if (declaredJson || looksLikeJson(body)) {
    const parsed = tryParseJson(body);
    if (!parsed.ok) {
      out.push({
        id: "payload.malformed_json", severity: "error", area: "payload", title: "Request body is not valid JSON",
        detail: "Common causes: single quotes instead of double quotes, a trailing comma, an unescaped quote, or shell quoting that stripped the double quotes.",
        evidence: parsed.message,
      });
    } else if (typeof parsed.value === "object" && parsed.value !== null) {
      if (ct === null) {
        out.push({
          id: "payload.json_sent_as_form", severity: "error", area: "payload", title: "JSON body sent without a Content-Type header",
          detail: "curl -d defaults to Content-Type: application/x-www-form-urlencoded, so the server sees a form, not JSON. Add -H 'Content-Type: application/json' (or use --json).",
          evidence: null,
        });
      } else if (/x-www-form-urlencoded|text\/plain/i.test(ct)) {
        out.push({
          id: "payload.content_type_mismatch", severity: "error", area: "payload", title: "JSON body but Content-Type is not JSON",
          detail: "The body is JSON but the Content-Type header says otherwise, so the server will not parse it as JSON.", evidence: `Content-Type: ${ct}`,
        });
      }
    }
  }
  return out;
}
