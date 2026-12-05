import type { AnalyzeResponse } from "@api-sherlock/shared";

export async function analyzeInput(input: string, fetchImpl: typeof fetch = fetch): Promise<AnalyzeResponse> {
  let res: Response;
  try {
    res = await fetchImpl("/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ input }),
    });
  } catch {
    throw new Error("Could not reach the API Sherlock server. Is it running?");
  }
  if (!res.ok) {
    let message = `The server returned an error (HTTP ${res.status}).`;
    try {
      const body = (await res.json()) as { error?: { message?: unknown } };
      if (typeof body?.error?.message === "string") message = body.error.message;
    } catch {
      /* keep the generic message */
    }
    throw new Error(message);
  }
  return (await res.json()) as AnalyzeResponse;
}
