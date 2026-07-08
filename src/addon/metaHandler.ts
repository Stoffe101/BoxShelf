import { getEntry } from "../db/cache.js";
import type { StremioMeta } from "../types/stremio.js";

export const handleMeta = (type: "movie" | "series", id: string) => {
  const entry = getEntry(id);
  if (!entry || entry.type !== type) return { meta: {} };

  const meta: StremioMeta = {
    id: entry.id,
    type: entry.type,
    name: entry.title,
    poster: entry.poster,
    posterShape: "poster",
    background: entry.background,
    releaseInfo: entry.year ? String(entry.year) : undefined,
    genres: entry.genres.length ? entry.genres : entry.tags.slice(0, 6),
    description: entry.overview,
    videos: entry.videos?.map((video) => ({
      id: video.id,
      title: video.title,
      season: video.season,
      episode: video.episode,
      released: video.released,
      overview: video.overview,
      thumbnail: video.thumbnail
    }))
  };

  return { meta, cacheMaxAge: 3600 };
};
