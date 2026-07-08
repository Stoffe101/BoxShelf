import { env } from "../config/env.js";
import type { NormalizedTorBoxItem, TorBoxSource } from "../types/domain.js";
import { logger } from "../utils/logger.js";
import { classifyTorBoxToken, safeHost } from "../utils/urlSafety.js";
import { normalizeTorBoxItem } from "./normalize.js";

interface TorBoxResponse<T> {
  success: boolean;
  error: string | null;
  detail: string;
  data: T;
}

export class TorBoxClient {
  private readonly base = "https://api.torbox.app/v1/api";

  constructor(
    private readonly apiKey = env.TORBOX_API_KEY,
    private readonly sources = { torrents: true, usenet: true }
  ) {}

  async listLibrary(): Promise<NormalizedTorBoxItem[]> {
    if (!this.apiKey) return [];
    const [torrents, usenet] = await Promise.all([
      this.sources.torrents ? this.listSource("torrent", "/torrents/mylist") : Promise.resolve([]),
      this.sources.usenet ? this.listSource("usenet", "/usenet/mylist") : Promise.resolve([])
    ]);
    return [...torrents, ...usenet];
  }

  async testConnection(): Promise<boolean> {
    if (!this.apiKey) return false;
    const response = await fetch(`${this.base}/torrents/mylist?offset=0&limit=1`, {
      headers: { Authorization: `Bearer ${this.apiKey}`, Accept: "application/json" }
    });
    return response.ok;
  }

  async requestDownloadLink(source: TorBoxSource, itemId: string, fileId?: string): Promise<string> {
    if (!this.apiKey) {
      return "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4";
    }
    const path = source === "usenet" || source === "nzb" ? "/usenet/requestdl" : "/torrents/requestdl";
    const params = new URLSearchParams({
      token: this.apiKey,
      redirect: "false",
      append_name: "true"
    });
    params.set(source === "usenet" || source === "nzb" ? "usenet_id" : "torrent_id", itemId);
    if (fileId) params.set("file_id", fileId);
    else params.set("zip_link", "true");

    const response = await fetch(`${this.base}${path}?${params}`);
    const json = (await response.json()) as TorBoxResponse<string | { url?: string; link?: string }>;
    if (!response.ok || !json.success) {
      logger.warn("TorBox requestdl failed", { status: response.status, detail: json.detail, error: json.error });
      throw new Error(json.detail || "TorBox download link request failed");
    }
    const link = typeof json.data === "string" ? json.data : (json.data?.url ?? json.data?.link);
    // TorBox can answer success:true with data:null for removed/stale files — guard the deref.
    if (!link) throw new Error("TorBox did not return a playable URL");
    // Security audit (sanitized): warn — host only, never the URL/token — if the raw API key leaks.
    if (classifyTorBoxToken(link, this.apiKey) === "raw-api-key") {
      logger.warn("TorBox playable URL embeds the raw API key; consider proxy mode", { host: safeHost(link) });
    }
    return link;
  }

  private async listSource(source: TorBoxSource, path: string): Promise<NormalizedTorBoxItem[]> {
    const params = new URLSearchParams({ offset: "0", limit: "1000" });
    const response = await fetch(`${this.base}${path}?${params}`, {
      headers: { Authorization: `Bearer ${this.apiKey}`, Accept: "application/json" }
    });
    const json = (await response.json()) as TorBoxResponse<unknown[] | unknown>;
    if (!response.ok || !json.success) {
      logger.warn("TorBox mylist failed", { status: response.status, detail: json.detail, error: json.error, source });
      return [];
    }
    const rows = Array.isArray(json.data) ? json.data : json.data ? [json.data] : [];
    return rows.map((item) => normalizeTorBoxItem(source, item));
  }
}
