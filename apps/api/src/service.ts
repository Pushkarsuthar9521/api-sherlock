import type { AnalyzeResponse, Diagnosis } from "@api-sherlock/shared";
import { analyzeAll } from "./analyze";
import { buildCurl } from "./curl-builder";
import { GrokError, type GrokClient } from "./grok/client";
import { parseInput } from "./parse/input";
import { redact } from "./redact";

export class UnparseableInputError extends Error {
  constructor() {
    super("Could not find a cURL command or an API response in the pasted text.");
    this.name = "UnparseableInputError";
  }
}

export type AnalyzeDeps = { grok: GrokClient | null; now?: () => Date };

export async function analyze(raw: string, deps: AnalyzeDeps): Promise<AnalyzeResponse> {
  const parsed = parseInput(raw);
  if (!parsed.request && !parsed.response) throw new UnparseableInputError();

  // Findings run on the unredacted input (JWT expiry needs the token); they never carry credentials.
  const findings = analyzeAll(parsed, (deps.now ?? (() => new Date()))());
  const { value: safe, count } = redact(parsed);

  let diagnosis: Diagnosis | null = null;
  let diagnosisError: AnalyzeResponse["diagnosisError"] = null;
  if (!deps.grok) {
    diagnosisError = { code: "not_configured", message: "Grok is not configured. Set XAI_API_KEY on the server to enable AI diagnosis." };
  } else {
    try {
      diagnosis = await deps.grok.diagnose({ input: safe, findings });
    } catch (e) {
      diagnosisError =
        e instanceof GrokError
          ? { code: e.code, message: e.message }
          : { code: "internal", message: "Unexpected error while asking Grok for a diagnosis." };
    }
  }

  return {
    parsed: safe,
    findings,
    diagnosis,
    diagnosisError,
    correctedCurl: diagnosis?.correctedRequest ? buildCurl(diagnosis.correctedRequest) : null,
    testCases: (diagnosis?.testCases ?? []).map((tc) => ({ ...tc, curl: buildCurl(tc.request) })),
    redactions: count,
  };
}
