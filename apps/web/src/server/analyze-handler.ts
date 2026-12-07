import { AnalyzeRequest } from "@api-sherlock/shared";
import { createGrokClient, type GrokClient } from "@api-sherlock/api/grok";
import { UnparseableInputError, analyze } from "@api-sherlock/api/service";

/** Same limit the Fastify server enforces. */
export const MAX_BODY_BYTES = 200_000;

export type HandlerDeps = { grok: GrokClient | null; now?: () => Date };

const errorResponse = (status: number, code: string, message: string) =>
  Response.json({ error: { code, message } }, { status });

export function grokFromEnv(env: Record<string, string | undefined>): GrokClient | null {
  const apiKey = env.XAI_API_KEY ?? "";
  if (!apiKey) return null;
  return createGrokClient({ apiKey, model: env.GROK_MODEL || undefined, baseUrl: env.GROK_BASE_URL || undefined });
}

export function handleHealth(grokConfigured: boolean): Response {
  return Response.json({ ok: true, grokConfigured });
}

export async function handleAnalyze(req: Request, deps: HandlerDeps): Promise<Response> {
  const tooLarge = () => errorResponse(413, "payload_too_large", "The pasted text is too large (limit about 200 KB).");
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return tooLarge();

  const bytes = await req.arrayBuffer();
  if (bytes.byteLength > MAX_BODY_BYTES) return tooLarge();

  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return errorResponse(400, "invalid_request", 'The request could not be read. Send JSON: {"input": "..."}.');
  }
  const body = AnalyzeRequest.safeParse(payload);
  if (!body.success) {
    return errorResponse(400, "invalid_request", 'Body must be {"input": string} with 1 to 100000 characters.');
  }

  try {
    return Response.json(await analyze(body.data.input, { grok: deps.grok, now: deps.now }));
  } catch (e) {
    if (e instanceof UnparseableInputError) return errorResponse(422, "unparseable_input", e.message);
    // Log only the error type: messages can contain fragments of the pasted input.
    console.error("analyze failed:", e instanceof Error ? e.name : typeof e);
    return errorResponse(500, "internal", "Internal error");
  }
}
