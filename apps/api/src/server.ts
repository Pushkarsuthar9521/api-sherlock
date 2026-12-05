import Fastify, { type FastifyInstance } from "fastify";
import rateLimit from "@fastify/rate-limit";
import { AnalyzeRequest } from "@api-sherlock/shared";
import type { GrokClient } from "./grok/client";
import { UnparseableInputError, analyze } from "./service";

export type ServerDeps = { grok: GrokClient | null; now?: () => Date; logger?: boolean };

const errorBody = (code: string, message: string) => ({ error: { code, message } });

export function buildServer(deps: ServerDeps): FastifyInstance {
  // Fastify's default request logging omits bodies; never add a serializer that logs them.
  const app = Fastify({ bodyLimit: 200_000, logger: deps.logger ?? false });

  app.register(rateLimit, { max: 30, timeWindow: "1 minute" });

  app.setErrorHandler((err, req, reply) => {
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status === 429) return reply.status(429).send(errorBody("rate_limited", "Too many requests. Try again in a minute."));
    if (status === 413) return reply.status(413).send(errorBody("payload_too_large", "The pasted text is too large (limit about 200 KB)."));
    if (status >= 400 && status < 500) return reply.status(status).send(errorBody("invalid_request", "The request could not be read. Send JSON: {\"input\": \"...\"}."));
    req.log.error({ err }, "unhandled error");
    return reply.status(500).send(errorBody("internal", "Internal error"));
  });

  // Routes live in a plugin registered after rate-limit so the limiter's onRoute hook covers them.
  app.register(async (routes) => {
    routes.get("/health", async () => ({ ok: true, grokConfigured: deps.grok !== null }));

    routes.post("/api/analyze", async (req, reply) => {
      const body = AnalyzeRequest.safeParse(req.body);
      if (!body.success) {
        return reply.status(400).send(errorBody("invalid_request", "Body must be {\"input\": string} with 1 to 100000 characters."));
      }
      try {
        return await analyze(body.data.input, { grok: deps.grok, now: deps.now });
      } catch (e) {
        if (e instanceof UnparseableInputError) return reply.status(422).send(errorBody("unparseable_input", e.message));
        throw e;
      }
    });
  });

  return app;
}
