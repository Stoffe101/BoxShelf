import { allCatalogIds, allFilterTags, debugCatalogIds, normalCatalogIds, toPublicConfig } from "../config/appConfig.js";
import { baseUrl } from "../config/env.js";
import { getIndexStats, getRecentIndexEvents } from "../db/cache.js";

const catalogNames: Record<string, string> = {
  movies: "Movies",
  series: "Series",
  "anime-movies": "Anime Movies",
  "anime-series": "Anime Series",
  "recent-movies": "Recently Added Movies",
  "recent-series": "Recently Added Series",
  "4k-hdr-movies": "4K / HDR Movies",
  "4k-hdr-series": "4K / HDR Series",
  "remux-movies": "REMUX Movies",
  "airlock-movies": "AirLock Movies",
  "airlock-series": "AirLock Series",
  "needs-fixing-movies": "Needs Fixing Movies",
  "needs-fixing-series": "Needs Fixing Series"
};

export const renderSetupPage = (): string => {
  const config = toPublicConfig();
  const stats = getIndexStats();
  const events = getRecentIndexEvents(100);
  const warningCount = events.filter((event) => event.level === "warn").length;
  const errorCount = events.filter((event) => event.level === "error").length;
  const duplicateMerges = events.filter((event) => event.message.includes("Merged duplicate")).length;
  const lastRefresh = events.find((event) => event.message === "BoxShelf index refreshed");
  const durationMs = typeof lastRefresh?.context?.durationMs === "number" ? lastRefresh.context.durationMs : undefined;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>BoxShelf Setup</title>
    <style>
      :root { color-scheme: dark; font-family: Inter, ui-sans-serif, system-ui, Segoe UI, sans-serif; background: #0b0f14; color: #edf2f7; }
      body { margin: 0; }
      main { max-width: 1180px; margin: 0 auto; padding: 28px 18px 56px; }
      h1 { margin: 0; font-size: 48px; letter-spacing: 0; }
      h2 { margin: 0 0 14px; font-size: 18px; }
      p { margin: 6px 0; color: #aab6c5; }
      a { color: #9bd3ff; }
      .top { display: flex; justify-content: space-between; gap: 18px; align-items: flex-start; margin-bottom: 24px; }
      .grid { display: grid; grid-template-columns: repeat(12, 1fr); gap: 14px; }
      section { grid-column: span 6; border: 1px solid #263142; border-radius: 8px; background: #111823; padding: 16px; }
      .wide { grid-column: span 12; }
      label { display: grid; gap: 6px; color: #dce5ef; font-size: 14px; margin: 10px 0; }
      input, select { background: #0b111a; color: #f8fafc; border: 1px solid #334155; border-radius: 6px; padding: 9px 10px; }
      input[type="checkbox"] { width: 18px; height: 18px; }
      .checks { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 8px 14px; }
      .check { display: flex; gap: 8px; align-items: center; margin: 0; }
      .actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 14px; }
      button, .button { border: 1px solid #3b82f6; background: #1d4ed8; color: white; border-radius: 7px; padding: 9px 12px; cursor: pointer; text-decoration: none; font: inherit; }
      button.secondary, .button.secondary { background: #111827; border-color: #334155; }
      .status { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; }
      .stat { border: 1px solid #263142; background: #0d141f; border-radius: 8px; padding: 12px; }
      .stat strong { display: block; font-size: 22px; margin-bottom: 4px; }
      .pill { display: inline-block; border: 1px solid #334155; background: #0d141f; border-radius: 999px; padding: 5px 9px; margin: 3px 4px 3px 0; color: #cbd5e1; }
      #message { min-height: 24px; color: #a7f3d0; }
      .warn { color: #fbbf24; }
      @media (max-width: 760px) { section { grid-column: span 12; } .top { display: block; } h1 { font-size: 36px; } }
    </style>
  </head>
  <body>
    <main>
      <div class="top">
        <div>
          <h1>BoxShelf</h1>
          <p>A beautiful Stremio library for your TorBox media.</p>
        </div>
        <div>
          <span class="pill">v${config.version}</span>
          <span class="pill">${config.mode === "real" ? "Real TorBox library" : "Fixture/demo mode"}</span>
          <span class="pill">Cinemeta-first</span>
        </div>
      </div>

      <div class="grid">
        <section class="wide">
          <h2>Status</h2>
          <div class="status">
            <div class="stat"><strong>${config.torboxConfigured ? "Yes" : "No"}</strong>TorBox API key ${config.torboxKeyMasked ?? ""}</div>
            <div class="stat"><strong>${config.tmdbConfigured ? "Yes" : "No"}</strong>TMDB helper ${config.tmdbKeyMasked ?? ""}</div>
            <div class="stat"><strong>${stats.mediaEntries}</strong>Media entries indexed</div>
            <div class="stat"><strong>${stats.imdbMappings}</strong>Cinemeta/IMDb mappings</div>
            <div class="stat"><strong>${stats.torboxItems}</strong>TorBox items</div>
            <div class="stat"><strong>${stats.files}</strong>Files</div>
            <div class="stat"><strong>${stats.matchedMovies}</strong>Matched movies</div>
            <div class="stat"><strong>${stats.matchedSeries}</strong>Matched series</div>
            <div class="stat"><strong>${stats.unmatched}</strong>Unmatched</div>
            <div class="stat"><strong>${stats.likelyAnime}</strong>Likely anime</div>
            <div class="stat"><strong>${stats.streamMappings}</strong>Stream mappings</div>
            <div class="stat"><strong>${lastRefresh ? formatDate(lastRefresh.createdAt) : "Never"}</strong>Last refresh</div>
            <div class="stat"><strong>${durationMs ? `${durationMs} ms` : "n/a"}</strong>Indexing duration</div>
            <div class="stat"><strong>${warningCount}</strong>Recent warnings</div>
            <div class="stat"><strong>${errorCount}</strong>Recent errors</div>
            <div class="stat"><strong>${duplicateMerges}</strong>Duplicate merges</div>
          </div>
          ${config.tmdbConfigured ? "" : `<p class="warn"><strong>TMDB helper is optional, but strongly recommended for matching.</strong> Cinemeta handles metadata after BoxShelf has an IMDb ID. TMDB helps BoxShelf find that IMDb ID from messy TorBox file names, especially movies with release-group noise, series, anime, and episode-title-only files. The TMDB key is stored server-side only.</p>`}
          <p>Install URL: <a href="${baseUrl}/manifest.json">${baseUrl}/manifest.json</a></p>
          <p>Health URL: <a href="${baseUrl}/health">${baseUrl}/health</a></p>
          <p>Debug URL: <a href="${baseUrl}/debug">${baseUrl}/debug</a></p>
        </section>

        <section>
          <h2>Keys And Mode</h2>
          <label>TorBox API key <input id="torboxApiKey" type="password" placeholder="Leave blank to keep current key" /></label>
          <label>Optional TMDB API key <input id="tmdbApiKey" type="password" placeholder="Leave blank to keep current key" /></label>
          <label>TMDB credential type
            <select id="tmdbAuthMode">
              <option value="auto">Auto-detect (recommended)</option>
              <option value="v3">v3 API key (api_key query)</option>
              <option value="bearer">v4 Bearer token (Authorization header)</option>
            </select>
          </label>
          <p class="warn">Auto-detect treats keys starting with <code>eyJ</code> as v4 Bearer tokens and 32-character keys as v3 API keys, and will retry the other style once if the first is rejected. After adding or updating a TMDB key, save configuration and use Reprocess unmatched so BoxShelf can retry title/year to IMDb matching.</p>
          <label>Mode
            <select id="mode">
              <option value="fixture">Fixture/demo mode</option>
              <option value="real">Real TorBox library mode</option>
            </select>
          </label>
          <label>Catalog grouping style
            <select id="catalogGrouping">
              <option value="grouped">BoxShelf grouped mode</option>
              <option value="legacy">Legacy Movie/Series mode</option>
            </select>
          </label>
          <label class="check"><input id="sourceTorrents" type="checkbox" /> Torrents</label>
          <label class="check"><input id="sourceUsenet" type="checkbox" /> Usenet/NZB</label>
        </section>

        <section>
          <h2>Metadata</h2>
          <label class="check"><input id="cinemetaFirst" type="checkbox" /> Cinemeta-first / IMDb ID mode</label>
          <label class="check"><input id="tmdbHelper" type="checkbox" /> TMDB fallback/helper when key exists</label>
          <label class="check"><input id="boxshelfMeta" type="checkbox" /> BoxShelf custom metadata only for unmatched/special items</label>
          <label>Resolver strictness
            <select id="resolverStrictness">
              <option value="strict">Strict (fewest false matches)</option>
              <option value="balanced">Balanced (default)</option>
              <option value="aggressive">Aggressive (most matches)</option>
            </select>
          </label>
          <label>Minimum match confidence <input id="minimumConfidence" type="number" min="0.1" max="0.99" step="0.01" /></label>
          <label class="check"><input id="showLowConfidence" type="checkbox" /> Show low-confidence matches in normal catalogs</label>
          <label class="check"><input id="unmatchedOnly" type="checkbox" /> Put unmatched items only in Needs Fixing</label>
          <label>Cache TTL minutes <input id="cacheTtlMinutes" type="number" min="1" step="1" /></label>
        </section>

        <section class="wide">
          <h2>Enabled Catalogs</h2>
          <p id="airlockStatus" class="warn">AirLock detection: checking…</p>
          <div class="actions">
            <button id="enableNormal" class="secondary">Enable all normal catalogs</button>
            <button id="disableDebug" class="secondary">Disable debug/Needs Fixing catalogs</button>
            <button id="resetCatalogs" class="secondary">Reset catalog defaults</button>
          </div>
          <h2>Normal Catalogs</h2>
          <div class="checks">${normalCatalogIds
            .map((id) => `<label class="check"><input class="catalog" type="checkbox" value="${id}" /> ${catalogNames[id]}</label>`)
            .join("")}</div>
          <h2>Debug Catalogs</h2>
          <div class="checks">${allCatalogIds
            .filter((id) => debugCatalogIds.includes(id as (typeof debugCatalogIds)[number]))
            .map((id) => `<label class="check"><input class="catalog" type="checkbox" value="${id}" /> ${catalogNames[id]}</label>`)
            .join("")}</div>
        </section>

        <section class="wide">
          <h2>Enabled Filters</h2>
          <div class="checks">${allFilterTags.map((tag) => `<label class="check"><input class="filter" type="checkbox" value="${tag}" /> ${tag}</label>`).join("")}</div>
        </section>

        <section class="wide">
          <h2>Indexing And Stream Display</h2>
          <div class="checks">
            <label>Minimum video size MB <input id="minimumVideoFileSizeMb" type="number" min="1" step="1" /></label>
            <label class="check"><input id="ignoreSamplesExtras" type="checkbox" /> Ignore samples/extras/junk videos</label>
            <label class="check"><input id="showIgnoredInDebug" type="checkbox" /> Show ignored files in debug</label>
            <label class="check"><input id="streamCompact" type="checkbox" /> Compact stream cards</label>
            <label class="check"><input id="streamIcons" type="checkbox" /> Show icons/emojis</label>
            <label class="check"><input id="streamRaw" type="checkbox" /> Show raw release names</label>
            <label class="check"><input id="streamSize" type="checkbox" /> Show file size</label>
            <label class="check"><input id="streamAudio" type="checkbox" /> Show audio</label>
            <label class="check"><input id="streamCodec" type="checkbox" /> Show codec</label>
            <label class="check"><input id="streamSource" type="checkbox" /> Show source</label>
            <label class="check"><input id="streamCached" type="checkbox" /> Show cached status</label>
            <label class="check"><input id="streamGroup" type="checkbox" /> Show release group</label>
            <label class="check"><input id="streamLang" type="checkbox" /> Show language tags</label>
            <label class="check"><input id="streamDedupe" type="checkbox" /> Deduplicate identical streams</label>
            <label>Stream sort mode
              <select id="streamSort">
                <option value="best">Best quality first</option>
                <option value="smallest">Smallest first</option>
                <option value="recent">Recently added first</option>
                <option value="source">Source priority</option>
              </select>
            </label>
          </div>
        </section>

        <section class="wide">
          <h2>Stream Delivery</h2>
          <label>Stream delivery mode
            <select id="streamProxyMode">
              <option value="auto">Auto (recommended)</option>
              <option value="proxy">Proxy (safest)</option>
              <option value="direct">Direct (only if safe)</option>
            </select>
          </label>
          <p class="warn">Auto and Proxy route playback through BoxShelf so the TorBox CDN URL and your API key never reach Stremio. Direct is only used when the upstream URL is classified safe; if it would expose the key, BoxShelf falls back to proxy automatically.</p>
          <p id="streamAudit">Last stream audit: run a stream to populate.</p>
        </section>

        <section class="wide">
          <h2>Actions</h2>
          <div class="actions">
            <button id="save">Save configuration</button>
            <button id="testTorbox" class="secondary">Test TorBox connection</button>
            <button id="testTmdb" class="secondary">Test TMDB connection</button>
            <button id="refresh" class="secondary">Refresh library/index</button>
            <button id="reprocess" class="secondary">Reprocess unmatched</button>
            <button id="reprocessTmdb" class="secondary">Save and reprocess with TMDB</button>
            <button id="clearMetadataCache" class="secondary">Clear metadata cache + reprocess</button>
            <button id="clearCache" class="secondary">Clear cache</button>
            <a class="button secondary" href="/manifest.json">Open manifest.json</a>
            <a class="button secondary" href="/debug">Open debug page</a>
            <a class="button secondary" href="/debug?view=unmatched-series">View unmatched series</a>
            <a class="button secondary" href="/debug?view=unmatched-movies">View unmatched movies</a>
            <a class="button secondary" href="/debug?view=matched-series">View matched series</a>
            <button id="copyInstall" class="secondary">Copy/install URL</button>
          </div>
          <p id="message"></p>
          <p class="warn">For remote deployment, set ADMIN_TOKEN before editing configuration over the network.</p>
        </section>

        <section class="wide">
          <h2>Recent Index Events</h2>
          ${events.length ? events.map((event) => `<p><span class="pill">${event.level}</span> ${escapeHtml(event.message)}</p>`).join("") : "<p>No index events yet.</p>"}
        </section>
      </div>
    </main>
    <script>
      const installUrl = "${baseUrl}/manifest.json";
      const state = ${JSON.stringify(config)};
      const qs = (selector) => document.querySelector(selector);
      const qsa = (selector) => Array.from(document.querySelectorAll(selector));
      const message = (text) => { qs("#message").textContent = text; };
      function hydrate() {
        qs("#mode").value = state.mode;
        qs("#catalogGrouping").value = state.catalogGrouping;
        qs("#sourceTorrents").checked = state.sources.torrents;
        qs("#sourceUsenet").checked = state.sources.usenet;
        qs("#cinemetaFirst").checked = state.metadata.cinemetaFirst;
        qs("#tmdbHelper").checked = state.metadata.tmdbHelper;
        qs("#tmdbAuthMode").value = state.metadata.tmdbAuthMode || "auto";
        qs("#boxshelfMeta").checked = state.metadata.boxshelfMetaForUnmatchedOnly;
        qs("#resolverStrictness").value = state.matching.resolverStrictness || "balanced";
        qs("#minimumConfidence").value = state.matching.minimumConfidence;
        qs("#showLowConfidence").checked = state.matching.showLowConfidenceInNormalCatalogs;
        qs("#unmatchedOnly").checked = state.matching.unmatchedOnlyInNeedsFixing;
        qs("#cacheTtlMinutes").value = state.cacheTtlMinutes;
        qsa(".catalog").forEach((input) => input.checked = state.enabledCatalogs.includes(input.value));
        qsa(".filter").forEach((input) => input.checked = state.enabledFilters.includes(input.value));
        qs("#minimumVideoFileSizeMb").value = state.indexing.minimumVideoFileSizeMb;
        qs("#ignoreSamplesExtras").checked = state.indexing.ignoreSamplesExtras;
        qs("#showIgnoredInDebug").checked = state.indexing.showIgnoredInDebug;
        qs("#streamCompact").checked = state.streamDisplay.compact;
        qs("#streamIcons").checked = state.streamDisplay.showIcons;
        qs("#streamRaw").checked = state.streamDisplay.showRawReleaseName;
        qs("#streamSize").checked = state.streamDisplay.showFileSize;
        qs("#streamAudio").checked = state.streamDisplay.showAudio;
        qs("#streamCodec").checked = state.streamDisplay.showCodec;
        qs("#streamSource").checked = state.streamDisplay.showSource;
        qs("#streamCached").checked = state.streamDisplay.showCachedStatus;
        qs("#streamGroup").checked = state.streamDisplay.showReleaseGroup;
        qs("#streamLang").checked = state.streamDisplay.showLanguageTags;
        qs("#streamDedupe").checked = state.streamDisplay.deduplicateIdenticalStreams;
        qs("#streamSort").value = state.streamDisplay.sortMode;
        qs("#streamProxyMode").value = state.streamProxyMode || "auto";
        renderStreamAudit();
        renderAirlockStatus();
      }
      function renderAirlockStatus() {
        const a = state.airlockStatus;
        const el = qs("#airlockStatus");
        if (!el) return;
        if (!a) { el.textContent = "AirLock detection: unknown (run Refresh)."; return; }
        el.textContent = a.available
          ? "AirLock detection: available (TorBox 'airlocked' field). Detected AirLock items: " + a.items + ". AirLock Movies/Series catalogs below."
          : "AirLock detection: unavailable — TorBox did not expose an 'airlocked' field in the last index. AirLock catalogs will be empty.";
      }
      function renderStreamAudit() {
        const a = state.streamAudit;
        const el = qs("#streamAudit");
        if (!a) { el.textContent = "Last stream audit: none yet (play or open a stream to populate)."; return; }
        const directSafe = a.rawApiKeyInUpstreamUrl ? "no" : (a.classification === "cdn-signature-like" || a.classification === "no-token" ? "yes" : "unknown");
        el.textContent = "Last stream audit — direct URL safe: " + directSafe + " | proxy required: " + (a.proxyRequired ? "yes" : "no") + " | classification: " + a.classification + " | upstream host: " + a.upstreamHost;
        if (a.rawApiKeyInUpstreamUrl && qs("#streamProxyMode").value === "direct") {
          el.textContent += "  ⚠ Raw API key detected in upstream URL — switch to Auto or Proxy.";
        }
      }
      function payload() {
        const data = {
          sources: { torrents: qs("#sourceTorrents").checked, usenet: qs("#sourceUsenet").checked },
          mode: qs("#mode").value,
          metadata: {
            cinemetaFirst: qs("#cinemetaFirst").checked,
            tmdbHelper: qs("#tmdbHelper").checked,
            tmdbAuthMode: qs("#tmdbAuthMode").value,
            boxshelfMetaForUnmatchedOnly: qs("#boxshelfMeta").checked
          },
          enabledCatalogs: qsa(".catalog").filter((input) => input.checked).map((input) => input.value),
          enabledFilters: qsa(".filter").filter((input) => input.checked).map((input) => input.value),
          matching: {
            minimumConfidence: Number(qs("#minimumConfidence").value),
            resolverStrictness: qs("#resolverStrictness").value,
            showLowConfidenceInNormalCatalogs: qs("#showLowConfidence").checked,
            unmatchedOnlyInNeedsFixing: qs("#unmatchedOnly").checked
          },
          indexing: {
            minimumVideoFileSizeMb: Number(qs("#minimumVideoFileSizeMb").value),
            ignoreSamplesExtras: qs("#ignoreSamplesExtras").checked,
            showIgnoredInDebug: qs("#showIgnoredInDebug").checked
          },
          streamDisplay: {
            compact: qs("#streamCompact").checked,
            showIcons: qs("#streamIcons").checked,
            showRawReleaseName: qs("#streamRaw").checked,
            showFileSize: qs("#streamSize").checked,
            showAudio: qs("#streamAudio").checked,
            showCodec: qs("#streamCodec").checked,
            showSource: qs("#streamSource").checked,
            showCachedStatus: qs("#streamCached").checked,
            showReleaseGroup: qs("#streamGroup").checked,
            showLanguageTags: qs("#streamLang").checked,
            deduplicateIdenticalStreams: qs("#streamDedupe").checked,
            sortMode: qs("#streamSort").value
          },
          streamProxyMode: qs("#streamProxyMode").value,
          cacheTtlMinutes: Number(qs("#cacheTtlMinutes").value)
        };
        data.catalogGrouping = qs("#catalogGrouping").value;
        if (qs("#torboxApiKey").value) data.torboxApiKey = qs("#torboxApiKey").value;
        if (qs("#tmdbApiKey").value) { data.tmdbApiKey = qs("#tmdbApiKey").value; data.metadata.tmdbHelper = true; }
        return data;
      }
      async function post(url, body) {
        const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
        const json = await response.json();
        if (!response.ok) throw new Error(json.error || "Request failed");
        return json;
      }
      qs("#save").onclick = async () => { await post("/config", payload()); message("Configuration saved."); };
      qs("#testTorbox").onclick = async () => { const result = await post("/config/test/torbox", payload()); message(result.ok ? "TorBox connection works." : "TorBox connection failed."); };
      qs("#testTmdb").onclick = async () => {
        const result = await post("/config/test/tmdb", payload());
        const modeLabel = result.authMode ? " [auth: " + result.authMode + "]" : "";
        message(result.ok
          ? "TMDB works: configuration, movie search, and external IMDb IDs succeeded" + (result.imdbId ? " (" + result.imdbId + ")" : "") + modeLabel + "."
          : "TMDB failed" + modeLabel + ": " + (result.error || "movie search or external IMDb IDs did not work."));
      };
      qs("#refresh").onclick = async () => { const result = await post("/refresh"); message("Refreshed " + result.entries + " entries from " + result.mode + " mode."); };
      qs("#reprocess").onclick = async () => { const result = await post("/reprocess"); message("Reprocessed " + result.entries + " entries from " + result.mode + " mode."); };
      qs("#reprocessTmdb").onclick = async () => {
        const data = payload();
        data.metadata.tmdbHelper = true;
        await post("/config", data);
        const result = await post("/reprocess");
        message("Saved TMDB settings and reprocessed " + result.entries + " entries from " + result.mode + " mode.");
      };
      qs("#clearCache").onclick = async () => { await post("/cache/clear"); message("Cache cleared."); };
      qs("#clearMetadataCache").onclick = async () => {
        await post("/config", payload());
        await post("/cache/metadata/clear");
        const result = await post("/reprocess");
        message("Cleared metadata cache and reprocessed " + result.entries + " entries from " + result.mode + " mode.");
      };
      qs("#copyInstall").onclick = async () => { await navigator.clipboard.writeText(installUrl); message("Install URL copied."); };
      qs("#enableNormal").onclick = () => { const normal = ${JSON.stringify([...normalCatalogIds])}; qsa(".catalog").forEach((input) => { if (normal.includes(input.value)) input.checked = true; }); message("Normal catalogs enabled."); };
      qs("#disableDebug").onclick = () => { const debug = ${JSON.stringify([...debugCatalogIds])}; qsa(".catalog").forEach((input) => { if (debug.includes(input.value)) input.checked = false; }); message("Debug catalogs disabled."); };
      qs("#resetCatalogs").onclick = () => { const normal = ${JSON.stringify([...normalCatalogIds])}; qsa(".catalog").forEach((input) => input.checked = normal.includes(input.value)); message("Catalog defaults restored."); };
      hydrate();
    </script>
  </body>
</html>`;
};

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

const formatDate = (value: string): string => new Date(value).toLocaleString("sv-SE", { dateStyle: "short", timeStyle: "medium" });
