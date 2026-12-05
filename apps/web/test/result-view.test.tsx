import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AnalyzeResponse } from "@api-sherlock/shared";
import { ResultView } from "../src/components/ResultView";

const CURL = "curl -X POST 'https://x.test/a' \\\n  -H 'Content-Type: application/json' \\\n  --data-raw '{\"a\":1}'";

const full: AnalyzeResponse = {
  parsed: { request: null, response: null },
  findings: [
    { id: "payload.json_sent_as_form", severity: "error", area: "payload", title: "JSON body sent without a Content-Type header", detail: "curl -d defaults to form encoding.", evidence: null },
    { id: "auth.www_authenticate", severity: "info", area: "auth", title: "Server sent an authentication challenge", detail: "See header.", evidence: 'Bearer error="invalid_token"' },
  ],
  diagnosis: {
    summary: "The server never saw JSON.",
    rootCause: { title: "Missing Content-Type header", explanation: "Without it curl sends a form.", confidence: "high" },
    fixSteps: ["Add the Content-Type header", "Retry the request"],
    correctedRequest: { method: "POST", url: "https://x.test/a", headers: [], body: '{"a":1}' },
    testCases: [
      { name: "happy path", description: "valid JSON", request: { method: "POST", url: "https://x.test/a", headers: [], body: "{}" }, expectedStatus: 201 },
      { name: "no auth", description: "missing token", request: { method: "GET", url: "https://x.test/a", headers: [], body: null }, expectedStatus: 401 },
    ],
  },
  diagnosisError: null,
  correctedCurl: CURL,
  testCases: [
    { name: "happy path", description: "valid JSON", request: { method: "POST", url: "https://x.test/a", headers: [], body: "{}" }, expectedStatus: 201, curl: "curl -X POST 'https://x.test/a' --data-raw '{}'" },
    { name: "no auth", description: "missing token", request: { method: "GET", url: "https://x.test/a", headers: [], body: null }, expectedStatus: 401, curl: "curl 'https://x.test/a'" },
  ],
  redactions: 0,
};

const writeText = vi.fn().mockResolvedValue(undefined);
beforeEach(() => {
  writeText.mockClear();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
});

describe("ResultView", () => {
  it("renders the root cause, confidence, fix steps, corrected cURL and test cases", () => {
    const { container } = render(<ResultView result={full} />);
    expect(screen.getByText("Missing Content-Type header")).toBeTruthy();
    expect(screen.getByText(/confidence/i).textContent).toMatch(/high/i);
    expect(screen.getByText("Add the Content-Type header")).toBeTruthy();
    expect(screen.getByText("Retry the request")).toBeTruthy();
    expect(container.textContent).toContain("--data-raw '{\"a\":1}'");
    expect(screen.getAllByRole("group", { name: /^test case curl/i })).toHaveLength(2);
    expect(screen.getByText(/expected status: 401/i)).toBeTruthy();
    expect(screen.getByText("JSON body sent without a Content-Type header")).toBeTruthy();
  });

  it("copies the exact corrected cURL", async () => {
    render(<ResultView result={full} />);
    fireEvent.click(screen.getByRole("button", { name: /copy corrected curl/i }));
    expect(writeText).toHaveBeenCalledWith(CURL);
    await waitFor(() => expect(screen.getByRole("button", { name: /copy corrected curl/i }).textContent).toMatch(/copied/i));
  });

  it("shows the Grok error and still lists the static findings when diagnosis is missing", () => {
    render(<ResultView result={{ ...full, diagnosis: null, correctedCurl: null, testCases: [], diagnosisError: { code: "timeout", message: "Grok timed out" } }} />);
    expect(screen.getByText(/Grok timed out/)).toBeTruthy();
    expect(screen.getByText("JSON body sent without a Content-Type header")).toBeTruthy();
    expect(screen.queryByText("Root cause")).toBeNull();
  });

  it("renders hostile evidence as text, not markup", () => {
    const evil = "<img src=x onerror=alert(1)>";
    const { container } = render(<ResultView result={{ ...full, findings: [{ ...full.findings[0]!, evidence: evil }] }} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain(evil);
  });

  it("says how many secrets were hidden", () => {
    const { rerender } = render(<ResultView result={{ ...full, redactions: 3 }} />);
    expect(screen.getByText(/3 secrets were hidden/i)).toBeTruthy();
    rerender(<ResultView result={{ ...full, redactions: 1 }} />);
    expect(screen.getByText(/1 secret was hidden/i)).toBeTruthy();
    rerender(<ResultView result={{ ...full, redactions: 0 }} />);
    expect(screen.queryByText(/hidden/i)).toBeNull();
  });

  it("says so when no static problems were detected", () => {
    render(<ResultView result={{ ...full, findings: [] }} />);
    expect(screen.getByText(/no static problems detected/i)).toBeTruthy();
  });
});
