import { describe, expect, it } from "vitest";
import { analyzeInput } from "../src/lib/api";

const json = (status: number, body: unknown) =>
  (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("analyzeInput", () => {
  it("POSTs the input as JSON to /api/analyze and returns the result", async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    const f = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(JSON.stringify({ findings: [] }), { status: 200 });
    }) as unknown as typeof fetch;
    const r = await analyzeInput("curl x", f);
    expect(seen!.url).toBe("/api/analyze");
    expect(seen!.init.method).toBe("POST");
    expect(JSON.parse(seen!.init.body as string)).toEqual({ input: "curl x" });
    expect(r).toEqual({ findings: [] });
  });

  it("throws the server's error message on a non-2xx response", async () => {
    await expect(analyzeInput("x", json(429, { error: { code: "rate_limited", message: "Too many requests." } }))).rejects.toThrow("Too many requests.");
  });

  it("throws a generic message when the error body is not the expected shape", async () => {
    const f = (async () => new Response("<html>Bad Gateway</html>", { status: 502 })) as unknown as typeof fetch;
    await expect(analyzeInput("x", f)).rejects.toThrow("HTTP 502");
  });

  it("explains a network failure", async () => {
    const f = (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;
    await expect(analyzeInput("x", f)).rejects.toThrow(/Could not reach/);
  });
});
