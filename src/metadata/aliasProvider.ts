import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { MediaType } from "../types/domain.js";
import { normalizeText, stableId } from "../utils/similarity.js";

export interface TitleAlias {
  alias: string;
  canonicalTitle: string;
  type?: MediaType | "unknown";
  year?: number;
  language?: string;
  country?: string;
  notes?: string;
  /** Optional. Aliases should NOT be required to carry an IMDb ID — TMDB resolves it. */
  imdbId?: string;
}

const aliasesPath = join(process.cwd(), "config", "title-aliases.json");

interface CachedAliases {
  signature: string;
  aliases: TitleAlias[];
  normalized: Array<{ normalizedAlias: string; alias: TitleAlias }>;
}

let cache: CachedAliases | undefined;

/** Cheap file signature (mtime + size) used to invalidate both this cache and the resolver cache. */
const fileSignature = (): string => {
  try {
    const stat = statSync(aliasesPath);
    return stableId(`${stat.mtimeMs}:${stat.size}`);
  } catch {
    return "absent";
  }
};

const load = (): CachedAliases => {
  const signature = fileSignature();
  if (cache && cache.signature === signature) return cache;
  let aliases: TitleAlias[] = [];
  try {
    const parsed = JSON.parse(readFileSync(aliasesPath, "utf8")) as { aliases?: TitleAlias[] };
    aliases = (parsed.aliases ?? []).filter((entry) => entry && entry.alias && entry.canonicalTitle);
  } catch {
    aliases = [];
  }
  const normalized = aliases
    .map((alias) => ({ normalizedAlias: normalizeText(alias.alias), alias }))
    .filter((entry) => entry.normalizedAlias.length > 0)
    // Longer aliases first so the most specific phrase wins on startsWith checks.
    .sort((a, b) => b.normalizedAlias.length - a.normalizedAlias.length);
  cache = { signature, aliases, normalized };
  return cache;
};

/** Signature string for cache-versioning (changes whenever the alias file changes). */
export const aliasSignature = (): string => load().signature;

export const getAliases = (): TitleAlias[] => load().aliases;

const typeCompatible = (aliasType: TitleAlias["type"], typeHint: MediaType): boolean =>
  !aliasType || aliasType === "unknown" || aliasType === typeHint;

/**
 * Resolve TorBox-derived candidate strings to a known alias.
 * Matches on exact normalized equality first, then a contained-phrase check, so a messy
 * raw name like "Il.Trono.Di.Spade.S05..." still maps to the canonical title.
 */
export const resolveAlias = (candidates: string[], typeHint: MediaType): TitleAlias | undefined => {
  const { normalized } = load();
  const normalizedCandidates = [...new Set(candidates.map((candidate) => normalizeText(candidate)).filter(Boolean))];
  if (!normalizedCandidates.length) return undefined;

  // Pass 1: exact normalized match (strongest).
  for (const { normalizedAlias, alias } of normalized) {
    if (!typeCompatible(alias.type, typeHint)) continue;
    if (normalizedCandidates.some((candidate) => candidate === normalizedAlias)) return alias;
  }
  // Pass 2: alias phrase contained in / prefixing a candidate (handles trailing release noise).
  for (const { normalizedAlias, alias } of normalized) {
    if (!typeCompatible(alias.type, typeHint)) continue;
    if (normalizedCandidates.some((candidate) => candidate.startsWith(`${normalizedAlias} `) || candidate.includes(` ${normalizedAlias} `))) {
      return alias;
    }
  }
  return undefined;
};
