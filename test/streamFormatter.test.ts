import { describe, expect, it } from "vitest";
import { allFilterTags, normalCatalogIds, version, type AppConfig } from "../src/config/appConfig.js";
import { formatStreamDisplay } from "../src/services/streamFormatter.js";
import type { MediaEntry, StreamMapping } from "../src/types/domain.js";

const config = (overrides: Partial<AppConfig["streamDisplay"]> = {}): AppConfig => ({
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

const entry: MediaEntry = {
  id: "tt0241527",
  customId: "boxshelf:movie:test",
  imdbId: "tt0241527",
  type: "movie",
  title: "Harry Potter and the Deathly Hallows: Part 1",
  rawName: "Harry.Potter.And.The.Deathly.Hallows.Part.1.2010.2160p.BluRay.REMUX.HEVC.DTS-HD.MA.5.1-GROUP",
  year: 2010,
  genres: [],
  tags: ["4K", "BluRay", "REMUX", "HEVC", "MULTi"],
  addedAt: "2026-07-08T00:00:00Z",
  size: 18.78 * 1024 * 1024 * 1024,
  source: "torrent",
  torboxItemId: "fixture-hp",
  fileId: "hp",
  fileName: "Harry.Potter.And.The.Deathly.Hallows.Part.1.2010.2160p.BluRay.REMUX.HEVC.DTS-HD.MA.5.1-GROUP.mkv",
  qualityTags: ["4K", "REMUX"],
  confidence: 0.98,
  needsFixing: false,
  metadataSource: "cinemeta",
  streamMappings: []
};

const mapping: StreamMapping = {
  entryId: "tt0241527",
  torboxItemId: "fixture-hp",
  source: "torrent",
  fileId: "hp",
  fileName: entry.fileName
};

describe("formatStreamDisplay", () => {
  it("formats compact premium stream cards and hides raw names by default", () => {
    const display = formatStreamDisplay(entry, mapping, config());
    expect(display.name).toBe("BoxShelf • TorBox");
    expect(display.title).toContain("2160p");
    expect(display.description).toContain("TorBox");
    expect(display.description).toContain("19 GB");
    expect(display.description).not.toContain("Raw:");
  });

  it("supports no-icons mode", () => {
    const display = formatStreamDisplay(entry, mapping, config({ showIcons: false }));
    expect(display.description).not.toContain("[Box]");
    expect(display.description).toContain("TorBox");
  });

  it("labels an AirLock stream with 🔒 AirLock", () => {
    const display = formatStreamDisplay(entry, { ...mapping, airlock: true }, config());
    expect(display.description).toContain("🔒 AirLock");
  });

  it("does not label a non-AirLock stream", () => {
    const display = formatStreamDisplay({ ...entry, airlock: false }, { ...mapping, airlock: false }, config());
    expect(display.description).not.toContain("AirLock");
  });

  it("shows one primary codec, not a cluttered union of every codec", () => {
    const packEntry: MediaEntry = {
      ...entry,
      rawName: "Game of Thrones S05 2160p BluRay REMUX HEVC DTS-HD.MA TrueHD Atmos AC3 EAC3",
      tags: ["4K", "REMUX", "TrueHD", "Atmos", "DTS-HD MA", "AC3", "EAC3"]
    };
    const packMapping: StreamMapping = { ...mapping, fileName: "got.s05e08.mkv", size: 30 * 1024 * 1024 * 1024, season: 5, episode: 8 };
    const display = formatStreamDisplay(packEntry, packMapping, config());
    // No slash-joined codec pile; a single premium primary label instead.
    expect(display.description).not.toContain("DTS-HD MA / DTS");
    expect(display.description).toContain("TrueHD Atmos");
  });

  const audioEntry = (rawName: string, tags: string[]): MediaEntry => ({ ...entry, rawName, tags });

  it("reports audioSource=file when the file name carries the audio", () => {
    const fileMapping: StreamMapping = { ...mapping, fileName: "The.Bear.S03E01.1080p.WEB-DL.EAC3.5.1.mkv" };
    const display = formatStreamDisplay(audioEntry("The Bear S03 1080p WEB-DL", []), fileMapping, config());
    expect(display.audioSource).toBe("file");
  });

  it("falls back to audioSource=parent when only the pack name has audio", () => {
    const bareMapping: StreamMapping = { ...mapping, fileName: "Focaccia.mkv" };
    const display = formatStreamDisplay(audioEntry("The Bear S03 1080p WEB-DL EAC3 5.1", []), bareMapping, config());
    expect(display.audioSource).toBe("parent");
  });

  it("uses audioSource=pack-union only when audio lives in the tag union", () => {
    const bareMapping: StreamMapping = { ...mapping, fileName: "Focaccia.mkv" };
    const display = formatStreamDisplay(audioEntry("The Bear S03 1080p WEB-DL", ["EAC3", "5.1"]), bareMapping, config());
    expect(display.audioSource).toBe("pack-union");
  });
});
