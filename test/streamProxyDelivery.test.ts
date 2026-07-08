import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { allFilterTags, normalCatalogIds, version, type AppConfig } from "../src/config/appConfig.js";
import { baseUrl } from "../src/config/env.js";
import type { MediaEntry } from "../src/types/domain.js";
import { recordStreamAudit } from "../src/services/streamProxy.js";

const API_KEY = "abcd1234efgh5678ijkl9012mnop3456";
const RAW_KEY_URL = `https://nexus-1.tb-cdn.st/dl/file.mkv?token=${API_KEY}`;
const SAFE_URL = "https://nexus-1.tb-cdn.st/dl/file.mkv?token=exp-1712.sig_9f8e7d-abc";

let entries: MediaEntry[] = [];
let currentConfig: AppConfig;
let upstreamUrl = RAW_KEY_URL;

vi.mock("../src/db/cache.js", () => ({ getEntries: () => entries }));
vi.mock("../src/config/appConfig.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/config/appConfig.js")>();
  return { ...actual, getEffectiveConfig: () => currentConfig };
});
vi.mock("../src/torbox/client.js", () => ({
  TorBoxClient: class {
    async requestDownloadLink() {
      return upstreamUrl;
    }
  }
}));

const { resolveStream } = await import("../src/services/streamResolver.js");

const makeConfig = (streamProxyMode: AppConfig["streamProxyMode"]): AppConfig => ({
  configVersion: version,
  torboxApiKey: API_KEY,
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
  streamProxyMode,
  catalogGrouping: "grouped",
  cacheTtlMinutes: 60
});

const entry = (): MediaEntry => ({
  id: "tt0111161",
  customId: "boxshelf:movie:x",
  imdbId: "tt0111161",
  type: "movie",
  title: "The Shawshank Redemption",
  rawName: "The.Shawshank.Redemption.1994.1080p.BluRay.x264",
  genres: [],
  tags: ["1080p", "BluRay"],
  size: 8 * 1024 * 1024 * 1024,
  source: "torrent",
  torboxItemId: "torrent-real-123",
  qualityTags: ["1080p"],
  confidence: 0.98,
  needsFixing: false,
  metadataSource: "cinemeta",
  streamMappings: [{ entryId: "tt0111161", torboxItemId: "torrent-real-123", source: "torrent", fileId: "f1", fileName: "shawshank.mkv", size: 8 * 1024 * 1024 * 1024 }]
});

describe("resolveStream proxy delivery", () => {
  beforeEach(() => {
    entries = [entry()];
    // Reset the shared audit to a safe baseline so auto-mode does not skip classification.
    recordStreamAudit(SAFE_URL, "cdn-signature-like", false);
  });
  afterEach(() => vi.restoreAllMocks());

  it("auto mode returns a BoxShelf proxy URL when the upstream embeds the raw API key", async () => {
    upstreamUrl = RAW_KEY_URL;
    currentConfig = makeConfig("auto");
    const streams = await resolveStream("tt0111161");
    expect(streams[0]?.url.startsWith(`${baseUrl}/proxy/stream/`)).toBe(true);
    expect(streams[0]?.url).not.toContain(API_KEY);
    expect(streams[0]?.url).not.toContain("tb-cdn.st");
  });

  it("auto mode returns the direct URL when the upstream is a safe CDN signature", async () => {
    upstreamUrl = SAFE_URL;
    currentConfig = makeConfig("auto");
    const streams = await resolveStream("tt0111161");
    expect(streams[0]?.url).toBe(SAFE_URL);
  });

  it("proxy mode always returns a proxy URL (no upstream fetch needed)", async () => {
    upstreamUrl = RAW_KEY_URL;
    currentConfig = makeConfig("proxy");
    const streams = await resolveStream("tt0111161");
    expect(streams[0]?.url.startsWith(`${baseUrl}/proxy/stream/`)).toBe(true);
  });

  it("direct mode falls back to proxy rather than leaking the raw API key", async () => {
    upstreamUrl = RAW_KEY_URL;
    currentConfig = makeConfig("direct");
    const streams = await resolveStream("tt0111161");
    expect(streams[0]?.url.startsWith(`${baseUrl}/proxy/stream/`)).toBe(true);
    expect(streams[0]?.url).not.toContain(API_KEY);
  });

  it("keeps behaviorHints.filename and videoSize regardless of delivery mode", async () => {
    upstreamUrl = RAW_KEY_URL;
    currentConfig = makeConfig("proxy");
    const streams = await resolveStream("tt0111161");
    expect(streams[0]?.behaviorHints?.filename).toBe("shawshank.mkv");
    expect(streams[0]?.behaviorHints?.videoSize).toBe(8 * 1024 * 1024 * 1024);
  });
});
