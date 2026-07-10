export type MediaType = "movie" | "series";
export type TorBoxSource = "torrent" | "nzb" | "usenet";

export interface TorBoxFile {
  fileId: string;
  fileName: string;
  fileSize?: number;
  path?: string;
}

export interface NormalizedTorBoxItem {
  torboxItemId: string;
  source: TorBoxSource;
  rawName: string;
  addedAt?: string;
  createdAt?: string;
  size?: number;
  status?: string;
  cached?: boolean;
  ready?: boolean;
  playable?: boolean;
  /** TorBox AirLock protection. undefined = the API did not expose an AirLock field for this item. */
  airlock?: boolean;
  airlockSource?: "field" | "tag" | "endpoint" | "unknown";
  airlockReason?: string;
  files: TorBoxFile[];
  tags: string[];
}

export interface ParsedRelease {
  raw: string;
  title: string;
  cleanTitle: string;
  year?: number;
  typeHint: MediaType;
  season?: number;
  episode?: number;
  episodeTitle?: string;
  titleCandidates: string[];
  externalParser?: {
    title?: string;
    year?: number;
    seasons?: number[];
    episodes?: number[];
    resolution?: string;
    quality?: string;
    codec?: string;
    group?: string;
    audio?: string[];
    languages?: string[];
  };
  isAnime: boolean;
  isCollection: boolean;
  isSeasonPack: boolean;
  qualityTags: string[];
  languageTags: string[];
  codecTags: string[];
  sourceTags: string[];
  tags: string[];
}

export type MetadataSource = "tmdb" | "cache" | "manual" | "alias" | "known-hint" | "none";

/** Versioning/provenance persisted with each cached match so stale failures can be invalidated. */
export interface MetadataCacheMeta {
  resolverVersion: number;
  parserVersion: number;
  aliasSignature: string;
  overridesSignature: string;
  tmdbEnabled: boolean;
  authMode?: string;
  source: MetadataSource;
  matchedAt?: string;
  failedAt?: string;
  failureReason?: string;
}

export interface MetadataMatch {
  provider: "tmdb" | "fixture" | "manual" | "none";
  tmdbId?: number;
  imdbId?: string;
  title: string;
  originalTitle?: string;
  year?: number;
  overview?: string;
  poster?: string;
  background?: string;
  genres: string[];
  confidence: number;
  matchReason?: string;
  attempted?: boolean;
  /** Finer-grained provenance than `provider`; drives debug categorization. */
  source?: MetadataSource;
  /** How a manual override was treated (valid win, ignored placeholder, downgraded to a hint, hidden). */
  overrideStatus?: "applied" | "applied_via_tmdb_id" | "ignored_invalid_imdb" | "used_as_alias_hint" | "hidden";
  cacheMeta?: MetadataCacheMeta;
  results?: Array<{ title: string; year?: number; imdbId?: string; confidence: number; reason?: string }>;
  resolverAttempts?: ResolverAttempt[];
}

export interface StreamMapping {
  entryId: string;
  torboxItemId: string;
  source: TorBoxSource;
  fileId?: string;
  fileName?: string;
  /** Per-file byte size, so pack episodes show their own size rather than the whole-pack total. */
  size?: number;
  /** The source TorBox item is AirLock-protected. */
  airlock?: boolean;
  season?: number;
  episode?: number;
}

export interface MediaEntry {
  id: string;
  customId: string;
  imdbId?: string;
  type: MediaType;
  title: string;
  rawName: string;
  year?: number;
  poster?: string;
  background?: string;
  overview?: string;
  genres: string[];
  tags: string[];
  addedAt?: string;
  size?: number;
  source: TorBoxSource;
  torboxItemId: string;
  fileId?: string;
  fileName?: string;
  qualityTags: string[];
  confidence: number;
  needsFixing: boolean;
  metadataSource: "cinemeta" | "boxshelf";
  /** True when any contributing TorBox item/stream mapping is AirLock-protected. */
  airlock?: boolean;
  videos?: EpisodeVideo[];
  streamMappings: StreamMapping[];
  diagnostics?: {
    parsedTitle?: string;
    parsedYear?: number;
    parsedSeason?: number;
    parsedEpisode?: number;
    parsedEpisodeTitle?: string;
    titleSource?: "parent" | "file" | "folder" | "alias" | "decoded" | "combined";
    sourceSelectionReason?: string;
    overrideStatus?: "applied" | "applied_via_tmdb_id" | "ignored_invalid_imdb" | "used_as_alias_hint" | "hidden";
    titleCandidates?: string[];
    tmdbSearchAttempted?: boolean;
    tmdbResults?: Array<{ title: string; year?: number; imdbId?: string; confidence: number; reason?: string }>;
    bestMatch?: string;
    probablyFixableWithTmdb?: boolean;
    resolverAttempts?: ResolverAttempt[];
    finalState?: IndexState;
    failureReason?: string;
    inferredEpisodeOrder?: boolean;
  };
}

export type IndexState =
  | "matched_movie"
  | "matched_series"
  | "matched_anime_movie"
  | "matched_anime_series"
  | "unresolved_probably_matchable"
  | "needs_manual_review"
  | "ignored_non_media"
  | "ignored_sample"
  | "ignored_trailer"
  | "ignored_extra"
  | "ignored_software_resource"
  | "hidden_by_override";

export interface ResolverAttempt {
  resolver: string;
  query: string;
  resultsConsidered?: Array<{ title: string; year?: number; imdbId?: string; confidence: number; reason?: string }>;
  chosen?: string;
  imdbId?: string;
  confidence?: number;
  reason: string;
}

export interface EpisodeVideo {
  id: string;
  title: string;
  season: number;
  episode: number;
  released?: string;
  overview?: string;
  thumbnail?: string;
  fileId?: string;
  fileName?: string;
  size?: number;
}

export interface ManualOverride {
  match: string;
  type?: MediaType;
  tmdbId?: number;
  imdbId?: string;
  year?: number;
  title?: string;
  season?: number;
  episode?: number;
  fileId?: string;
  hide?: boolean;
  show?: boolean;
  forceType?: MediaType;
}
