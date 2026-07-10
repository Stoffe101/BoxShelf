import { getEffectiveConfig } from "../config/appConfig.js";
import { getEntries } from "../db/cache.js";
import type { MediaEntry } from "../types/domain.js";
import type { StremioMetaPreview } from "../types/stremio.js";
import { normalizeText } from "../utils/similarity.js";
import { resolveCatalogDefinition } from "./manifest.js";
import { airlockMovieId, airlockSeriesId } from "./scopedIds.js";

interface CatalogArgs {
  type: string;
  id: string;
  extra?: Record<string, string | undefined>;
}

const hasAnyTag = (entry: MediaEntry, tags: string[]): boolean => tags.some((tag) => entry.tags.includes(tag));
const isNeedsFixingCatalog = (catalogId: string): boolean => catalogId === "needs-fixing-movies" || catalogId === "needs-fixing-series";

const matchesCatalog = (entry: MediaEntry, catalogId: string): boolean => {
  switch (catalogId) {
    case "movies":
      return entry.type === "movie";
    case "series":
      return entry.type === "series";
    case "anime-movies":
      return entry.type === "movie" && entry.tags.includes("Anime");
    case "anime-series":
      return entry.type === "series" && entry.tags.includes("Anime");
    case "recent-movies":
      return entry.type === "movie";
    case "recent-series":
      return entry.type === "series";
    case "4k-hdr-movies":
      return entry.type === "movie" && hasAnyTag(entry, ["4K", "HDR", "Dolby Vision"]);
    case "4k-hdr-series":
      return entry.type === "series" && hasAnyTag(entry, ["4K", "HDR", "Dolby Vision"]);
    case "remux-movies":
      return entry.type === "movie" && entry.tags.includes("REMUX");
    case "airlock-movies":
      return entry.type === "movie" && entry.airlock === true;
    case "airlock-series":
      return entry.type === "series" && entry.airlock === true;
    case "needs-fixing-movies":
      return entry.type === "movie" && (entry.needsFixing || entry.tags.includes("Needs Fixing"));
    case "needs-fixing-series":
      return entry.type === "series" && (entry.needsFixing || entry.tags.includes("Needs Fixing"));
    default:
      return false;
  }
};

const sortCatalog = (entries: MediaEntry[], catalogId: string): MediaEntry[] => {
  if (catalogId === "recent-movies" || catalogId === "recent-series") {
    return [...entries].sort((a, b) => (b.addedAt ?? "").localeCompare(a.addedAt ?? ""));
  }
  return entries;
};

const isAirlockCatalog = (catalogId: string): boolean => catalogId === "airlock-movies" || catalogId === "airlock-series";

// AirLock catalogs use scoped IDs so the stream endpoint can filter to AirLock-only streams.
const previewIdFor = (entry: MediaEntry, catalogId: string): string => {
  if (!isAirlockCatalog(catalogId)) return entry.id;
  return entry.type === "movie" ? airlockMovieId(entry.id) : airlockSeriesId(entry.id);
};

const toPreview = (entry: MediaEntry, catalogId: string): StremioMetaPreview => ({
  id: previewIdFor(entry, catalogId),
  type: entry.type,
  name: entry.title,
  poster: entry.poster,
  posterShape: "poster",
  background: entry.background,
  releaseInfo: entry.year ? String(entry.year) : undefined,
  genres: entry.genres.length ? entry.genres : entry.tags.slice(0, 4),
  description: entry.overview
});

export const handleCatalog = ({ type, id, extra = {} }: CatalogArgs) => {
  const config = getEffectiveConfig();
  const catalog = resolveCatalogDefinition(id);
  if (!catalog || !config.enabledCatalogs.includes(catalog.id)) return { metas: [], cacheMaxAge: 60 };
  if (config.catalogGrouping === "grouped" && type !== "BoxShelf") return { metas: [], cacheMaxAge: 60 };
  if (config.catalogGrouping === "legacy" && type !== catalog.mediaType) return { metas: [], cacheMaxAge: 60 };

  let entries = getEntries()
    .filter((entry) => entry.type === catalog.mediaType)
    .filter((entry) => matchesCatalog(entry, catalog.id));

  if (!isNeedsFixingCatalog(catalog.id) && config.matching.unmatchedOnlyInNeedsFixing && !config.matching.showLowConfidenceInNormalCatalogs) {
    entries = entries.filter((entry) => !entry.needsFixing);
  }

  if (extra.search) {
    const query = normalizeText(extra.search);
    entries = entries.filter((entry) => normalizeText(`${entry.title} ${entry.rawName}`).includes(query));
  }

  if (extra.genre && config.enabledFilters.includes(extra.genre)) {
    entries = entries.filter((entry) => [...entry.tags, ...entry.genres].includes(extra.genre!));
  }

  entries = sortCatalog(entries, catalog.id);

  const skip = Number.parseInt(extra.skip ?? "0", 10) || 0;
  return {
    metas: entries.slice(skip, skip + 100).map((entry) => toPreview(entry, catalog.id)),
    cacheMaxAge: 900,
    staleRevalidate: 3600,
    staleError: 86400
  };
};
