import type { AppConfig } from "../config/appConfig.js";
import { detectAudioInfo } from "../parser/audioInfo.js";
import { parseRelease } from "../parser/releaseParser.js";
import type { MediaEntry, StreamMapping } from "../types/domain.js";
import { formatBytes } from "../utils/format.js";

// Premium compact stream cards use emoji glyphs; disabling icons falls back to clean text.
const emojiMap: Record<string, string> = {
  Box: "📦",
  OK: "⚡",
  TV: "📺",
  Film: "🎞",
  Audio: "🔊",
  Size: "💾",
  Play: "✅"
};

const icon = (enabled: boolean, value: string): string => (enabled ? `${emojiMap[value] ?? value} ` : "");

const uniq = (items: Array<string | undefined>): string[] => [...new Set(items.filter(Boolean) as string[])];

export const formatStreamDisplay = (entry: MediaEntry, mapping: StreamMapping, config: AppConfig): { name: string; title: string; description: string } => {
  const display = config.streamDisplay;
  const parsed = parseRelease(mapping.fileName ?? entry.fileName ?? entry.rawName);
  const audio = detectAudioInfo(entry.rawName, mapping.fileName, entry.tags.join(" "));
  const episode = mapping.season && mapping.episode ? `S${String(mapping.season).padStart(2, "0")}E${String(mapping.episode).padStart(2, "0")}` : undefined;
  const qualityParts = uniq([
    parsed.qualityTags.includes("4K") ? "2160p" : parsed.qualityTags.find((tag) => tag === "1080p" || tag === "720p"),
    display.showSource ? parsed.sourceTags[0] : undefined,
    parsed.qualityTags.includes("REMUX") ? "REMUX" : undefined,
    parsed.qualityTags.includes("HDR") ? "HDR" : undefined,
    parsed.qualityTags.includes("Dolby Vision") ? "DV" : undefined,
    display.showCodec ? parsed.codecTags[0] : undefined
  ]);
  const audioParts = display.showAudio ? uniq([audio.codecs.join(" / ") || audio.summary, ...audio.channels]) : [];
  const languageParts = display.showLanguageTags ? parsed.languageTags : [];
  const size = display.showFileSize ? formatBytes(mapping.size ?? entry.size) : undefined;
  const mediaLabel = episode ? `${episode}${entry.title ? ` • ${entry.title}` : ""}` : entry.title;
  const group = display.showReleaseGroup && parsed.externalParser?.group ? parsed.externalParser.group : undefined;
  const cached = display.showCachedStatus ? "Cached" : undefined;

  const descriptionLines = display.compact
    ? [
        `${icon(display.showIcons, "Box")}TorBox${cached ? `  ${icon(display.showIcons, "OK")}${cached}` : ""}`,
        qualityParts.length ? `${icon(display.showIcons, episode ? "TV" : "Film")}${episode ? `${episode} • ` : ""}${qualityParts.join(" • ")}` : undefined,
        audioParts.length || languageParts.length ? `${icon(display.showIcons, "Audio")}${[...audioParts, ...languageParts].join(" • ")}` : undefined,
        size ? `${icon(display.showIcons, "Size")}${size}` : undefined,
        `${icon(display.showIcons, "Play")}${mediaLabel}`,
        group ? `Group: ${group}` : undefined,
        display.showRawReleaseName ? `Raw: ${mapping.fileName ?? entry.rawName}` : undefined
      ]
    : [
        `Source: TorBox${cached ? " cached" : ""}`,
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
    description: descriptionLines.filter(Boolean).join("\n")
  };
};
