import { getEffectiveConfig, type AppConfig } from "../config/appConfig.js";
import { getEntries } from "../db/cache.js";
import { TorBoxClient } from "../torbox/client.js";
import type { MediaEntry, StreamMapping } from "../types/domain.js";
import type { StremioStream } from "../types/stremio.js";
import { logger } from "../utils/logger.js";
import { classifyTorBoxToken, requiresProxy, safeHost } from "../utils/urlSafety.js";
import { baseIdForScoped, parseAirlockScopedId } from "../addon/scopedIds.js";
import { formatStreamDisplay } from "./streamFormatter.js";
import { buildProxyUrl, getStreamAudit, recordStreamAudit } from "./streamProxy.js";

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

const streamFor = async (entry: MediaEntry, mapping: StreamMapping, config: AppConfig): Promise<StremioStream> => {
  const display = formatStreamDisplay(entry, mapping, config);
  const base = {
    name: display.name,
    title: display.title,
    description: display.description,
    behaviorHints: {
      bingeGroup: `boxshelf-${entry.torboxItemId}`,
      filename: mapping.fileName,
      videoSize: mapping.size ?? entry.size
    }
  };
  const useMockStream = mapping.torboxItemId.startsWith("fixture-");
  const proxyMode = config.streamProxyMode;

  // Forced proxy, or auto once a prior audit proved TorBox embeds the raw key — no upstream fetch needed.
  const priorRawKey = getStreamAudit()?.rawApiKeyInUpstreamUrl === true;
  if (!useMockStream && (proxyMode === "proxy" || (proxyMode === "auto" && priorRawKey))) {
    return { ...base, url: buildProxyUrl(mapping) };
  }

  // Direct or first auto classification: fetch the upstream URL server-side and inspect it safely.
  const torbox = new TorBoxClient(useMockStream ? undefined : config.torboxApiKey, config.sources);
  const upstreamUrl = await torbox.requestDownloadLink(mapping.source, mapping.torboxItemId, mapping.fileId);
  const classification = classifyTorBoxToken(upstreamUrl, useMockStream ? undefined : config.torboxApiKey);
  const needProxy = requiresProxy(classification);
  if (!useMockStream) recordStreamAudit(upstreamUrl, classification, needProxy);

  if (needProxy) {
    if (proxyMode === "direct") {
      // Direct must never leak the key — fall back to proxy and warn (host only, never the URL).
      logger.warn("Direct stream mode would expose the raw API key; using proxy instead", { host: safeHost(upstreamUrl), classification });
    }
    return { ...base, url: buildProxyUrl(mapping) };
  }
  // Upstream classified safe (CDN signature / no credential) → direct URL is acceptable.
  return { ...base, url: upstreamUrl };
};

export const resolveStream = async (id: string): Promise<StremioStream[]> => {
  const config = getEffectiveConfig();
  // AirLock-scoped IDs resolve against the plain base id but return only AirLock-backed mappings.
  const scoped = parseAirlockScopedId(id);
  const targetId = scoped ? baseIdForScoped(scoped) : id;
  const candidates = allMappings().filter(({ entry, mapping }) => entry.id === targetId || entry.customId === targetId || mapping.entryId === targetId);
  let rows = candidates;
  if (scoped) {
    rows = candidates.filter(({ entry, mapping }) => (mapping.airlock ?? entry.airlock) === true);
    // Safe diagnostics only — a base IMDb id, never a URL/token/key.
    logger.info("AirLock stream resolution", {
      scopedIdParsed: true,
      type: scoped.type,
      baseId: targetId,
      season: scoped.season,
      episode: scoped.episode,
      candidateMappings: candidates.length,
      airlockMappings: rows.length
    });
  }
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
  const settled = await Promise.allSettled(rows.map(({ entry, mapping }) => streamFor(entry, mapping, config)));
  return settled
    .filter((result): result is PromiseFulfilledResult<StremioStream> => result.status === "fulfilled")
    .map((result) => result.value);
};
