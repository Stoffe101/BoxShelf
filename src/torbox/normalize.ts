import type { NormalizedTorBoxItem, TorBoxFile, TorBoxSource } from "../types/domain.js";
import { detectTags } from "../parser/tags.js";

const asRecord = (value: unknown): Record<string, unknown> => (value && typeof value === "object" ? (value as Record<string, unknown>) : {});
const asString = (value: unknown, fallback = ""): string => (typeof value === "string" ? value : value == null ? fallback : String(value));
const asNumber = (value: unknown): number | undefined => (typeof value === "number" ? value : typeof value === "string" && value ? Number(value) : undefined);

const asLabelStrings = (value: unknown): string[] => {
  if (!Array.isArray(value)) return typeof value === "string" ? [value] : [];
  return value.map((entry) => (typeof entry === "string" ? entry : asString(asRecord(entry).name ?? asRecord(entry).label ?? ""))).filter(Boolean);
};

// TorBox exposes an `airlocked` boolean on /torrents/mylist, /usenet/mylist and /webdl/mylist.
// Prefer that field; fall back to variant keys or an "airlock" tag/label for forward-compatibility.
const detectAirlock = (row: Record<string, unknown>): Pick<NormalizedTorBoxItem, "airlock" | "airlockSource" | "airlockReason"> => {
  for (const key of ["airlocked", "is_airlock", "in_airlock", "airlock"]) {
    if (key in row) {
      const value = Boolean(row[key]);
      return { airlock: value, airlockSource: "field", airlockReason: `field ${key}=${value}` };
    }
  }
  const labels = [...asLabelStrings(row.tags), ...asLabelStrings(row.labels), ...asLabelStrings(row.categories)];
  if (labels.some((label) => /airlock/i.test(label))) {
    return { airlock: true, airlockSource: "tag", airlockReason: "tag/label contains 'airlock'" };
  }
  return { airlock: undefined, airlockSource: undefined, airlockReason: undefined };
};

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

  const airlock = detectAirlock(row);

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
    airlock: airlock.airlock,
    airlockSource: airlock.airlockSource,
    airlockReason: airlock.airlockReason,
    files,
    tags: detectTags(`${rawName} ${files.map((file) => file.fileName).join(" ")}`)
  };
};
