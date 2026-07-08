import { env } from "../config/env.js";
import type { MetadataMatch } from "../types/domain.js";
import { logger } from "../utils/logger.js";
import { normalizeText, similarityScore } from "../utils/similarity.js";
import { tmdbImageUrl, type TmdbImageConfig } from "./image.js";

interface TmdbSearchResult {
  id: number;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  release_date?: string;
  first_air_date?: string;
  overview?: string;
  poster_path?: string;
  backdrop_path?: string;
  genre_ids?: number[];
  popularity?: number;
  vote_count?: number;
}

interface TmdbConfigurationResponse {
  images: TmdbImageConfig;
}

interface TmdbExternalIdsResponse {
  imdb_id?: string | null;
}

interface TmdbAltTitle {
  iso_3166_1?: string;
  title?: string;
  type?: string;
}

// Movie alternative_titles returns { titles: [...] }, TV returns { results: [...] }.
interface TmdbAlternativeTitlesResponse {
  titles?: TmdbAltTitle[];
  results?: TmdbAltTitle[];
}

export type TmdbAuthMode = "auto" | "v3" | "bearer";
export type TmdbErrorKind = "invalid_credential" | "wrong_credential_type" | "rate_limit" | "network" | "http" | "missing_credential";

export class TmdbError extends Error {
  constructor(public readonly kind: TmdbErrorKind, message: string, public readonly status?: number) {
    super(message);
    this.name = "TmdbError";
  }
}

/**
 * Clean a raw credential: trim whitespace/newlines and strip any leading
 * "Bearer " the user may have pasted, so we never emit "Bearer Bearer <token>".
 */
export const normalizeTmdbKey = (raw?: string): string => (raw ?? "").trim().replace(/^Bearer\s+/i, "").trim();

/**
 * Detect the auth style from the shape of the token when mode is "auto".
 * TMDB v4 read-access tokens are JWTs and start with "eyJ"; v3 keys are 32-char hex strings.
 */
export const detectTmdbAuthMode = (key: string): "v3" | "bearer" => (key.startsWith("eyJ") ? "bearer" : "v3");

/** Human-readable label for a TMDB path, for safe log context (never includes the key/URL). */
const endpointLabel = (path: string): string => {
  if (path.includes("alternative_titles")) return "tmdbAlternativeTitles";
  if (path.includes("external_ids")) return "tmdbExternalIds";
  if (/\/season\//.test(path)) return "tmdbSeasonDetails";
  if (path.startsWith("search/")) return "tmdbSearch";
  if (path.startsWith("configuration")) return "tmdbConfiguration";
  return "tmdb";
};

const genreMap: Record<number, string> = {
  12: "Adventure",
  14: "Fantasy",
  16: "Animation",
  18: "Drama",
  27: "Horror",
  28: "Action",
  35: "Comedy",
  53: "Thriller",
  80: "Crime",
  878: "Science Fiction",
  9648: "Mystery",
  10749: "Romance",
  10751: "Family",
  10759: "Action & Adventure",
  10765: "Sci-Fi & Fantasy",
  10768: "War & Politics"
};

const fixtureMatches: Record<string, MetadataMatch> = {
  "harry potter and the philosophers stone": {
    provider: "fixture",
    tmdbId: 671,
    imdbId: "tt0241527",
    title: "Harry Potter and the Philosopher's Stone",
    year: 2001,
    overview: "An orphaned boy discovers he is a wizard and begins his first year at Hogwarts.",
    poster: "https://image.tmdb.org/t/p/w500/wuMc08IPKEatf9rnMNXvIDxqP4W.jpg",
    background: "https://image.tmdb.org/t/p/w1280/hziiv14OpD73u9gAak4XDDfBKa2.jpg",
    genres: ["Adventure", "Fantasy", "Family"],
    confidence: 0.98
  },
  "harry potter and the chamber of secrets": {
    provider: "fixture",
    tmdbId: 672,
    imdbId: "tt0295297",
    title: "Harry Potter and the Chamber of Secrets",
    year: 2002,
    overview: "Harry returns for his second year as dark forces stir inside Hogwarts.",
    poster: "https://image.tmdb.org/t/p/w500/sdEOH0992YZ0QSxgXNIGLq1ToUi.jpg",
    background: "https://image.tmdb.org/t/p/w1280/1stUIsjawROZxjiCMtqqXqgfZWC.jpg",
    genres: ["Adventure", "Fantasy", "Family"],
    confidence: 0.98
  },
  "harry potter and the prisoner of azkaban": {
    provider: "fixture",
    tmdbId: 673,
    imdbId: "tt0304141",
    title: "Harry Potter and the Prisoner of Azkaban",
    year: 2004,
    overview: "A dangerous escapee from Azkaban forces Harry to confront secrets from his past.",
    poster: "https://image.tmdb.org/t/p/w500/aWxwnYoe8p2d2fcxOqtvAtJ72Rw.jpg",
    background: "https://image.tmdb.org/t/p/w1280/obKmfNexgL4ZP5cAmzdL4KbHHYX.jpg",
    genres: ["Adventure", "Fantasy", "Family"],
    confidence: 0.98
  },
  "harry potter and the goblet of fire": {
    provider: "fixture",
    tmdbId: 674,
    imdbId: "tt0330373",
    title: "Harry Potter and the Goblet of Fire",
    year: 2005,
    overview: "Harry is unexpectedly entered into the dangerous Triwizard Tournament.",
    poster: "https://image.tmdb.org/t/p/w500/fECBtHlr0RB3foNHDiCBXeg9Bv9.jpg",
    background: "https://image.tmdb.org/t/p/w1280/5rrGVmRUuCKVbqUu41XIWTXJmNA.jpg",
    genres: ["Adventure", "Fantasy", "Family"],
    confidence: 0.98
  },
  "harry potter and the order of the phoenix": {
    provider: "fixture",
    tmdbId: 675,
    imdbId: "tt0373889",
    title: "Harry Potter and the Order of the Phoenix",
    year: 2007,
    overview: "Harry and his friends form Dumbledore's Army as the wizarding world denies Voldemort's return.",
    poster: "https://image.tmdb.org/t/p/w500/5aOyriWkPec0zUDxmHFP9qMmBaj.jpg",
    background: "https://image.tmdb.org/t/p/w1280/sO2VWeJ8qagNtYoznyLRL8TeSkw.jpg",
    genres: ["Adventure", "Fantasy", "Family"],
    confidence: 0.98
  },
  "harry potter and the half blood prince": {
    provider: "fixture",
    tmdbId: 767,
    imdbId: "tt0417741",
    title: "Harry Potter and the Half-Blood Prince",
    year: 2009,
    overview: "Harry uncovers a mysterious textbook and learns more about Voldemort's past.",
    poster: "https://image.tmdb.org/t/p/w500/z7uo9zmQdQwU5ZJHFpv2Upl30i1.jpg",
    background: "https://image.tmdb.org/t/p/w1280/AqLcLsGGTzAjm3pCCq0CZCQrp6m.jpg",
    genres: ["Adventure", "Fantasy"],
    confidence: 0.98
  },
  "harry potter and the deathly hallows part 1": {
    provider: "fixture",
    tmdbId: 12444,
    imdbId: "tt0926084",
    title: "Harry Potter and the Deathly Hallows: Part 1",
    year: 2010,
    overview: "Harry, Ron, and Hermione set out to destroy the Horcruxes.",
    poster: "https://image.tmdb.org/t/p/w500/iGoXIpQb7Pot00EEdwpwPajheZ5.jpg",
    background: "https://image.tmdb.org/t/p/w1280/8YA36faYlkpfp6aozcGsqq68pZ9.jpg",
    genres: ["Adventure", "Fantasy"],
    confidence: 0.98
  },
  "harry potter and the deathly hallows part 2": {
    provider: "fixture",
    tmdbId: 12445,
    imdbId: "tt1201607",
    title: "Harry Potter and the Deathly Hallows: Part 2",
    year: 2011,
    overview: "The battle for Hogwarts brings Harry's story to its final confrontation.",
    poster: "https://image.tmdb.org/t/p/w500/c54HpQmuwXjHq2C9wmoACjxoom3.jpg",
    background: "https://image.tmdb.org/t/p/w1280/n5A7brJCjejceZmHyujwUTVgQNC.jpg",
    genres: ["Adventure", "Fantasy"],
    confidence: 0.98
  },
  "gilmore girls": {
    provider: "fixture",
    tmdbId: 4586,
    imdbId: "tt0238784",
    title: "Gilmore Girls",
    year: 2000,
    overview: "A fast-talking mother and daughter navigate life, love, and family in Stars Hollow.",
    poster: "https://image.tmdb.org/t/p/w500/9iQdA8p4MQQ18yWvyrtq6lvqgBD.jpg",
    background: "https://image.tmdb.org/t/p/w1280/dcHHuFUBB7Vx66bCFdI8HsJGX5o.jpg",
    genres: ["Comedy", "Drama"],
    confidence: 0.97
  },
  "the bear": {
    provider: "fixture",
    tmdbId: 136315,
    imdbId: "tt14452776",
    title: "The Bear",
    year: 2022,
    overview: "A young chef fights to transform a family sandwich shop into something better.",
    poster: "https://image.tmdb.org/t/p/w500/sHFlbKS3WLqMnp9t2ghADIJFnuQ.jpg",
    background: "https://image.tmdb.org/t/p/w1280/jr8tSoJGj33XLgFBy6lmZhpGQNu.jpg",
    genres: ["Drama", "Comedy"],
    confidence: 0.95
  },
  "your name": {
    provider: "fixture",
    tmdbId: 372058,
    imdbId: "tt5311514",
    title: "Your Name.",
    year: 2016,
    overview: "Two teenagers mysteriously swap bodies and search for one another across time and distance.",
    poster: "https://image.tmdb.org/t/p/w500/q719jXXEzOoYaps6babgKnONONX.jpg",
    background: "https://image.tmdb.org/t/p/w1280/mMtUybQ6hL24FXo0F3Z4j2KG7kZ.jpg",
    genres: ["Animation", "Romance", "Drama"],
    confidence: 0.96
  },
  "lilla jonssonligan pa kollo": {
    provider: "fixture",
    tmdbId: 120130,
    title: "Lilla Jonssonligan pa kollo",
    year: 2004,
    overview: "A Swedish family comedy from the young Jonsson gang series.",
    poster: "https://placehold.co/500x750/1f2937/f8fafc?text=Lilla+Jonssonligan",
    background: "https://placehold.co/1280x720/111827/f8fafc?text=BoxShelf",
    genres: ["Comedy", "Family"],
    confidence: 0.78
  }
};

export class TmdbClient {
  private imageConfig: TmdbImageConfig | undefined;
  private readonly key: string;
  private readonly configuredMode: TmdbAuthMode;
  /** The auth style that actually worked (or is being tried). Updated after auth-flip retries. */
  private activeMode: "v3" | "bearer";
  private readonly hasKey: boolean;

  constructor(apiKey = env.TMDB_API_KEY, authMode: TmdbAuthMode = "auto") {
    this.key = normalizeTmdbKey(apiKey);
    this.hasKey = this.key.length > 0;
    this.configuredMode = authMode;
    this.activeMode = authMode === "auto" ? detectTmdbAuthMode(this.key) : authMode;
  }

  /** Auth mode currently in use, e.g. for debug/stats reporting. */
  getAuthMode(): "v3" | "bearer" {
    return this.activeMode;
  }

  private get apiKey(): string | undefined {
    return this.hasKey ? this.key : undefined;
  }

  async search(type: "movie" | "series", title: string, year?: number): Promise<MetadataMatch | undefined> {
    const normalizedTitle = normalizeText(title).replace(/\bphilosopher s\b/g, "philosophers");
    const fixture = Object.entries(fixtureMatches).find(([key]) => normalizeText(key) === normalizedTitle)?.[1];
    if (!this.apiKey) return fixture;

    const endpoint = type === "movie" ? "search/movie" : "search/tv";
    const params = new URLSearchParams({ query: title, include_adult: "false", language: "en-US", page: "1" });
    if (year) params.set(type === "movie" ? "primary_release_year" : "first_air_date_year", String(year));
    let response = await this.get<{ results: TmdbSearchResult[] }>(`${endpoint}?${params}`);
    // A year filter can hide a legitimately-titled show/movie (e.g. episode year vs debut year).
    // Retry once without the year so a strong title still resolves.
    if ((!response.results || response.results.length === 0) && year) {
      const relaxed = new URLSearchParams({ query: title, include_adult: "false", language: "en-US", page: "1" });
      response = await this.get<{ results: TmdbSearchResult[] }>(`${endpoint}?${relaxed}`);
    }
    const matches = await Promise.all((response.results ?? []).slice(0, 8).map((item) => this.toMatch(type, title, year, item)));
    const sorted = matches.sort((a, b) => b.confidence - a.confidence);
    const top = sorted[0];
    // Cinemeta-first needs an IMDb id — prefer a near-equal candidate that actually has one.
    const bestWithImdb = sorted.find((match) => match.imdbId);
    const best = bestWithImdb && top && bestWithImdb.confidence >= top.confidence - 0.1 ? bestWithImdb : top;
    const result = best && best.confidence >= 0.58 ? best : fixture;
    if (result) {
      result.results = sorted.map((match) => ({ title: match.title, year: match.year, imdbId: match.imdbId, confidence: match.confidence, reason: match.matchReason }));
    }
    return result;
  }

  private async toMatch(type: "movie" | "series", searchedTitle: string, searchedYear: number | undefined, item: TmdbSearchResult): Promise<MetadataMatch> {
    const title = (type === "movie" ? item.title : item.name) ?? searchedTitle;
    const originalTitle = type === "movie" ? item.original_title : item.original_name;
    const date = type === "movie" ? item.release_date : item.first_air_date;
    const year = date ? Number(date.slice(0, 4)) : undefined;
    // Score against both the localized and original title up front.
    let titleScore = Math.max(similarityScore(searchedTitle, title), originalTitle ? similarityScore(searchedTitle, originalTitle) : 0);
    let altTitleUsed: string | undefined;

    // Only reach for alternative titles when the primary/original names don't already match well —
    // this rescues foreign/localized TorBox names (e.g. "Il Trono Di Spade") without an extra call per result.
    if (titleScore < 0.85) {
      const altTitles = await this.getAlternativeTitles(type, item.id);
      for (const altTitle of altTitles) {
        const altScore = similarityScore(searchedTitle, altTitle);
        if (altScore > titleScore) {
          titleScore = altScore;
          altTitleUsed = altTitle;
        }
      }
    }

    const yearScore = searchedYear && year ? (searchedYear === year ? 1 : Math.max(0, 1 - Math.abs(searchedYear - year) / 4)) : 0.7;
    const popularityScore = Math.min(1, Math.log10(Math.max(1, (item.popularity ?? 0) + (item.vote_count ?? 0) / 200)) / 3);
    const config = await this.getImageConfig();
    const externalIds = await this.getExternalIds(type, item.id);
    // Popularity/vote count is only a tie-breaker (0.08), title dominates, year confirms.
    const confidence = Number((titleScore * 0.68 + yearScore * 0.24 + popularityScore * 0.08).toFixed(3));
    return {
      provider: "tmdb",
      tmdbId: item.id,
      imdbId: externalIds.imdb_id ?? undefined,
      title,
      originalTitle,
      year,
      overview: item.overview,
      poster: tmdbImageUrl(item.poster_path, "poster", config),
      background: tmdbImageUrl(item.backdrop_path, "backdrop", config),
      genres: (item.genre_ids ?? []).map((id) => genreMap[id]).filter(Boolean),
      confidence,
      matchReason: `TMDB ${type} search: title ${titleScore.toFixed(2)}${altTitleUsed ? ` (alt "${altTitleUsed}")` : ""}, year ${yearScore.toFixed(2)}, popularity ${popularityScore.toFixed(2)}`
    };
  }

  /** Fetch localized/alternative titles so foreign TorBox names can still match. */
  private async getAlternativeTitles(type: "movie" | "series", id: number): Promise<string[]> {
    const path = type === "movie" ? `movie/${id}/alternative_titles` : `tv/${id}/alternative_titles`;
    try {
      const response = await this.get<TmdbAlternativeTitlesResponse>(path);
      const list = type === "movie" ? response.titles : response.results;
      return (list ?? []).map((entry) => entry.title).filter((value): value is string => Boolean(value));
    } catch {
      return [];
    }
  }

  private async getImageConfig(): Promise<TmdbImageConfig> {
    if (this.imageConfig) return this.imageConfig;
    const config = await this.get<TmdbConfigurationResponse>("configuration");
    this.imageConfig = config.images;
    return this.imageConfig;
  }

  async testConnection(): Promise<boolean> {
    if (!this.apiKey) return false;
    await this.get<TmdbConfigurationResponse>("configuration");
    return true;
  }

  async testConnectionDetails(): Promise<{
    ok: boolean;
    configuration: boolean;
    movieSearch: boolean;
    externalIds: boolean;
    imdbId?: string;
    authMode?: "v3" | "bearer";
    errorKind?: TmdbErrorKind;
    error?: string;
  }> {
    if (!this.apiKey) {
      return { ok: false, configuration: false, movieSearch: false, externalIds: false, errorKind: "missing_credential", error: "TMDB_API_KEY is not configured" };
    }
    try {
      await this.get<TmdbConfigurationResponse>("configuration");
      const match = await this.search("movie", "Goodfellas", 1990);
      const movieSearch = Boolean(match);
      const externalIds = Boolean(match?.imdbId);
      return {
        ok: externalIds,
        configuration: true,
        movieSearch,
        externalIds,
        imdbId: match?.imdbId,
        authMode: this.activeMode,
        // Configuration + search worked but no IMDb id came back — surface this distinctly.
        errorKind: movieSearch && !externalIds ? "missing_credential" : undefined,
        error: movieSearch && !externalIds ? "Search worked but no external IMDb ID was returned for the test title." : undefined
      };
    } catch (error) {
      const kind: TmdbErrorKind = error instanceof TmdbError ? error.kind : "http";
      const hint =
        kind === "invalid_credential"
          ? " The credential was rejected — verify you pasted the correct TMDB v3 API key or v4 Bearer token."
          : kind === "wrong_credential_type"
            ? " Neither v3 nor Bearer auth worked — the key is likely invalid or the wrong type."
            : kind === "rate_limit"
              ? " TMDB is rate limiting requests — wait a moment and try again."
              : kind === "network"
                ? " Could not reach TMDB — check your network/DNS/firewall."
                : "";
      return {
        ok: false,
        configuration: false,
        movieSearch: false,
        externalIds: false,
        authMode: this.activeMode,
        errorKind: kind,
        error: `${error instanceof Error ? error.message : "Unknown TMDB test error"}${hint}`
      };
    }
  }

  private async getExternalIds(type: "movie" | "series", id: number): Promise<TmdbExternalIdsResponse> {
    const path = type === "movie" ? `movie/${id}/external_ids` : `tv/${id}/external_ids`;
    try {
      return await this.get<TmdbExternalIdsResponse>(path);
    } catch {
      return {};
    }
  }

  /** Resolve an IMDb id directly from a known TMDB id (used for overrides that carry only a tmdbId). */
  async resolveImdbFromTmdbId(type: "movie" | "series", tmdbId: number): Promise<string | undefined> {
    if (!this.apiKey) return undefined;
    const external = await this.getExternalIds(type, tmdbId);
    return external.imdb_id ?? undefined;
  }

  /**
   * Season episode data (episode number + title) for a known TV season.
   * Used for SxxEyy confirmation and episode-title fallback when episode numbers are missing.
   */
  async getSeasonEpisodes(tvId: number, season: number): Promise<Array<{ episode: number; title?: string; overview?: string; airDate?: string }>> {
    try {
      const response = await this.get<{ episodes?: Array<{ episode_number: number; name?: string; overview?: string; air_date?: string }> }>(`tv/${tvId}/season/${season}`);
      return (response.episodes ?? []).map((episode) => ({
        episode: episode.episode_number,
        title: episode.name,
        overview: episode.overview,
        airDate: episode.air_date
      }));
    } catch {
      return [];
    }
  }

  private buildRequest(path: string, mode: "v3" | "bearer"): { url: string; headers: Record<string, string> } {
    const url = new URL(`https://api.themoviedb.org/3/${path}`);
    const headers: Record<string, string> = { Accept: "application/json" };
    if (mode === "bearer") {
      headers.Authorization = `Bearer ${this.key}`;
    } else {
      // v3 API key travels as a query parameter, never as a Bearer header.
      url.searchParams.set("api_key", this.key);
    }
    return { url: url.toString(), headers };
  }

  private async fetchOnce<T>(path: string, mode: "v3" | "bearer"): Promise<T> {
    const { url, headers } = this.buildRequest(path, mode);
    let response: Response;
    try {
      response = await fetch(url, { headers });
    } catch (error) {
      throw new TmdbError("network", `TMDB network error: ${error instanceof Error ? error.message : "request failed"}`);
    }
    if (response.ok) return (await response.json()) as T;

    const endpoint = endpointLabel(path);
    // Optional lookups (alternative titles, external IDs, season details) legitimately 404 for
    // resources TMDB does not have — swallow quietly so it doesn't read as a scary global warning.
    if (response.status === 404) {
      throw new TmdbError("http", `TMDB ${endpoint} not found (404)`, 404);
    }
    logger.warn("TMDB request failed", { endpoint, status: response.status, mode });
    if (response.status === 401) {
      throw new TmdbError("invalid_credential", "TMDB rejected the credential (401). Check the API key / token and its type.", 401);
    }
    if (response.status === 429) {
      throw new TmdbError("rate_limit", "TMDB rate limit reached (429). Slow down or retry shortly.", 429);
    }
    throw new TmdbError("http", `TMDB request failed: ${response.status}`, response.status);
  }

  private async get<T>(path: string): Promise<T> {
    if (!this.apiKey) throw new TmdbError("missing_credential", "TMDB_API_KEY is not configured");
    try {
      return await this.fetchOnce<T>(path, this.activeMode);
    } catch (error) {
      // In auto mode a mis-shaped token can still authenticate the other way.
      // Flip credential style once on an auth rejection and remember what works.
      if (this.configuredMode === "auto" && error instanceof TmdbError && error.kind === "invalid_credential") {
        const alternate: "v3" | "bearer" = this.activeMode === "bearer" ? "v3" : "bearer";
        try {
          const result = await this.fetchOnce<T>(path, alternate);
          this.activeMode = alternate;
          return result;
        } catch {
          throw new TmdbError("wrong_credential_type", "TMDB rejected the credential in both v3 and Bearer modes. The key is likely invalid or the wrong type.", 401);
        }
      }
      throw error;
    }
  }
}
