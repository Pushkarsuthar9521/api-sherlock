import { z } from "zod";

export const Header = z.object({ name: z.string(), value: z.string() });
export type Header = z.infer<typeof Header>;

export const RequestSpec = z.object({
  method: z.string(),
  url: z.string(),
  headers: z.array(Header),
  body: z.string().nullable(),
});
export type RequestSpec = z.infer<typeof RequestSpec>;

export const ParsedRequest = RequestSpec.extend({ unsupportedFlags: z.array(z.string()) });
export type ParsedRequest = z.infer<typeof ParsedRequest>;

export const ParsedResponse = z.object({
  status: z.number().int().nullable(),
  statusText: z.string().nullable(),
  headers: z.array(Header),
  body: z.string(),
});
export type ParsedResponse = z.infer<typeof ParsedResponse>;

export const Finding = z.object({
  id: z.string(),
  severity: z.enum(["error", "warning", "info"]),
  area: z.enum(["status", "payload", "headers", "auth", "url"]),
  title: z.string(),
  detail: z.string(),
  evidence: z.string().nullable(),
});
export type Finding = z.infer<typeof Finding>;

export const TestCase = z.object({
  name: z.string(),
  description: z.string(),
  request: RequestSpec,
  expectedStatus: z.number().int().min(100).max(599),
});
export type TestCase = z.infer<typeof TestCase>;

export const Diagnosis = z.object({
  summary: z.string(),
  rootCause: z.object({
    title: z.string(),
    explanation: z.string(),
    confidence: z.enum(["high", "medium", "low"]),
  }),
  fixSteps: z.array(z.string()),
  correctedRequest: RequestSpec.nullable(),
  testCases: z.array(TestCase),
});
export type Diagnosis = z.infer<typeof Diagnosis>;

export const AnalyzeRequest = z.object({ input: z.string().min(1).max(100_000) });
export type AnalyzeRequest = z.infer<typeof AnalyzeRequest>;

export const AnalyzeResponse = z.object({
  parsed: z.object({
    request: ParsedRequest.nullable(),
    response: ParsedResponse.nullable(),
  }),
  findings: z.array(Finding),
  diagnosis: Diagnosis.nullable(),
  diagnosisError: z.object({ code: z.string(), message: z.string() }).nullable(),
  correctedCurl: z.string().nullable(),
  testCases: z.array(TestCase.extend({ curl: z.string() })),
  redactions: z.number().int().min(0),
});
export type AnalyzeResponse = z.infer<typeof AnalyzeResponse>;

export const diagnosisJsonSchema: object = z.toJSONSchema(Diagnosis);
