import { getEffectiveConfig } from "../config/appConfig.js";
import { addIndexEvent, replaceIndex } from "../db/cache.js";
import { torboxFixture } from "../fixtures/torboxFixture.js";
import { hasKnownSeriesTitleHint, MetadataMatcher } from "../metadata/matcher.js";
import { isLowValueFile, isVideoFile, parseRelease } from "../parser/releaseParser.js";
import { TorBoxClient } from "../torbox/client.js";
import type { AppConfig } from "../config/appConfig.js";
import type { EpisodeVideo, IndexState, MediaEntry, MetadataMatch, NormalizedTorBoxItem, ParsedRelease, StreamMapping, TorBoxFile } from "../types/domain.js";
import { logger } from "../utils/logger.js";
import { stableId } from "../utils/similarity.js";

const customEntryId = (kind: string, value: string): string => `boxshelf:${kind}:${stableId(value)}`;

export const ignoredReasonForFile = (file: TorBoxFile, minimumSizeMb = 150): IndexState | undefined => {
  const text = `${file.path ?? ""}/${file.fileName}`.toLowerCase();
  if (/\b(setup|installer|resources?|carousel|adobe|photoshop|illustrator|after.effects)\b/.test(text)) return "ignored_software_resource";
  if (/\b(sample|proof)\b/.test(text)) return "ignored_sample";
  if (/\btrailer\b/.test(text)) return "ignored_trailer";
  if (/\b(extra|extras|featurette|behind.the.scenes|deleted.scenes|interview|thumbnail|intro|outro|clip)\b/.test(text)) return "ignored_extra";
  if (file.fileSize && file.fileSize < minimumSizeMb * 1024 * 1024) return "ignored_sample";
  return undefined;
};

const usefulVideoFiles = (item: NormalizedTorBoxItem, config: AppConfig): TorBoxFile[] => {
  const videoFiles = item.files.filter((file) => isVideoFile(file.fileName));
  const filtered = videoFiles.filter((file) => {
    if (!config.indexing.ignoreSamplesExtras) return true;
    return !isLowValueFile(file.fileName, file.fileSize) && !ignoredReasonForFile(file, config.indexing.minimumVideoFileSizeMb);
  });
  return filtered;
};

const finalStateFor = (entryType: "movie" | "series", parsed: ParsedRelease, needsFixing: boolean, probablyFixableWithTmdb: boolean): IndexState => {
  if (needsFixing) return probablyFixableWithTmdb ? "unresolved_probably_matchable" : "needs_manual_review";
  if (parsed.isAnime && entryType === "movie") return "matched_anime_movie";
  if (parsed.isAnime && entryType === "series") return "matched_anime_series";
  return entryType === "movie" ? "matched_movie" : "matched_series";
};

const commonTags = (item: NormalizedTorBoxItem, parsed: ParsedRelease, confidence: number, minimumConfidence: number): string[] => {
  const tags = new Set([...item.tags, ...parsed.tags, ...parsed.qualityTags, ...parsed.languageTags, ...parsed.codecTags, ...parsed.sourceTags]);
  if (confidence < minimumConfidence) tags.add("Needs Fixing");
  return [...tags];
};

const isConfidentImdbMatch = (match: MetadataMatch, minimumConfidence: number): boolean => Boolean(match.imdbId && match.confidence >= minimumConfidence);

const chooseMovieRelease = (item: NormalizedTorBoxItem, file: TorBoxFile): { parsed: ParsedRelease; titleSource: "parent" | "file" | "combined" } => {
  const fileParsed = parseRelease(file.fileName);
  const parentParsed = parseRelease(item.rawName);
  if (fileParsed.cleanTitle && (fileParsed.year || !parentParsed.cleanTitle || parentParsed.isCollection)) return { parsed: fileParsed, titleSource: "file" };
  if (parentParsed.cleanTitle && !parentParsed.isCollection) return { parsed: parentParsed, titleSource: "parent" };
  return { parsed: fileParsed.cleanTitle ? fileParsed : parentParsed, titleSource: "file" };
};

const chooseSeriesRelease = (itemParsed: ParsedRelease, files: TorBoxFile[]): ParsedRelease => {
  const episodeParsed = files.map((file) => parseRelease(file.fileName)).find((parsed) => parsed.season && parsed.cleanTitle.split(" ").length > 1);
  if (!itemParsed.season && episodeParsed) return episodeParsed;
  if (itemParsed.season || itemParsed.cleanTitle.split(" ").length > 1) return itemParsed;
  return episodeParsed ?? itemParsed;
};

const movieIdFor = (item: NormalizedTorBoxItem, file: TorBoxFile, match: MetadataMatch, minimumConfidence: number): string =>
  isConfidentImdbMatch(match, minimumConfidence) ? match.imdbId! : customEntryId("unmatched", `${item.torboxItemId}:${file.fileId}:${match.title}`);

const seriesIdFor = (item: NormalizedTorBoxItem, match: MetadataMatch, minimumConfidence: number): string =>
  isConfidentImdbMatch(match, minimumConfidence) ? match.imdbId! : customEntryId("series", `${item.torboxItemId}:${match.title}`);

const toMovieEntry = async (
  item: NormalizedTorBoxItem,
  file: TorBoxFile,
  matcher: MetadataMatcher,
  minimumConfidence: number,
  forceCollection = false
): Promise<MediaEntry> => {
  const { parsed, titleSource } = chooseMovieRelease(item, file);
  const match = await matcher.match({ ...parsed, typeHint: "movie" });
  const id = movieIdFor(item, file, match, minimumConfidence);
  const customId = customEntryId("movie", `${item.torboxItemId}:${file.fileId}:${match.title}`);
  const needsFixing = !isConfidentImdbMatch(match, minimumConfidence);
  const mapping: StreamMapping = {
    entryId: id,
    torboxItemId: item.torboxItemId,
    source: item.source,
    fileId: file.fileId,
    fileName: file.fileName,
    size: file.fileSize ?? item.size
  };
  if (needsFixing) {
    addIndexEvent("warn", "Low-confidence or missing IMDb movie match", { title: parsed.cleanTitle, year: parsed.year, confidence: match.confidence });
  }
  const probablyFixableWithTmdb = needsFixing && !match.attempted && Boolean(parsed.cleanTitle && parsed.year);
  return {
    id,
    customId,
    imdbId: match.imdbId,
    type: "movie",
    title: match.title,
    rawName: item.rawName,
    year: match.year ?? parsed.year,
    poster: match.poster,
    background: match.background,
    overview: match.overview,
    genres: match.genres,
    tags: commonTags(item, { ...parsed, isCollection: forceCollection || parsed.isCollection }, match.confidence, minimumConfidence),
    addedAt: item.addedAt ?? item.createdAt,
    size: file.fileSize ?? item.size,
    source: item.source,
    torboxItemId: item.torboxItemId,
    fileId: file.fileId,
    fileName: file.fileName,
    qualityTags: parsed.qualityTags,
    confidence: match.confidence,
    needsFixing,
    metadataSource: needsFixing ? "boxshelf" : "cinemeta",
    streamMappings: [mapping],
    diagnostics: {
      parsedTitle: parsed.cleanTitle,
      parsedYear: parsed.year,
      parsedSeason: parsed.season,
      parsedEpisode: parsed.episode,
      parsedEpisodeTitle: parsed.episodeTitle,
      titleSource,
      titleCandidates: parsed.titleCandidates,
      tmdbSearchAttempted: match.attempted,
      tmdbResults: match.results,
      bestMatch: match.imdbId ? `${match.title}${match.year ? ` (${match.year})` : ""} ${match.imdbId}` : match.results?.[0] ? `${match.results[0].title}${match.results[0].year ? ` (${match.results[0].year})` : ""}` : undefined,
      probablyFixableWithTmdb,
      resolverAttempts: match.resolverAttempts,
      finalState: finalStateFor("movie", parsed, needsFixing, probablyFixableWithTmdb),
      failureReason: needsFixing ? (match.matchReason ?? "No confident IMDb/Cinemeta movie match") : undefined
    }
  };
};

const toSeriesEntry = async (
  item: NormalizedTorBoxItem,
  files: TorBoxFile[],
  itemParsed: ParsedRelease,
  matcher: MetadataMatcher,
  minimumConfidence: number
): Promise<MediaEntry> => {
  const matchParsed = chooseSeriesRelease(itemParsed, files);
  const match = await matcher.match({ ...matchParsed, typeHint: "series" });
  const id = seriesIdFor(item, match, minimumConfidence);
  const customId = customEntryId("series", `${item.torboxItemId}:${match.title}`);
  const needsFixing = !isConfidentImdbMatch(match, minimumConfidence);
  const videos: EpisodeVideo[] = files
    .map((file, index) => {
      const parsed = parseRelease(file.fileName);
      const season = parsed.season ?? itemParsed.season ?? matchParsed.season ?? 1;
      const inferredEpisodeOrder = !parsed.episode && Boolean(itemParsed.season || matchParsed.season);
      const episode = parsed.episode ?? (inferredEpisodeOrder ? index + 1 : 1);
      return {
        id: `${id}:${season}:${episode}`,
        title: parsed.episodeTitle
          ? `${match.title} S${String(season).padStart(2, "0")}E${String(episode).padStart(2, "0")} - ${parsed.episodeTitle}`
          : `${match.title} S${String(season).padStart(2, "0")}E${String(episode).padStart(2, "0")}`,
        season,
        episode,
        fileId: file.fileId,
        fileName: file.fileName,
        size: file.fileSize
      };
    })
    .sort((a, b) => a.season - b.season || a.episode - b.episode);

  if (needsFixing) {
    addIndexEvent("warn", "Low-confidence or missing IMDb series match", { title: matchParsed.cleanTitle, year: matchParsed.year, confidence: match.confidence });
  }
  const probablyFixableWithTmdb = needsFixing && !match.attempted && Boolean(matchParsed.cleanTitle && matchParsed.year);

  return {
    id,
    customId,
    imdbId: match.imdbId,
    type: "series",
    title: match.title,
    rawName: item.rawName,
    year: match.year ?? matchParsed.year,
    poster: match.poster,
    background: match.background,
    overview: match.overview,
    genres: match.genres,
    tags: commonTags(item, matchParsed, match.confidence, minimumConfidence),
    addedAt: item.addedAt ?? item.createdAt,
    size: item.size,
    source: item.source,
    torboxItemId: item.torboxItemId,
    qualityTags: matchParsed.qualityTags,
    confidence: match.confidence,
    needsFixing,
    metadataSource: needsFixing ? "boxshelf" : "cinemeta",
    videos,
    streamMappings: videos.map((video) => ({
      entryId: video.id,
      torboxItemId: item.torboxItemId,
      source: item.source,
      fileId: video.fileId,
      fileName: video.fileName,
      size: video.size ?? item.size,
      season: video.season,
      episode: video.episode
    })),
    diagnostics: {
      parsedTitle: matchParsed.cleanTitle,
      parsedYear: matchParsed.year,
      parsedSeason: matchParsed.season,
      parsedEpisode: matchParsed.episode,
      parsedEpisodeTitle: matchParsed.episodeTitle,
      titleSource: matchParsed === itemParsed ? "parent" : "file",
      titleCandidates: matchParsed.titleCandidates,
      tmdbSearchAttempted: match.attempted,
      tmdbResults: match.results,
      bestMatch: match.imdbId ? `${match.title}${match.year ? ` (${match.year})` : ""} ${match.imdbId}` : match.results?.[0] ? `${match.results[0].title}${match.results[0].year ? ` (${match.results[0].year})` : ""}` : undefined,
      probablyFixableWithTmdb,
      resolverAttempts: match.resolverAttempts,
      finalState: finalStateFor("series", matchParsed, needsFixing, probablyFixableWithTmdb),
      failureReason: needsFixing ? (match.matchReason ?? "No confident IMDb/Cinemeta show match") : undefined,
      inferredEpisodeOrder: videos.some((video, index) => !parseRelease(files[index]?.fileName ?? "").episode && Boolean(itemParsed.season || matchParsed.season))
    }
  };
};

export const buildEntries = async (items: NormalizedTorBoxItem[], config: AppConfig = getEffectiveConfig()): Promise<MediaEntry[]> => {
  const matcher = new MetadataMatcher(config.metadata.tmdbHelper ? config.tmdbApiKey : undefined, config.matching.minimumConfidence, config.metadata.tmdbAuthMode);
  const entries: MediaEntry[] = [];
  const ignoredCounts: Record<string, number> = {};
  for (const item of items) {
    for (const file of item.files.filter((candidate) => isVideoFile(candidate.fileName))) {
      const reason = ignoredReasonForFile(file, config.indexing.minimumVideoFileSizeMb);
      if (reason) ignoredCounts[reason] = (ignoredCounts[reason] ?? 0) + 1;
    }
    const files = usefulVideoFiles(item, config);
    if (files.length === 0) continue;
    const parsed = parseRelease(item.rawName);
    const episodeFiles = files.filter((file) => parseRelease(file.fileName).season);
    const likelyKnownSeries = hasKnownSeriesTitleHint([parsed.cleanTitle, ...parsed.titleCandidates]);

    if (parsed.typeHint === "series" || episodeFiles.length > 0 || likelyKnownSeries) {
      entries.push(await toSeriesEntry(item, files, parsed, matcher, config.matching.minimumConfidence));
      continue;
    }

    const shouldSplitMoviePack = parsed.isCollection || files.length > 1;
    if (shouldSplitMoviePack) {
      for (const file of files) entries.push(await toMovieEntry(item, file, matcher, config.matching.minimumConfidence, true));
      continue;
    }

    entries.push(await toMovieEntry(item, files[0]!, matcher, config.matching.minimumConfidence));
  }
  addIndexEvent("info", "Resolver/index diagnostics", { resolverStats: matcher.getStats(), ignoredCounts });
  return entries;
};

export const refreshIndex = async (): Promise<{ items: number; entries: number; mode: "fixture" | "live" }> => {
  const startedAt = Date.now();
  const config = getEffectiveConfig();
  const torbox = new TorBoxClient(config.torboxApiKey, config.sources);
  const liveItems =
    config.mode === "real"
      ? await torbox.listLibrary().catch((error) => {
          addIndexEvent("error", "TorBox library fetch failed; falling back to fixture mode", {
            message: error instanceof Error ? error.message : "Unknown TorBox error"
          });
          return [];
        })
      : [];
  const mode = config.mode === "real" && liveItems.length > 0 ? "live" : "fixture";
  const items = mode === "live" ? liveItems : torboxFixture;
  const entries = await buildEntries(items);
  replaceIndex(items, entries);
  const durationMs = Date.now() - startedAt;
  addIndexEvent("info", "BoxShelf index refreshed", { items: items.length, entries: entries.length, mode, durationMs });
  logger.info("BoxShelf index refreshed", { items: items.length, entries: entries.length, mode, durationMs });
  return { items: items.length, entries: entries.length, mode };
};
