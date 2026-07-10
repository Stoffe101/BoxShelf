import type { AppConfig } from "../config/appConfig.js";
import { detectAudioInfo, type AudioInfo } from "../parser/audioInfo.js";
import { parseRelease } from "../parser/releaseParser.js";
import type { MediaEntry, StreamMapping } from "../types/domain.js";
import { formatBytes } from "../utils/format.js";

export type AudioSource = "file" | "parent" | "pack-union" | "unknown";

const codecPriority = ["TrueHD", "DTS-HD MA", "DTS", "Atmos", "EAC3", "AC3", "AAC", "FLAC"];

const hasAudio = (info: AudioInfo): boolean => info.codecs.length > 0 || info.channels.length > 0;

/** One clean primary-codec + channel label, e.g. "DTS-HD MA 5.1" — not a union of every codec. */
const compactAudioLabel = (info: AudioInfo): string | undefined => {
  const primary =
    info.codecs.includes("TrueHD") && info.codecs.includes("Atmos")
      ? "TrueHD Atmos"
      : codecPriority.find((codec) => info.codecs.includes(codec)) ?? info.codecs[0];
  const label = [primary, info.channels[0]].filter(Boolean).join(" ");
  return label || undefined;
};

/**
 * Prefer audio parsed from the specific file; fall back to the parent/pack name, then the
 * tag union, so we don't smear a whole season pack's audio onto one episode when the file
 * itself tells us the truth. Reports which layer the audio came from for debug.
 */
const resolveAudio = (entry: MediaEntry, mapping: StreamMapping): { info: AudioInfo; source: AudioSource } => {
  const fileAudio = detectAudioInfo(mapping.fileName);
  if (hasAudio(fileAudio)) return { info: fileAudio, source: "file" };
  const parentAudio = detectAudioInfo(entry.rawName);
  if (hasAudio(parentAudio)) return { info: parentAudio, source: "parent" };
  const packAudio = detectAudioInfo(entry.rawName, mapping.fileName, entry.tags.join(" "));
  if (hasAudio(packAudio)) return { info: packAudio, source: "pack-union" };
  return { info: packAudio, source: "unknown" };
};

// Premium compact stream cards use emoji glyphs; disabling icons falls back to clean text.
const emojiMap: Record<string, string> = {
  Box: "📦",
  OK: "⚡",
  Lock: "🔒",
  TV: "📺",
  Film: "🎞",
  Audio: "🔊",
  Size: "💾",
  Play: "✅"
};

const icon = (enabled: boolean, value: string): string => (enabled ? `${emojiMap[value] ?? value} ` : "");

const uniq = (items: Array<string | undefined>): string[] => [...new Set(items.filter(Boolean) as string[])];

/** Which layer a stream's audio would be read from — for debug reporting. */
export const audioSourceFor = (entry: MediaEntry, mapping: StreamMapping): AudioSource => resolveAudio(entry, mapping).source;

export const formatStreamDisplay = (
  entry: MediaEntry,
  mapping: StreamMapping,
  config: AppConfig
): { name: string; title: string; description: string; audioSource: AudioSource } => {
  const display = config.streamDisplay;
  const parsed = parseRelease(mapping.fileName ?? entry.fileName ?? entry.rawName);
  const { info: audio, source: audioSource } = resolveAudio(entry, mapping);
  const episode = mapping.season && mapping.episode ? `S${String(mapping.season).padStart(2, "0")}E${String(mapping.episode).padStart(2, "0")}` : undefined;
  const qualityParts = uniq([
    parsed.qualityTags.includes("4K") ? "2160p" : parsed.qualityTags.find((tag) => tag === "1080p" || tag === "720p"),
    display.showSource ? parsed.sourceTags[0] : undefined,
    parsed.qualityTags.includes("REMUX") ? "REMUX" : undefined,
    parsed.qualityTags.includes("HDR") ? "HDR" : undefined,
    parsed.qualityTags.includes("Dolby Vision") ? "DV" : undefined,
    display.showCodec ? parsed.codecTags[0] : undefined
  ]);
  // One primary codec + channel, plus only MULTi/Dual flags — no giant codec unions.
  const audioLabel = compactAudioLabel(audio);
  const audioFlags = audio.flags.filter((flag) => flag === "MULTi" || flag === "Dual Audio");
  const audioParts = display.showAudio && audioLabel ? uniq([audioLabel, ...audioFlags]) : [];
  const languageParts = display.showLanguageTags ? parsed.languageTags : [];
  const size = display.showFileSize ? formatBytes(mapping.size ?? entry.size) : undefined;
  const mediaLabel = episode ? `${episode}${entry.title ? ` • ${entry.title}` : ""}` : entry.title;
  const group = display.showReleaseGroup && parsed.externalParser?.group ? parsed.externalParser.group : undefined;
  const cached = display.showCachedStatus ? "Cached" : undefined;
  const airlock = (mapping.airlock ?? entry.airlock) === true;
  const airlockLabel = airlock ? `  ${icon(display.showIcons, "Lock")}AirLock` : "";

  const descriptionLines = display.compact
    ? [
        `${icon(display.showIcons, "Box")}TorBox${airlockLabel}${cached ? `  ${icon(display.showIcons, "OK")}${cached}` : ""}`,
        qualityParts.length ? `${icon(display.showIcons, episode ? "TV" : "Film")}${episode ? `${episode} • ` : ""}${qualityParts.join(" • ")}` : undefined,
        audioParts.length || languageParts.length ? `${icon(display.showIcons, "Audio")}${[...audioParts, ...languageParts].join(" • ")}` : undefined,
        size ? `${icon(display.showIcons, "Size")}${size}` : undefined,
        `${icon(display.showIcons, "Play")}${mediaLabel}`,
        group ? `Group: ${group}` : undefined,
        display.showRawReleaseName ? `Raw: ${mapping.fileName ?? entry.rawName}` : undefined
      ]
    : [
        `Source: TorBox${airlock ? " AirLock" : ""}${cached ? " cached" : ""}`,
        qualityParts.length ? `Video: ${qualityParts.join(" / ")}` : undefined,
        audioParts.length ? `Audio: ${audioParts.join(" / ")}` : undefined,
        languageParts.length ? `Languages: ${languageParts.join(", ")}` : undefined,
        size ? `Size: ${size}` : undefined,
        group ? `Group: ${group}` : undefined,
        display.showRawReleaseName ? `Raw: ${mapping.fileName ?? entry.rawName}` : undefined
      ];

  const titleParts = uniq([episode, qualityParts[0], parsed.qualityTags.includes("REMUX") ? "REMUX" : undefined, parsed.sourceTags[0], size]);

  return {
    name: "BoxShelf • TorBox",
    title: titleParts.length ? titleParts.join(" • ") : "BoxShelf • TorBox",
    description: descriptionLines.filter(Boolean).join("\n"),
    audioSource
  };
};
