import { createHmac, timingSafeEqual } from "node:crypto";
import { Readable } from "node:stream";
import type { Request, Response } from "express";
import { getEffectiveConfig } from "../config/appConfig.js";
import { baseUrl, env } from "../config/env.js";
import { TorBoxClient } from "../torbox/client.js";
import type { StreamMapping } from "../types/domain.js";
import { logger } from "../utils/logger.js";
import { safeHost, type TokenClassification } from "../utils/urlSafety.js";

/**
 * Server-side secret for signing proxy tokens. Derived from the TorBox key (via HMAC, so the key
 * is never emitted) to stay stable across restarts without extra config; override with
 * STREAM_PROXY_SECRET. Never sent to clients.
 */
const proxySecret =
  env.STREAM_PROXY_SECRET ||
  createHmac("sha256", "boxshelf-stream-proxy").update(env.TORBOX_API_KEY ?? "boxshelf-dev-secret").digest("hex");

const PROXY_TTL_MS = 12 * 60 * 60 * 1000; // long enough for a viewing session

interface ProxyPayload {
  s: StreamMapping["source"];
  i: string;
  f: string;
  e: number;
}

type MappingRef = Pick<StreamMapping, "source" | "torboxItemId" | "fileId">;

const sign = (body: string): string => createHmac("sha256", proxySecret).update(body).digest("base64url");

/** Sign a short-lived token referencing a stream mapping. Contains no API key and no upstream URL. */
export const signStreamToken = (mapping: MappingRef, now = Date.now()): string => {
  const payload: ProxyPayload = { s: mapping.source, i: mapping.torboxItemId, f: mapping.fileId ?? "", e: now + PROXY_TTL_MS };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body)}`;
};

export const verifyStreamToken = (token: string, now = Date.now()): ProxyPayload | undefined => {
  const parts = token.split(".");
  if (parts.length !== 2) return undefined;
  const [body, signature] = parts;
  const expected = sign(body!);
  const provided = Buffer.from(signature!);
  const expectedBuf = Buffer.from(expected);
  if (provided.length !== expectedBuf.length || !timingSafeEqual(provided, expectedBuf)) return undefined;
  try {
    const payload = JSON.parse(Buffer.from(body!, "base64url").toString("utf8")) as ProxyPayload;
    if (!payload.i || typeof payload.e !== "number" || payload.e < now) return undefined;
    return payload;
  } catch {
    return undefined;
  }
};

/** Local BoxShelf proxy URL for Stremio — never contains the API key or the upstream URL. */
export const buildProxyUrl = (mapping: MappingRef): string => `${baseUrl}/proxy/stream/${signStreamToken(mapping)}`;

export interface StreamAudit {
  rawApiKeyInUpstreamUrl: boolean;
  proxyRequired: boolean;
  upstreamHost: string;
  classification: TokenClassification;
  checkedAt: string;
}

let lastAudit: StreamAudit | undefined;

/** Record the most recent (sanitized) delivery audit for display in setup/debug. Host only. */
export const recordStreamAudit = (upstreamUrl: string, classification: TokenClassification, proxyRequired: boolean): void => {
  lastAudit = {
    rawApiKeyInUpstreamUrl: classification === "raw-api-key",
    proxyRequired,
    upstreamHost: safeHost(upstreamUrl),
    classification,
    checkedAt: new Date().toISOString()
  };
};

export const getStreamAudit = (): StreamAudit | undefined => lastAudit;

const SAFE_UPSTREAM_HEADERS = ["content-type", "content-length", "content-range", "accept-ranges"];

/**
 * Byte-streaming proxy. Fetches a fresh TorBox URL server-side and pipes the body through so the
 * client never sees the upstream URL or API key. Forwards Range for seeking. Never a 302 redirect
 * (that would leak the upstream URL in Location). Never logs the upstream URL.
 */
export const handleProxyStream = async (req: Request, res: Response): Promise<void> => {
  const rawToken = req.params.token;
  const token = Array.isArray(rawToken) ? (rawToken[0] ?? "") : (rawToken ?? "");
  const payload = verifyStreamToken(token);
  if (!payload) {
    res.status(403).json({ error: "Invalid or expired stream token" });
    return;
  }

  const config = getEffectiveConfig();
  const useMock = payload.i.startsWith("fixture-");
  const torbox = new TorBoxClient(useMock ? undefined : config.torboxApiKey, config.sources);

  let upstreamUrl: string;
  try {
    upstreamUrl = await torbox.requestDownloadLink(payload.s, payload.i, payload.f || undefined);
  } catch {
    res.status(502).json({ error: "Upstream stream unavailable" });
    return;
  }

  const isHead = req.method === "HEAD";
  const range = Array.isArray(req.headers.range) ? req.headers.range[0] : req.headers.range;
  let upstream: globalThis.Response;
  try {
    upstream = await fetch(upstreamUrl, {
      method: isHead ? "HEAD" : "GET",
      headers: range ? { Range: range } : undefined
    });
  } catch {
    // Never include the upstream URL in the error.
    logger.warn("Stream proxy upstream fetch failed", { host: safeHost(upstreamUrl) });
    res.status(502).json({ error: "Upstream fetch failed" });
    return;
  }

  res.status(upstream.status);
  for (const header of SAFE_UPSTREAM_HEADERS) {
    const value = upstream.headers.get(header);
    if (value) res.setHeader(header, value);
  }

  if (isHead || !upstream.body) {
    res.end();
    return;
  }

  const nodeStream = Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]);
  req.on("close", () => nodeStream.destroy());
  nodeStream.on("error", () => {
    if (!res.headersSent) res.status(502);
    res.end();
  });
  nodeStream.pipe(res);
};
