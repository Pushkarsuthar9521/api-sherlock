import { describe, expect, it } from "vitest";
import { buildCurl } from "../src/curl-builder";
import { readCommand } from "../src/parse/tokenize";
import { parseCurl } from "../src/parse/curl";

const roundTrip = (spec: Parameters<typeof buildCurl>[0]) => {
  const p = parseCurl(readCommand(buildCurl(spec)).tokens);
  return { method: p.method, url: p.url, headers: p.headers, body: p.body };
};

describe("buildCurl", () => {
  it("omits -X for a bodyless GET", () => {
    const out = buildCurl({ method: "GET", url: "https://x.test/a", headers: [], body: null });
    expect(out.startsWith("curl 'https://x.test/a'")).toBe(true);
    expect(out).not.toContain("-X");
  });

  it("round-trips a body with quotes, newlines and unicode", () => {
    const spec = {
      method: "POST", url: "https://x.test/a?q=it's",
      headers: [{ name: "Content-Type", value: "application/json" }, { name: "X-Note", value: "it's fine" }],
      body: `it's "q"\nline2 ü`,
    };
    expect(roundTrip(spec)).toEqual(spec);
  });

  it("round-trips HEAD and DELETE without a body", () => {
    for (const method of ["HEAD", "DELETE"]) {
      const spec = { method, url: "https://x.test/a", headers: [], body: null };
      expect(roundTrip(spec)).toEqual(spec);
    }
  });

  it("quotes a hostile method so it cannot inject shell commands", () => {
    const out = buildCurl({ method: "POST; rm -rf /", url: "https://x.test", headers: [], body: null });
    expect(out).toContain("-X 'POST; rm -rf /'");
  });
});
