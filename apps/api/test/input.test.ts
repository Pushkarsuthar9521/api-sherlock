import { describe, expect, it } from "vitest";
import { parseInput } from "../src/parse/input";

const CURL = `curl -X POST https://api.example.com/v1/users -H 'Content-Type: application/json' -d '{"name":"Ada"}'`;

describe("parseInput", () => {
  it("splits a cURL command from the pasted response", () => {
    const raw = `${CURL}\nHTTP/1.1 401 Unauthorized\nWWW-Authenticate: Bearer realm="api"\nContent-Type: application/json\n\n{"error":"invalid_token"}`;
    const r = parseInput(raw);
    expect(r.request?.method).toBe("POST");
    expect(r.request?.url).toBe("https://api.example.com/v1/users");
    expect(r.response?.status).toBe(401);
    expect(r.response?.statusText).toBe("Unauthorized");
    expect(r.response?.headers).toHaveLength(2);
    expect(r.response?.body).toBe(`{"error":"invalid_token"}`);
  });

  it("treats response-only JSON as a body with unknown status", () => {
    const r = parseInput(`{"error":"x"}`);
    expect(r.request).toBeNull();
    expect(r.response?.status).toBeNull();
    expect(r.response?.body).toBe(`{"error":"x"}`);
  });

  it("returns a null response for cURL-only input", () => {
    const r = parseInput(CURL);
    expect(r.request?.url).toBe("https://api.example.com/v1/users");
    expect(r.response).toBeNull();
  });

  it("recognises a bare '404 Not Found' status line", () => {
    const r = parseInput("404 Not Found\n\n<html>nope</html>");
    expect(r.response?.status).toBe(404);
    expect(r.response?.body).toBe("<html>nope</html>");
  });

  it("returns nulls for blank input", () => {
    expect(parseInput("   \n")).toEqual({ request: null, response: null });
  });

  it("keeps very large bodies intact (truncation is the prompt's job)", () => {
    const big = "x".repeat(5_000_000);
    const r = parseInput(`HTTP/1.1 500 Internal Server Error\n\n${big}`);
    expect(r.response?.body.length).toBe(5_000_000);
  });

  it("falls back to a response body when the cURL command is unterminated", () => {
    const r = parseInput("curl 'https://x.test");
    expect(r.request).toBeNull();
    expect(r.response?.body).toContain("curl");
  });

  it("handles a leading shell prompt and CRLF line endings", () => {
    const r = parseInput(`$ curl https://x.test/a\r\nHTTP/1.1 200 OK\r\nContent-Type: text/plain\r\n\r\nok`);
    expect(r.request?.url).toBe("https://x.test/a");
    expect(r.response?.status).toBe(200);
    expect(r.response?.body).toBe("ok");
  });
});
