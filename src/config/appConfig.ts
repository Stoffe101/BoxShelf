import { db } from "../db/client.js";
import { env } from "./env.js";

export const version = "0.1.4";

export const allCatalogIds = [
  "movies",
  "series",
  "anime-movies",
  "anime-series",
  "recent-movies",
  "recent-series",
  "4k-hdr-movies",
  "4k-hdr-series",
  "remux-movies",
  "airlock-movies",
  "airlock-series",
  "needs-fixing-movies",
  "needs-fixing-series"
] as const;

export const normalCatalogIds = [
  "movies",
  "series",
  "anime-movies",
  "anime-series",
  "recent-movies",
  "recent-series",
  "4k-hdr-movies",
  "4k-hdr-series",
  "remux-movies",
  "airlock-movies",
  "airlock-series"
] as const;

export const debugCatalogIds = ["needs-fixing-movies", "needs-fixing-series"] as const;

// Catalogs introduced after older saved configs; additively enabled on version upgrade so existing
// users get them without losing their own catalog selections.
const catalogsAddedInThisVersion = ["airlock-movies", "airlock-series"] as const;

const legacyCatalogIdMap: Record<string, string> = {
  "boxshelf-movies": "movies",
  "boxshelf-series": "series",
  "boxshelf-anime-movies": "anime-movies",
  "boxshelf-anime-series": "anime-series",
  "boxshelf-recent-movies": "recent-movies",
  "boxshelf-recent-series": "recent-series",
  "boxshelf-4k-hdr-movies": "4k-hdr-movies",
  "boxshelf-4k-hdr-series": "4k-hdr-series",
  "boxshelf-remux-movies": "remux-movies",
  "boxshelf-airlock-movies": "airlock-movies",
  "boxshelf-airlock-series": "airlock-series",
  "boxshelf-needs-fixing-movies": "needs-fixing-movies",
  "boxshelf-needs-fixing-series": "needs-fixing-series"
};

export const allFilterTags = ["4K", "1080p", "720p", "HDR", "Dolby Vision", "REMUX", "BluRay", "WEB-DL", "Subbed", "Dubbed"] as const;

export interface AppConfig {
  configVersion: string;
  torboxApiKey?: string;
  tmdbApiKey?: string;
  sources: { torrents: boolean; usenet: boolean };
  mode: "fixture" | "real";
  metadata: {
    cinemetaFirst: boolean;
    tmdbHelper: boolean;
    tmdbAuthMode: "auto" | "v3" | "bearer";
    boxshelfMetaForUnmatchedOnly: boolean;
  };
  enabledCatalogs: string[];
  enabledFilters: string[];
  matching: {
    minimumConfidence: number;
    resolverStrictness: "strict" | "balanced" | "aggressive";
    showLowConfidenceInNormalCatalogs: boolean;
    unmatchedOnlyInNeedsFixing: boolean;
  };
  indexing: {
    minimumVideoFileSizeMb: number;
    ignoreSamplesExtras: boolean;
    showIgnoredInDebug: boolean;
  };
  streamDisplay: {
    compact: boolean;
    showIcons: boolean;
    showRawReleaseName: boolean;
    showFileSize: boolean;
    showAudio: boolean;
    showCodec: boolean;
    showSource: boolean;
    showCachedStatus: boolean;
    showReleaseGroup: boolean;
    showLanguageTags: boolean;
    deduplicateIdenticalStreams: boolean;
    sortMode: "best" | "smallest" | "recent" | "source";
  };
  streamProxyMode: "auto" | "direct" | "proxy";
  catalogGrouping: "grouped" | "legacy";
  cacheTtlMinutes: number;
}

const defaultConfig = (): AppConfig => ({
  configVersion: version,
  torboxApiKey: env.TORBOX_API_KEY,
  tmdbApiKey: env.TMDB_API_KEY,
  sources: { torrents: true, usenet: true },
  mode: env.USE_FIXTURES ? "fixture" : "real",
  metadata: {
    cinemetaFirst: true,
    tmdbHelper: Boolean(env.TMDB_API_KEY),
    tmdbAuthMode: "auto",
    boxshelfMetaForUnmatchedOnly: true
  },
  enabledCatalogs: [...normalCatalogIds],
  enabledFilters: [...allFilterTags],
  matching: {
    minimumConfidence: 0.58,
    resolverStrictness: "balanced",
    showLowConfidenceInNormalCatalogs: false,
    unmatchedOnlyInNeedsFixing: true
  },
  indexing: {
    minimumVideoFileSizeMb: 150,
    ignoreSamplesExtras: true,
    showIgnoredInDebug: true
  },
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
    sortMode: "best"
  },
  streamProxyMode: "auto",
  catalogGrouping: "grouped",
  cacheTtlMinutes: env.CACHE_TTL_MINUTES
});

const maskKey = (key?: string) => {
  if (!key) return undefined;
  const last = key.slice(-4);
  return `${key.slice(0, 2)}_****${last}`;
};

export const sanitizeConfig = (input: Partial<AppConfig>): AppConfig => {
  const base = defaultConfig();
  // Preserve the user's saved catalog selections (mapping any legacy ids). Never discard them.
  const savedCatalogs = input.enabledCatalogs && input.enabledCatalogs.length ? input.enabledCatalogs : undefined;
  const enabledCatalogs = (savedCatalogs ?? base.enabledCatalogs)
    .map((id) => legacyCatalogIdMap[id] ?? id)
    .filter((id) => allCatalogIds.includes(id as (typeof allCatalogIds)[number]));
  // On upgrade from an older config, additively enable newly-introduced catalogs (e.g. AirLock)
  // without removing any of the user's existing choices.
  if (savedCatalogs && input.configVersion !== version) {
    for (const id of catalogsAddedInThisVersion) {
      if (!enabledCatalogs.includes(id)) enabledCatalogs.push(id);
    }
  }
  const enabledFilters = (input.enabledFilters ?? base.enabledFilters).filter((tag) => allFilterTags.includes(tag as (typeof allFilterTags)[number]));
  return {
    configVersion: version,
    torboxApiKey: input.torboxApiKey || base.torboxApiKey,
    tmdbApiKey: input.tmdbApiKey || base.tmdbApiKey,
    sources: {
      torrents: input.sources?.torrents ?? base.sources.torrents,
      usenet: input.sources?.usenet ?? base.sources.usenet
    },
    mode: input.mode === "real" ? "real" : "fixture",
    metadata: {
      cinemetaFirst: input.metadata?.cinemetaFirst ?? true,
      tmdbHelper: input.metadata?.tmdbHelper ?? Boolean(input.tmdbApiKey || base.tmdbApiKey),
      tmdbAuthMode: input.metadata?.tmdbAuthMode === "v3" || input.metadata?.tmdbAuthMode === "bearer" ? input.metadata.tmdbAuthMode : "auto",
      boxshelfMetaForUnmatchedOnly: input.metadata?.boxshelfMetaForUnmatchedOnly ?? true
    },
    enabledCatalogs,
    enabledFilters,
    matching: {
      minimumConfidence: Math.min(0.99, Math.max(0.1, Number(input.matching?.minimumConfidence ?? base.matching.minimumConfidence))),
      resolverStrictness: input.matching?.resolverStrictness === "strict" || input.matching?.resolverStrictness === "aggressive" ? input.matching.resolverStrictness : "balanced",
      showLowConfidenceInNormalCatalogs: input.matching?.showLowConfidenceInNormalCatalogs ?? false,
      unmatchedOnlyInNeedsFixing: input.matching?.unmatchedOnlyInNeedsFixing ?? true
    },
    indexing: {
      minimumVideoFileSizeMb: Math.max(1, Number(input.indexing?.minimumVideoFileSizeMb ?? base.indexing.minimumVideoFileSizeMb)),
      ignoreSamplesExtras: input.indexing?.ignoreSamplesExtras ?? base.indexing.ignoreSamplesExtras,
      showIgnoredInDebug: input.indexing?.showIgnoredInDebug ?? base.indexing.showIgnoredInDebug
    },
    streamDisplay: {
      compact: input.streamDisplay?.compact ?? base.streamDisplay.compact,
      showIcons: input.streamDisplay?.showIcons ?? base.streamDisplay.showIcons,
      showRawReleaseName: input.streamDisplay?.showRawReleaseName ?? base.streamDisplay.showRawReleaseName,
      showFileSize: input.streamDisplay?.showFileSize ?? base.streamDisplay.showFileSize,
      showAudio: input.streamDisplay?.showAudio ?? base.streamDisplay.showAudio,
      showCodec: input.streamDisplay?.showCodec ?? base.streamDisplay.showCodec,
      showSource: input.streamDisplay?.showSource ?? base.streamDisplay.showSource,
      showCachedStatus: input.streamDisplay?.showCachedStatus ?? base.streamDisplay.showCachedStatus,
      showReleaseGroup: input.streamDisplay?.showReleaseGroup ?? base.streamDisplay.showReleaseGroup,
      showLanguageTags: input.streamDisplay?.showLanguageTags ?? base.streamDisplay.showLanguageTags,
      deduplicateIdenticalStreams: input.streamDisplay?.deduplicateIdenticalStreams ?? base.streamDisplay.deduplicateIdenticalStreams,
      sortMode: input.streamDisplay?.sortMode === "smallest" || input.streamDisplay?.sortMode === "recent" || input.streamDisplay?.sortMode === "source" ? input.streamDisplay.sortMode : "best"
    },
    streamProxyMode: input.streamProxyMode === "direct" || input.streamProxyMode === "proxy" ? input.streamProxyMode : "auto",
    catalogGrouping: input.catalogGrouping === "legacy" ? "legacy" : "grouped",
    cacheTtlMinutes: Math.max(1, Number(input.cacheTtlMinutes ?? base.cacheTtlMinutes))
  };
};

export const getSavedConfig = (): Partial<AppConfig> => {
  const row = db.prepare("SELECT payload_json FROM app_config WHERE key = 'main'").get() as { payload_json: string } | undefined;
  return row ? (JSON.parse(row.payload_json) as Partial<AppConfig>) : {};
};

export const getEffectiveConfig = (): AppConfig => sanitizeConfig(getSavedConfig());

export const saveConfig = (input: Partial<AppConfig>): AppConfig => {
  const current = getEffectiveConfig();
  const next = sanitizeConfig({
    ...current,
    ...input,
    sources: { ...current.sources, ...input.sources },
    metadata: { ...current.metadata, ...input.metadata },
    matching: { ...current.matching, ...input.matching }
    ,
    indexing: { ...current.indexing, ...input.indexing },
    streamDisplay: { ...current.streamDisplay, ...input.streamDisplay }
  });
  db.prepare("INSERT OR REPLACE INTO app_config (key, payload_json, updated_at) VALUES ('main', ?, ?)").run(JSON.stringify(next), new Date().toISOString());
  return next;
};

export const toPublicConfig = (config = getEffectiveConfig()) => ({
  version,
  torboxConfigured: Boolean(config.torboxApiKey),
  tmdbConfigured: Boolean(config.tmdbApiKey),
  torboxKeyMasked: maskKey(config.torboxApiKey),
  tmdbKeyMasked: maskKey(config.tmdbApiKey),
  mode: config.mode,
  sources: config.sources,
  metadata: {
    mode: "Cinemeta-first, TMDB fallback/helper",
    cinemetaFirst: config.metadata.cinemetaFirst,
    tmdbHelper: config.metadata.tmdbHelper && Boolean(config.tmdbApiKey),
    tmdbAuthMode: config.metadata.tmdbAuthMode,
    boxshelfMetaForUnmatchedOnly: config.metadata.boxshelfMetaForUnmatchedOnly
  },
  enabledCatalogs: config.enabledCatalogs,
  enabledFilters: config.enabledFilters,
  matching: config.matching,
  indexing: config.indexing,
  streamDisplay: config.streamDisplay,
  streamProxyMode: config.streamProxyMode,
  catalogGrouping: config.catalogGrouping,
  cacheTtlMinutes: config.cacheTtlMinutes
});
