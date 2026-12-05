import { createGrokClient } from "./grok/client";
import { buildServer } from "./server";

// Load the repo-root .env when present (Node 22+); real environment variables win.
try {
  process.loadEnvFile(new URL("../../../.env", import.meta.url));
} catch {
  /* no .env file: fine */
}

const apiKey = process.env.XAI_API_KEY ?? "";
if (!apiKey) console.warn("XAI_API_KEY is not set: the API will return static findings only.");

const grok = apiKey
  ? createGrokClient({ apiKey, model: process.env.GROK_MODEL || undefined, baseUrl: process.env.GROK_BASE_URL || undefined })
  : null;

const app = buildServer({ grok, logger: true });
const port = Number(process.env.PORT ?? 4000);
const host = process.env.HOST ?? "127.0.0.1";

app.listen({ port, host }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});
