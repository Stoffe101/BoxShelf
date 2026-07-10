import { describe, expect, it, vi } from "vitest";
import { allFilterTags, normalCatalogIds, version, type AppConfig } from "../src/config/appConfig.js";
import { baseUrl } from "../src/config/env.js";
import type { MediaEntry, StreamMapping } from "../src/types/domain.js";

let entries: MediaEntry[] = [];
let currentConfig: AppConfig;

vi.mock("../src/db/cache.js", () => ({ getEntries: () => entries }));
vi.mock("../src/config/appConfig.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/config/appConfig.js")>();
  return { ...actual, getEffectiveConfig: () => currentConfig };
});

const { resolveStream } = await import("../src/services/streamResolver.js");

// Proxy mode keeps streams local and avoids any upstream fetch during the test.
const config = (): AppConfig => ({
  configVersion: version,
  torboxApiKey: "abcd1234efgh5678ijkl9012mnop3456",
  sources: { torrents: true, usenet: true },
  mode: "real",
  metadata: { cinemetaFirst: true, tmdbHelper: false, tmdbAuthMode: "auto", boxshelfMetaForUnmatchedOnly: true },
  enabledCatalogs: [...normalCatalogIds],
  enabledFilters: [...allFilterTags],
  matching: { minimumConfidence: 0.58, resolverStrictness: "balanced", showLowConfidenceInNormalCatalogs: false, unmatchedOnlyInNeedsFixing: true },
  indexing: { minimumVideoFileSizeMb: 150, ignoreSamplesExtras: true, showIgnoredInDebug: true },
  streamDisplay: {
    compact: true, showIcons: true, showRawReleaseName: false, showFileSize: true, showAudio: true, showCodec: true,
    showSource: true, showCachedStatus: true, showReleaseGroup: false, showLanguageTags: true, deduplicateIdenticalStreams: true, sortMode: "best"
  },
  streamProxyMode: "proxy",
  catalogGrouping: "grouped",
  cacheTtlMinutes: 60
});

const mapping = (over: Partial<StreamMapping>): StreamMapping => ({
  entryId: "tt0241527",
  torboxItemId: "torrent-a",
  source: "torrent",
  fileId: "f",
  fileName: "file.mkv",
  size: 1,
  ...over
});

const movieEntry = (): MediaEntry => ({
  id: "tt0241527",
  customId: "boxshelf:movie:x",
  imdbId: "tt0241527",
  type: "movie",
  title: "Harry Potter",
  rawName: "raw",
  genres: [],
  tags: ["1080p"],
  size: 1,
  source: "torrent",
  torboxItemId: "torrent-a",
  qualityTags: [],
  confidence: 0.98,
  needsFixing: false,
  metadataSource: "cinemeta",
  airlock: true,
  streamMappings: [
    mapping({ torboxItemId: "torrent-a", fileId: "locked", fileName: "locked.mkv", airlock: true }),
    mapping({ torboxItemId: "torrent-b", fileId: "normal", fileName: "normal.mkv", airlock: false })
  ]
});

const seriesEntry = (): MediaEntry => ({
  ...movieEntry(),
  id: "tt0238784",
  type: "series",
  title: "Gilmore Girls",
  streamMappings: [
    mapping({ entryId: "tt0238784:5:8", torboxItemId: "torrent-a", fileId: "locked", fileName: "s05e08.locked.mkv", season: 5, episode: 8, airlock: true }),
    mapping({ entryId: "tt0238784:5:8", torboxItemId: "torrent-b", fileId: "normal", fileName: "s05e08.normal.mkv", season: 5, episode: 8, airlock: false })
  ]
});

describe("AirLock-scoped stream filtering", () => {
  it("plain tt movie ID returns ALL mappings", async () => {
    currentConfig = config();
    entries = [movieEntry()];
    const streams = await resolveStream("tt0241527");
    expect(streams).toHaveLength(2);
  });

  it("scoped AirLock movie ID returns ONLY AirLock mappings", async () => {
    currentConfig = config();
    entries = [movieEntry()];
    const streams = await resolveStream("boxshelf-airlock-movie-tt0241527");
    expect(streams).toHaveLength(1);
    expect(streams[0]?.url.startsWith(`${baseUrl}/proxy/stream/`)).toBe(true);
    expect(streams[0]?.behaviorHints?.filename).toBe("locked.mkv");
  });

  it("still filters correctly for the legacy colon-format scoped movie ID", async () => {
    currentConfig = config();
    entries = [movieEntry()];
    const streams = await resolveStream("boxshelf-airlock:movie:tt0241527");
    expect(streams).toHaveLength(1);
    expect(streams[0]?.behaviorHints?.filename).toBe("locked.mkv");
  });

  it("plain tt series episode ID returns ALL mappings", async () => {
    currentConfig = config();
    entries = [seriesEntry()];
    const streams = await resolveStream("tt0238784:5:8");
    expect(streams).toHaveLength(2);
  });

  it("scoped AirLock series episode ID returns ONLY AirLock mappings", async () => {
    currentConfig = config();
    entries = [seriesEntry()];
    const streams = await resolveStream("boxshelf-airlock-series-tt0238784-s5-e8");
    expect(streams).toHaveLength(1);
    expect(streams[0]?.behaviorHints?.filename).toBe("s05e08.locked.mkv");
  });
});
