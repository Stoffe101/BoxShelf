export interface StremioManifest {
  id: string;
  version: string;
  name: string;
  description: string;
  logo?: string;
  background?: string;
  resources: Array<string | { name: string; types?: string[]; idPrefixes?: string[] }>;
  types: string[];
  catalogs: StremioCatalog[];
  idPrefixes?: string[];
  behaviorHints?: Record<string, unknown>;
}

export interface StremioCatalog {
  type: string;
  id: string;
  name: string;
  extra?: Array<{ name: string; isRequired?: boolean; options?: string[] }>;
}

export interface StremioMetaPreview {
  id: string;
  type: string;
  name: string;
  poster?: string;
  posterShape?: "poster" | "square" | "landscape";
  background?: string;
  releaseInfo?: string;
  genres?: string[];
  description?: string;
}

export interface StremioMeta extends StremioMetaPreview {
  videos?: Array<{
    id: string;
    title: string;
    season: number;
    episode: number;
    released?: string;
    overview?: string;
    thumbnail?: string;
  }>;
}

export interface StremioStream {
  name?: string;
  title?: string;
  description?: string;
  url?: string;
  externalUrl?: string;
  subtitles?: Array<{ id?: string; url: string; lang: string }>;
  behaviorHints?: Record<string, unknown>;
}
