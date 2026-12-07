// @vitest-environment node
import { describe, expect, it } from "vitest";
import { AnalyzeResponse, type Diagnosis } from "@api-sherlock/shared";
import { createGrokClient, type GrokClient } from "@api-sherlock/api/grok";
import { grokFromEnv, handleAnalyze, handleHealth } from "../src/server/analyze-handler";

const diagnosis: Diagnosis = {
  summary: "Token missing",
  rootCause: { title: "Missing credentials", explanation: "No auth header was sent", confidence: "high" },
  fixSteps: ["Add Authorization"],
  correctedRequest: { method: "GET", url: "https://x.test/a", headers: [{ name: "Authorization", value: "Bearer <YOUR_TOKEN>" }], body: null },
  testCases: [{ name: "happy", description: "ok", request: { method: "GET", url: "https://x.test/a", headers: [], body: null }, expectedStatus: 200 }],
};

/** A real Grok client talking to a fake xAI endpoint; records what was sent. */
function fakeGrok(...statuses: number[]) {
  const sent: string[] = [];
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    sent.push(init.body as string);
    const status = statuses.shift() ?? 200;
    const body = status === 200 ? { output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(diagnosis) }] }] } : {};
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { grok: createGrokClient({ apiKey: "k", fetch: fetchImpl, retryDelayMs: 0 }), sent };
}

const post = (body: string, headers: Record<string, string> = { "content-type": "application/json" }) =>
  new Request("http://localhost/api/analyze", { method: "POST", headers, body });
const json = (input: string) => post(JSON.stringify({ input }));

const FULL = `curl 'https://x.test/a?api_key=QSECRET' -H 'Authorization: Bearer HSECRET1234' -d '{"password":"BSECRET"}'\nHTTP/1.1 401 Unauthorized\n\n{"error":"no"}`;

describe("handleAnalyze", () => {
  it("analyzes end to end without sending or returning secrets", async () => {
    const { grok, sent } = fakeGrok();
    const res = await handleAnalyze(json(FULL), { grok });
    expect(res.status).toBe(200);
    const text = await res.text();
    const body = JSON.parse(text);
    expect(AnalyzeResponse.safeParse(body).success).toBe(true);
    expect(body.diagnosis.rootCause.title).toBe("Missing credentials");
    expect(sent).toHaveLength(1);
    for (const s of ["QSECRET", "HSECRET1234", "BSECRET"]) {
      expect(sent[0]).not.toContain(s);
      expect(text).not.toContain(s);
    }
  });

  it("rejects an empty input with 400 invalid_request", async () => {
    const res = await handleAnalyze(json(""), { grok: null });
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("invalid_request");
  });

  it("rejects a malformed JSON body with 400 invalid_request", async () => {
    const res = await handleAnalyze(post("{not json"), { grok: null });
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("invalid_request");
  });

  it("rejects unparseable input with 422", async () => {
    const res = await handleAnalyze(json("   "), { grok: null });
    expect(res.status).toBe(422);
    expect((await res.json()).error.code).toBe("unparseable_input");
  });

  it("returns 413 for a body over 200 KB", async () => {
    const res = await handleAnalyze(json("x".repeat(250_000)), { grok: null });
    expect(res.status).toBe(413);
    expect((await res.json()).error.code).toBe("payload_too_large");
  });

  it("counts bytes, not characters, toward the size limit", async () => {
    const res = await handleAnalyze(json("ü".repeat(110_000)), { grok: null }); // ~220 KB in UTF-8
    expect(res.status).toBe(413);
  });

  it("degrades to static findings when Grok keeps failing", async () => {
    const { grok } = fakeGrok(500, 500);
    const res = await handleAnalyze(json(FULL), { grok });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.diagnosis).toBeNull();
    expect(body.diagnosisError.code).toBe("upstream");
    expect(body.findings.length).toBeGreaterThan(0);
  });

  it("returns a generic 500 without echoing the error or the input", async () => {
    const broken = { diagnose: async () => ({}) } as unknown as GrokClient;
    const res = await handleAnalyze(json(FULL), {
      grok: broken,
      now: () => { throw new Error("boom BSECRET"); },
    });
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(JSON.parse(text).error.code).toBe("internal");
    expect(text).not.toContain("BSECRET");
  });
});

describe("handleHealth", () => {
  it("reports whether Grok is configured", async () => {
    expect(await handleHealth(true).json()).toEqual({ ok: true, grokConfigured: true });
    expect(await handleHealth(false).json()).toEqual({ ok: true, grokConfigured: false });
  });
});

describe("grokFromEnv", () => {
  it("returns null without a key and a client with one", () => {
    expect(grokFromEnv({})).toBeNull();
    expect(grokFromEnv({ XAI_API_KEY: "" })).toBeNull();
    expect(grokFromEnv({ XAI_API_KEY: "k" })).not.toBeNull();
  });
});
