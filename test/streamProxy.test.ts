import { Writable } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";
import { baseUrl } from "../src/config/env.js";
import { buildProxyUrl, handleProxyStream, signStreamToken, verifyStreamToken } from "../src/services/streamProxy.js";

const TTL = 12 * 60 * 60 * 1000;

// Minimal Express-like req/res doubles.
const makeReq = (token: string, opts: { range?: string; method?: string } = {}) => ({
  params: { token },
  method: opts.method ?? "GET",
  headers: opts.range ? { range: opts.range } : {},
  on: () => {}
});

const makeRes = () => {
  const res = new Writable({
    write(chunk, _enc, cb) {
      (res as any).chunks.push(Buffer.from(chunk));
      cb();
    }
  }) as any;
  res.chunks = [];
  res.headers = {};
  res.statusCode = 200;
  res.headersSent = false;
  res.jsonBody = undefined;
  res.status = (code: number) => {
    res.statusCode = code;
    return res;
  };
  res.setHeader = (key: string, value: string) => {
    res.headers[key.toLowerCase()] = value;
  };
  res.json = (obj: unknown) => {
    res.jsonBody = obj;
    return res;
  };
  const done = new Promise<void>((resolve) => {
    res.on("finish", resolve);
    res.on("close", resolve);
  });
  res.done = done;
  return res;
};

describe("stream proxy tokens", () => {
  it("signs and verifies a token round-trip", () => {
    const token = signStreamToken({ source: "torrent", torboxItemId: "abc", fileId: "f1" });
    const payload = verifyStreamToken(token);
    expect(payload?.i).toBe("abc");
    expect(payload?.s).toBe("torrent");
    expect(payload?.f).toBe("f1");
  });

  it("rejects a tampered signature", () => {
    const token = signStreamToken({ source: "torrent", torboxItemId: "abc", fileId: "f1" });
    const [body] = token.split(".");
    expect(verifyStreamToken(`${body}.deadbeef`)).toBeUndefined();
  });

  it("rejects an expired token", () => {
    const past = Date.now() - TTL - 1000;
    const token = signStreamToken({ source: "torrent", torboxItemId: "abc", fileId: "f1" }, past);
    expect(verifyStreamToken(token)).toBeUndefined();
  });

  it("builds a local proxy URL with no key or upstream URL", () => {
    const url = buildProxyUrl({ source: "torrent", torboxItemId: "abc", fileId: "f1" });
    expect(url.startsWith(`${baseUrl}/proxy/stream/`)).toBe(true);
    expect(url).not.toContain("torbox.app");
    expect(url).not.toContain("api_key");
  });
});

describe("handleProxyStream", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("rejects an invalid token with 403 and does not fetch upstream", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const res = makeRes();
    await handleProxyStream(makeReq("not-a-valid-token") as any, res);
    expect(res.statusCode).toBe(403);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("forwards Range, forwards safe headers, and streams the body (fixture item, no network)", async () => {
    const fetchSpy = vi.fn(async (_url: string, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      // echo the range we received for assertion
      (fetchSpy as any).sentRange = headers.Range;
      return new Response(new Uint8Array([1, 2, 3]), {
        status: 206,
        headers: { "content-type": "video/mp4", "content-range": "bytes 0-2/3", "accept-ranges": "bytes", "content-length": "3" }
      });
    });
    vi.stubGlobal("fetch", fetchSpy);
    const token = signStreamToken({ source: "torrent", torboxItemId: "fixture-x", fileId: "f1" });
    const res = makeRes();
    await handleProxyStream(makeReq(token, { range: "bytes=0-100" }) as any, res);
    await res.done;
    expect((fetchSpy as any).sentRange).toBe("bytes=0-100");
    expect(res.statusCode).toBe(206);
    expect(res.headers["content-range"]).toBe("bytes 0-2/3");
    expect(res.headers["accept-ranges"]).toBe("bytes");
    expect(Buffer.concat(res.chunks).length).toBe(3);
  });

  it("returns a safe 502 without exposing the upstream URL when fetch fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new Error("boom https://secret.upstream/f.mkv?token=SECRET");
    }));
    const token = signStreamToken({ source: "torrent", torboxItemId: "fixture-x", fileId: "f1" });
    const res = makeRes();
    await handleProxyStream(makeReq(token) as any, res);
    expect(res.statusCode).toBe(502);
    expect(JSON.stringify(res.jsonBody)).not.toContain("secret.upstream");
    expect(JSON.stringify(res.jsonBody)).not.toContain("token=");
  });
});
