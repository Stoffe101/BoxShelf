import { describe, expect, it, vi } from "vitest";
import type { MediaEntry } from "../src/types/domain.js";

let store: Record<string, MediaEntry> = {};
vi.mock("../src/db/cache.js", () => ({ getEntry: (id: string) => store[id] }));

const { handleMeta } = await import("../src/addon/metaHandler.js");

const base = (over: Partial<MediaEntry>): MediaEntry => ({
  id: over.id ?? "tt0241527",
  customId: "boxshelf:x",
  imdbId: over.id ?? "tt0241527",
  type: over.type ?? "movie",
  title: over.title ?? "Harry Potter",
  rawName: "raw",
  poster: "https://image.tmdb.org/t/p/w500/poster.jpg",
  background: "https://image.tmdb.org/t/p/w1280/bg.jpg",
  overview: "An overview.",
  year: 2001,
  genres: ["Fantasy"],
  tags: [],
  size: 1,
  source: "torrent",
  torboxItemId: "t1",
  qualityTags: [],
  confidence: 0.98,
  needsFixing: false,
  metadataSource: "cinemeta",
  airlock: true,
  streamMappings: [],
  ...over
});

describe("AirLock scoped meta", () => {
  it("returns a BoxShelf movie meta with a scoped ID and preserved fields", () => {
    store = { tt0241527: base({ id: "tt0241527", type: "movie" }) };
    const { meta } = handleMeta("movie", "boxshelf-airlock-movie-tt0241527");
    expect(meta.id).toBe("boxshelf-airlock-movie-tt0241527");
    expect(meta.name).toBe("Harry Potter");
    expect(meta.poster).toContain("image.tmdb.org");
    expect(meta.releaseInfo).toBe("2001");
    expect(meta.genres).toEqual(["Fantasy"]);
  });

  it("returns series meta whose episode videos use scoped IDs and only AirLock episodes", () => {
    store = {
      tt0238784: base({
        id: "tt0238784",
        type: "series",
        title: "Gilmore Girls",
        videos: [
          { id: "tt0238784:5:8", title: "Ep 8", season: 5, episode: 8 },
          { id: "tt0238784:5:9", title: "Ep 9", season: 5, episode: 9 }
        ],
        streamMappings: [
          { entryId: "tt0238784:5:8", torboxItemId: "a", source: "torrent", fileId: "l", fileName: "e8.mkv", season: 5, episode: 8, airlock: true },
          { entryId: "tt0238784:5:9", torboxItemId: "b", source: "torrent", fileId: "n", fileName: "e9.mkv", season: 5, episode: 9, airlock: false }
        ]
      })
    };
    const { meta } = handleMeta("series", "boxshelf-airlock-series-tt0238784");
    expect(meta.id).toBe("boxshelf-airlock-series-tt0238784");
    // Only the AirLock episode (5x8) is listed, with a scoped id.
    expect(meta.videos).toHaveLength(1);
    expect(meta.videos?.[0]?.id).toBe("boxshelf-airlock-series-tt0238784-s5-e8");
  });

  it("does not expose unmatched entries via AirLock meta", () => {
    store = { tt0241527: base({ id: "tt0241527", needsFixing: true }) };
    const { meta } = handleMeta("movie", "boxshelf-airlock-movie-tt0241527");
    expect(meta).toEqual({});
  });

  it("returns empty meta when the entry is missing", () => {
    store = {};
    expect(handleMeta("movie", "boxshelf-airlock-movie-tt9999999").meta).toEqual({});
  });
});
