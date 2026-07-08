import { afterEach, describe, expect, it, vi } from "vitest";
import { allFilterTags, normalCatalogIds, version, type AppConfig } from "../src/config/appConfig.js";
import type { MediaEntry, StreamMapping } from "../src/types/domain.js";

const gb = (value: number) => Math.round(value * 1024 * 1024 * 1024);

const testConfig = (overrides: Partial<AppConfig["streamDisplay"]> = {}): AppConfig => ({
  configVersion: version,
  sources: { torrents: true, usenet: true },
  mode: "fixture",
  metadata: { cinemetaFirst: true, tmdbHelper: false, tmdbAuthMode: "auto", boxshelfMetaForUnmatchedOnly: true },
  enabledCatalogs: [...normalCatalogIds],
  enabledFilters: [...allFilterTags],
  matching: { minimumConfidence: 0.58, resolverStrictness: "balanced", showLowConfidenceInNormalCatalogs: false, unmatchedOnlyInNeedsFixing: true },
  indexing: { minimumVideoFileSizeMb: 150, ignoreSamplesExtras: true, showIgnoredInDebug: true },
  streamDisplay: {
    compact: true,
    showIcons: true,
    showRawReleaseName: false,
    showFileSize: true,
    showAudio: true,
    showCodec: true,
    showSource: true,
    showCachedStatus: true,
    showReleaseGroup: false,
    showLanguageTags: true,
    deduplicateIdenticalStreams: true,
    sortMode: "best",
    ...overrides
  },
  catalogGrouping: "grouped",
  cacheTtlMinutes: 60
});

let entries: MediaEntry[] = [];
let currentConfig: AppConfig = testConfig();

vi.mock("../src/db/cache.js", () => ({ getEntries: () => entries }));
vi.mock("../src/config/appConfig.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/config/appConfig.js")>();
  return { ...actual, getEffectiveConfig: () => currentConfig };
});

const { resolveStream } = await import("../src/services/streamResolver.js");

const seriesEntry = (mappings: StreamMapping[]): MediaEntry => ({
  id: "tt0944947",
  customId: "boxshelf:series:got",
  imdbId: "tt0944947",
  type: "series",
  title: "Game of Thrones",
  rawName: "Game of Thrones S05 2160p BluRay REMUX",
  genres: [],
  tags: ["4K", "REMUX", "BluRay"],
  size: gb(2000), // whole-pack size
  source: "torrent",
  torboxItemId: "fixture-got",
  qualityTags: ["4K", "REMUX"],
  confidence: 0.95,
  needsFixing: false,
  metadataSource: "cinemeta",
  streamMappings: mappings
});

const mapping = (fileId: string, size: number): StreamMapping => ({
  entryId: "tt0944947:5:8",
  torboxItemId: "fixture-got",
  source: "torrent",
  fileId,
  fileName: `got.s05e08.${fileId}.mkv`,
  size,
  season: 5,
  episode: 8
});

describe("resolveStream size handling", () => {
  afterEach(() => {
    currentConfig = testConfig();
    entries = [];
  });

  it("uses per-file mapping.size for behaviorHints.videoSize, not the whole-pack size", async () => {
    entries = [seriesEntry([mapping("a", gb(30))])];
    const streams = await resolveStream("tt0944947:5:8");
    expect(streams).toHaveLength(1);
    expect(streams[0]?.behaviorHints?.videoSize).toBe(gb(30));
  });

  it("ranks by per-file size when quality tags are equal (best first)", async () => {
    currentConfig = testConfig({ sortMode: "smallest" });
    entries = [seriesEntry([mapping("big", gb(40)), mapping("small", gb(10))])];
    const streams = await resolveStream("tt0944947:5:8");
    expect(streams.map((stream) => stream.behaviorHints?.videoSize)).toEqual([gb(10), gb(40)]);
  });

  it("deduplicates by per-file identity/size, keeping distinct sizes", async () => {
    entries = [seriesEntry([mapping("a", gb(30)), mapping("a", gb(30)), mapping("b", gb(15))])];
    const streams = await resolveStream("tt0944947:5:8");
    expect(streams).toHaveLength(2);
  });
});
