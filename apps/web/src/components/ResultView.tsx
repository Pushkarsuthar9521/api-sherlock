import type { AnalyzeResponse } from "@api-sherlock/shared";

/** Placeholder: replaced by the full result view in the next task. */
export function ResultView({ result }: { result: AnalyzeResponse }) {
  return <pre>{JSON.stringify(result, null, 2)}</pre>;
}
