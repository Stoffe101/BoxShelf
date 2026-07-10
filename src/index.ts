import express from "express";
import helmet from "helmet";
import { handleCatalog } from "./addon/catalogHandler.js";
import { getManifest } from "./addon/manifest.js";
import { handleMeta } from "./addon/metaHandler.js";
import { handleStream } from "./addon/streamHandler.js";
import { getEffectiveConfig, saveConfig, toPublicConfig, version } from "./config/appConfig.js";
import { baseUrl, env } from "./config/env.js";
import { clearIndex, clearMetadataCache, getAirlockStatus, getEntries } from "./db/cache.js";
import { renderDebugPage } from "./public/debugPage.js";
import { renderSetupPage } from "./public/setupPage.js";
import { refreshIndex } from "./services/indexer.js";
import { getStreamAudit, handleProxyStream } from "./services/streamProxy.js";
import { TmdbClient } from "./tmdb/client.js";
import { TorBoxClient } from "./torbox/client.js";
import { logger } from "./utils/logger.js";

const app = express();
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-boxshelf-admin-token, x-boxshelf-refresh-token");
  if (req.method === "OPTIONS") return res.status(204).send();
  next();
});

const isLocalRequest = (req: express.Request): boolean => {
  const remoteAddress = req.socket.remoteAddress ?? "";
  return remoteAddress === "::1" || remoteAddress === "127.0.0.1" || remoteAddress === "::ffff:127.0.0.1" || remoteAddress.endsWith("127.0.0.1");
};

const canEditConfig = (req: express.Request): boolean => {
  if (isLocalRequest(req)) return true;
  return Boolean(env.ADMIN_TOKEN && req.header("x-boxshelf-admin-token") === env.ADMIN_TOKEN);
};

app.get("/", (_req, res) => {
  res.type("html").send(renderSetupPage());
});

app.get("/debug", (_req, res) => {
  res.type("html").send(renderDebugPage(getEntries()));
});

app.get("/health", (_req, res) => {
  res.json({ ok: true, name: "BoxShelf", version });
});

app.get("/config", (_req, res) => {
  res.json({ ...toPublicConfig(), streamAudit: getStreamAudit(), airlockStatus: getAirlockStatus() });
});

app.post("/config", (req, res) => {
  if (!canEditConfig(req)) return res.status(403).json({ error: "Configuration editing requires ADMIN_TOKEN outside localhost." });
  const saved = saveConfig(req.body ?? {});
  res.json(toPublicConfig(saved));
});

app.post("/config/test/torbox", async (req, res) => {
  if (!canEditConfig(req)) return res.status(403).json({ error: "Testing configuration requires ADMIN_TOKEN outside localhost." });
  const config = saveConfig(req.body ?? {});
  const client = new TorBoxClient(config.torboxApiKey, config.sources);
  res.json({ ok: await client.testConnection() });
});

app.post("/config/test/tmdb", async (req, res) => {
  if (!canEditConfig(req)) return res.status(403).json({ error: "Testing configuration requires ADMIN_TOKEN outside localhost." });
  const config = saveConfig(req.body ?? {});
  const client = new TmdbClient(config.tmdbApiKey, config.metadata.tmdbAuthMode);
  res.json(await client.testConnectionDetails());
});

app.post("/cache/clear", (req, res) => {
  if (!canEditConfig(req)) return res.status(403).json({ error: "Clearing cache requires ADMIN_TOKEN outside localhost." });
  clearIndex();
  res.json({ ok: true });
});

// Clear only the resolver/metadata cache (keeps config, keys, overrides). Follow with reprocess.
app.post("/cache/metadata/clear", (req, res) => {
  if (!canEditConfig(req)) return res.status(403).json({ error: "Clearing metadata cache requires ADMIN_TOKEN outside localhost." });
  clearMetadataCache();
  res.json({ ok: true });
});

app.get("/manifest.json", (_req, res) => {
  res.json(getManifest());
});

app.get("/catalog/:type/:id.json", (req, res) => {
  res.json(handleCatalog({ type: req.params.type, id: req.params.id, extra: req.query as Record<string, string> }));
});

app.get("/catalog/:type/:id/:extra.json", (req, res) => {
  const extra = Object.fromEntries(new URLSearchParams(req.params.extra));
  res.json(handleCatalog({ type: req.params.type, id: req.params.id, extra }));
});

app.get("/meta/:type/:id.json", (req, res) => {
  res.json(handleMeta(req.params.type as "movie" | "series", req.params.id));
});

app.get("/stream/:type/:id.json", async (req, res) => {
  res.json(await handleStream(req.params.type as "movie" | "series", req.params.id));
});

// Byte-streaming proxy: Stremio plays this local URL; the upstream TorBox URL and API key never leave the server.
app.get("/proxy/stream/:token", handleProxyStream);
app.head("/proxy/stream/:token", handleProxyStream);

app.post("/refresh", async (req, res) => {
  if (!canEditConfig(req) && !(env.REFRESH_TOKEN && req.header("x-boxshelf-refresh-token") === env.REFRESH_TOKEN)) {
    return res.status(403).json({ error: "Refresh is local-only unless ADMIN_TOKEN or REFRESH_TOKEN is supplied." });
  }
  res.json(await refreshIndex());
});

app.post("/reprocess", async (req, res) => {
  if (!canEditConfig(req) && !(env.REFRESH_TOKEN && req.header("x-boxshelf-refresh-token") === env.REFRESH_TOKEN)) {
    return res.status(403).json({ error: "Reprocess is local-only unless ADMIN_TOKEN or REFRESH_TOKEN is supplied." });
  }
  res.json(await refreshIndex());
});

app.use((req, res) => {
  res.status(404).json({ error: "Not found", path: req.path });
});

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  logger.error("Unhandled request error", error);
  res.status(500).json({ error: "Internal server error" });
});

await refreshIndex();

app.listen(env.PORT, env.HOST, () => {
  logger.info(`BoxShelf listening on ${env.HOST}:${env.PORT}`);
  logger.info(`Install in Stremio with http://localhost:${env.PORT}/manifest.json`);
  logger.info(`Install in Stremio with http://127.0.0.1:${env.PORT}/manifest.json`);
  logger.info(`Setup page: ${baseUrl}/`);
  logger.info(`Metadata mode: ${getEffectiveConfig().metadata.cinemetaFirst ? "Cinemeta-first" : "BoxShelf custom"}`);
});
