import type { MediaEntry, MetadataMatch, NormalizedTorBoxItem } from "../types/domain.js";
import { db } from "./client.js";

const now = () => new Date().toISOString();

const unique = <T>(items: T[]): T[] => [...new Set(items)];

const mergeRawNames = (left: string, right: string): string => {
  const names = unique(
    [...left.split("\n"), ...right.split("\n")]
      .map((name) => name.trim())
      .filter(Boolean)
  );
  return names.join("\n");
};

const mappingKey = (entryId: string, fileId: string | undefined, torboxItemId: string): string => `${entryId}::${fileId ?? ""}::${torboxItemId}`;

const mergeEntry = (current: MediaEntry, incoming: MediaEntry): MediaEntry => {
  const best = incoming.confidence > current.confidence ? incoming : current;
  const streamMappings = [...current.streamMappings, ...incoming.streamMappings];
  const mappingIds = new Set<string>();
  const mergedMappings = streamMappings.filter((mapping) => {
    const key = mappingKey(mapping.entryId, mapping.fileId, mapping.torboxItemId);
    if (mappingIds.has(key)) return false;
    mappingIds.add(key);
    return true;
  });

  const videos = [...(current.videos ?? []), ...(incoming.videos ?? [])];
  const videoIds = new Set<string>();
  const mergedVideos = videos.filter((video) => {
    if (videoIds.has(video.id)) return false;
    videoIds.add(video.id);
    return true;
  });

  return {
    ...current,
    title: best.title,
    poster: best.poster ?? current.poster,
    background: best.background ?? current.background,
    overview: best.overview ?? current.overview,
    year: best.year ?? current.year,
    confidence: Math.max(current.confidence, incoming.confidence),
    needsFixing: current.needsFixing && incoming.needsFixing,
    airlock: current.airlock === true || incoming.airlock === true ? true : (current.airlock ?? incoming.airlock),
    metadataSource: current.metadataSource === "cinemeta" || incoming.metadataSource === "cinemeta" ? "cinemeta" : "boxshelf",
    imdbId: best.imdbId ?? current.imdbId ?? incoming.imdbId,
    customId: best.customId ?? current.customId,
    rawName: mergeRawNames(current.rawName, incoming.rawName),
    tags: unique([...current.tags, ...incoming.tags]),
    genres: unique([...current.genres, ...incoming.genres]),
    qualityTags: unique([...current.qualityTags, ...incoming.qualityTags]),
    addedAt: [current.addedAt, incoming.addedAt].filter(Boolean).sort().reverse()[0],
    size: Math.max(current.size ?? 0, incoming.size ?? 0) || current.size || incoming.size,
    streamMappings: mergedMappings,
    videos: mergedVideos.length ? mergedVideos.sort((a, b) => a.season - b.season || a.episode - b.episode) : undefined
  };
};

export const mergeDuplicateMediaEntries = (entries: MediaEntry[]): { entries: MediaEntry[]; duplicateReports: Array<{ id: string; count: number; rawNames: string[] }> } => {
  const byId = new Map<string, MediaEntry>();
  const duplicates = new Map<string, MediaEntry[]>();

  for (const entry of entries) {
    const existing = byId.get(entry.id);
    if (!existing) {
      byId.set(entry.id, entry);
      continue;
    }
    byId.set(entry.id, mergeEntry(existing, entry));
    duplicates.set(entry.id, [...(duplicates.get(entry.id) ?? [existing]), entry]);
  }

  return {
    entries: [...byId.values()],
    duplicateReports: [...duplicates.entries()].map(([id, duplicateEntries]) => ({
      id,
      count: duplicateEntries.length,
      rawNames: unique(duplicateEntries.map((entry) => entry.rawName)).slice(0, 8)
    }))
  };
};

export const replaceIndex = (items: NormalizedTorBoxItem[], entries: MediaEntry[]) => {
  const merged = mergeDuplicateMediaEntries(entries);
  for (const duplicate of merged.duplicateReports) {
    addIndexEvent("warn", "Merged duplicate media entries", duplicate);
  }

  const tx = db.transaction(() => {
    db.exec("DELETE FROM stream_mappings; DELETE FROM media_entries; DELETE FROM torbox_files; DELETE FROM torbox_items;");

    const insertItem = db.prepare(
      "INSERT INTO torbox_items (id, source, raw_name, added_at, payload_json, indexed_at) VALUES (@id, @source, @rawName, @addedAt, @payload, @indexedAt)"
    );
    const insertFile = db.prepare(
      "INSERT INTO torbox_files (id, item_id, file_name, file_size, payload_json) VALUES (@id, @itemId, @fileName, @fileSize, @payload)"
    );
    const upsertEntry = db.prepare(
      `INSERT INTO media_entries (id, type, title, raw_name, payload_json, added_at, confidence, needs_fixing)
       VALUES (@id, @type, @title, @rawName, @payload, @addedAt, @confidence, @needsFixing)
       ON CONFLICT(id) DO UPDATE SET
         type = excluded.type,
         title = excluded.title,
         raw_name = excluded.raw_name,
         payload_json = excluded.payload_json,
         added_at = excluded.added_at,
         confidence = excluded.confidence,
         needs_fixing = excluded.needs_fixing`
    );
    const insertMapping = db.prepare(
      `INSERT INTO stream_mappings (entry_id, torbox_item_id, source, file_id, payload_json)
       VALUES (@entryId, @torboxItemId, @source, @fileId, @payload)
       ON CONFLICT(entry_id, torbox_item_id, file_id) DO UPDATE SET
         source = excluded.source,
         payload_json = excluded.payload_json`
    );

    for (const item of items) {
      insertItem.run({
        id: item.torboxItemId,
        source: item.source,
        rawName: item.rawName,
        addedAt: item.addedAt ?? item.createdAt ?? null,
        payload: JSON.stringify(item),
        indexedAt: now()
      });
      for (const file of item.files) {
        insertFile.run({
          id: `${item.torboxItemId}:${file.fileId}`,
          itemId: item.torboxItemId,
          fileName: file.fileName,
          fileSize: file.fileSize ?? null,
          payload: JSON.stringify(file)
        });
      }
    }

    for (const entry of merged.entries) {
      upsertEntry.run({
        id: entry.id,
        type: entry.type,
        title: entry.title,
        rawName: entry.rawName,
        payload: JSON.stringify(entry),
        addedAt: entry.addedAt ?? null,
        confidence: entry.confidence,
        needsFixing: entry.needsFixing ? 1 : 0
      });
      for (const mapping of entry.streamMappings) {
        insertMapping.run({
          entryId: mapping.entryId,
          torboxItemId: mapping.torboxItemId,
          source: mapping.source,
          fileId: mapping.fileId ?? "",
          payload: JSON.stringify(mapping)
        });
      }
    }
  });

  tx();
};

export const clearIndex = () => {
  db.exec("DELETE FROM stream_mappings; DELETE FROM media_entries; DELETE FROM torbox_files; DELETE FROM torbox_items; DELETE FROM metadata_matches;");
};

/** Clear only the resolver/metadata cache so the next reprocess re-resolves every title from scratch. */
export const clearMetadataCache = () => {
  db.exec("DELETE FROM metadata_matches;");
};

export const getEntries = (): MediaEntry[] =>
  db
    .prepare("SELECT payload_json FROM media_entries ORDER BY COALESCE(added_at, '') DESC")
    .all()
    .map((row) => JSON.parse((row as { payload_json: string }).payload_json) as MediaEntry);

export const getEntry = (id: string): MediaEntry | undefined => {
  const row = db.prepare("SELECT payload_json FROM media_entries WHERE id = ?").get(id) as { payload_json: string } | undefined;
  return row ? (JSON.parse(row.payload_json) as MediaEntry) : undefined;
};

export const saveMetadataMatch = (key: string, match: MetadataMatch) => {
  db.prepare(
    "INSERT OR REPLACE INTO metadata_matches (key, provider, tmdb_id, payload_json, confidence, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(key, match.provider, match.tmdbId ?? null, JSON.stringify(match), match.confidence, now());
};

export const getMetadataMatch = (key: string): MetadataMatch | undefined => {
  const row = db.prepare("SELECT payload_json FROM metadata_matches WHERE key = ?").get(key) as { payload_json: string } | undefined;
  return row ? (JSON.parse(row.payload_json) as MetadataMatch) : undefined;
};

export const getIndexStats = () => {
  const entries = getEntries();
  const torboxItems = db.prepare("SELECT COUNT(*) AS count FROM torbox_items").get() as { count: number };
  const torboxFiles = db.prepare("SELECT COUNT(*) AS count FROM torbox_files").get() as { count: number };
  const streamMappings = db.prepare("SELECT COUNT(*) AS count FROM stream_mappings").get() as { count: number };
  const airlockEntries = entries.filter((entry) => entry.airlock === true);
  const airlockItemIds = new Set<string>();
  let airlockFiles = 0;
  for (const entry of entries) {
    for (const mapping of entry.streamMappings) {
      if (mapping.airlock === true) {
        airlockItemIds.add(mapping.torboxItemId);
        airlockFiles += 1;
      }
    }
  }
  return {
    torboxItems: torboxItems.count,
    files: torboxFiles.count,
    mediaEntries: entries.length,
    matchedMovies: entries.filter((entry) => entry.type === "movie" && entry.imdbId && !entry.needsFixing).length,
    matchedSeries: entries.filter((entry) => entry.type === "series" && entry.imdbId && !entry.needsFixing).length,
    likelyAnime: entries.filter((entry) => entry.tags.includes("Anime")).length,
    unmatched: entries.filter((entry) => entry.needsFixing).length,
    imdbMappings: entries.filter((entry) => entry.imdbId).length,
    customMappings: entries.filter((entry) => entry.id.startsWith("boxshelf:")).length,
    streamMappings: streamMappings.count,
    airlockItems: airlockItemIds.size,
    airlockFiles,
    airlockMovies: airlockEntries.filter((entry) => entry.type === "movie" && !entry.needsFixing).length,
    airlockSeries: airlockEntries.filter((entry) => entry.type === "series" && !entry.needsFixing).length,
    airlockUnmatched: airlockEntries.filter((entry) => entry.needsFixing).length
  };
};

export interface AirlockStatus {
  available: boolean;
  items: number;
  source?: string;
  checkedAt?: string;
}

/** Latest AirLock detection summary from the most recent index run (for setup/debug/config). */
export const getAirlockStatus = (): AirlockStatus => {
  const row = db
    .prepare("SELECT context_json, created_at FROM index_events WHERE message = 'AirLock detection' ORDER BY id DESC LIMIT 1")
    .get() as { context_json: string | null; created_at: string } | undefined;
  if (!row?.context_json) return { available: false, items: 0 };
  const context = JSON.parse(row.context_json) as { available?: boolean; items?: number; source?: string };
  return { available: Boolean(context.available), items: context.items ?? 0, source: context.source, checkedAt: row.created_at };
};

export const addIndexEvent = (level: "info" | "warn" | "error", message: string, context?: Record<string, unknown>) => {
  db.prepare("INSERT INTO index_events (level, message, context_json, created_at) VALUES (?, ?, ?, ?)").run(
    level,
    message,
    context ? JSON.stringify(context) : null,
    new Date().toISOString()
  );
};

export const getRecentIndexEvents = (limit = 20) =>
  db
    .prepare("SELECT level, message, context_json, created_at FROM index_events ORDER BY id DESC LIMIT ?")
    .all(limit)
    .map((row) => {
      const event = row as { level: string; message: string; context_json: string | null; created_at: string };
      return {
        level: event.level,
        message: event.message,
        context: event.context_json ? JSON.parse(event.context_json) : undefined,
        createdAt: event.created_at
      };
    });
