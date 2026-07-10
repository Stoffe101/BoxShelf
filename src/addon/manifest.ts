import { getEffectiveConfig, version } from "../config/appConfig.js";
import type { AppConfig } from "../config/appConfig.js";
import type { MediaType } from "../types/domain.js";
import type { StremioCatalog, StremioManifest } from "../types/stremio.js";

export interface CatalogDefinition {
  id: string;
  legacyId: string;
  mediaType: MediaType;
  name: string;
  filters: string[];
  simpleExtras?: boolean;
}

export const catalogDefs: CatalogDefinition[] = [
  { id: "movies", legacyId: "boxshelf-movies", mediaType: "movie", name: "Movies", filters: ["4K", "1080p", "720p", "HDR", "Dolby Vision", "REMUX", "BluRay", "WEB-DL"] },
  { id: "series", legacyId: "boxshelf-series", mediaType: "series", name: "Series", filters: ["4K", "1080p", "720p", "HDR", "WEB-DL"] },
  { id: "anime-movies", legacyId: "boxshelf-anime-movies", mediaType: "movie", name: "Anime Movies", filters: ["4K", "1080p", "720p", "HDR", "BluRay", "WEB-DL", "Subbed", "Dubbed"] },
  { id: "anime-series", legacyId: "boxshelf-anime-series", mediaType: "series", name: "Anime Series", filters: ["4K", "1080p", "720p", "HDR", "WEB-DL", "Subbed", "Dubbed"] },
  { id: "recent-movies", legacyId: "boxshelf-recent-movies", mediaType: "movie", name: "Recently Added Movies", filters: [], simpleExtras: true },
  { id: "recent-series", legacyId: "boxshelf-recent-series", mediaType: "series", name: "Recently Added Series", filters: [], simpleExtras: true },
  { id: "4k-hdr-movies", legacyId: "boxshelf-4k-hdr-movies", mediaType: "movie", name: "4K / HDR Movies", filters: ["4K", "HDR", "Dolby Vision", "REMUX", "BluRay", "WEB-DL"] },
  { id: "4k-hdr-series", legacyId: "boxshelf-4k-hdr-series", mediaType: "series", name: "4K / HDR Series", filters: ["4K", "HDR", "WEB-DL"] },
  { id: "remux-movies", legacyId: "boxshelf-remux-movies", mediaType: "movie", name: "REMUX Movies", filters: ["4K", "HDR", "Dolby Vision", "BluRay"] },
  { id: "airlock-movies", legacyId: "boxshelf-airlock-movies", mediaType: "movie", name: "AirLock Movies", filters: ["4K", "1080p", "720p", "HDR", "REMUX", "BluRay", "WEB-DL"] },
  { id: "airlock-series", legacyId: "boxshelf-airlock-series", mediaType: "series", name: "AirLock Series", filters: ["4K", "1080p", "720p", "HDR", "WEB-DL"] },
  { id: "needs-fixing-movies", legacyId: "boxshelf-needs-fixing-movies", mediaType: "movie", name: "Needs Fixing Movies", filters: [], simpleExtras: true },
  { id: "needs-fixing-series", legacyId: "boxshelf-needs-fixing-series", mediaType: "series", name: "Needs Fixing Series", filters: [], simpleExtras: true }
];

export const resolveCatalogDefinition = (id: string): CatalogDefinition | undefined =>
  catalogDefs.find((catalog) => catalog.id === id || catalog.legacyId === id);

const searchable = [
  { name: "search", isRequired: false },
  { name: "skip", isRequired: false }
];

const extrasFor = (catalog: CatalogDefinition, config: AppConfig) => {
  if (catalog.simpleExtras) return searchable;
  const enabled = catalog.filters.filter((option) => config.enabledFilters.includes(option));
  return enabled.length
    ? [{ name: "search", isRequired: false }, { name: "genre", options: enabled, isRequired: false }, { name: "skip", isRequired: false }]
    : searchable;
};

const catalogForManifest = (catalog: CatalogDefinition, config: AppConfig): StremioCatalog => {
  if (config.catalogGrouping === "legacy") {
    return {
      type: catalog.mediaType,
      id: catalog.legacyId,
      name: `BoxShelf - ${catalog.name}`,
      extra: extrasFor(catalog, config)
    };
  }
  return {
    type: "BoxShelf",
    id: catalog.id,
    name: catalog.name,
    extra: extrasFor(catalog, config)
  };
};

export const getManifest = (config = getEffectiveConfig()): StremioManifest => ({
  id: "community.boxshelf",
  version,
  name: "BoxShelf",
  description: "A beautiful Stremio library for your TorBox media.",
  resources: [
    "catalog",
    { name: "meta", types: ["movie", "series"], idPrefixes: ["boxshelf:", "boxshelf-airlock-", "boxshelf-airlock:"] },
    { name: "stream", types: ["movie", "series"], idPrefixes: ["tt", "boxshelf:", "boxshelf-airlock-", "boxshelf-airlock:"] }
  ],
  types: ["movie", "series"],
  idPrefixes: ["tt", "boxshelf:", "boxshelf-airlock-", "boxshelf-airlock:"],
  catalogs: catalogDefs.filter((catalog) => config.enabledCatalogs.includes(catalog.id)).map((catalog) => catalogForManifest(catalog, config)),
  behaviorHints: {
    configurable: true,
    configurationRequired: false,
    adult: false,
    p2p: false
  }
});
