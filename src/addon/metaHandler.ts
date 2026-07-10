import { getEntry } from "../db/cache.js";
import type { EpisodeVideo, MediaEntry } from "../types/domain.js";
import type { StremioMeta } from "../types/stremio.js";
import { airlockEpisodeId, airlockMovieId, airlockSeriesId, parseAirlockScopedId } from "./scopedIds.js";

// An episode is AirLock if any of the entry's mappings for that season/episode is AirLock-backed.
const isAirlockEpisode = (entry: MediaEntry, video: EpisodeVideo): boolean =>
  entry.streamMappings.some((mapping) => mapping.season === video.season && mapping.episode === video.episode && (mapping.airlock ?? entry.airlock) === true);

export const handleMeta = (type: "movie" | "series", id: string) => {
  const scoped = parseAirlockScopedId(id);
  const entry = getEntry(scoped ? scoped.imdbId : id);
  if (!entry || entry.type !== type) return { meta: {} };
  // AirLock meta must never expose unmatched/debug items.
  if (scoped && entry.needsFixing) return { meta: {} };

  const videos = entry.videos
    ?.filter((video) => !scoped || isAirlockEpisode(entry, video))
    .map((video) => ({
      // AirLock series episodes get scoped IDs so their stream requests stay AirLock-filtered.
      id: scoped ? airlockEpisodeId(scoped.imdbId, video.season, video.episode) : video.id,
      title: video.title,
      season: video.season,
      episode: video.episode,
      released: video.released,
      overview: video.overview,
      thumbnail: video.thumbnail
    }));

  const metaId = scoped ? (entry.type === "movie" ? airlockMovieId(entry.id) : airlockSeriesId(entry.id)) : entry.id;

  const meta: StremioMeta = {
    id: metaId,
    type: entry.type,
    name: entry.title,
    poster: entry.poster,
    posterShape: "poster",
    background: entry.background,
    releaseInfo: entry.year ? String(entry.year) : undefined,
    genres: entry.genres.length ? entry.genres : entry.tags.slice(0, 6),
    description: entry.overview,
    videos
  };

  return { meta, cacheMaxAge: 3600 };
};
