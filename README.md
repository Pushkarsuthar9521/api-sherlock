# API Sherlock

Paste a failed cURL command and/or the API response. API Sherlock finds what is wrong (HTTP errors, malformed JSON, header, auth and payload problems), asks Grok for the probable root cause, and gives you a corrected cURL plus test cases.

- `apps/api`: Fastify server. Parses the paste, runs static analyzers, redacts secrets, calls Grok, validates its structured answer.
- `apps/web`: Next.js UI. Proxies `/api/*` to the Fastify server.
- `packages/shared`: zod schemas shared by both.

## Run it

Needs Node 22 or newer.

```bash
npm install
cp .env.example .env   # then set XAI_API_KEY
npm run dev            # API on :4000, web on :3000
```

Open http://localhost:3000. Without `XAI_API_KEY` the app still works and shows the static findings, with a notice that AI diagnosis is off.

Settings (`.env` in the repo root):

| Variable | Default | Meaning |
| --- | --- | --- |
| `XAI_API_KEY` | none | Your xAI API key. Server side only. |
| `GROK_MODEL` | `grok-4.7` | Model id. Check docs.x.ai for current ids. |
| `GROK_BASE_URL` | `https://api.x.ai/v1` | Grok API base URL. |
| `PORT` / `HOST` | `4000` / `127.0.0.1` | API listen address. |
| `API_URL` | `http://127.0.0.1:4000` | Where the Next.js app forwards `/api/*`. |

## Test

```bash
npm test
npm run typecheck
```

## What leaves your machine

The pasted text goes to your local API server. Before anything is sent to Grok, these are replaced with `<REDACTED>`: Authorization, Cookie and API-key headers, `-u user:pass`, `user:pass@` in URLs, secret-looking query parameters, secret-looking fields in JSON and form bodies, bearer tokens, JWTs and common API key formats. Bodies are truncated (request 4,000 characters, response 8,000). The request asks xAI not to store it (`store: false`).

Redaction is pattern based. Read what you paste, and do not paste secrets that have unusual shapes.

## Limits

No accounts or history. Windows `cmd` cURL syntax (`^`) and multipart `-F` forms are not parsed. The generated test cases are cURL commands; the tool does not run them. Input is limited to about 200 KB and 30 requests per minute per IP.
