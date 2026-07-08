import { afterEach, describe, expect, it, vi } from "vitest";
import { TmdbClient, detectTmdbAuthMode, normalizeTmdbKey } from "../src/tmdb/client.js";
import { logger } from "../src/utils/logger.js";

const jsonResponse = (body: unknown, ok = true, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" }
  });

describe("TmdbClient", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("ranks movie search by title, year, popularity and returns external IMDb IDs", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        if (url.includes("configuration")) {
          return jsonResponse({ images: { secure_base_url: "https://image.tmdb.org/t/p/", poster_sizes: ["w500"], backdrop_sizes: ["w1280"] } });
        }
        if (url.includes("search/movie")) {
          return jsonResponse({
            results: [
              { id: 1, title: "Goodfellas", release_date: "1990-09-12", overview: "Crime drama", popularity: 80, vote_count: 13000, genre_ids: [80, 18] },
              { id: 2, title: "Goodfellas: A Documentary", release_date: "2001-01-01", overview: "Other", popularity: 1, vote_count: 10, genre_ids: [18] }
            ]
          });
        }
        if (url.includes("movie/1/external_ids")) return jsonResponse({ imdb_id: "tt0099685" });
        if (url.includes("movie/2/external_ids")) return jsonResponse({ imdb_id: "tt9999999" });
        return jsonResponse({}, false, 404);
      })
    );

    const client = new TmdbClient("tmdb-token");
    const match = await client.search("movie", "Goodfellas", 1990);
    expect(match?.imdbId).toBe("tt0099685");
    expect(match?.confidence).toBeGreaterThan(0.9);
    expect(match?.results?.[0]?.title).toBe("Goodfellas");
  });

  it("resolves TV search results to IMDb show IDs", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        if (url.includes("configuration")) {
          return jsonResponse({ images: { secure_base_url: "https://image.tmdb.org/t/p/", poster_sizes: ["w500"], backdrop_sizes: ["w1280"] } });
        }
        if (url.includes("search/tv")) {
          return jsonResponse({
            results: [{ id: 1399, name: "Game of Thrones", first_air_date: "2011-04-17", overview: "Seven kingdoms", popularity: 120, vote_count: 24000, genre_ids: [18] }]
          });
        }
        if (url.includes("tv/1399/external_ids")) return jsonResponse({ imdb_id: "tt0944947" });
        return jsonResponse({}, false, 404);
      })
    );

    const client = new TmdbClient("tmdb-token");
    const match = await client.search("series", "Game of Thrones", 2011);
    expect(match?.imdbId).toBe("tt0944947");
    expect(match?.title).toBe("Game of Thrones");
  });
});

describe("TmdbClient alternative titles", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("matches a movie via its localized alternative title", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        if (url.includes("configuration")) return jsonResponse({ images: { secure_base_url: "https://image.tmdb.org/t/p/", poster_sizes: ["w500"], backdrop_sizes: ["w1280"] } });
        if (url.includes("search/movie")) {
          return jsonResponse({ results: [{ id: 11, title: "The Emperor's New Groove", original_title: "The Emperor's New Groove", release_date: "2000-12-15", vote_count: 5000, genre_ids: [16] }] });
        }
        if (url.includes("movie/11/alternative_titles")) {
          return jsonResponse({ titles: [{ iso_3166_1: "BR", title: "A Nova Onda do Imperador" }] });
        }
        if (url.includes("movie/11/external_ids")) return jsonResponse({ imdb_id: "tt0120917" });
        return jsonResponse({}, false, 404);
      })
    );
    const client = new TmdbClient("tmdb-token");
    const match = await client.search("movie", "A Nova Onda do Imperador", 2000);
    expect(match?.imdbId).toBe("tt0120917");
    expect(match?.matchReason).toContain("alt");
  });

  it("matches a TV show via its localized alternative title (results array)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        if (url.includes("configuration")) return jsonResponse({ images: { secure_base_url: "https://image.tmdb.org/t/p/", poster_sizes: ["w500"], backdrop_sizes: ["w1280"] } });
        if (url.includes("search/tv")) {
          return jsonResponse({ results: [{ id: 1399, name: "Game of Thrones", original_name: "Game of Thrones", first_air_date: "2011-04-17", vote_count: 24000, genre_ids: [18] }] });
        }
        if (url.includes("tv/1399/alternative_titles")) {
          return jsonResponse({ results: [{ iso_3166_1: "IT", title: "Il Trono di Spade" }] });
        }
        if (url.includes("tv/1399/external_ids")) return jsonResponse({ imdb_id: "tt0944947" });
        return jsonResponse({}, false, 404);
      })
    );
    const client = new TmdbClient("tmdb-token");
    const match = await client.search("series", "Il Trono di Spade", 2011);
    expect(match?.imdbId).toBe("tt0944947");
  });
});

describe("TmdbClient optional 404 handling", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps working and stays quiet when an optional external_ids lookup 404s", async () => {
    const warnSpy = vi.spyOn(logger, "warn").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        if (url.includes("configuration")) return jsonResponse({ images: { secure_base_url: "https://image.tmdb.org/t/p/", poster_sizes: ["w500"], backdrop_sizes: ["w1280"] } });
        if (url.includes("search/movie")) return jsonResponse({ results: [{ id: 5, title: "Goodfellas", release_date: "1990-01-01", vote_count: 9000, genre_ids: [18] }] });
        // The optional external IDs lookup 404s for this resource.
        if (url.includes("movie/5/external_ids")) return jsonResponse({ status_code: 34 }, false, 404);
        return jsonResponse({}, false, 404);
      })
    );
    const client = new TmdbClient("tmdb-token");
    const match = await client.search("movie", "Goodfellas", 1990);
    // Indexing continues: a confident title/year match is still returned (just without an IMDb id).
    expect(match?.title).toBe("Goodfellas");
    expect(match?.imdbId).toBeUndefined();
    // The optional 404 must not surface as a scary global warning.
    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});

describe("TmdbClient auth modes", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // Capture how each request is authenticated so we can assert v3 vs Bearer wiring.
  const captureAuth = () => {
    const calls: Array<{ url: string; auth?: string }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        const headers = (init?.headers ?? {}) as Record<string, string>;
        calls.push({ url, auth: headers.Authorization });
        if (url.includes("configuration")) {
          return jsonResponse({ images: { secure_base_url: "https://image.tmdb.org/t/p/", poster_sizes: ["w500"], backdrop_sizes: ["w1280"] } });
        }
        if (url.includes("search/movie")) return jsonResponse({ results: [{ id: 1, title: "Goodfellas", release_date: "1990-09-12", genre_ids: [80] }] });
        if (url.includes("external_ids")) return jsonResponse({ imdb_id: "tt0099685" });
        return jsonResponse({}, false, 404);
      })
    );
    return calls;
  };

  it("normalizes keys: trims whitespace and strips a pasted 'Bearer ' prefix", () => {
    expect(normalizeTmdbKey("  Bearer eyJabc  \n")).toBe("eyJabc");
    expect(normalizeTmdbKey("bearer 0123abcd")).toBe("0123abcd");
    expect(normalizeTmdbKey(undefined)).toBe("");
  });

  it("auto-detects JWT (eyJ) tokens as Bearer and 32-char keys as v3", () => {
    expect(detectTmdbAuthMode("eyJhbGciOi")).toBe("bearer");
    expect(detectTmdbAuthMode("0123456789abcdef0123456789abcdef")).toBe("v3");
  });

  it("v3 API key auth sends api_key query param and no Authorization header", async () => {
    const calls = captureAuth();
    const client = new TmdbClient("0123456789abcdef0123456789abcdef", "v3");
    await client.testConnectionDetails();
    expect(client.getAuthMode()).toBe("v3");
    expect(calls.every((c) => c.auth === undefined)).toBe(true);
    expect(calls.some((c) => c.url.includes("api_key=0123456789abcdef0123456789abcdef"))).toBe(true);
  });

  it("Bearer token auth sends Authorization header and never doubles 'Bearer'", async () => {
    const calls = captureAuth();
    const client = new TmdbClient("Bearer eyJhbGciOiJtest", "bearer");
    await client.testConnectionDetails();
    expect(client.getAuthMode()).toBe("bearer");
    expect(calls.every((c) => c.auth === "Bearer eyJhbGciOiJtest")).toBe(true);
    expect(calls.some((c) => c.auth?.includes("Bearer Bearer"))).toBe(false);
    expect(calls.every((c) => !c.url.includes("api_key="))).toBe(true);
  });

  it("returns a helpful 401 error with auth mode and error kind", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ status_message: "invalid" }, false, 401)));
    const client = new TmdbClient("0123456789abcdef0123456789abcdef", "v3");
    const result = await client.testConnectionDetails();
    expect(result.ok).toBe(false);
    expect(result.errorKind).toBe("invalid_credential");
    expect(result.authMode).toBe("v3");
    expect(result.error).toContain("401");
  });

  it("reports a rate_limit error kind on HTTP 429", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ status_message: "limit" }, false, 429)));
    const result = await new TmdbClient("eyJtoken", "bearer").testConnectionDetails();
    expect(result.errorKind).toBe("rate_limit");
  });

  it("auto mode flips credential style once when the first is rejected", async () => {
    // Token looks like a v3 key, but only Bearer auth is accepted here — auto must recover.
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        const auth = (init?.headers as Record<string, string> | undefined)?.Authorization;
        if (!auth) return jsonResponse({ status_message: "needs bearer" }, false, 401);
        if (url.includes("configuration")) return jsonResponse({ images: { secure_base_url: "https://image.tmdb.org/t/p/", poster_sizes: ["w500"], backdrop_sizes: ["w1280"] } });
        if (url.includes("search/movie")) return jsonResponse({ results: [{ id: 1, title: "Goodfellas", release_date: "1990-09-12", genre_ids: [80] }] });
        if (url.includes("external_ids")) return jsonResponse({ imdb_id: "tt0099685" });
        return jsonResponse({}, false, 404);
      })
    );
    const client = new TmdbClient("0123456789abcdef0123456789abcdef", "auto");
    const result = await client.testConnectionDetails();
    expect(result.ok).toBe(true);
    expect(client.getAuthMode()).toBe("bearer");
  });
});
