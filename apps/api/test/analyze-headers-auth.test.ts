import { describe, expect, it } from "vitest";
import { parseInput } from "../src/parse/input";
import { analyzeHeaders } from "../src/analyze/headers";
import { analyzeAuth } from "../src/analyze/auth";
import { analyzeAll } from "../src/analyze";

const NOW = new Date("2026-12-05T12:00:00Z");
const ids = (fs: { id: string }[]) => fs.map((f) => f.id);
const auth = (raw: string) => analyzeAuth(parseInput(raw), NOW);
const jwt = (payload: object) =>
  ["eyJhbGciOiJub25lIn0", Buffer.from(JSON.stringify(payload)).toString("base64url"), "sig"].join(".");

describe("analyzeAuth", () => {
  it("flags a 401 with no credentials at all", () => {
    expect(ids(auth("curl https://x.test/a\nHTTP/1.1 401 Unauthorized\n\n{}"))).toContain("auth.missing");
  });

  it("does not flag auth.missing when an Authorization header is present", () => {
    expect(ids(auth("curl https://x.test/a -H 'Authorization: Bearer abc'\nHTTP/1.1 401 Unauthorized\n\n{}"))).not.toContain("auth.missing");
  });

  it("flags Bearer with no token and a bare token with no scheme", () => {
    expect(ids(auth("curl https://x.test -H 'Authorization: Bearer '"))).toContain("auth.malformed_scheme");
    expect(ids(auth("curl https://x.test -H 'Authorization: abc123'"))).toContain("auth.malformed_scheme");
    expect(ids(auth("curl https://x.test -H 'Authorization: Bearer Bearer abc'"))).toContain("auth.malformed_scheme");
  });

  it("flags invalid Basic base64", () => {
    expect(ids(auth("curl https://x.test -H 'Authorization: Basic !!!nope'"))).toContain("auth.basic_invalid_base64");
  });

  it("flags an expired JWT without leaking the token", () => {
    const token = jwt({ exp: Math.floor(NOW.getTime() / 1000) - 7200 });
    const f = auth(`curl https://x.test -H 'Authorization: Bearer ${token}'`);
    const expired = f.find((x) => x.id === "auth.jwt_expired");
    expect(expired?.detail).toContain("2 hours");
    expect(JSON.stringify(f)).not.toContain(token);
  });

  it("flags a malformed JWT", () => {
    expect(ids(auth("curl https://x.test -H 'Authorization: Bearer eyJhbGciOi.%%%.sig'"))).toContain("auth.jwt_malformed");
  });

  it("flags API keys in the query string without echoing the value", () => {
    const f = auth("curl 'https://x.test/a?api_key=abc123&page=2'");
    expect(ids(f)).toContain("auth.key_in_query");
    expect(JSON.stringify(f)).not.toContain("abc123");
  });

  it("surfaces WWW-Authenticate from the response", () => {
    const f = auth(`curl https://x.test\nHTTP/1.1 401 Unauthorized\nWWW-Authenticate: Bearer error="invalid_token"\n\n{}`);
    expect(f.find((x) => x.id === "auth.www_authenticate")?.evidence).toBe(`Bearer error="invalid_token"`);
  });
});

describe("analyzeHeaders", () => {
  it("flags a URL with no scheme", () => {
    expect(ids(analyzeHeaders(parseInput("curl api.example.com/x")))).toContain("url.missing_scheme");
  });
  it("flags an unparseable URL", () => {
    expect(ids(analyzeHeaders(parseInput("curl https://")))).toContain("url.invalid");
  });
  it("flags duplicate headers case-insensitively", () => {
    expect(ids(analyzeHeaders(parseInput("curl https://x.test -H 'Accept: a' -H 'accept: b'")))).toContain("headers.duplicate");
  });
  it("flags invalid header names", () => {
    expect(ids(analyzeHeaders(parseInput("curl https://x.test -H 'Bad Name: x'")))).toContain("headers.invalid_name");
  });
  it("warns about credentials over plain http but not on localhost", () => {
    expect(ids(analyzeHeaders(parseInput("curl http://api.test -H 'Authorization: Bearer a'")))).toContain("url.plain_http_with_credentials");
    expect(ids(analyzeHeaders(parseInput("curl http://localhost:3000 -H 'Authorization: Bearer a'")))).not.toContain("url.plain_http_with_credentials");
  });
});

describe("analyzeAll", () => {
  it("orders errors before warnings before info", () => {
    const f = analyzeAll(parseInput(`curl http://api.test/a?api_key=k -H 'Authorization: Bearer abc'\nHTTP/1.1 401 Unauthorized\nWWW-Authenticate: Bearer\n\n{}`), NOW);
    const rank = { error: 0, warning: 1, info: 2 } as const;
    const ranks = f.map((x) => rank[x.severity]);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(f[0]!.severity).toBe("error");
  });
});
