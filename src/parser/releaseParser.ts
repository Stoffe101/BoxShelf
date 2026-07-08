import { parseTorrentTitle } from "@viren070/parse-torrent-title";
import type { ParsedRelease } from "../types/domain.js";
import { normalizeText, titleCase } from "../utils/similarity.js";
import { parseEpisodeInfo } from "./episodeParser.js";
import { detectTags, splitTagGroups } from "./tags.js";

const junkTokens = [
  "2160p",
  "1080p",
  "720p",
  "1080i",
  "480p",
  "uhd",
  "bluray",
  "blu ray",
  "bdrip",
  "brrip",
  "web dl",
  "webrip",
  "web",
  "amzn",
  "amazon",
  "dsnp",
  "disney",
  "nf",
  "netflix",
  "max",
  "hulu",
  "remux",
  "hdr",
  "hdr10",
  "hdr10plus",
  "hdr10 plus",
  "dv",
  "dolby vision",
  "hd",
  "hevc",
  "x265",
  "h265",
  "avc",
  "x264",
  "h264",
  "multi",
  "dual",
  "ddp",
  "dd",
  "dts",
  "atmos",
  "truehd",
  "eac3",
  "ac3",
  "aac",
  "ma",
  "hd ma",
  "proper",
  "repack",
  "internal",
  "btn",
  "ntb",
  "pmp",
  "trollhd",
  "visum",
  "yg",
  "kira",
  "fgt",
  "framestor",
  "rarbg",
  "yts",
  "flux",
  "iamable",
  "compressed"
];

const isHashLikeToken = (token: string): boolean =>
  token.length >= 8 && /[a-z]/i.test(token) && /\d/.test(token) && /^[a-z0-9]+$/i.test(token) && !/\d{3,4}[pi]$/i.test(token);

/**
 * Decode percent-encoded TorBox names (e.g. "Gra%20o%20tron") before parsing, without
 * throwing on malformed input like a lone "%" or "%ZZ". Falls back to decoding the common
 * pairs we recognize when a full decode is not possible.
 */
export const safeDecode = (value: string): string => {
  if (!value.includes("%")) return value;
  try {
    return decodeURIComponent(value);
  } catch {
    return value
      .replace(/%25/gi, "%")
      .replace(/%20/gi, " ")
      .replace(/%5B/gi, "[")
      .replace(/%5D/gi, "]")
      .replace(/%2C/gi, ",")
      .replace(/%27/gi, "'")
      .replace(/%26/gi, "&");
  }
};

/** True when a name looks like a redacted/random hash or token rather than a real media title. */
export const isHashLikeName = (name: string): boolean => {
  const trimmed = safeDecode(name).trim();
  if (!trimmed) return true;
  const compact = trimmed.replace(/[\s._-]/g, "");
  if (/^[a-f0-9]{16,}$/i.test(compact)) return true; // md5/sha style
  if (!/\s/.test(trimmed) && compact.length >= 20 && /^[a-z0-9]+$/i.test(compact) && /\d/.test(compact) && /[a-z]/i.test(compact)) return true;
  return false;
};

/** True when a parsed title is unusable as a search term (empty, purely numeric, hash-like). */
export const isJunkTitle = (title: string): boolean => {
  const trimmed = title.trim();
  if (trimmed.length < 2) return true;
  if (/^\d+$/.test(trimmed)) return true; // e.g. "31" pulled out of a hash
  return isHashLikeName(trimmed);
};

const collapseRepeatedWords = (raw: string): string => {
  const words = raw.split(/\s+/).filter(Boolean);
  if (words.length % 2 === 0) {
    const midpoint = words.length / 2;
    const left = words.slice(0, midpoint).join(" ").toLowerCase();
    const right = words.slice(midpoint).join(" ").toLowerCase();
    if (left === right) return words.slice(0, midpoint).join(" ");
  }
  const collapsed: string[] = [];
  for (const word of words) {
    if (collapsed[collapsed.length - 1]?.toLowerCase() === word.toLowerCase()) continue;
    collapsed.push(word);
  }
  return collapsed.join(" ");
};

const normalizeSeparators = (raw: string): string =>
  raw
    .replace(/([a-z])(\d{3,4}[pi]\b)/gi, "$1 $2")
    .replace(/([a-z])(\d[ .]?\d\b)/gi, "$1 $2")
    .replace(/[._]+/g, " ")
    .replace(/\s+-\s+/g, " ")
    .replace(/-/g, " ");

const stripReleaseNoise = (raw: string): string => {
  let value = raw
    .replace(/\[[^\]]+\]/g, " ")
    .replace(/\([^\)]*(?:1080p|2160p|720p|x264|x265|hevc|avc)[^\)]*\)/gi, " ")
    .replace(/\.[a-z0-9]{2,4}$/i, " ")
    .replace(/\b(?:h|x)\.?26[45]\b/gi, " ")
    .replace(/\b(?:dts[- .]?hd(?:[- .]?ma)?|dts|truehd|eac3|ac3|aac|ddp?|atmos)\b(?:[- .]?\d[ .]?\d)?/gi, " ");
  value = value.replace(/\b(?:hd[- .]?ma|ma)\d{2,}\b/gi, " ");
  value = value.trimStart().replace(/^[a-z0-9]{8,}\s+/i, (token) => (isHashLikeToken(token.trim()) ? " " : token));

  value = normalizeSeparators(value);
  value = value.trimStart().replace(/^[a-z0-9]{8,}\s+/i, (token) => (isHashLikeToken(token.trim()) ? " " : token));
  value = value
    .replace(/\b(?:it|ita)\s+(?=(?:dual|multi|yg)\b)/gi, " ")
    .replace(/\bobess+sion\b/gi, "Obsession");

  for (const token of junkTokens) {
    value = value.replace(new RegExp(`\\b${token.replace(" ", "[ .-]?")}\\b`, "gi"), " ");
  }

  value = value
    .replace(/\b(?:S\s*\d{1,2}E\s*\d{1,3}|\d{1,2}x\d{1,3}|S\s*\d{1,2}|Season\s*\d{1,2})\b/gi, " ")
    .replace(/\b(?:Complete|Collection|Pack|Extended|Unrated|Director'?s Cut)\b/gi, " ")
    .replace(/\b(?:VC 1|GLaDOS|NoobSubs|MA|H)\b/gi, " ")
    .replace(/\b\d[ .]\d\b/g, " ")
    .replace(/\b\d{3,4}[pi]\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (/\s+it$/i.test(value)) value = value.replace(/\s+it$/i, " ");

  return collapseRepeatedWords(value);
};

export const generateTitleCandidates = (raw: string): string[] => {
  const normalized = normalizeSeparators(raw.replace(/\.[a-z0-9]{2,4}$/i, " "));
  const cuts = [
    normalized.split(/\bS\d{1,2}E\d{1,3}\b/i)[0],
    normalized.split(/\b\d{1,2}x\d{1,3}\b/i)[0],
    normalized.split(/\b(?:S|Season)\s*\d{1,2}\b/i)[0],
    normalized.split(/\b(?:2160p|1080p|1080i|720p|WEB.?DL|WEBRip|BluRay|AMZN|DSNP|NF|MAX|HULU)\b/i)[0],
    stripReleaseNoise(raw)
  ];
  return [...new Set(cuts.map((candidate) => titleCase(normalizeText(stripReleaseNoise(candidate ?? "")))).filter(Boolean))];
};

export const parseRelease = (rawInput: string): ParsedRelease => {
  const raw = safeDecode(rawInput);
  const releaseName = raw.split(/[\\/]/).pop() ?? raw;
  const external = parseTorrentTitle(releaseName);
  const tags = detectTags(raw);
  const { qualityTags, languageTags, codecTags, sourceTags } = splitTagGroups(tags);
  const episode = parseEpisodeInfo(releaseName);
  const yearMatches = [...releaseName.matchAll(/\b(19\d{2}|20\d{2})\b/g)].map((match) => Number(match[1]));
  const externalYear = external.year ? Number(external.year) : undefined;
  const year = externalYear || yearMatches[0];
  const isCollection = /\b(collection|complete|anthology|trilogy)\b/i.test(releaseName) || yearMatches.length > 1;
  const season = episode.season ?? external.seasons?.[0];
  const episodeNumber = episode.episode ?? external.episodes?.[0];
  const isSeasonPack = Boolean(season && !episodeNumber);
  const isAnime = /\b(anime|noobsubs|subsplease|erai-raws|horriblesubs)\b/i.test(releaseName) || /^\[[^\]]+\]/.test(releaseName);
  const typeHint = season || /\bS\d{1,2}\b/i.test(releaseName) || /\b\d{1,2}x\d{1,3}\b/i.test(releaseName) || /\bSeason\s*\d{1,2}\b/i.test(releaseName) ? "series" : "movie";

  let title = external.title ? stripReleaseNoise(external.title) : stripReleaseNoise(releaseName);
  if (year) title = title.replace(new RegExp(`\\b${year}\\b.*$`), "").trim();
  if (!title) title = stripReleaseNoise(releaseName).split(/\s{2,}/)[0] ?? releaseName;

  const cleanTitle = titleCase(normalizeText(title));
  const titleCandidates = [
    ...new Set(
      [cleanTitle, external.title ? titleCase(normalizeText(stripReleaseNoise(external.title))) : undefined, ...generateTitleCandidates(releaseName)].filter(
        (candidate): candidate is string => Boolean(candidate)
      )
    )
  ];
  const parsedTags = new Set(tags);
  parsedTags.add(typeHint === "series" ? "Series" : "Movie");
  if (isAnime) parsedTags.add("Anime");
  if (isCollection) parsedTags.add("Collection");
  if (isSeasonPack) parsedTags.add("Season Pack");
  if (episode.episode) parsedTags.add("Episode");

  return {
    raw,
    title,
    cleanTitle,
    year,
    typeHint,
    season,
    episode: episodeNumber,
    episodeTitle: episode.episodeTitle,
    titleCandidates,
    externalParser: {
      title: external.title,
      year: externalYear,
      seasons: external.seasons,
      episodes: external.episodes,
      resolution: external.resolution,
      quality: external.quality,
      codec: external.codec,
      group: external.group,
      audio: external.audio,
      languages: external.languages
    },
    isAnime,
    isCollection,
    isSeasonPack,
    qualityTags,
    languageTags,
    codecTags,
    sourceTags,
    tags: [...parsedTags]
  };
};

export const isVideoFile = (name: string): boolean => /\.(mkv|mp4|avi|mov|m4v|webm)$/i.test(name);

export const isLowValueFile = (name: string, size?: number): boolean => {
  const text = name.toLowerCase();
  return (
    /\.(srt|ass|ssa|nfo|txt|jpg|png)$/i.test(name) ||
    /\b(sample|trailer|extra|featurette|behind.the.scenes)\b/i.test(text) ||
    Boolean(size && size < 150 * 1024 * 1024)
  );
};
