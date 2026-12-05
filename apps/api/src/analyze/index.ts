import type { Finding } from "@api-sherlock/shared";
import type { ParsedInput } from "../parse/input";
import { analyzeAuth } from "./auth";
import { analyzeHeaders } from "./headers";
import { analyzePayload } from "./payload";
import { analyzeResponse } from "./response";

const RANK = { error: 0, warning: 1, info: 2 } as const;

/** Run every analyzer; errors first, then warnings, then info (stable within a severity). */
export function analyzeAll(input: ParsedInput, now: Date): Finding[] {
  const all = [...analyzeResponse(input), ...analyzePayload(input), ...analyzeHeaders(input), ...analyzeAuth(input, now)];
  return all.sort((a, b) => RANK[a.severity] - RANK[b.severity]);
}
