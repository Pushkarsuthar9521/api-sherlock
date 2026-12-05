import { Diagnosis, diagnosisJsonSchema } from "@api-sherlock/shared";
import { buildPrompt, type DiagnosisContext } from "./prompt";

export class GrokError extends Error {
  constructor(
    public code: "timeout" | "rate_limited" | "upstream" | "bad_output",
    message: string,
    public status?: number,
  ) {
    super(message);
    this.name = "GrokError";
  }
}

export type GrokClient = { diagnose(ctx: DiagnosisContext): Promise<Diagnosis> };

export type GrokOptions = {
  apiKey: string;
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
  retryDelayMs?: number;
  fetch?: typeof fetch;
};

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function extractText(payload: unknown): string | null {
  const output = (payload as { output?: unknown })?.output;
  if (!Array.isArray(output)) return null;
  for (const item of output) {
    if (item?.type !== "message" || !Array.isArray(item.content)) continue;
    const part = item.content.find((c: { type?: string }) => c?.type === "output_text");
    if (part && typeof part.text === "string") return part.text;
  }
  return null;
}

export function createGrokClient(opts: GrokOptions): GrokClient {
  if (!opts.apiKey) throw new Error("createGrokClient requires an apiKey");
  const baseUrl = (opts.baseUrl ?? "https://api.x.ai/v1").replace(/\/+$/, "");
  const model = opts.model ?? "grok-4.7";
  const timeoutMs = opts.timeoutMs ?? 30_000;
  const retryDelayMs = opts.retryDelayMs ?? 800;
  const fetchImpl = opts.fetch ?? globalThis.fetch;

  async function post(body: string): Promise<Response> {
    try {
      return await fetchImpl(`${baseUrl}/responses`, {
        method: "POST",
        headers: { authorization: `Bearer ${opts.apiKey}`, "content-type": "application/json" },
        body,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      const name = (e as { name?: string })?.name;
      if (name === "TimeoutError" || name === "AbortError") throw new GrokError("timeout", "Grok did not answer in time");
      throw new GrokError("upstream", "Could not reach the Grok API");
    }
  }

  return {
    async diagnose(ctx) {
      const { system, user } = buildPrompt(ctx);
      const body = JSON.stringify({
        model,
        store: false,
        input: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        text: { format: { type: "json_schema", name: "diagnosis", schema: diagnosisJsonSchema, strict: true } },
      });

      let res = await post(body);
      if (res.status === 429 || res.status >= 500) {
        await sleep(retryDelayMs);
        res = await post(body);
      }
      if (res.status === 429) throw new GrokError("rate_limited", "Grok rate limit reached, try again shortly", 429);
      if (!res.ok) throw new GrokError("upstream", `Grok API returned HTTP ${res.status}`, res.status);

      let payload: unknown;
      try {
        payload = await res.json();
      } catch (e) {
        const name = (e as { name?: string })?.name;
        if (name === "TimeoutError" || name === "AbortError") throw new GrokError("timeout", "Grok did not answer in time");
        throw new GrokError("bad_output", "Grok returned a response that is not JSON");
      }
      const text = extractText(payload);
      if (text === null) throw new GrokError("bad_output", "Grok returned no message output");
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new GrokError("bad_output", "Grok output was not valid JSON");
      }
      const result = Diagnosis.safeParse(parsed);
      if (!result.success) throw new GrokError("bad_output", "Grok output did not match the expected schema");
      return result.data;
    },
  };
}
