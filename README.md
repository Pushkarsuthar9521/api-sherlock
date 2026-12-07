# API Sherlock

Paste a failed cURL command, the API response, or both. API Sherlock checks them for HTTP errors, malformed JSON, and header, auth and payload problems. It then asks Grok for the probable root cause and gives you a corrected cURL command plus test cases.

## How it works

1. **Parse.** The server reads the cURL command (including Chrome's "Copy as cURL" output) and the raw HTTP response.
2. **Check.** Static analyzers produce findings without calling any AI (see [What it checks](#what-it-checks)).
3. **Redact.** Secrets are replaced with `<REDACTED>` before anything leaves your machine.
4. **Diagnose.** Grok receives the redacted request, response and findings, and returns structured JSON: summary, root cause with a confidence level, fix steps, a corrected request and 3 to 6 test cases. The server checks this JSON against a schema.
5. **Render.** The server builds the corrected cURL and the test-case cURLs itself, with safe shell quoting. It never runs shell text written by Grok.

If Grok is not configured, times out or returns bad output, you still get the static findings and a notice explaining why the AI diagnosis is missing.

## Project layout

| Path | What it is |
| --- | --- |
| `apps/web` | Next.js app: the UI plus the `POST /api/analyze` and `GET /api/health` route handlers. This is what you run and deploy. |
| `apps/api` | The analysis engine (parsing, analyzers, redaction, Grok client, `analyze()` service), used by the Next.js routes. Also contains an optional standalone Fastify server. |
| `packages/shared` | zod schemas and types used by both |
| `docs/superpowers` | The original brief and the implementation plan |

## Run it

Needs Node 22 or newer.

```bash
npm install
cp .env.example .env   # then set XAI_API_KEY
npm run dev            # http://localhost:3000
```

Open http://localhost:3000 and pick one of the built-in examples to try it. Without `XAI_API_KEY` the app still runs and shows the static findings only.

If port 3000 is already taken, start on another port:

```bash
WEB_PORT=3100 npm run dev
```

The standalone Fastify server (`npm run dev:api`, port 4000) serves the same `POST /api/analyze` without the UI, if you want the API alone.

## Settings

Put these in `.env` in the repo root. The Next.js app loads that file through `next.config.ts`, and so does the Fastify server. Real environment variables take precedence.

| Variable | Default | Meaning |
| --- | --- | --- |
| `XAI_API_KEY` | none | Your xAI API key. Used only on the server, never sent to the browser. |
| `GROK_MODEL` | `grok-4.7` | Model id. Check docs.x.ai for current ids. |
| `GROK_BASE_URL` | `https://api.x.ai/v1` | Grok API base URL. |
| `PORT` / `HOST` | `4000` / `127.0.0.1` | Standalone Fastify server only. |
| `WEB_PORT` | `3000` | Port for `npm run dev`. Set it in your shell, not in `.env`. |

## Deploy to Vercel

1. Push `main` to GitHub.
2. In Vercel: **Add New → Project**, import the repository.
3. Set **Root Directory** to `apps/web`. Vercel detects Next.js and installs the npm workspaces from the repo root.
4. Under **Environment Variables**, add `XAI_API_KEY` (and `GROK_MODEL` if you want a different model).
5. Deploy, then run one of the built-in examples on the live site and check that the AI diagnosis appears.

**Before sharing the URL, add a rate limit.** Every analysis on the public site uses your xAI key. The Fastify server's in-memory limit does not exist on Vercel, so add a rate-limit rule for `/api/analyze` in **Firewall** in the Vercel dashboard, for example 30 requests per minute per IP.

The analyze route runs on the Node.js runtime with `maxDuration = 60`, which leaves room for a slow Grok answer plus one retry.

## What to paste

- A cURL command on its own, a response on its own, or both. Either order works: command then response, or response then command.
- Responses can include the status line and headers (`HTTP/1.1 401 Unauthorized`, headers, blank line, body), or just a bare status line like `404 Not Found`, or only the body.
- Supported cURL flags: `-X`, `-H`, `-d`/`--data*`, `--json`, `-u`, `-b`, `-A`, `-e`, `-I`, `--url`, plus common flags that don't affect the request (`-s`, `-L`, `-k`, `--compressed`, ...). Flags it can't represent, such as `-F`, are listed in the result as unsupported.

## What it checks

| Area | Findings |
| --- | --- |
| Status | 3xx redirects, 4xx (with what 400/401/403/404/405/409/415/422/429 usually mean), 5xx |
| Response | Empty error body, invalid JSON, HTML error page where JSON was expected, `Content-Type` that doesn't match the body |
| Payload | Invalid JSON (single quotes, trailing commas, ...), JSON sent with no `Content-Type` (curl `-d` sends it as a form), JSON with a form or text `Content-Type`, a body on GET/HEAD |
| Headers and URL | Duplicate headers, invalid header names, missing URL scheme, unparseable URL, credentials over plain `http://` |
| Auth | No credentials on a 401/403, empty or doubled `Bearer`, invalid Basic encoding, malformed or expired JWT, API key in the query string, the server's `WWW-Authenticate` challenge |

## What leaves your machine

What you paste goes to the app's own server: your machine when you run it locally, or Vercel's servers (over HTTPS) when deployed. Request bodies are never logged. Before anything is sent to Grok, these are replaced with `<REDACTED>`:

- Authorization, Cookie, Set-Cookie and API-key/token/session headers (the scheme is kept, e.g. `Bearer <REDACTED>`)
- `-u user:pass` and `user:pass@` in URLs
- secret-looking query parameters (`api_key`, `token`, `signature`, ...)
- secret-looking fields in JSON and form bodies (`password`, `access_token`, `client_secret`, ...)
- bearer tokens, JWTs and common key formats (`sk-`, `xai-`, `ghp_`, `AKIA`...) found anywhere

Request bodies are cut to 4,000 characters and response bodies to 8,000. The request asks xAI not to store the data (`store: false`). The page shows how many secrets were hidden, and the parsed request it shows back to you is the redacted version.

Redaction works by matching patterns. Secrets in URL paths or under unusual field names (a `pin`, a card number) are not caught, so check what you paste.

## Test

```bash
npm test            # all workspaces (vitest)
npm run typecheck
```

Both the Next.js route tests and the Fastify tests run the full flow against a fake xAI endpoint. They check that no secret from the test input reaches it or comes back in the response.

## Limits

- No accounts or history.
- Windows `cmd` cURL syntax (`^`) and multipart `-F` forms are not parsed.
- Test cases are generated as cURL commands; the tool does not run them.
- Input is limited to about 200 KB. The Next.js app has no built-in rate limit; on Vercel use a Firewall rule (see [Deploy to Vercel](#deploy-to-vercel)). The standalone Fastify server limits each IP to 30 requests per minute.
- The standalone Fastify server runs TypeScript directly with `tsx`; there is no compile step.
- The Grok integration has been tested against a fake server only. Do one real run with your key before relying on it. If the model id is rejected, set `GROK_MODEL`.
