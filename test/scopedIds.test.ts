import { describe, expect, it } from "vitest";
import {
  airlockEpisodeId,
  airlockMovieId,
  airlockSeriesId,
  baseIdForScoped,
  isAirlockScopedId,
  parseAirlockScopedId
} from "../src/addon/scopedIds.js";

describe("AirLock scoped IDs (colon-free format)", () => {
  it("generates colon-free scoped movie/series/episode IDs", () => {
    expect(airlockMovieId("tt0241527")).toBe("boxshelf-airlock-movie-tt0241527");
    expect(airlockSeriesId("tt0238784")).toBe("boxshelf-airlock-series-tt0238784");
    expect(airlockEpisodeId("tt0238784", 5, 8)).toBe("boxshelf-airlock-series-tt0238784-s5-e8");
  });

  it("generated IDs contain no colons (path-safe for Stremio)", () => {
    expect(airlockMovieId("tt0241527")).not.toContain(":");
    expect(airlockEpisodeId("tt0238784", 5, 8)).not.toContain(":");
  });

  it("detects scoped IDs and ignores plain IDs", () => {
    expect(isAirlockScopedId("boxshelf-airlock-movie-tt0241527")).toBe(true);
    expect(isAirlockScopedId("tt0241527")).toBe(false);
    expect(isAirlockScopedId("boxshelf:movie:x")).toBe(false);
  });

  it("parses a scoped movie ID", () => {
    expect(parseAirlockScopedId("boxshelf-airlock-movie-tt0241527")).toEqual({ type: "movie", imdbId: "tt0241527" });
  });

  it("parses a scoped series root ID", () => {
    expect(parseAirlockScopedId("boxshelf-airlock-series-tt0238784")).toEqual({ type: "series", imdbId: "tt0238784" });
  });

  it("parses a scoped series episode ID with season/episode", () => {
    expect(parseAirlockScopedId("boxshelf-airlock-series-tt0238784-s5-e8")).toEqual({ type: "series", imdbId: "tt0238784", season: 5, episode: 8 });
  });

  it("still parses the legacy colon format for backward compatibility", () => {
    expect(parseAirlockScopedId("boxshelf-airlock:movie:tt0241527")).toEqual({ type: "movie", imdbId: "tt0241527" });
    expect(parseAirlockScopedId("boxshelf-airlock:series:tt0238784:5:8")).toEqual({ type: "series", imdbId: "tt0238784", season: 5, episode: 8 });
    expect(isAirlockScopedId("boxshelf-airlock:movie:tt0241527")).toBe(true);
  });

  it("returns undefined for non-scoped or malformed IDs", () => {
    expect(parseAirlockScopedId("tt0241527")).toBeUndefined();
    expect(parseAirlockScopedId("boxshelf-airlock-bogus-tt1")).toBeUndefined();
  });

  it("maps scoped IDs to their underlying base id", () => {
    expect(baseIdForScoped({ type: "movie", imdbId: "tt0241527" })).toBe("tt0241527");
    expect(baseIdForScoped({ type: "series", imdbId: "tt0238784" })).toBe("tt0238784");
    expect(baseIdForScoped({ type: "series", imdbId: "tt0238784", season: 5, episode: 8 })).toBe("tt0238784:5:8");
  });
});
