import type { Finding } from "@api-sherlock/shared";
import type { ParsedInput } from "../parse/input";
import { getHeader } from "./util";

const CREDENTIAL_HEADER = /^(authorization|proxy-authorization|cookie)$|token|api[-_]?key|secret/i;
const KEY_PARAM = /^(api[_-]?key|apikey|access_token|token|key)$/i;

function humanize(seconds: number): string {
  const n = (v: number, unit: string) => `${v} ${unit}${v === 1 ? "" : "s"}`;
  if (seconds < 60) return n(Math.max(1, Math.round(seconds)), "second");
  if (seconds < 3600) return n(Math.round(seconds / 60), "minute");
  if (seconds < 86400) return n(Math.round(seconds / 3600), "hour");
  return n(Math.round(seconds / 86400), "day");
}

function decodeJwtPart(part: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
    return typeof v === "object" && v !== null ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function queryParams(url: string): string[] {
  try {
    return [...new URL(url).searchParams.keys()];
  } catch {
    return [];
  }
}

export function analyzeAuth(input: ParsedInput, now: Date): Finding[] {
  const out: Finding[] = [];
  const req = input.request;
  const res = input.response;

  if (res) {
    const challenge = getHeader(res.headers, "WWW-Authenticate");
    if (challenge !== null) {
      out.push({
        id: "auth.www_authenticate", severity: "info", area: "auth", title: "Server sent an authentication challenge",
        detail: "The WWW-Authenticate header says which scheme and error the server expected.", evidence: challenge,
      });
    }
  }
  if (!req) return out;

  const params = queryParams(req.url);
  const keyParams = params.filter((p) => KEY_PARAM.test(p));
  for (const name of new Set(keyParams)) {
    out.push({
      id: "auth.key_in_query", severity: "warning", area: "auth", title: "Credential passed in the query string",
      detail: "Query strings end up in logs, browser history and proxies. Prefer an Authorization or API-key header.", evidence: `?${name}=…`,
    });
  }

  const authValue = getHeader(req.headers, "Authorization");
  const hasCredentials = req.headers.some((h) => CREDENTIAL_HEADER.test(h.name)) || keyParams.length > 0;
  if (res && (res.status === 401 || res.status === 403) && !hasCredentials) {
    out.push({
      id: "auth.missing", severity: "error", area: "auth", title: `Request has no credentials but the server answered ${res.status}`,
      detail: "No Authorization header, cookie or API key was sent. Add the credentials the API documents.", evidence: null,
    });
  }

  if (authValue !== null) {
    const parts = authValue.trim().split(/\s+/).filter(Boolean);
    const scheme = (parts[0] ?? "").toLowerCase();
    const knownScheme = ["bearer", "basic", "token", "digest"].includes(scheme);
    if (parts.length === 0 || (parts.length === 1 && knownScheme)) {
      out.push({
        id: "auth.malformed_scheme", severity: "error", area: "auth", title: "Authorization header has a scheme but no credentials",
        detail: "The value is empty after the scheme. The token variable is probably unset or empty in your shell.", evidence: null,
      });
    } else if (parts.length === 1) {
      out.push({
        id: "auth.malformed_scheme", severity: "warning", area: "auth", title: "Authorization header has no scheme",
        detail: "Most APIs expect `Authorization: Bearer <token>` (or Basic/Token). A bare value is rejected by many servers.", evidence: null,
      });
    } else if (scheme === "bearer" && parts[1]!.toLowerCase() === "bearer") {
      out.push({
        id: "auth.malformed_scheme", severity: "error", area: "auth", title: "Authorization header repeats the Bearer prefix",
        detail: "The value reads `Bearer Bearer …`. The token variable probably already includes the prefix.", evidence: null,
      });
    } else if (scheme === "basic") {
      const token = parts[1]!;
      const decoded = /^[A-Za-z0-9+/]+={0,2}$/.test(token) && token.length % 4 === 0 ? Buffer.from(token, "base64").toString("utf8") : null;
      if (decoded === null || !decoded.includes(":")) {
        out.push({
          id: "auth.basic_invalid_base64", severity: "error", area: "auth", title: "Basic credentials are not base64(user:password)",
          detail: "Basic auth needs base64 of `user:password`. Use `curl -u user:password` to let curl encode it.", evidence: null,
        });
      }
    } else if (scheme === "bearer") {
      const token = parts[1]!;
      const seg = token.split(".");
      if (seg.length === 3 && token.startsWith("eyJ")) {
        const header = decodeJwtPart(seg[0]!);
        const payload = decodeJwtPart(seg[1]!);
        if (!header || !payload) {
          out.push({
            id: "auth.jwt_malformed", severity: "error", area: "auth", title: "Bearer token looks like a JWT but cannot be decoded",
            detail: "The header or payload segment is not valid base64url JSON. The token may be truncated or corrupted.", evidence: null,
          });
        } else if (typeof payload.exp === "number") {
          const ago = now.getTime() / 1000 - payload.exp;
          if (ago > 0) {
            out.push({
              id: "auth.jwt_expired", severity: "error", area: "auth", title: "JWT has expired",
              detail: `The token's exp claim passed ${humanize(ago)} ago. Request a fresh token.`, evidence: null,
            });
          }
        }
      }
    }
  }
  return out;
}
