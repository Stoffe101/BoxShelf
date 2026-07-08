import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { TmdbClient } from "../tmdb/client.js";
import type { ManualOverride, MetadataCacheMeta, MetadataMatch, MetadataSource, ParsedRelease, ResolverAttempt } from "../types/domain.js";
import { getMetadataMatch, saveMetadataMatch } from "../db/cache.js";
import { isValidImdbId, normalizeText, similarityScore, stableId } from "../utils/similarity.js";
import { aliasSignature, resolveAlias } from "./aliasProvider.js";

const overridesPath = join(process.cwd(), "config", "manual-overrides.json");

/** Bump when resolver logic changes so previously cached "no match" failures are retried. */
export const RESOLVER_VERSION = 3;
/** Bump when the release parser changes so failures parsed by the old parser are retried. */
export const PARSER_VERSION = 2;

export type ResolverStrictness = "strict" | "balanced" | "aggressive";

// Minimum accepted confidence per strictness. Balanced mirrors the historical 0.58 floor.
const strictnessFloor: Record<ResolverStrictness, number> = { strict: 0.72, balanced: 0.58, aggressive: 0.45 };

// Failed matches are retried after this window even if nothing else changed.
const FAILURE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const overridesSignature = (): string => {
  try {
    const stat = statSync(overridesPath);
    return stableId(`${stat.mtimeMs}:${stat.size}`);
  } catch {
    return "absent";
  }
};

const loadOverrides = (): ManualOverride[] => {
  try {
    const parsed = JSON.parse(readFileSync(overridesPath, "utf8")) as { overrides?: ManualOverride[] };
    return parsed.overrides ?? [];
  } catch {
    return [];
  }
};

const knownSeriesHints: Record<string, MetadataMatch> = {
  "gilmore girls": {
    provider: "fixture",
    imdbId: "tt0238784",
    title: "Gilmore Girls",
    year: 2000,
    overview: "Cinemeta-first match from BoxShelf's local title hints.",
    genres: ["Comedy", "Drama"],
    confidence: 0.94
  },
  "rick and morty": {
    provider: "fixture",
    imdbId: "tt2861424",
    title: "Rick and Morty",
    year: 2013,
    overview: "Cinemeta-first match from BoxShelf's local title hints.",
    genres: ["Animation", "Comedy", "Sci-Fi"],
    confidence: 0.94
  },
  "the mentalist": {
    provider: "fixture",
    imdbId: "tt1196946",
    title: "The Mentalist",
    year: 2008,
    overview: "Cinemeta-first match from BoxShelf's local title hints.",
    genres: ["Crime", "Drama"],
    confidence: 0.94
  },
  "the bear": {
    provider: "fixture",
    imdbId: "tt14452776",
    title: "The Bear",
    year: 2022,
    overview: "Cinemeta-first match from BoxShelf's local title hints.",
    genres: ["Comedy", "Drama"],
    confidence: 0.94
  },
  fleabag: {
    provider: "fixture",
    imdbId: "tt5687612",
    title: "Fleabag",
    year: 2016,
    overview: "Cinemeta-first match from BoxShelf's local title hints.",
    genres: ["Comedy", "Drama"],
    confidence: 0.94
  },
  landman: {
    provider: "fixture",
    imdbId: "tt14186672",
    title: "Landman",
    year: 2024,
    overview: "Cinemeta-first match from BoxShelf's local title hints.",
    genres: ["Drama"],
    confidence: 0.92
  },
  "game of thrones": {
    provider: "fixture",
    imdbId: "tt0944947",
    title: "Game of Thrones",
    year: 2011,
    overview: "Cinemeta-first match from BoxShelf's local title hints.",
    genres: ["Action", "Adventure", "Drama"],
    confidence: 0.95,
    matchReason: "Local series title hint"
  }
};

const knownMovieHints: Record<string, MetadataMatch> = {
  "avengers infinity war": { provider: "fixture", imdbId: "tt4154756", title: "Avengers: Infinity War", year: 2018, genres: ["Action", "Adventure"], confidence: 0.96, matchReason: "Local movie title/year hint" },
  "captain america the first avenger": { provider: "fixture", imdbId: "tt0458339", title: "Captain America: The First Avenger", year: 2011, genres: ["Action", "Adventure"], confidence: 0.96, matchReason: "Local movie title/year hint" },
  "rush hour": { provider: "fixture", imdbId: "tt0120812", title: "Rush Hour", year: 1998, genres: ["Action", "Comedy"], confidence: 0.96, matchReason: "Local movie title/year hint" },
  "white chicks": { provider: "fixture", imdbId: "tt0381707", title: "White Chicks", year: 2004, genres: ["Comedy"], confidence: 0.96, matchReason: "Local movie title/year hint" },
  "secret obsession": { provider: "fixture", imdbId: "tt9419834", title: "Secret Obsession", year: 2019, genres: ["Drama", "Thriller"], confidence: 0.94, matchReason: "Local movie title/year hint" },
  "shot caller": { provider: "fixture", imdbId: "tt4633690", title: "Shot Caller", year: 2017, genres: ["Crime", "Drama"], confidence: 0.94, matchReason: "Local movie title/year hint" },
  "national lampoons european vacation": { provider: "fixture", imdbId: "tt0089670", title: "National Lampoon's European Vacation", year: 1985, genres: ["Comedy"], confidence: 0.95, matchReason: "Local movie title/year hint" },
  "step brothers": { provider: "fixture", imdbId: "tt0838283", title: "Step Brothers", year: 2008, genres: ["Comedy"], confidence: 0.96, matchReason: "Local movie title/year hint" },
  goodfellas: { provider: "fixture", imdbId: "tt0099685", title: "Goodfellas", year: 1990, genres: ["Crime", "Drama"], confidence: 0.97, matchReason: "Local movie title/year hint" },
  "harry potter and the sorcerers stone": { provider: "fixture", imdbId: "tt0241527", title: "Harry Potter and the Sorcerer's Stone", year: 2001, genres: ["Adventure", "Fantasy"], confidence: 0.96, matchReason: "Local movie title/year hint" },
  "harry potter and the sorcerer s stone": { provider: "fixture", imdbId: "tt0241527", title: "Harry Potter and the Sorcerer's Stone", year: 2001, genres: ["Adventure", "Fantasy"], confidence: 0.96, matchReason: "Local movie title/year hint" },
  "office space": { provider: "fixture", imdbId: "tt0151804", title: "Office Space", year: 1999, genres: ["Comedy"], confidence: 0.96, matchReason: "Local movie title/year hint" },
  "anchorman the legend of ron burgundy": { provider: "fixture", imdbId: "tt0357413", title: "Anchorman: The Legend of Ron Burgundy", year: 2004, genres: ["Comedy"], confidence: 0.96, matchReason: "Local movie title/year hint" },
  "shutter island": { provider: "fixture", imdbId: "tt1130884", title: "Shutter Island", year: 2010, genres: ["Mystery", "Thriller"], confidence: 0.96, matchReason: "Local movie title/year hint" },
  "21 jump street": { provider: "fixture", imdbId: "tt1232829", title: "21 Jump Street", year: 2012, genres: ["Action", "Comedy"], confidence: 0.96, matchReason: "Local movie title/year hint" },
  "back to the future": { provider: "fixture", imdbId: "tt0088763", title: "Back to the Future", year: 1985, genres: ["Adventure", "Comedy"], confidence: 0.97, matchReason: "Local movie title/year hint" },
  "back to the future part ii": { provider: "fixture", imdbId: "tt0096874", title: "Back to the Future Part II", year: 1989, genres: ["Adventure", "Comedy"], confidence: 0.97, matchReason: "Local movie title/year hint" },
  "back to the future part iii": { provider: "fixture", imdbId: "tt0099088", title: "Back to the Future Part III", year: 1990, genres: ["Adventure", "Comedy"], confidence: 0.97, matchReason: "Local movie title/year hint" },
  "the purge anarchy": { provider: "fixture", imdbId: "tt2975578", title: "The Purge: Anarchy", year: 2014, genres: ["Action", "Horror"], confidence: 0.95, matchReason: "Local movie title/year hint" },
  "shrek 2": { provider: "fixture", imdbId: "tt0298148", title: "Shrek 2", year: 2004, genres: ["Animation", "Comedy"], confidence: 0.97, matchReason: "Local movie title/year hint" },
  "shrek the third": { provider: "fixture", imdbId: "tt0413267", title: "Shrek the Third", year: 2007, genres: ["Animation", "Comedy"], confidence: 0.97, matchReason: "Local movie title/year hint" },
  "treasure planet": { provider: "fixture", imdbId: "tt0133240", title: "Treasure Planet", year: 2002, genres: ["Adventure", "Animation"], confidence: 0.96, matchReason: "Local movie title/year hint" },
  "forrest gump": { provider: "fixture", imdbId: "tt0109830", title: "Forrest Gump", year: 1994, genres: ["Drama", "Romance"], confidence: 0.97, matchReason: "Local movie title/year hint" },
  "star wars episode i the phantom menace": { provider: "fixture", imdbId: "tt0120915", title: "Star Wars: Episode I - The Phantom Menace", year: 1999, genres: ["Action", "Adventure"], confidence: 0.96, matchReason: "Local movie title/year hint" },
  "the emperors new groove": { provider: "fixture", imdbId: "tt0120917", title: "The Emperor's New Groove", year: 2000, genres: ["Animation", "Comedy"], confidence: 0.96, matchReason: "Local movie title/year hint" },
  "the emperor s new groove": { provider: "fixture", imdbId: "tt0120917", title: "The Emperor's New Groove", year: 2000, genres: ["Animation", "Comedy"], confidence: 0.96, matchReason: "Local movie title/year hint" },
  "bee movie": { provider: "fixture", imdbId: "tt0389790", title: "Bee Movie", year: 2007, genres: ["Animation", "Comedy"], confidence: 0.96, matchReason: "Local movie title/year hint" },
  ted: { provider: "fixture", imdbId: "tt1637725", title: "Ted", year: 2012, genres: ["Comedy"], confidence: 0.96, matchReason: "Local movie title/year hint" },
  "bohemian rhapsody": { provider: "fixture", imdbId: "tt1727824", title: "Bohemian Rhapsody", year: 2018, genres: ["Biography", "Drama"], confidence: 0.96, matchReason: "Local movie title/year hint" }
};

const yearCompatible = (match: MetadataMatch, year: number | undefined, type: "movie" | "series"): boolean =>
  type === "series" || !year || !match.year || Math.abs(match.year - year) <= 1;

const hintMatch = (candidate: string, type: "movie" | "series", year?: number): MetadataMatch | undefined => {
  const normalized = normalizeText(candidate);
  const hints = type === "movie" ? knownMovieHints : knownSeriesHints;
  return Object.entries(hints)
    .sort(([left], [right]) => right.length - left.length)
    .find(([key, match]) => (normalized === key || normalized.startsWith(`${key} `)) && yearCompatible(match, year, type))?.[1];
};

export const hasKnownSeriesTitleHint = (candidates: string[]): boolean => candidates.some((candidate) => Boolean(hintMatch(candidate, "series")));

export interface ResolverStats {
  totalCandidates: number;
  manualOverride: number;
  localCacheHits: number;
  localCacheMisses: number;
  aliasHits: number;
  knownHints: number;
  tmdbRequests: number;
  tmdbSuccesses: number;
  tmdbFailures: number;
  tmdbLowConfidenceRejects: number;
  staleFailureRetries: number;
  unresolved: number;
}

interface MatchContext {
  resolverVersion: number;
  parserVersion: number;
  aliasSignature: string;
  overridesSignature: string;
  tmdbEnabled: boolean;
  authMode?: string;
}

export class MetadataMatcher {
  private readonly tmdb: TmdbClient;
  private readonly tmdbEnabled: boolean;
  private readonly authMode: "auto" | "v3" | "bearer";
  private readonly stats: ResolverStats = {
    totalCandidates: 0,
    manualOverride: 0,
    localCacheHits: 0,
    localCacheMisses: 0,
    aliasHits: 0,
    knownHints: 0,
    tmdbRequests: 0,
    tmdbSuccesses: 0,
    tmdbFailures: 0,
    tmdbLowConfidenceRejects: 0,
    staleFailureRetries: 0,
    unresolved: 0
  };

  constructor(
    tmdbApiKey?: string,
    private readonly minimumConfidence = 0.58,
    tmdbAuthMode: "auto" | "v3" | "bearer" = "auto",
    private readonly strictness: ResolverStrictness = "balanced"
  ) {
    this.tmdbEnabled = Boolean(tmdbApiKey);
    this.authMode = tmdbAuthMode;
    this.tmdb = new TmdbClient(tmdbApiKey, tmdbAuthMode);
  }

  getStats(): ResolverStats {
    return { ...this.stats };
  }

  /** The TMDB auth style in effect, for debug reporting. */
  getTmdbAuthMode(): "v3" | "bearer" {
    return this.tmdb.getAuthMode();
  }

  private context(): MatchContext {
    return {
      resolverVersion: RESOLVER_VERSION,
      parserVersion: PARSER_VERSION,
      aliasSignature: aliasSignature(),
      overridesSignature: overridesSignature(),
      tmdbEnabled: this.tmdbEnabled,
      authMode: this.authMode
    };
  }

  /** Effective confidence floor combining the configured minimum with the strictness preset. */
  private get effectiveMinimum(): number {
    return Math.max(this.minimumConfidence, strictnessFloor[this.strictness]);
  }

  private cacheMetaFor(source: MetadataSource, imdbId: string | undefined, failureReason?: string): MetadataCacheMeta {
    const ctx = this.context();
    const nowIso = new Date().toISOString();
    return {
      resolverVersion: ctx.resolverVersion,
      parserVersion: ctx.parserVersion,
      aliasSignature: ctx.aliasSignature,
      overridesSignature: ctx.overridesSignature,
      tmdbEnabled: ctx.tmdbEnabled,
      authMode: ctx.authMode,
      source,
      matchedAt: imdbId ? nowIso : undefined,
      failedAt: imdbId ? undefined : nowIso,
      failureReason: imdbId ? undefined : failureReason
    };
  }

  /** Decide whether a cached row can be reused, or must be re-resolved (stale). */
  private cacheUsability(cached: MetadataMatch, ctx: MatchContext): "success" | "fresh-failure" | "stale" {
    const meta = cached.cacheMeta;
    const sameCore = Boolean(meta && meta.resolverVersion === ctx.resolverVersion && meta.parserVersion === ctx.parserVersion);
    if (cached.imdbId) return sameCore ? "success" : "stale";
    if (!meta) return "stale"; // legacy failure with no provenance → always retry
    const sameSignals =
      sameCore &&
      meta.aliasSignature === ctx.aliasSignature &&
      meta.overridesSignature === ctx.overridesSignature &&
      meta.tmdbEnabled === ctx.tmdbEnabled &&
      (meta.authMode ?? "") === (ctx.authMode ?? "");
    const withinTtl = meta.failedAt ? Date.now() - Date.parse(meta.failedAt) < FAILURE_TTL_MS : false;
    return sameSignals && withinTtl ? "fresh-failure" : "stale";
  }

  /**
   * Merge a known hint, the best TMDB result, and any alias into a single match.
   * Known hints stay helper-level: TMDB can enrich or override their metadata, but a
   * confirmed hint still contributes a reliable IMDb id.
   */
  private combine(
    localHint: MetadataMatch | undefined,
    bestTmdb: MetadataMatch | undefined,
    alias: ReturnType<typeof resolveAlias>,
    parsed: ParsedRelease
  ): { match?: MetadataMatch; source: MetadataSource } {
    const tmdbConfident = Boolean(bestTmdb && bestTmdb.imdbId && bestTmdb.confidence >= this.effectiveMinimum);

    if (localHint) {
      if (tmdbConfident && bestTmdb) {
        const sameEntity =
          (Boolean(bestTmdb.imdbId) && Boolean(localHint.imdbId) && bestTmdb.imdbId === localHint.imdbId) ||
          (similarityScore(localHint.title, bestTmdb.title) >= 0.9 && yearCompatible(bestTmdb, localHint.year, parsed.typeHint));
        if (sameEntity) {
          // Same title: keep a reliable IMDb id but take TMDB's richer metadata/poster/genres.
          return {
            match: {
              ...bestTmdb,
              imdbId: bestTmdb.imdbId ?? localHint.imdbId,
              confidence: Math.max(bestTmdb.confidence, localHint.confidence),
              matchReason: `Known hint confirmed and enriched by TMDB (${bestTmdb.matchReason ?? "tmdb"})`
            },
            source: "known-hint"
          };
        }
        return { match: bestTmdb, source: alias ? "alias" : "tmdb" };
      }
      // TMDB not confident → the curated hint id carries the match.
      return { match: localHint, source: "known-hint" };
    }

    if (tmdbConfident && bestTmdb) return { match: bestTmdb, source: alias ? "alias" : "tmdb" };

    // Alias may carry an explicit IMDb id as a last resort when TMDB could not resolve.
    if (alias?.imdbId) {
      return {
        match: {
          provider: "manual",
          imdbId: alias.imdbId,
          title: alias.canonicalTitle,
          year: alias.year ?? parsed.year,
          genres: [],
          confidence: 0.8,
          matchReason: `Alias direct IMDb id (${alias.alias})`
        },
        source: "alias"
      };
    }
    return { match: undefined, source: "none" };
  }

  /** Confidence/ambiguity gate (Task 10). Never accept a match without an IMDb id. */
  private passesStrictness(match: MetadataMatch, parsed: ParsedRelease): boolean {
    if (!match.imdbId) return false;
    if (match.confidence < this.effectiveMinimum) return false;

    const normalized = normalizeText(parsed.cleanTitle);
    const wordCount = normalized ? normalized.split(" ").length : 0;
    const currentYear = new Date().getFullYear();

    if (this.strictness !== "aggressive") {
      // Reject weak single short-word titles with no year unless the match is very strong.
      if (wordCount <= 1 && normalized.length <= 4 && !parsed.year && match.confidence < 0.9) return false;
      // Reject future/unreleased ambiguous titles unless the match is strong.
      if (match.year && match.year > currentYear + 1 && match.confidence < 0.85) return false;
    }
    if (this.strictness === "strict" && parsed.typeHint === "movie" && !parsed.year && match.confidence < 0.9) {
      return false;
    }
    return true;
  }

  async match(parsed: ParsedRelease): Promise<MetadataMatch> {
    this.stats.totalCandidates += 1;
    const ctx = this.context();
    const attempts: ResolverAttempt[] = [];

    // 1) Manual override handling (Task C). Only a VALID IMDb id (or a tmdbId we can resolve)
    //    short-circuits; a title-only/placeholder override is downgraded to an alias hint.
    const override = loadOverrides().find((entry) => normalizeText(parsed.raw).includes(normalizeText(entry.match)));
    let overrideStatus: MetadataMatch["overrideStatus"];
    let overrideTitleHint: string | undefined;
    if (override?.hide) {
      this.stats.manualOverride += 1;
      return {
        provider: "manual",
        source: "manual",
        overrideStatus: "hidden",
        title: override.title ?? parsed.cleanTitle,
        year: override.year ?? parsed.year,
        overview: "Manual BoxShelf override hides this item from normal matching.",
        genres: [],
        confidence: 0,
        matchReason: "Manual hide override",
        resolverAttempts: [{ resolver: "manual_override", query: override.match, reason: "Hidden by manual override" }]
      };
    }
    if (override) {
      if (isValidImdbId(override.imdbId)) {
        this.stats.manualOverride += 1;
        return {
          provider: "manual",
          source: "manual",
          overrideStatus: "applied",
          cacheMeta: this.cacheMetaFor("manual", override.imdbId),
          tmdbId: override.tmdbId,
          imdbId: override.imdbId,
          title: override.title ?? parsed.cleanTitle,
          year: override.year ?? parsed.year,
          overview: "Manual BoxShelf override.",
          poster: "https://placehold.co/500x750/1f2937/f8fafc?text=BoxShelf",
          background: "https://placehold.co/1280x720/111827/f8fafc?text=BoxShelf",
          genres: [],
          confidence: 0.9,
          matchReason: "Manual override (valid IMDb id)",
          resolverAttempts: [{ resolver: "manual_override", query: override.match, chosen: override.title, imdbId: override.imdbId, confidence: 0.9, reason: "Override matched with a valid IMDb id" }]
        };
      }
      // No valid IMDb id, but a tmdbId can resolve one directly.
      if (override.tmdbId && this.tmdbEnabled) {
        const resolvedImdb = await this.tmdb.resolveImdbFromTmdbId(override.type ?? parsed.typeHint, override.tmdbId).catch(() => undefined);
        if (isValidImdbId(resolvedImdb)) {
          this.stats.manualOverride += 1;
          return {
            provider: "manual",
            source: "manual",
            overrideStatus: "applied_via_tmdb_id",
            cacheMeta: this.cacheMetaFor("manual", resolvedImdb),
            tmdbId: override.tmdbId,
            imdbId: resolvedImdb,
            title: override.title ?? parsed.cleanTitle,
            year: override.year ?? parsed.year,
            genres: [],
            confidence: 0.9,
            matchReason: `Manual override tmdbId ${override.tmdbId} resolved to ${resolvedImdb}`,
            resolverAttempts: [{ resolver: "manual_override", query: override.match, chosen: override.title, imdbId: resolvedImdb, confidence: 0.9, reason: "Override tmdbId resolved to IMDb id via TMDB" }]
          };
        }
      }
      // Downgrade: use the override title as a canonical hint and keep resolving through TMDB/alias.
      overrideTitleHint = override.title;
      overrideStatus = override.title ? "used_as_alias_hint" : "ignored_invalid_imdb";
      attempts.push({
        resolver: "manual_override",
        query: override.match,
        chosen: override.title,
        reason: override.title
          ? `Override had no valid IMDb id; using title "${override.title}" as a canonical hint`
          : "Override ignored: no valid IMDb id and no title"
      });
    }

    const key = `${parsed.typeHint}:${normalizeText(parsed.cleanTitle)}:${parsed.year ?? ""}`;

    // 2) Version-aware cache (Task 5).
    const cached = getMetadataMatch(key);
    if (cached) {
      const usability = this.cacheUsability(cached, ctx);
      if (usability === "success") {
        this.stats.localCacheHits += 1;
        return { ...cached, source: "cache", resolverAttempts: [{ resolver: "local_cache", query: key, chosen: cached.title, imdbId: cached.imdbId, confidence: cached.confidence, reason: "Cached IMDb match" }] };
      }
      if (usability === "fresh-failure") {
        this.stats.localCacheHits += 1;
        return { ...cached, source: "cache", resolverAttempts: [{ resolver: "local_cache", query: key, reason: `Cached failure still fresh: ${cached.cacheMeta?.failureReason ?? "no confident match"}` }] };
      }
      if (!cached.imdbId) this.stats.staleFailureRetries += 1;
      attempts.push({ resolver: "local_cache", query: key, reason: "Cached failure was stale; retrying" });
    } else {
      attempts.push({ resolver: "local_cache", query: key, reason: "No cached match" });
    }
    this.stats.localCacheMisses += 1;

    // An override title (downgraded to a hint) leads the candidate list so it drives alias + TMDB.
    const candidates = [...new Set([overrideTitleHint, parsed.cleanTitle, ...parsed.titleCandidates].filter(Boolean) as string[])];

    // 3) Alias provider → canonical title feeds TMDB (Task 3).
    const alias = resolveAlias(candidates, parsed.typeHint);
    let searchCandidates = candidates;
    let searchYear = parsed.year;
    if (alias) {
      this.stats.aliasHits += 1;
      searchCandidates = [...new Set([alias.canonicalTitle, ...candidates])];
      if (!searchYear && alias.year) searchYear = alias.year;
      attempts.push({ resolver: "alias", query: alias.alias, chosen: alias.canonicalTitle, imdbId: alias.imdbId, reason: `Alias -> ${alias.canonicalTitle}${alias.language ? ` (${alias.language})` : ""}` });
    }
    // Task D: for a series with a known season, parsedYear is the episode/release year (not the
    // show debut) — don't let it filter or penalize the show match.
    if (parsed.typeHint === "series" && parsed.season) searchYear = undefined;

    // 4) Known hints (helper level, Task 4).
    const localHint = searchCandidates.map((candidate) => hintMatch(candidate, parsed.typeHint, searchYear)).find(Boolean);
    if (localHint) {
      this.stats.knownHints += 1;
      attempts.push({ resolver: "known_hints", query: searchCandidates.join(" | "), chosen: localHint.title, imdbId: localHint.imdbId, confidence: localHint.confidence, reason: localHint.matchReason ?? "Known title hint" });
    }

    // 5) TMDB search across candidates (incl. alias canonical title).
    const tmdbMatches = (
      await Promise.all(
        searchCandidates.map((candidate) => {
          if (this.tmdbEnabled) this.stats.tmdbRequests += 1;
          return this.tmdb.search(parsed.typeHint, candidate, searchYear).catch((error) => {
            if (this.tmdbEnabled) this.stats.tmdbFailures += 1;
            attempts.push({ resolver: parsed.typeHint === "movie" ? "tmdb_movie" : "tmdb_tv", query: candidate, reason: error instanceof Error ? error.message : "TMDB lookup failed" });
            return undefined;
          });
        })
      )
    ).filter((candidate): candidate is MetadataMatch => Boolean(candidate));
    if (this.tmdbEnabled && tmdbMatches.length) this.stats.tmdbSuccesses += 1;
    const bestTmdb = tmdbMatches.sort((a, b) => b.confidence - a.confidence)[0];
    const tmdbResults = tmdbMatches.flatMap((candidate) => candidate.results ?? [{ title: candidate.title, year: candidate.year, imdbId: candidate.imdbId, confidence: candidate.confidence, reason: candidate.matchReason }]);
    attempts.push({
      resolver: parsed.typeHint === "movie" ? "tmdb_movie" : "tmdb_tv",
      query: searchCandidates.join(" | "),
      resultsConsidered: tmdbResults.slice(0, 8),
      chosen: bestTmdb?.title,
      imdbId: bestTmdb?.imdbId,
      confidence: bestTmdb?.confidence,
      reason: this.tmdbEnabled ? "TMDB resolver attempted" : "TMDB helper disabled"
    });

    // 6) Combine (Task 4) then 7) strictness gate (Task 10).
    const combined = this.combine(localHint, bestTmdb, alias, parsed);
    const accepted = combined.match && this.passesStrictness(combined.match, parsed) ? combined.match : undefined;
    if (!accepted && bestTmdb?.imdbId && bestTmdb.confidence < this.effectiveMinimum) this.stats.tmdbLowConfidenceRejects += 1;

    if (accepted) {
      const finalMatch: MetadataMatch = {
        ...accepted,
        attempted: this.tmdbEnabled,
        source: combined.source,
        overrideStatus,
        cacheMeta: this.cacheMetaFor(combined.source, accepted.imdbId),
        results: accepted.results ?? tmdbResults.slice(0, 8),
        resolverAttempts: attempts
      };
      saveMetadataMatch(key, finalMatch);
      return finalMatch;
    }

    // Unresolved fallback.
    this.stats.unresolved += 1;
    const failureReason = !this.tmdbEnabled
      ? "TMDB helper disabled"
      : bestTmdb?.imdbId
        ? `Best TMDB match below ${this.strictness} threshold (${bestTmdb.confidence.toFixed(2)} < ${this.effectiveMinimum.toFixed(2)})`
        : bestTmdb
          ? "TMDB result had no external IMDb ID"
          : "No confident TMDB/Cinemeta IMDb match";
    const fallback: MetadataMatch = {
      provider: "none",
      source: "none",
      overrideStatus,
      cacheMeta: this.cacheMetaFor("none", undefined, failureReason),
      title: parsed.cleanTitle || parsed.raw,
      year: parsed.year,
      overview: `Needs fixing. Candidates: ${parsed.titleCandidates.join(", ") || parsed.cleanTitle}. ${failureReason}. Add a title alias or manual override if this should map to an IMDb ID.`,
      poster: `https://placehold.co/500x750/27272a/f8fafc?text=${encodeURIComponent(`${parsed.typeHint === "series" ? "Series" : "Movie"}\nNeeds Fixing\n${parsed.cleanTitle.slice(0, 32)}`)}`,
      background: `https://placehold.co/1280x720/18181b/f8fafc?text=${encodeURIComponent(`Needs Fixing - ${parsed.cleanTitle}`)}`,
      genres: [],
      confidence: bestTmdb ? Math.min(0.5, bestTmdb.confidence) : 0.2,
      attempted: this.tmdbEnabled,
      results: tmdbResults.slice(0, 8),
      matchReason: failureReason,
      resolverAttempts: attempts
    };
    saveMetadataMatch(key, fallback);
    return fallback;
  }
}
