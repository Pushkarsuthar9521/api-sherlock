import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AnalyzeResponse } from "@api-sherlock/shared";

vi.mock("../src/lib/api", () => ({ analyzeInput: vi.fn() }));
import { analyzeInput } from "../src/lib/api";
import { examples } from "../src/lib/examples";
import Page from "../src/app/page";

const mocked = vi.mocked(analyzeInput);
const result: AnalyzeResponse = {
  parsed: { request: null, response: null },
  findings: [],
  diagnosis: null,
  diagnosisError: { code: "not_configured", message: "Grok is not configured." },
  correctedCurl: null,
  testCases: [],
  redactions: 0,
};
const box = () => screen.getByRole("textbox") as HTMLTextAreaElement;
const analyzeButton = () => screen.getByRole("button", { name: /analy[sz]/i }) as HTMLButtonElement;

beforeEach(() => {
  mocked.mockReset();
});

describe("Page", () => {
  it("disables Analyze until there is text", async () => {
    render(<Page />);
    expect(analyzeButton().disabled).toBe(true);
    await userEvent.type(box(), "curl https://x.test");
    expect(analyzeButton().disabled).toBe(false);
    fireEvent.change(box(), { target: { value: "   \n" } });
    expect(analyzeButton().disabled).toBe(true);
  });

  it("fills the textarea when an example is chosen", async () => {
    render(<Page />);
    await userEvent.selectOptions(screen.getByLabelText(/example/i), examples[1]!.label);
    expect(box().value).toBe(examples[1]!.input);
  });

  it("shows a loading status while analyzing and sends the pasted text", async () => {
    let resolve!: (r: AnalyzeResponse) => void;
    mocked.mockReturnValue(new Promise<AnalyzeResponse>((r) => (resolve = r)));
    render(<Page />);
    fireEvent.change(box(), { target: { value: "curl https://x.test/a" } });
    await userEvent.click(analyzeButton());
    expect(screen.getByRole("status").textContent).toMatch(/analy/i);
    expect(analyzeButton().disabled).toBe(true);
    expect(mocked).toHaveBeenCalledWith("curl https://x.test/a");
    resolve(result);
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  });

  it("shows the server's error message in an alert", async () => {
    mocked.mockRejectedValue(new Error("Rate limit"));
    render(<Page />);
    fireEvent.change(box(), { target: { value: "curl https://x.test" } });
    await userEvent.click(analyzeButton());
    expect((await screen.findByRole("alert")).textContent).toContain("Rate limit");
  });

  it("accepts a 5 MB paste and leaves size limits to the server", async () => {
    mocked.mockResolvedValue(result);
    render(<Page />);
    const big = "x".repeat(5_000_000);
    fireEvent.change(box(), { target: { value: big } });
    await userEvent.click(analyzeButton());
    expect(mocked).toHaveBeenCalledWith(big);
  });
});
