import { getEffectiveConfig } from "../config/appConfig.js";
import { getEntries } from "../db/cache.js";
import { TorBoxClient } from "../torbox/client.js";
import type { MediaEntry, StreamMapping } from "../types/domain.js";
import type { StremioStream } from "../types/stremio.js";
import { formatStreamDisplay } from "./streamFormatter.js";

const allMappings = (): Array<{ entry: MediaEntry; mapping: StreamMapping }> =>
  getEntries().flatMap((entry) => entry.streamMappings.map((mapping) => ({ entry, mapping })));

// Per-stream size: the specific file wins over the whole-pack total so episode/pack
// streams rank and dedupe by their own size, not the season/collection size.
const streamSize = (entry: MediaEntry, mapping: StreamMapping): number => mapping.size ?? entry.size ?? 0;

const qualityScore = (entry: MediaEntry, size: number): number => {
  const tags = new Set(entry.tags);
  let score = 0;
  if (tags.has("4K")) score += 400;
  if (tags.has("1080p")) score += 300;
  if (tags.has("720p")) score += 200;
  if (tags.has("REMUX")) score += 80;
  if (tags.has("BluRay")) score += 60;
  if (tags.has("WEB-DL")) score += 40;
  if (tags.has("HDR")) score += 20;
  score += Math.min(50, Math.round(size / (1024 * 1024 * 1024)));
  return score;
};

const sourceScore = (entry: MediaEntry): number => {
  const tags = new Set(entry.tags);
  if (tags.has("REMUX")) return 4;
  if (tags.has("BluRay")) return 3;
  if (tags.has("WEB-DL")) return 2;
  if (tags.has("WEBRip")) return 1;
  return 0;
};

const streamFor = async (entry: MediaEntry, mapping: StreamMapping): Promise<StremioStream> => {
  const config = getEffectiveConfig();
  const useMockStream = mapping.torboxItemId.startsWith("fixture-");
  const torbox = new TorBoxClient(useMockStream ? undefined : config.torboxApiKey, config.sources);
  const url = await torbox.requestDownloadLink(mapping.source, mapping.torboxItemId, mapping.fileId);
  const display = formatStreamDisplay(entry, mapping, config);

  return {
    name: display.name,
    title: display.title,
    description: display.description,
    url,
    behaviorHints: {
      bingeGroup: `boxshelf-${entry.torboxItemId}`,
      filename: mapping.fileName,
      videoSize: mapping.size ?? entry.size
    }
  };
};

export const resolveStream = async (id: string): Promise<StremioStream[]> => {
  const config = getEffectiveConfig();
  let rows = allMappings().filter(({ entry, mapping }) => entry.id === id || entry.customId === id || mapping.entryId === id);
  if (config.streamDisplay.deduplicateIdenticalStreams) {
    const seen = new Set<string>();
    rows = rows.filter(({ entry, mapping }) => {
      // Per-file identity: same source + file + per-file size is a true duplicate.
      const key = `${mapping.source}:${mapping.fileId ?? ""}:${mapping.fileName ?? ""}:${streamSize(entry, mapping)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  rows = rows.sort((a, b) => {
    const sizeA = streamSize(a.entry, a.mapping);
    const sizeB = streamSize(b.entry, b.mapping);
    if (config.streamDisplay.sortMode === "smallest") return sizeA - sizeB;
    if (config.streamDisplay.sortMode === "recent") return (b.entry.addedAt ?? "").localeCompare(a.entry.addedAt ?? "");
    if (config.streamDisplay.sortMode === "source") return sourceScore(b.entry) - sourceScore(a.entry) || qualityScore(b.entry, sizeB) - qualityScore(a.entry, sizeA);
    return qualityScore(b.entry, sizeB) - qualityScore(a.entry, sizeA);
  });
  if (!rows.length) return [];
  // One dead/stale TorBox file must not take down the whole stream list — resolve independently.
  const settled = await Promise.allSettled(rows.map(({ entry, mapping }) => streamFor(entry, mapping)));
  return settled
    .filter((result): result is PromiseFulfilledResult<StremioStream> => result.status === "fulfilled")
    .map((result) => result.value);
};
