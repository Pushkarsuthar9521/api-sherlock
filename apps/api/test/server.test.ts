import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AnalyzeResponse, type Diagnosis } from "@api-sherlock/shared";
import { createGrokClient } from "../src/grok/client";
import { buildServer } from "../src/server";

const diagnosis: Diagnosis = {
  summary: "Token missing",
  rootCause: { title: "Missing credentials", explanation: "No auth header was sent", confidence: "high" },
  fixSteps: ["Add Authorization"],
  correctedRequest: { method: "GET", url: "https://x.test/a", headers: [{ name: "Authorization", value: "Bearer <YOUR_TOKEN>" }], body: null },
  testCases: [{ name: "happy", description: "ok", request: { method: "GET", url: "https://x.test/a", headers: [], body: null }, expectedStatus: 200 }],
};

let fake: http.Server;
let fakeBodies: string[];
let fakeStatuses: number[]; // queue; empty = 200 with diagnosis
let baseUrl: string;

beforeEach(async () => {
  fakeBodies = [];
  fakeStatuses = [];
  fake = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      fakeBodies.push(Buffer.concat(chunks).toString("utf8"));
      const status = fakeStatuses.shift() ?? 200;
      res.writeHead(status, { "content-type": "application/json" });
      res.end(
        status === 200
          ? JSON.stringify({ output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(diagnosis) }] }] })
          : "{}",
      );
    });
  });
  await new Promise<void>((r) => fake.listen(0, "127.0.0.1", r));
  baseUrl = `http://127.0.0.1:${(fake.address() as AddressInfo).port}/v1`;
});
afterEach(() => new Promise<void>((r) => fake.close(() => r())));

const grok = () => createGrokClient({ apiKey: "k", baseUrl, retryDelayMs: 0 });
const post = (app: ReturnType<typeof buildServer>, payload: unknown) =>
  app.inject({ method: "POST", url: "/api/analyze", payload: payload as object });

const FULL = `curl 'https://x.test/a?api_key=QSECRET' -H 'Authorization: Bearer HSECRET1234' -d '{"password":"BSECRET"}'\nHTTP/1.1 401 Unauthorized\n\n{"error":"no"}`;

describe("server", () => {
  it("reports health and whether Grok is configured", async () => {
    expect((await buildServer({ grok: grok() }).inject("/health")).json()).toEqual({ ok: true, grokConfigured: true });
    expect((await buildServer({ grok: null }).inject("/health")).json()).toEqual({ ok: true, grokConfigured: false });
  });

  it("analyzes end to end through the real Grok client without leaking secrets", async () => {
    const res = await post(buildServer({ grok: grok() }), { input: FULL });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(AnalyzeResponse.safeParse(body).success).toBe(true);
    expect(body.diagnosis.rootCause.title).toBe("Missing credentials");
    expect(fakeBodies).toHaveLength(1);
    for (const s of ["QSECRET", "HSECRET1234", "BSECRET"]) {
      expect(fakeBodies[0]).not.toContain(s);
      expect(res.body).not.toContain(s);
    }
  });

  it("rejects an empty input with 400 invalid_request", async () => {
    const res = await post(buildServer({ grok: grok() }), { input: "" });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("invalid_request");
  });

  it("rejects a malformed JSON request body with 400 invalid_request", async () => {
    const res = await buildServer({ grok: grok() }).inject({
      method: "POST", url: "/api/analyze", headers: { "content-type": "application/json" }, payload: "{not json",
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("invalid_request");
  });

  it("rejects unparseable input with 422", async () => {
    const res = await post(buildServer({ grok: grok() }), { input: "   " });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe("unparseable_input");
  });

  it("degrades to static findings when Grok keeps failing", async () => {
    fakeStatuses.push(500, 500);
    const res = await post(buildServer({ grok: grok() }), { input: FULL });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.diagnosis).toBeNull();
    expect(body.diagnosisError.code).toBe("upstream");
    expect(body.findings.length).toBeGreaterThan(0);
  });

  it("returns 413 for a body over the limit", async () => {
    const res = await post(buildServer({ grok: grok() }), { input: "x".repeat(250_000) });
    expect(res.statusCode).toBe(413);
    expect(res.json().error.code).toBe("payload_too_large");
  });

  it("rate limits to 30 requests per minute per IP", async () => {
    const app = buildServer({ grok: grok() });
    for (let i = 0; i < 30; i++) expect((await post(app, { input: "" })).statusCode).toBe(400);
    const res = await post(app, { input: "" });
    expect(res.statusCode).toBe(429);
    expect(res.json().error.code).toBe("rate_limited");
  });
});
