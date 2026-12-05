import { describe, expect, it } from "vitest";
import { ParseError, readCommand } from "../src/parse/tokenize";
import { parseCurl } from "../src/parse/curl";

const parse = (s: string) => parseCurl(readCommand(s).tokens);

describe("parseCurl", () => {
  it("parses method, url, header and JSON body", () => {
    const r = parse(`curl -X POST https://api.example.com/v1/users -H 'Content-Type: application/json' -d '{"name":"Ada"}'`);
    expect(r.method).toBe("POST");
    expect(r.url).toBe("https://api.example.com/v1/users");
    expect(r.headers).toEqual([{ name: "Content-Type", value: "application/json" }]);
    expect(r.body).toBe('{"name":"Ada"}');
  });

  it("joins repeated -d with & and defaults method to POST", () => {
    const r = parse("curl https://x.test/a -d 'a=1' -d 'b=2'");
    expect(r.body).toBe("a=1&b=2");
    expect(r.method).toBe("POST");
  });

  it("handles Chrome copy-as-cURL: continuations and $'...' quoting", () => {
    const r = parse(String.raw`curl 'https://x.test/a' \
  -H 'accept: */*' \
  --data-raw $'{"msg":"it\'s"}'`);
    expect(r.body).toBe(`{"msg":"it's"}`);
    expect(r.headers).toEqual([{ name: "accept", value: "*/*" }]);
    expect(r.url).toBe("https://x.test/a");
  });

  it("turns -u into a Basic Authorization header", () => {
    const r = parse("curl -u ada:secret https://x.test");
    expect(r.headers).toContainEqual({ name: "Authorization", value: "Basic YWRhOnNlY3JldA==" });
  });

  it("expands --json", () => {
    const r = parse(`curl --json '{"a":1}' https://x.test`);
    expect(r.method).toBe("POST");
    expect(r.headers).toContainEqual({ name: "Content-Type", value: "application/json" });
    expect(r.headers).toContainEqual({ name: "Accept", value: "application/json" });
  });

  it("maps -I to HEAD and records unsupported flags", () => {
    expect(parse("curl -I https://x.test").method).toBe("HEAD");
    expect(parse("curl -F a=b https://x.test").unsupportedFlags).toEqual(["-F"]);
  });

  it("ignores transport flags", () => {
    const r = parse("curl -sSL --compressed -k -o /dev/null https://x.test");
    expect(r.url).toBe("https://x.test");
    expect(r.unsupportedFlags).toEqual([]);
  });

  it("rejects non-curl input", () => {
    expect(() => parseCurl(["wget", "x"])).toThrow(ParseError);
  });
});

describe("readCommand", () => {
  it("returns the text after the command as rest", () => {
    expect(readCommand("curl https://x.test\nHTTP/1.1 401 Unauthorized").rest).toBe("HTTP/1.1 401 Unauthorized");
  });
  it("throws on an unterminated quote", () => {
    expect(() => readCommand("curl 'abc")).toThrowError(expect.objectContaining({ code: "unterminated_quote" }));
  });
});
