import type { NormalizedTorBoxItem, TorBoxFile, TorBoxSource } from "../types/domain.js";
import { detectTags } from "../parser/tags.js";

const asRecord = (value: unknown): Record<string, unknown> => (value && typeof value === "object" ? (value as Record<string, unknown>) : {});
const asString = (value: unknown, fallback = ""): string => (typeof value === "string" ? value : value == null ? fallback : String(value));
const asNumber = (value: unknown): number | undefined => (typeof value === "number" ? value : typeof value === "string" && value ? Number(value) : undefined);

export const normalizeTorBoxItem = (source: TorBoxSource, value: unknown): NormalizedTorBoxItem => {
  const row = asRecord(value);
  const id = asString(row.id ?? row.torrent_id ?? row.usenet_id ?? row.download_id ?? row.hash, crypto.randomUUID());
  const rawName = asString(row.name ?? row.title ?? row.filename ?? row.hash, `TorBox item ${id}`);
  const rawFiles = row.files ?? row.file ?? row.downloads ?? [];
  const files: TorBoxFile[] = Array.isArray(rawFiles)
    ? rawFiles.map((file, index) => {
        const fileRow = asRecord(file);
        return {
          fileId: asString(fileRow.id ?? fileRow.file_id ?? fileRow.short_name ?? index),
          fileName: asString(fileRow.name ?? fileRow.filename ?? fileRow.path ?? `${rawName} ${index + 1}`),
          fileSize: asNumber(fileRow.size ?? fileRow.bytes),
          path: asString(fileRow.path, undefined as unknown as string)
        };
      })
    : [{ fileId: "0", fileName: rawName, fileSize: asNumber(row.size) }];

  return {
    torboxItemId: id,
    source,
    rawName,
    addedAt: asString(row.created_at ?? row.added_at ?? row.createdAt, undefined as unknown as string),
    createdAt: asString(row.created_at ?? row.createdAt, undefined as unknown as string),
    size: asNumber(row.size ?? row.total_size),
    status: asString(row.status ?? row.download_state, undefined as unknown as string),
    cached: Boolean(row.cached ?? row.is_cached ?? row.download_present),
    ready: Boolean(row.download_finished ?? row.ready ?? row.download_present),
    playable: Boolean(row.download_finished ?? row.ready ?? row.download_present),
    files,
    tags: detectTags(`${rawName} ${files.map((file) => file.fileName).join(" ")}`)
  };
};
