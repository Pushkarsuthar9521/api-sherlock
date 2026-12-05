import type { RequestSpec } from "@api-sherlock/shared";

/** POSIX single-quote a string: wrap in '...' and turn each ' into '\'' . */
const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/** Render a request as a multi-line cURL command. Every untrusted value is quoted. */
export function buildCurl(spec: RequestSpec): string {
  const method = spec.method.toUpperCase();
  const parts: string[] = [];
  const head = ["curl"];
  if (!(method === "GET" && spec.body === null)) {
    head.push("-X", /^[A-Z]+$/.test(method) ? method : q(spec.method));
  }
  head.push(q(spec.url));
  parts.push(head.join(" "));
  for (const h of spec.headers) parts.push(`  -H ${q(`${h.name}: ${h.value}`)}`);
  if (spec.body !== null) parts.push(`  --data-raw ${q(spec.body)}`);
  return parts.join(" \\\n");
}
