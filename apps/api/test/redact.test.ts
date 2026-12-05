import { describe, expect, it } from "vitest";
import { parseInput } from "../src/parse/input";
import { redact, truncate } from "../src/redact";

const JWT = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.c2lnbmF0dXJlMTIz";
const hdr = (v: ReturnType<typeof parseInput>, name: string) =>
  v.request!.headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value;

describe("redact", () => {
  it("keeps the auth scheme and hides the token", () => {
    const { value, count } = redact(parseInput("curl https://x.test -H 'Authorization: Bearer abc.def.ghi'"));
    expect(hdr(value, "Authorization")).toBe("Bearer <REDACTED>");
    expect(count).toBe(1);
  });

  it("hides cookies entirely", () => {
    expect(hdr(redact(parseInput("curl https://x.test -H 'Cookie: sid=1; theme=dark'")).value, "Cookie")).toBe("<REDACTED>");
  });

  it("redacts secret query parameters and keeps the rest", () => {
    const { value } = redact(parseInput("curl 'https://x.test/a?api_key=SECRET1&page=2'"));
    expect(value.request!.url).toBe("https://x.test/a?api_key=<REDACTED>&page=2");
  });

  it("redacts credentials embedded in the URL", () => {
    const { value } = redact(parseInput("curl https://ada:hunter2@x.test/a"));
    expect(value.request!.url).toBe("https://ada:<REDACTED>@x.test/a");
  });

  it("leaves no trace of -u credentials", () => {
    const { value } = redact(parseInput("curl -u ada:hunter2 https://x.test"));
    const dump = JSON.stringify(value);
    expect(dump).not.toContain("hunter2");
    expect(dump).not.toContain(Buffer.from("ada:hunter2").toString("base64"));
  });

  it("redacts secret JSON fields at any depth and keeps other fields", () => {
    const { value } = redact(parseInput(`curl https://x.test -d '{"user":{"password":"p","name":"Ada"}}'`));
    expect(value.request!.body).toBe(`{"user":{"password":"<REDACTED>","name":"Ada"}}`);
  });

  it("redacts secrets in malformed, single-quoted JSON too", () => {
    const { value } = redact(parseInput(`curl https://x.test -d "{'password': 'p', 'a': 1,}"`));
    expect(value.request!.body).toBe(`{'password': '<REDACTED>', 'a': 1,}`);
  });

  it("keeps token_type but redacts access_token in a response body", () => {
    const { value } = redact(parseInput(`HTTP/1.1 200 OK\n\n{"access_token":"abc123","token_type":"Bearer"}`));
    expect(value.response!.body).toBe(`{"access_token":"<REDACTED>","token_type":"Bearer"}`);
  });

  it("redacts secret fields in form-encoded bodies", () => {
    const { value } = redact(parseInput("curl https://x.test -d 'user=ada&password=hunter2'"));
    expect(value.request!.body).toBe("user=ada&password=<REDACTED>");
  });

  it("redacts raw JWTs and bearer tokens found in prose", () => {
    const { value } = redact(parseInput(`HTTP/1.1 400 Bad Request\n\nToken ${JWT} rejected; header was Bearer abcdefghijkl123`));
    expect(value.response!.body).not.toContain(JWT);
    expect(value.response!.body).not.toContain("abcdefghijkl123");
  });

  it("redacts well-known provider key formats", () => {
    const { value } = redact(parseInput("HTTP/1.1 401 Unauthorized\n\nbad key sk-abcdefghijklmnop1234 and AKIAABCDEFGHIJKLMNOP"));
    expect(value.response!.body).not.toContain("sk-abcdefghijklmnop1234");
    expect(value.response!.body).not.toContain("AKIAABCDEFGHIJKLMNOP");
  });

  it("keeps WWW-Authenticate challenges (not secrets)", () => {
    const { value } = redact(parseInput(`HTTP/1.1 401 Unauthorized\nWWW-Authenticate: Bearer error="invalid_token"\n\n{}`));
    expect(value.response!.headers[0]!.value).toBe(`Bearer error="invalid_token"`);
  });

  it("counts replacements and never leaks any fixture secret", () => {
    const raw = `curl 'https://x.test/a?api_key=QSECRET' -H 'Authorization: Bearer HSECRET1234' -d '{"password":"BSECRET"}'\nHTTP/1.1 200 OK\nSet-Cookie: s=CSECRET\n\n{"refresh_token":"RSECRET"}`;
    const { value, count } = redact(parseInput(raw));
    expect(count).toBe(5);
    const dump = JSON.stringify(value);
    for (const s of ["QSECRET", "HSECRET1234", "BSECRET", "CSECRET", "RSECRET"]) expect(dump).not.toContain(s);
  });

  it("is idempotent and does not mutate its input", () => {
    const input = parseInput("curl https://x.test -H 'Authorization: Bearer abcdef123456'");
    const before = JSON.stringify(input);
    const once = redact(input);
    expect(JSON.stringify(input)).toBe(before);
    expect(redact(once.value).count).toBe(0);
  });
});

describe("truncate", () => {
  it("cuts text and states how much was removed", () => {
    expect(truncate("a".repeat(10), 4)).toBe("aaaa\n…[truncated 6 chars]");
  });
  it("leaves short text alone", () => {
    expect(truncate("abc", 10)).toBe("abc");
  });
});
