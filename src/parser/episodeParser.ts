export interface EpisodeInfo {
  season?: number;
  episode?: number;
  episodeTitle?: string;
}

export const parseEpisodeInfo = (raw: string): EpisodeInfo => {
  const normalized = raw.replace(/[._-]+/g, " ");
  const sxe = normalized.match(/\bS(\d{1,2})\s*E(\d{1,3})\b/i);
  if (sxe) {
    return { season: Number(sxe[1]), episode: Number(sxe[2]), episodeTitle: titleAfter(normalized, sxe.index ?? 0, sxe[0].length) };
  }

  const twoBy = normalized.match(/\b(\d{1,2})x(\d{1,3})\b/i);
  if (twoBy) {
    return { season: Number(twoBy[1]), episode: Number(twoBy[2]), episodeTitle: titleAfter(normalized, twoBy.index ?? 0, twoBy[0].length) };
  }

  const seasonOnly = normalized.match(/\b(?:S|Season)\s*(\d{1,2})\b/i);
  const episodeOnly = normalized.match(/\b(?:E|Ep|Episode)\s*(\d{1,3})\b/i);
  return {
    season: seasonOnly ? Number(seasonOnly[1]) : undefined,
    episode: episodeOnly ? Number(episodeOnly[1]) : undefined,
    episodeTitle: episodeOnly ? titleAfter(normalized, episodeOnly.index ?? 0, episodeOnly[0].length) : undefined
  };
};

const titleAfter = (value: string, index: number, length: number): string | undefined => {
  const candidate = value
    .slice(index + length)
    .replace(/\b(?:2160p|1080p|1080i|720p|web.?dl|webrip|bluray|x264|x265|h264|h265|hevc|hdr10(?:plus)?|hdr|dv)\b.*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return candidate || undefined;
};
