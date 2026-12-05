import { describe, expect, it } from "vitest";
import { parseInput } from "../src/parse/input";
import { analyzePayload } from "../src/analyze/payload";
import { analyzeResponse } from "../src/analyze/response";

const ids = (fs: { id: string }[]) => fs.map((f) => f.id);
const both = (raw: string) => {
  const input = parseInput(raw);
  return [...analyzeResponse(input), ...analyzePayload(input)];
};

describe("response and payload analyzers", () => {
  it("flags JSON sent without a Content-Type on a 415", () => {
    const f = both(`curl https://x.test/a -d '{"name":"Ada"}'\nHTTP/1.1 415 Unsupported Media Type\n\n{"error":"unsupported"}`);
    expect(ids(f)).toContain("payload.json_sent_as_form");
    expect(ids(f)).toContain("status.client_error");
    expect(f.find((x) => x.id === "status.client_error")?.title).toContain("415");
  });

  it("flags a malformed JSON request body with evidence", () => {
    const f = analyzePayload(parseInput(`curl -X POST https://x.test -H 'Content-Type: application/json' -d "{'a': 1}"`));
    const finding = f.find((x) => x.id === "payload.malformed_json");
    expect(finding).toBeDefined();
    expect(finding!.evidence).not.toBeNull();
    expect(finding!.evidence).not.toContain("'a'"); // no body snippets in evidence
  });

  it("flags an HTML body behind a JSON content type on a 502", () => {
    const f = analyzeResponse(parseInput(`HTTP/1.1 502 Bad Gateway\nContent-Type: application/json\n\n<html><title>502 Bad Gateway</title></html>`));
    expect(ids(f)).toEqual(expect.arrayContaining(["status.server_error", "response.html_error_page", "response.content_type_mismatch"]));
    expect(ids(f)).not.toContain("response.malformed_json");
  });

  it("flags a malformed JSON response", () => {
    const f = analyzeResponse(parseInput(`HTTP/1.1 200 OK\nContent-Type: application/json\n\n{"a":`));
    expect(ids(f)).toContain("response.malformed_json");
  });

  it("flags an empty body on a 400", () => {
    expect(ids(analyzeResponse(parseInput("HTTP/1.1 400 Bad Request\n\n")))).toContain("response.empty_body");
  });

  it("flags redirects as warnings", () => {
    const f = analyzeResponse(parseInput("HTTP/1.1 301 Moved Permanently\nLocation: https://x.test/b\n\n"));
    expect(f.find((x) => x.id === "status.redirect")?.severity).toBe("warning");
  });

  it("flags a JSON body sent as application/x-www-form-urlencoded", () => {
    const f = analyzePayload(parseInput(`curl https://x.test -H 'Content-Type: application/x-www-form-urlencoded' -d '{"a":1}'`));
    expect(ids(f)).toContain("payload.content_type_mismatch");
  });

  it("flags a body on a GET", () => {
    expect(ids(analyzePayload(parseInput("curl -X GET https://x.test -d 'a=1'")))).toContain("payload.body_on_get");
  });

  it("does not flag a plain form body without Content-Type", () => {
    expect(analyzePayload(parseInput("curl https://x.test -d 'a=1&b=2'"))).toEqual([]);
  });

  it("returns no findings for a healthy JSON exchange", () => {
    const f = both(`curl -X POST https://x.test/a -H 'Content-Type: application/json' -d '{"a":1}'\nHTTP/1.1 201 Created\nContent-Type: application/json\n\n{"id":1}`);
    expect(f).toEqual([]);
  });
});
