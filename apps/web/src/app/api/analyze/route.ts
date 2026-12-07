import { grokFromEnv, handleAnalyze } from "../../../server/analyze-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Grok can take up to 30 s, plus one retry.
export const maxDuration = 60;

export function POST(req: Request) {
  return handleAnalyze(req, { grok: grokFromEnv(process.env) });
}
