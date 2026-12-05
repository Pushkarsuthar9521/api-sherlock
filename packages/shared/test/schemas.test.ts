import { describe, expect, it } from "vitest";
import { AnalyzeRequest, Diagnosis, diagnosisJsonSchema } from "../src/index";

const validFixture = {
  summary: "Missing Content-Type",
  rootCause: { title: "JSON sent as form", explanation: "curl -d defaults to form encoding", confidence: "high" as const },
  fixSteps: ["Add -H 'Content-Type: application/json'"],
  correctedRequest: { method: "POST", url: "https://x.test/a", headers: [{ name: "Content-Type", value: "application/json" }], body: "{}" },
  testCases: [
    { name: "happy", description: "valid", request: { method: "POST", url: "https://x.test/a", headers: [], body: "{}" }, expectedStatus: 201 },
  ],
};

describe("shared schemas", () => {
  it("rejects an empty analyze input", () => {
    expect(AnalyzeRequest.safeParse({ input: "" }).success).toBe(false);
  });
  it("accepts a valid diagnosis", () => {
    expect(Diagnosis.safeParse(validFixture).success).toBe(true);
  });
  it("rejects an unknown confidence level", () => {
    const bad = { ...validFixture, rootCause: { ...validFixture.rootCause, confidence: "certain" } };
    expect(Diagnosis.safeParse(bad).success).toBe(false);
  });
  it("produces a strict JSON schema with every property required", () => {
    const s = diagnosisJsonSchema as { additionalProperties?: boolean; properties: Record<string, unknown>; required: string[] };
    expect(s.additionalProperties).toBe(false);
    expect(s.required.sort()).toEqual(Object.keys(s.properties).sort());
  });
});
