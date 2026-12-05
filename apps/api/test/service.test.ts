import { describe, expect, it, vi } from "vitest";
import { AnalyzeResponse, type Diagnosis } from "@api-sherlock/shared";
import { GrokError, type GrokClient } from "../src/grok/client";
import { UnparseableInputError, analyze } from "../src/service";

const diagnosis: Diagnosis = {
  summary: "Missing Content-Type",
  rootCause: { title: "JSON sent as form", explanation: "curl -d defaults to form encoding", confidence: "high" },
  fixSteps: ["Add Content-Type: application/json"],
  correctedRequest: { method: "POST", url: "https://x.test/a", headers: [{ name: "Content-Type", value: "application/json" }], body: `{"a":"it's"}` },
  testCases: [
    { name: "happy", description: "ok", request: { method: "POST", url: "https://x.test/a", headers: [], body: "{}" }, expectedStatus: 201 },
    { name: "no auth", description: "401", request: { method: "GET", url: "https://x.test/a", headers: [], body: null }, expectedStatus: 401 },
  ],
};
const stub = (impl?: GrokClient["diagnose"]) => {
  const diagnose = vi.fn(impl ?? (async () => diagnosis));
  return { grok: { diagnose } as GrokClient, diagnose };
};

const SECRETS = ["QSECRET", "HSECRET1234", "BSECRET", "CSECRET", "RSECRET"];
const FULL = `curl 'https://x.test/a?api_key=QSECRET' -H 'Authorization: Bearer HSECRET1234' -d '{"password":"BSECRET"}'\nHTTP/1.1 401 Unauthorized\nSet-Cookie: s=CSECRET\nContent-Type: application/json\n\n{"refresh_token":"RSECRET"}`;
const NOW = () => new Date("2026-12-05T12:00:00Z");

describe("analyze", () => {
  it("returns findings, diagnosis, corrected cURL and rendered test-case cURLs", async () => {
    const { grok } = stub();
    const r = await analyze(FULL, { grok, now: NOW });
    expect(AnalyzeResponse.safeParse(r).success).toBe(true);
    expect(r.findings.length).toBeGreaterThan(0);
    expect(r.diagnosis).toEqual(diagnosis);
    expect(r.diagnosisError).toBeNull();
    expect(r.correctedCurl?.startsWith("curl ")).toBe(true);
    expect(r.correctedCurl).toContain(`'{"a":"it'\\''s"}'`);
    expect(r.testCases).toHaveLength(2);
    expect(r.testCases.every((t) => t.curl.startsWith("curl "))).toBe(true);
  });

  it("never sends a secret to Grok and never echoes one back", async () => {
    const { grok, diagnose } = stub();
    const r = await analyze(FULL, { grok, now: NOW });
    expect(r.redactions).toBeGreaterThan(0);
    const sent = JSON.stringify(diagnose.mock.calls[0]![0]);
    const returned = JSON.stringify(r.parsed);
    for (const s of SECRETS) {
      expect(sent).not.toContain(s);
      expect(returned).not.toContain(s);
    }
  });

  it("detects expiry from the unredacted token before redaction", async () => {
    const exp = Math.floor(NOW().getTime() / 1000) - 7200;
    const token = ["eyJhbGciOiJub25lIn0", Buffer.from(JSON.stringify({ exp })).toString("base64url"), "sig"].join(".");
    const r = await analyze(`curl https://x.test -H 'Authorization: Bearer ${token}'\nHTTP/1.1 401 Unauthorized\n\n{}`, { grok: stub().grok, now: NOW });
    expect(r.findings.map((f) => f.id)).toContain("auth.jwt_expired");
    expect(JSON.stringify(r)).not.toContain(token);
  });

  it("works with a cURL command alone", async () => {
    const r = await analyze("curl https://x.test/a -d '{\"a\":1}'", { grok: stub().grok });
    expect(r.parsed.response).toBeNull();
    expect(r.diagnosis).toEqual(diagnosis);
    expect(r.findings.map((f) => f.id)).toContain("payload.json_sent_as_form");
  });

  it("works with a response alone", async () => {
    const r = await analyze("HTTP/1.1 502 Bad Gateway\n\n<html>bad</html>", { grok: stub().grok });
    expect(r.parsed.request).toBeNull();
    expect(r.diagnosis).toEqual(diagnosis);
    expect(r.findings.map((f) => f.id)).toContain("status.server_error");
  });

  it("degrades to static findings when Grok fails", async () => {
    const { grok } = stub(async () => { throw new GrokError("timeout", "Grok did not answer in time"); });
    const r = await analyze(FULL, { grok, now: NOW });
    expect(r.diagnosis).toBeNull();
    expect(r.diagnosisError).toEqual({ code: "timeout", message: "Grok did not answer in time" });
    expect(r.findings.length).toBeGreaterThan(0);
    expect(r.correctedCurl).toBeNull();
    expect(r.testCases).toEqual([]);
  });

  it("degrades on an unexpected error without leaking its message", async () => {
    const { grok } = stub(async () => { throw new Error("boom with BSECRET"); });
    const r = await analyze(FULL, { grok, now: NOW });
    expect(r.diagnosisError?.code).toBe("internal");
    expect(JSON.stringify(r)).not.toContain("BSECRET");
  });

  it("reports not_configured when there is no Grok client", async () => {
    const r = await analyze(FULL, { grok: null, now: NOW });
    expect(r.diagnosis).toBeNull();
    expect(r.diagnosisError?.code).toBe("not_configured");
    expect(r.findings.length).toBeGreaterThan(0);
  });

  it("sets correctedCurl to null when Grok proposes no corrected request", async () => {
    const { grok } = stub(async () => ({ ...diagnosis, correctedRequest: null }));
    const r = await analyze(FULL, { grok, now: NOW });
    expect(r.correctedCurl).toBeNull();
    expect(r.testCases).toHaveLength(2);
  });

  it("rejects blank input", async () => {
    await expect(analyze("   ", { grok: stub().grok })).rejects.toBeInstanceOf(UnparseableInputError);
  });
});
