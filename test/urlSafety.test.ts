import { describe, expect, it } from "vitest";
import { classifyTorBoxToken, safeHost, sanitizeStreamUrl } from "../src/utils/urlSafety.js";

describe("urlSafety", () => {
  it("redacts secret query params from URLs", () => {
    const sanitized = sanitizeStreamUrl("https://store-1.torbox.app/dl/file.mkv?token=SECRETKEY123&append_name=true");
    expect(sanitized).not.toContain("SECRETKEY123");
    expect(sanitized).toContain("[redacted]");
    expect(sanitized).toContain("store-1.torbox.app");
  });

  it("does not throw on malformed URLs", () => {
    expect(() => sanitizeStreamUrl("not a url token=abc")).not.toThrow();
    expect(safeHost("not a url")).toBe("unknown-host");
  });

  it("flags a URL that embeds the raw API key as a leak", () => {
    const apiKey = "abcd-1234-apikey";
    expect(classifyTorBoxToken(`https://cdn.torbox.app/f.mkv?token=${apiKey}`, apiKey)).toBe("raw-api-key");
  });

  it("treats a distinct per-link token as a CDN signature (direct mode acceptable)", () => {
    expect(classifyTorBoxToken("https://cdn.torbox.app/f.mkv?token=ephemeral-signature-xyz", "abcd-1234-apikey")).toBe("cdn-signature");
  });

  it("returns none when there is no token param", () => {
    expect(classifyTorBoxToken("https://cdn.torbox.app/f.mkv", "abcd-1234-apikey")).toBe("none");
  });
});
