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
| `apps/api` | Fastify server: parsing, analyzers, redaction, Grok client, `POST /api/analyze`, `GET /health` |
| `apps/web` | Next.js UI; forwards `/api/*` to the API server |
| `packages/shared` | zod schemas and types used by both |
| `docs/superpowers` | The original brief and the implementation plan |

## Run it

Needs Node 22 or newer.

```bash
npm install
cp .env.example .env   # then set XAI_API_KEY
npm run dev            # API on 127.0.0.1:4000, web on 127.0.0.1:3000
```

Open http://localhost:3000 and pick one of the built-in examples to try it. Without `XAI_API_KEY` the app still runs and shows the static findings only.

If port 3000 is already taken, start the web app on another port:

```bash
WEB_PORT=3100 npm run dev
```

## Settings

The API server reads these from `.env` in the repo root. Real environment variables take precedence.

| Variable | Default | Meaning |
| --- | --- | --- |
| `XAI_API_KEY` | none | Your xAI API key. Used only by the API server, never sent to the browser. |
| `GROK_MODEL` | `grok-4.7` | Model id. Check docs.x.ai for current ids. |
| `GROK_BASE_URL` | `https://api.x.ai/v1` | Grok API base URL. |
| `PORT` / `HOST` | `4000` / `127.0.0.1` | API listen address. |

The web app reads these from the shell environment, not from `.env`:

| Variable | Default | Meaning |
| --- | --- | --- |
| `WEB_PORT` | `3000` | Port for `next dev` / `next start`. |
| `API_URL` | `http://127.0.0.1:4000` | Where the web app forwards `/api/*`. Set it if you change the API's port. |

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

What you paste goes only to your local API server. Before anything is sent to Grok, these are replaced with `<REDACTED>`:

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

The API tests include an end-to-end run against a fake xAI server. They check that no secret from the test input reaches it.

## Limits

- No accounts or history.
- Windows `cmd` cURL syntax (`^`) and multipart `-F` forms are not parsed.
- Test cases are generated as cURL commands; the tool does not run them.
- Input is limited to about 200 KB and 30 requests per minute per IP. The limit is per connecting IP, so behind the web proxy all users share it. That's fine for local use but needs Fastify's `trustProxy` before serving several users.
- The API server runs TypeScript directly with `tsx`; there is no compile step.
- The Grok integration has been tested against a fake server only. Do one real run with your key before relying on it. If the model id is rejected, set `GROK_MODEL`.
