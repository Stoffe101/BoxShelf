import type { MediaType } from "../types/domain.js";

/**
 * AirLock-scoped IDs let the stream endpoint know a request came from an AirLock catalog, so it can
 * return only AirLock-backed streams. Normal catalogs keep plain Cinemeta/IMDb IDs.
 *
 * Format is colon-FREE and path-safe, because some Stremio clients mishandle custom IDs that
 * contain colons (Stremio reserves ':' for series season/episode parsing), which surfaced as
 * "No streams were found" on AirLock items:
 *   boxshelf-airlock-movie-tt0241527
 *   boxshelf-airlock-series-tt0238784
 *   boxshelf-airlock-series-tt0238784-s5-e8
 *
 * The old colon format (boxshelf-airlock:movie:tt...) is still PARSED for backward compatibility
 * with any cached IDs, but is never generated.
 */
export const AIRLOCK_ID_PREFIX = "boxshelf-airlock-";
export const AIRLOCK_ID_PREFIX_LEGACY = "boxshelf-airlock:";

export interface AirlockScopedId {
  type: MediaType;
  imdbId: string;
  season?: number;
  episode?: number;
}

export const isAirlockScopedId = (id: string): boolean => id.startsWith(AIRLOCK_ID_PREFIX) || id.startsWith(AIRLOCK_ID_PREFIX_LEGACY);

export const airlockMovieId = (imdbId: string): string => `${AIRLOCK_ID_PREFIX}movie-${imdbId}`;
export const airlockSeriesId = (imdbId: string): string => `${AIRLOCK_ID_PREFIX}series-${imdbId}`;
export const airlockEpisodeId = (imdbId: string, season: number, episode: number): string =>
  `${AIRLOCK_ID_PREFIX}series-${imdbId}-s${season}-e${episode}`;

const parseNewFormat = (id: string): AirlockScopedId | undefined => {
  const [type, imdbId, seasonPart, episodePart] = id.slice(AIRLOCK_ID_PREFIX.length).split("-");
  if ((type !== "movie" && type !== "series") || !imdbId) return undefined;
  const scoped: AirlockScopedId = { type, imdbId };
  if (seasonPart && episodePart && /^s\d+$/i.test(seasonPart) && /^e\d+$/i.test(episodePart)) {
    scoped.season = Number(seasonPart.slice(1));
    scoped.episode = Number(episodePart.slice(1));
  }
  return scoped;
};

const parseLegacyFormat = (id: string): AirlockScopedId | undefined => {
  const [type, imdbId, season, episode] = id.slice(AIRLOCK_ID_PREFIX_LEGACY.length).split(":");
  if ((type !== "movie" && type !== "series") || !imdbId) return undefined;
  const scoped: AirlockScopedId = { type, imdbId };
  if (season !== undefined && episode !== undefined && season !== "" && episode !== "") {
    const seasonNum = Number(season);
    const episodeNum = Number(episode);
    if (Number.isFinite(seasonNum) && Number.isFinite(episodeNum)) {
      scoped.season = seasonNum;
      scoped.episode = episodeNum;
    }
  }
  return scoped;
};

export const parseAirlockScopedId = (id: string): AirlockScopedId | undefined => {
  if (id.startsWith(AIRLOCK_ID_PREFIX)) return parseNewFormat(id);
  if (id.startsWith(AIRLOCK_ID_PREFIX_LEGACY)) return parseLegacyFormat(id);
  return undefined;
};

/** The underlying BoxShelf/Cinemeta id an AirLock-scoped id maps to (entry id or episode id). */
export const baseIdForScoped = (scoped: AirlockScopedId): string =>
  scoped.season != null && scoped.episode != null ? `${scoped.imdbId}:${scoped.season}:${scoped.episode}` : scoped.imdbId;
