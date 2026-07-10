import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizeTorBoxItem } from "../src/torbox/normalize.js";
import { sanitizeConfig, version, normalCatalogIds } from "../src/config/appConfig.js";

describe("AirLock detection in the normalizer", () => {
  it("detects the TorBox `airlocked` field", () => {
    const item = normalizeTorBoxItem("torrent", { id: "1", name: "Movie 2020 1080p", airlocked: true, files: [] });
    expect(item.airlock).toBe(true);
    expect(item.airlockSource).toBe("field");
    expect(item.airlockReason).toContain("airlocked");
  });

  it.each([
    ["is_airlock", { is_airlock: true }],
    ["in_airlock", { in_airlock: true }]
  ])("detects the %s variant field", (_label, extra) => {
    const item = normalizeTorBoxItem("torrent", { id: "1", name: "Movie", files: [], ...extra });
    expect(item.airlock).toBe(true);
    expect(item.airlockSource).toBe("field");
  });

  it("detects an 'airlock' tag/label", () => {
    const byTag = normalizeTorBoxItem("torrent", { id: "1", name: "Movie", files: [], tags: ["favourite", "AirLock"] });
    expect(byTag.airlock).toBe(true);
    expect(byTag.airlockSource).toBe("tag");
    const byLabel = normalizeTorBoxItem("usenet", { id: "2", name: "Movie", files: [], labels: [{ name: "airlock" }] });
    expect(byLabel.airlock).toBe(true);
    expect(byLabel.airlockSource).toBe("tag");
  });

  it("marks airlocked:false as not AirLock (field present, value false)", () => {
    const item = normalizeTorBoxItem("torrent", { id: "1", name: "Movie", files: [], airlocked: false });
    expect(item.airlock).toBe(false);
    expect(item.airlockSource).toBe("field");
  });

  it("leaves airlock undefined when the API exposes no AirLock signal", () => {
    const item = normalizeTorBoxItem("torrent", { id: "1", name: "Movie", files: [] });
    expect(item.airlock).toBeUndefined();
    expect(item.airlockSource).toBeUndefined();
  });
});

describe("config migration preserves catalogs and adds AirLock", () => {
  it("preserves a user's existing enabled catalogs on same-version save", () => {
    const result = sanitizeConfig({ configVersion: version, enabledCatalogs: ["movies", "series"] });
    expect(result.enabledCatalogs).toEqual(["movies", "series"]);
    expect(result.enabledCatalogs).not.toContain("airlock-movies");
  });

  it("additively enables AirLock catalogs when upgrading an older config, without removing choices", () => {
    const result = sanitizeConfig({ configVersion: "0.1.2", enabledCatalogs: ["movies", "series", "remux-movies"] });
    expect(result.enabledCatalogs).toContain("movies");
    expect(result.enabledCatalogs).toContain("series");
    expect(result.enabledCatalogs).toContain("remux-movies");
    expect(result.enabledCatalogs).toContain("airlock-movies");
    expect(result.enabledCatalogs).toContain("airlock-series");
  });

  it("includes AirLock catalogs in the fresh default config", () => {
    expect([...normalCatalogIds]).toContain("airlock-movies");
    expect([...normalCatalogIds]).toContain("airlock-series");
    expect(sanitizeConfig({}).enabledCatalogs).toContain("airlock-movies");
  });
});
