import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TmdbClient } from "../tmdb/client.js";
import type { ManualOverride, MetadataMatch, ParsedRelease, ResolverAttempt } from "../types/domain.js";
import { getMetadataMatch, saveMetadataMatch } from "../db/cache.js";
import { normalizeText } from "../utils/similarity.js";

const overridesPath = join(process.cwd(), "config", "manual-overrides.json");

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
  knownHints: number;
  tmdbRequests: number;
  tmdbSuccesses: number;
  tmdbFailures: number;
  unresolved: number;
}

export class MetadataMatcher {
  private readonly tmdb: TmdbClient;
  private readonly tmdbEnabled: boolean;
  private readonly stats: ResolverStats = {
    totalCandidates: 0,
    manualOverride: 0,
    localCacheHits: 0,
    localCacheMisses: 0,
    knownHints: 0,
    tmdbRequests: 0,
    tmdbSuccesses: 0,
    tmdbFailures: 0,
    unresolved: 0
  };

  constructor(tmdbApiKey?: string, private readonly minimumConfidence = 0.58, tmdbAuthMode: "auto" | "v3" | "bearer" = "auto") {
    this.tmdbEnabled = Boolean(tmdbApiKey);
    this.tmdb = new TmdbClient(tmdbApiKey, tmdbAuthMode);
  }

  getStats(): ResolverStats {
    return { ...this.stats };
  }

  /** The TMDB auth style in effect, for debug reporting. */
  getTmdbAuthMode(): "v3" | "bearer" {
    return this.tmdb.getAuthMode();
  }

  async match(parsed: ParsedRelease): Promise<MetadataMatch> {
    this.stats.totalCandidates += 1;
    const attempts: ResolverAttempt[] = [];
    const override = loadOverrides().find((entry) => normalizeText(parsed.raw).includes(normalizeText(entry.match)));
    if (override?.hide) {
      this.stats.manualOverride += 1;
      return {
        provider: "manual",
        title: override.title ?? parsed.cleanTitle,
        year: override.year ?? parsed.year,
        overview: "Manual BoxShelf override hides this item from normal matching.",
        genres: [],
        confidence: 0,
        matchReason: "Manual hide override",
        resolverAttempts: [{ resolver: "manual_override", query: override.match, reason: "Hidden by manual override" }]
      };
    }
    if (override?.title || override?.imdbId) {
      this.stats.manualOverride += 1;
      return {
        provider: "manual",
        tmdbId: override.tmdbId,
        imdbId: override.imdbId,
        title: override.title ?? parsed.cleanTitle,
        year: override.year ?? parsed.year,
        overview: "Manual BoxShelf override. Add more details by improving the TMDB match or override file.",
        poster: "https://placehold.co/500x750/1f2937/f8fafc?text=BoxShelf",
        background: "https://placehold.co/1280x720/111827/f8fafc?text=BoxShelf",
        genres: [],
        confidence: 0.9,
        matchReason: "Manual override",
        resolverAttempts: [{ resolver: "manual_override", query: override.match, chosen: override.title, imdbId: override.imdbId, confidence: 0.9, reason: "Manual override matched raw name" }]
      };
    }

    const key = `${parsed.typeHint}:${normalizeText(parsed.cleanTitle)}:${parsed.year ?? ""}`;
    const cached = getMetadataMatch(key);
    if (cached?.imdbId) {
      this.stats.localCacheHits += 1;
      return { ...cached, resolverAttempts: [{ resolver: "local_cache", query: key, chosen: cached.title, imdbId: cached.imdbId, confidence: cached.confidence, reason: "Cached IMDb match" }] };
    }
    this.stats.localCacheMisses += 1;
    attempts.push({ resolver: "local_cache", query: key, reason: cached ? "Cached miss was not confident" : "No cached match" });

    const candidates = [...new Set([parsed.cleanTitle, ...parsed.titleCandidates])].filter(Boolean);
    const localHint = candidates.map((candidate) => hintMatch(candidate, parsed.typeHint, parsed.year)).find(Boolean);
    if (localHint) {
      this.stats.knownHints += 1;
      attempts.push({ resolver: "known_hints", query: candidates.join(" | "), chosen: localHint.title, imdbId: localHint.imdbId, confidence: localHint.confidence, reason: localHint.matchReason ?? "Known title hint" });
    }
    const tmdbMatches = (
      await Promise.all(
        candidates.map((candidate) => {
          if (this.tmdbEnabled) this.stats.tmdbRequests += 1;
          return this.tmdb.search(parsed.typeHint, candidate, parsed.year).catch((error) => {
            if (this.tmdbEnabled) this.stats.tmdbFailures += 1;
            attempts.push({ resolver: parsed.typeHint === "movie" ? "tmdb_movie" : "tmdb_tv", query: candidate, reason: error instanceof Error ? error.message : "TMDB lookup failed" });
            return undefined;
          });
        })
      )
    ).filter((candidate): candidate is MetadataMatch => Boolean(candidate));
    if (this.tmdbEnabled && tmdbMatches.length) this.stats.tmdbSuccesses += 1;
    const match = localHint ?? tmdbMatches.sort((a, b) => b.confidence - a.confidence)[0];
    const tmdbResults = tmdbMatches.flatMap((candidate) => candidate.results ?? [{ title: candidate.title, year: candidate.year, imdbId: candidate.imdbId, confidence: candidate.confidence, reason: candidate.matchReason }]);
    attempts.push({
      resolver: parsed.typeHint === "movie" ? "tmdb_movie" : "tmdb_tv",
      query: candidates.join(" | "),
      resultsConsidered: tmdbResults.slice(0, 8),
      chosen: tmdbMatches[0]?.title,
      imdbId: tmdbMatches[0]?.imdbId,
      confidence: tmdbMatches[0]?.confidence,
      reason: this.tmdbEnabled ? "TMDB resolver attempted" : "TMDB helper disabled"
    });
    const fallback: MetadataMatch = {
      provider: "none",
      title: parsed.cleanTitle || parsed.raw,
      year: parsed.year,
      overview: `Needs fixing. Candidates: ${parsed.titleCandidates.join(", ") || parsed.cleanTitle}. ${this.tmdbEnabled ? "TMDB did not return a confident IMDb ID." : "TMDB helper is disabled."} Add a manual override if this should map to an IMDb ID.`,
      poster: `https://placehold.co/500x750/27272a/f8fafc?text=${encodeURIComponent(`${parsed.typeHint === "series" ? "Series" : "Movie"}\nNeeds Fixing\n${parsed.cleanTitle.slice(0, 32)}`)}`,
      background: `https://placehold.co/1280x720/18181b/f8fafc?text=${encodeURIComponent(`Needs Fixing - ${parsed.cleanTitle}`)}`,
      genres: [],
      confidence: 0.2,
      attempted: this.tmdbEnabled,
      results: tmdbResults.slice(0, 8),
      matchReason: this.tmdbEnabled ? "No confident TMDB/Cinemeta IMDb match" : "TMDB helper disabled",
      resolverAttempts: attempts
    };

    const finalMatch = match && match.confidence >= this.minimumConfidence ? { ...match, attempted: this.tmdbEnabled, results: match.results ?? tmdbResults.slice(0, 8), resolverAttempts: attempts } : fallback;
    if (finalMatch.provider === "none") this.stats.unresolved += 1;
    saveMetadataMatch(key, finalMatch);
    return finalMatch;
  }
}
