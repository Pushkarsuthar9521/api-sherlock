import type { Header, ParsedRequest, ParsedResponse } from "@api-sherlock/shared";
import { parseCurl } from "./curl";
import { ParseError, readCommand } from "./tokenize";

export type ParsedInput = { request: ParsedRequest | null; response: ParsedResponse | null };

const CURL_LINE = /^[ \t]*(?:\$[ \t]+)?curl\b/m;
const STATUS_LINE = /^(?:HTTP\/[\d.]+\s+)?([1-5]\d\d)(?:[ \t]+(.*))?$/;
const HEADER_LINE = /^([!#$%&'*+.^_`|~0-9A-Za-z-]+):[ \t]?(.*)$/;

function parseResponse(text: string): ParsedResponse {
  const normalized = text.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  let first = 0;
  while (first < lines.length && lines[first]!.trim() === "") first++;
  const m = STATUS_LINE.exec((lines[first] ?? "").trim());
  if (!m) return { status: null, statusText: null, headers: [], body: text };

  const headers: Header[] = [];
  let i = first + 1;
  for (; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.trim() === "") { i++; break; }
    const h = HEADER_LINE.exec(line);
    if (!h) break;
    headers.push({ name: h[1]!, value: h[2]!.trim() });
  }
  return {
    status: Number(m[1]),
    statusText: m[2]?.trim() || null,
    headers,
    body: lines.slice(i).join("\n"),
  };
}

export function parseInput(raw: string): ParsedInput {
  if (raw.trim() === "") return { request: null, response: null };

  const found = CURL_LINE.exec(raw);
  if (!found) return { request: null, response: parseResponse(raw) };

  const start = found.index + found[0].search(/curl\b/);
  try {
    const { tokens, rest } = readCommand(raw.slice(start));
    const request = parseCurl(tokens);
    if (rest.trim() !== "") return { request, response: parseResponse(rest) };
    // Nothing after the command: text pasted before it (response first, then the command) is the response.
    const before = raw.slice(0, start).trimEnd();
    const earlier = before === "" ? null : parseResponse(before);
    const looksLikeResponse = earlier !== null && (earlier.status !== null || /^\s*[{[<]/.test(earlier.body));
    return { request, response: looksLikeResponse ? earlier : null };
  } catch (e) {
    if (e instanceof ParseError) return { request: null, response: parseResponse(raw) };
    throw e;
  }
}
