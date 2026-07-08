import { describe, expect, it } from "vitest";
import { classifyTorBoxToken, requiresProxy, safeHost, sanitizeStreamUrl } from "../src/utils/urlSafety.js";

// A realistic-length TorBox-style key (plain alphanumeric).
const API_KEY = "abcd1234efgh5678ijkl9012mnop3456";

describe("sanitizeStreamUrl", () => {
  it("redacts secret query params from URLs", () => {
    const sanitized = sanitizeStreamUrl(`https://store-1.torbox.app/dl/file.mkv?token=${API_KEY}&append_name=true`);
    expect(sanitized).not.toContain(API_KEY);
    expect(sanitized).toContain("[redacted]");
    expect(sanitized).toContain("store-1.torbox.app");
  });

  it("does not throw on malformed URLs", () => {
    expect(() => sanitizeStreamUrl("not a url token=abc")).not.toThrow();
    expect(safeHost("not a url")).toBe("unknown-host");
  });
});

describe("classifyTorBoxToken", () => {
  it("flags token=<rawApiKey> as raw-api-key", () => {
    expect(classifyTorBoxToken(`https://cdn.torbox.app/f.mkv?token=${API_KEY}`, API_KEY)).toBe("raw-api-key");
  });

  it("flags api_key=<rawApiKey> as raw-api-key", () => {
    expect(classifyTorBoxToken(`https://cdn.torbox.app/f.mkv?api_key=${API_KEY}&x=1`, API_KEY)).toBe("raw-api-key");
  });

  it("flags the API key embedded in the path as raw-api-key", () => {
    expect(classifyTorBoxToken(`https://cdn.torbox.app/${API_KEY}/f.mkv?sig=abc`, API_KEY)).toBe("raw-api-key");
  });

  it("flags an api-key-shaped credential (same shape, different value) as api-key-like", () => {
    const lookalike = "zzzz9999yyyy8888xxxx7777wwww6666"; // same length + charset, not equal
    expect(classifyTorBoxToken(`https://cdn.torbox.app/f.mkv?token=${lookalike}`, API_KEY)).toBe("api-key-like");
  });

  it("does NOT flag a distinct CDN signature as raw or api-key-like", () => {
    expect(classifyTorBoxToken("https://cdn.torbox.app/f.mkv?token=exp=1712-hmac-9f8e7d.sig_abc", API_KEY)).toBe("cdn-signature-like");
  });

  it("does NOT flag a JWT-looking CDN token as raw", () => {
    const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.aGVsbG8td29ybGQtc2ln";
    expect(classifyTorBoxToken(`https://cdn.torbox.app/f.mkv?token=${jwt}`, API_KEY)).toBe("cdn-signature-like");
  });

  it("returns no-token when there is no credential param", () => {
    expect(classifyTorBoxToken("https://cdn.torbox.app/f.mkv", API_KEY)).toBe("no-token");
  });

  it("requiresProxy only for raw-api-key and api-key-like", () => {
    expect(requiresProxy("raw-api-key")).toBe(true);
    expect(requiresProxy("api-key-like")).toBe(true);
    expect(requiresProxy("cdn-signature-like")).toBe(false);
    expect(requiresProxy("no-token")).toBe(false);
    expect(requiresProxy("unknown")).toBe(false);
  });
});
