import { describe, expect, it, vi } from "vitest";
import { allFilterTags, normalCatalogIds, version, type AppConfig } from "../src/config/appConfig.js";
import type { MediaEntry } from "../src/types/domain.js";

let entries: MediaEntry[] = [];
let currentConfig: AppConfig;

vi.mock("../src/db/cache.js", () => ({ getEntries: () => entries }));
vi.mock("../src/config/appConfig.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/config/appConfig.js")>();
  return { ...actual, getEffectiveConfig: () => currentConfig };
});

const { handleCatalog } = await import("../src/addon/catalogHandler.js");

const baseConfig = (): AppConfig => ({
  configVersion: version,
  sources: { torrents: true, usenet: true },
  mode: "fixture",
  metadata: { cinemetaFirst: true, tmdbHelper: false, tmdbAuthMode: "auto", boxshelfMetaForUnmatchedOnly: true },
  enabledCatalogs: [...normalCatalogIds],
  enabledFilters: [...allFilterTags],
  matching: { minimumConfidence: 0.58, resolverStrictness: "balanced", showLowConfidenceInNormalCatalogs: false, unmatchedOnlyInNeedsFixing: true },
  indexing: { minimumVideoFileSizeMb: 150, ignoreSamplesExtras: true, showIgnoredInDebug: true },
  streamDisplay: {
    compact: true, showIcons: true, showRawReleaseName: false, showFileSize: true, showAudio: true, showCodec: true,
    showSource: true, showCachedStatus: true, showReleaseGroup: false, showLanguageTags: true, deduplicateIdenticalStreams: true, sortMode: "best"
  },
  streamProxyMode: "auto",
  catalogGrouping: "grouped",
  cacheTtlMinutes: 60
});

const entry = (over: Partial<MediaEntry>): MediaEntry => ({
  id: over.id ?? "tt0000001",
  customId: "boxshelf:x",
  imdbId: over.id ?? "tt0000001",
  type: over.type ?? "movie",
  title: over.title ?? "Title",
  rawName: "raw",
  genres: [],
  tags: over.tags ?? [],
  size: 1,
  source: "torrent",
  torboxItemId: "t1",
  qualityTags: [],
  confidence: 0.95,
  needsFixing: false,
  metadataSource: "cinemeta",
  streamMappings: [],
  ...over
});

describe("AirLock catalogs", () => {
  it("AirLock Movies shows only AirLock movie entries with scoped IDs", () => {
    currentConfig = baseConfig();
    entries = [
      entry({ id: "tt1", type: "movie", title: "Locked Movie", airlock: true }),
      entry({ id: "tt2", type: "movie", title: "Normal Movie", airlock: false }),
      entry({ id: "tt3", type: "series", title: "Locked Series", airlock: true })
    ];
    const result = handleCatalog({ type: "BoxShelf", id: "airlock-movies" });
    expect(result.metas.map((m) => m.id)).toEqual(["boxshelf-airlock-movie-tt1"]);
  });

  it("AirLock Series shows only AirLock series entries with scoped IDs", () => {
    currentConfig = baseConfig();
    entries = [
      entry({ id: "tt3", type: "series", title: "Locked Series", airlock: true }),
      entry({ id: "tt4", type: "series", title: "Normal Series", airlock: false })
    ];
    const result = handleCatalog({ type: "BoxShelf", id: "airlock-series" });
    expect(result.metas.map((m) => m.id)).toEqual(["boxshelf-airlock-series-tt3"]);
  });

  it("normal Movies/Series catalogs are unaffected by AirLock", () => {
    currentConfig = baseConfig();
    entries = [
      entry({ id: "tt1", type: "movie", title: "Locked Movie", airlock: true }),
      entry({ id: "tt2", type: "movie", title: "Normal Movie", airlock: false }),
      entry({ id: "tt3", type: "series", title: "A Series", airlock: false })
    ];
    expect(handleCatalog({ type: "BoxShelf", id: "movies" }).metas.map((m) => m.id).sort()).toEqual(["tt1", "tt2"]);
    expect(handleCatalog({ type: "BoxShelf", id: "series" }).metas.map((m) => m.id)).toEqual(["tt3"]);
  });

  it("returns empty metas cleanly when no AirLock entries exist", () => {
    currentConfig = baseConfig();
    entries = [entry({ id: "tt2", type: "movie", airlock: false })];
    expect(handleCatalog({ type: "BoxShelf", id: "airlock-movies" }).metas).toEqual([]);
  });
});
