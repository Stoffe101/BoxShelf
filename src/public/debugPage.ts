import { toPublicConfig } from "../config/appConfig.js";
import { baseUrl } from "../config/env.js";
import { getAirlockStatus, getIndexStats, getRecentIndexEvents } from "../db/cache.js";
import { detectAudioInfo } from "../parser/audioInfo.js";
import { parseRelease } from "../parser/releaseParser.js";
import { audioSourceFor } from "../services/streamFormatter.js";
import type { MediaEntry } from "../types/domain.js";

const overrideSnippet = (entry: MediaEntry): string =>
  JSON.stringify(
    {
      match: entry.title,
      type: entry.type,
      imdbId: entry.imdbId ?? "tt...",
      title: entry.title,
      season: entry.diagnostics?.parsedSeason,
      episode: entry.diagnostics?.parsedEpisode
    },
    null,
    2
  );

// A ready-to-paste config/title-aliases.json entry — canonical title feeds TMDB, no IMDb id required.
const aliasSnippet = (entry: MediaEntry): string =>
  JSON.stringify(
    {
      alias: entry.diagnostics?.parsedTitle || entry.title,
      canonicalTitle: entry.title,
      type: entry.type,
      year: entry.diagnostics?.parsedYear ?? entry.year,
      notes: "BoxShelf debug suggestion"
    },
    null,
    2
  );

/** Turn a needs-fixing entry into a concrete next step for the user. */
const recommendedAction = (entry: MediaEntry): string => {
  if (!entry.needsFixing) return "";
  if (entry.tags.includes("Anime")) return "Likely anime; may need anime resolver provider";
  const diag = entry.diagnostics;
  if (diag?.probablyFixableWithTmdb && !diag?.tmdbSearchAttempted) return "Reprocess with TMDB helper enabled";
  if (!(diag?.parsedTitle || entry.title).trim()) return "Parser bug — add manual override";
  const year = diag?.parsedYear ?? entry.year;
  if (year && year > new Date().getFullYear() + 1) return "Future/unreleased — wait for TMDB/IMDb metadata";
  if (diag?.tmdbResults?.length) return "Ambiguous/low confidence — add alias or manual override";
  return "Add title alias, or manual override if truly missing";
};

const entryRow = (entry: MediaEntry): string => {
  const parsed = parseRelease(entry.fileName ?? entry.rawName);
  const audio = detectAudioInfo(entry.rawName, entry.fileName, entry.tags.join(" "));
  const audioSource = entry.streamMappings[0] ? audioSourceFor(entry, entry.streamMappings[0]) : "unknown";
  const fileCount = entry.streamMappings.length;
  const action = recommendedAction(entry);
  const reason = entry.diagnostics?.failureReason ?? (entry.needsFixing ? "Low confidence or missing IMDb ID" : "Matched");
  const candidates = entry.diagnostics?.titleCandidates ?? parsed.titleCandidates;
  const probablyMatchable = Boolean(entry.diagnostics?.probablyFixableWithTmdb) || (entry.needsFixing && (candidates.length > 1 || Boolean(parsed.season || entry.diagnostics?.parsedSeason)));
  const tmdbResults = entry.diagnostics?.tmdbResults?.map((result) => `${result.title}${result.year ? ` (${result.year})` : ""}${result.imdbId ? ` ${result.imdbId}` : ""} ${result.confidence.toFixed(2)}`).join(" | ") ?? "";
  return `<tr data-type="${entry.type}" data-anime="${entry.tags.includes("Anime")}" data-fixing="${entry.needsFixing}" data-season="${Boolean(parsed.season || entry.diagnostics?.parsedSeason)}" data-probable="${probablyMatchable}" data-confidence="${entry.confidence}" data-added="${entry.addedAt ?? ""}" data-reason="${escapeAttr(reason)}">
    <td>${entry.type}</td>
    <td>${escapeHtml(entry.title)}</td>
    <td>${entry.imdbId ?? entry.id}</td>
    <td>${entry.confidence.toFixed(2)}</td>
    <td>${escapeHtml(reason)}</td>
    <td>${escapeHtml(entry.rawName)}</td>
    <td>${escapeHtml(entry.fileName ?? entry.streamMappings[0]?.fileName ?? "")}</td>
    <td>${escapeHtml(entry.diagnostics?.parsedTitle ?? parsed.cleanTitle)}</td>
    <td>${entry.diagnostics?.parsedYear ?? parsed.year ?? ""}</td>
    <td>${escapeHtml(entry.diagnostics?.titleSource ?? "")}</td>
    <td>${entry.diagnostics?.parsedSeason ?? parsed.season ?? ""}</td>
    <td>${entry.diagnostics?.parsedEpisode ?? parsed.episode ?? ""}</td>
    <td>${escapeHtml(entry.diagnostics?.parsedEpisodeTitle ?? parsed.episodeTitle ?? "")}</td>
    <td>${escapeHtml(candidates.join(" | "))}</td>
    <td>${entry.diagnostics?.tmdbSearchAttempted ? "yes" : "no"}</td>
    <td>${escapeHtml(entry.diagnostics?.bestMatch ?? "")}</td>
    <td>${escapeHtml(tmdbResults)}</td>
    <td>${entry.diagnostics?.probablyFixableWithTmdb ? '<span class="pill">Likely matchable with TMDB helper</span>' : ""}</td>
    <td>${fileCount}</td>
    <td>${escapeHtml(audio.summary ?? "")}${audio.summary ? ` <span class="pill">${audioSource}</span>` : escapeHtml(audioSource)}</td>
    <td>${escapeHtml(action)}</td>
    <td>
      <button class="copyOverride" data-override="${escapeAttr(overrideSnippet(entry))}">Copy override</button>
      <button class="copyAlias" data-alias="${escapeAttr(aliasSnippet(entry))}">Copy alias</button>
    </td>
  </tr>`;
};

const section = (title: string, entries: MediaEntry[]): string => `
  <h2>${title} <span class="pill">${entries.length}</span></h2>
  <table>
    <thead><tr><th>Type</th><th>Title</th><th>ID</th><th>Conf</th><th>Reason</th><th>Raw item</th><th>File</th><th>Parsed title</th><th>Year</th><th>Source</th><th>S</th><th>E</th><th>Episode title</th><th>Candidates</th><th>TMDB</th><th>Best</th><th>TMDB results</th><th>Badge</th><th>Streams</th><th>Audio</th><th>Next action</th><th>Actions</th></tr></thead>
    <tbody>${entries.map(entryRow).join("")}</tbody>
  </table>`;

const duplicateSection = (events: ReturnType<typeof getRecentIndexEvents>): string => `
  <h2>Duplicate Merge Diagnostics <span class="pill">${events.length}</span></h2>
  ${
    events.length
      ? `<table>
          <thead><tr><th>ID</th><th>Count</th><th>Raw source names</th><th>When</th></tr></thead>
          <tbody>${events
            .map((event) => {
              const context = event.context as { id?: string; count?: number; rawNames?: string[] } | undefined;
              return `<tr><td>${escapeHtml(context?.id ?? "")}</td><td>${context?.count ?? ""}</td><td>${escapeHtml((context?.rawNames ?? []).join(" | "))}</td><td>${escapeHtml(event.createdAt)}</td></tr>`;
            })
            .join("")}</tbody>
        </table>`
      : "<p>No duplicate media entries were merged in recent index events.</p>"
  }`;

export const renderDebugPage = (entries: MediaEntry[]): string => {
  const stats = getIndexStats();
  const airlockStatus = getAirlockStatus();
  const config = toPublicConfig();
  const events = getRecentIndexEvents(50);
  const matchedMovies = entries.filter((entry) => entry.type === "movie" && !entry.needsFixing);
  const matchedSeries = entries.filter((entry) => entry.type === "series" && !entry.needsFixing);
  const unmatchedMovies = entries.filter((entry) => entry.type === "movie" && entry.needsFixing);
  const unmatchedSeries = entries.filter((entry) => entry.type === "series" && entry.needsFixing);
  const anime = entries.filter((entry) => entry.tags.includes("Anime"));
  const duplicateEvents = events.filter((event) => event.message.includes("Merged duplicate"));
  const diagnosticsEvent = events.find((event) => event.message === "Resolver/index diagnostics");
  const resolverStats = diagnosticsEvent?.context?.resolverStats as Record<string, number> | undefined;
  const ignoredCounts = diagnosticsEvent?.context?.ignoredCounts as Record<string, number> | undefined;
  const finalStates = entries.reduce<Record<string, number>>((acc, entry) => {
    const state = entry.diagnostics?.finalState ?? (entry.needsFixing ? "needs_manual_review" : entry.type === "movie" ? "matched_movie" : "matched_series");
    acc[state] = (acc[state] ?? 0) + 1;
    return acc;
  }, {});

  const safeSummary = {
    stats,
    unmatched: [...unmatchedMovies, ...unmatchedSeries].map((entry) => ({
      rawName: sanitizeDebugText(entry.rawName),
      fileName: sanitizeDebugText(entry.fileName ?? entry.streamMappings[0]?.fileName ?? ""),
      parsedTitle: sanitizeDebugText(entry.diagnostics?.parsedTitle ?? ""),
      parsedYear: entry.diagnostics?.parsedYear,
      titleSource: entry.diagnostics?.titleSource,
      candidates: entry.diagnostics?.titleCandidates?.map(sanitizeDebugText),
      tmdbSearchAttempted: entry.diagnostics?.tmdbSearchAttempted,
      tmdbResults: entry.diagnostics?.tmdbResults,
      bestMatch: entry.diagnostics?.bestMatch,
      probablyFixableWithTmdb: entry.diagnostics?.probablyFixableWithTmdb,
      confidence: entry.confidence,
      reason: entry.diagnostics?.failureReason ?? "Low confidence or missing IMDb ID",
      override: JSON.parse(overrideSnippet(entry)) as unknown
    }))
  };

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>BoxShelf Debug</title>
    <style>
      :root { color-scheme: dark; font-family: Inter, ui-sans-serif, system-ui, Segoe UI, sans-serif; background: #0c0f14; color: #eef2f7; }
      body { margin: 0; }
      main { max-width: 1500px; margin: 0 auto; padding: 30px 18px 48px; }
      h1 { margin: 0; font-size: 42px; letter-spacing: 0; }
      h2 { font-size: 18px; margin-top: 28px; }
      p { color: #aeb7c4; }
      a { color: #93c5fd; }
      .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin: 20px 0; }
      .stat { border: 1px solid #273244; background: #111823; border-radius: 8px; padding: 12px; }
      .stat strong { display: block; font-size: 24px; }
      .tools { display: flex; flex-wrap: wrap; gap: 10px; margin: 18px 0; }
      input, select, button { background: #0b111a; color: #f8fafc; border: 1px solid #334155; border-radius: 6px; padding: 8px 10px; }
      button { cursor: pointer; background: #1d4ed8; border-color: #3b82f6; }
      table { width: 100%; border-collapse: collapse; background: #111823; border: 1px solid #273244; border-radius: 8px; overflow: hidden; margin-bottom: 22px; }
      th, td { text-align: left; padding: 8px 9px; border-bottom: 1px solid #273244; vertical-align: top; font-size: 12px; }
      th { color: #cbd5e1; background: #172033; position: sticky; top: 0; }
      td:nth-child(6), td:nth-child(7), td:nth-child(12) { max-width: 320px; overflow-wrap: anywhere; }
      .pill { display: inline-block; border: 1px solid #334155; background: #0d141f; border-radius: 999px; padding: 5px 9px; margin-right: 6px; color: #cbd5e1; }
      .hidden { display: none; }
    </style>
  </head>
  <body>
    <main>
      <h1>BoxShelf Debug</h1>
      <p><a href="/">Setup</a> | <a href="${baseUrl}/manifest.json">Manifest</a> | <a href="${baseUrl}/health">Health</a></p>
      <p><span class="pill">${config.mode}</span><span class="pill">${config.metadata.mode}</span><span class="pill">Catalogs: ${config.catalogGrouping}</span><span class="pill">TorBox ${config.torboxConfigured ? "configured" : "not configured"}</span></p>
      <p>Manual overrides file: <code>config/manual-overrides.json</code>. After editing it, use Refresh/Reprocess from setup.</p>
      <div class="stats">
        ${stat("TorBox items", stats.torboxItems)}
        ${stat("Files", stats.files)}
        ${stat("Matched movies", stats.matchedMovies)}
        ${stat("Matched series", stats.matchedSeries)}
        ${stat("Likely anime", stats.likelyAnime)}
        ${stat("Unmatched", stats.unmatched)}
        ${stat("IMDb mappings", stats.imdbMappings)}
        ${stat("BoxShelf IDs", stats.customMappings)}
        ${stat("Stream mappings", stats.streamMappings)}
        ${stat("Duplicate merges", duplicateEvents.length)}
        ${stat("Unresolved probably matchable", finalStates.unresolved_probably_matchable ?? 0)}
        ${stat("Needs manual review", finalStates.needs_manual_review ?? 0)}
        ${stat("Ignored junk/non-media", Object.values(ignoredCounts ?? {}).reduce((sum, count) => sum + count, 0))}
        ${stat("Manual overrides", resolverStats?.manualOverride ?? 0)}
        ${stat("Alias hits", resolverStats?.aliasHits ?? 0)}
        ${stat("Known-hint hits", resolverStats?.knownHints ?? 0)}
        ${stat("TMDB requests", resolverStats?.tmdbRequests ?? 0)}
        ${stat("TMDB successes", resolverStats?.tmdbSuccesses ?? 0)}
        ${stat("TMDB failures", resolverStats?.tmdbFailures ?? 0)}
        ${stat("TMDB low-confidence rejects", resolverStats?.tmdbLowConfidenceRejects ?? 0)}
        ${stat("Stale failure retries", resolverStats?.staleFailureRetries ?? 0)}
        ${stat("Cache hits", resolverStats?.localCacheHits ?? 0)}
        ${stat("Cache misses", resolverStats?.localCacheMisses ?? 0)}
        ${stat("AirLock items", stats.airlockItems)}
        ${stat("AirLock files", stats.airlockFiles)}
        ${stat("AirLock movies", stats.airlockMovies)}
        ${stat("AirLock series", stats.airlockSeries)}
        ${stat("AirLock unmatched", stats.airlockUnmatched)}
      </div>
      <p><span class="pill">AirLock detection: ${airlockStatus.available ? "available (field: airlocked)" : "unavailable"}</span><span class="pill">AirLock items: ${airlockStatus.items}</span></p>
      <h2>Resolver Stats</h2>
      <p>${resolverStats ? escapeHtml(JSON.stringify(resolverStats)) : "No resolver stats yet. Run Refresh/Reprocess."}</p>
      <h2>Ignored File Stats</h2>
      <p>${ignoredCounts ? escapeHtml(JSON.stringify(ignoredCounts)) : "No ignored file stats yet."}</p>
      <div class="tools">
        <input id="search" placeholder="Search debug rows" />
        <select id="typeFilter"><option value="">All types</option><option value="movie">Movie</option><option value="series">Series</option><option value="anime">Likely anime</option></select>
        <select id="reasonFilter"><option value="">All reasons</option>${[...new Set(entries.map((entry) => entry.diagnostics?.failureReason ?? (entry.needsFixing ? "Low confidence or missing IMDb ID" : "Matched")))].map((reason) => `<option>${escapeHtml(reason)}</option>`).join("")}</select>
        <select id="seasonFilter"><option value="">Season/Episode any</option><option value="yes">Has season/episode</option></select>
        <select id="matchableFilter"><option value="">All confidence groups</option><option value="yes">Probably matchable</option><option value="fixing">Needs Fixing only</option></select>
        <select id="sort"><option value="">Original sort</option><option value="confidence">Sort confidence</option><option value="newest">Sort newest</option><option value="streams">Sort largest stream count</option></select>
        <button id="copySummary">Copy debug summary</button>
      </div>
      <p id="copyStatus"></p>
      <h2>Recent Errors / Warnings</h2>
      ${events.length ? events.map((event) => `<p><span class="pill">${event.level}</span>${escapeHtml(event.message)} ${event.context ? `<code>${escapeHtml(JSON.stringify(event.context))}</code>` : ""}</p>`).join("") : "<p>No recent index events.</p>"}
      ${section("Matched Movies", matchedMovies)}
      ${section("Matched Series", matchedSeries)}
      ${section("Unmatched Movies", unmatchedMovies)}
      ${section("Unmatched Series", unmatchedSeries)}
      ${section("Likely Anime", anime)}
      ${duplicateSection(duplicateEvents)}
    </main>
    <script>
      const safeSummary = ${JSON.stringify(safeSummary)};
      const rows = Array.from(document.querySelectorAll("tbody tr"));
      const search = document.querySelector("#search");
      const typeFilter = document.querySelector("#typeFilter");
      const reasonFilter = document.querySelector("#reasonFilter");
      const seasonFilter = document.querySelector("#seasonFilter");
      const matchableFilter = document.querySelector("#matchableFilter");
      const sort = document.querySelector("#sort");
      function applyFilters() {
        const q = search.value.toLowerCase();
        rows.forEach((row) => {
          const typeOk = !typeFilter.value || row.dataset.type === typeFilter.value || (typeFilter.value === "anime" && row.dataset.anime === "true");
          const reasonOk = !reasonFilter.value || row.dataset.reason === reasonFilter.value;
          const seasonOk = !seasonFilter.value || row.dataset.season === "true";
          const matchableOk = !matchableFilter.value || (matchableFilter.value === "yes" && row.dataset.probable === "true") || (matchableFilter.value === "fixing" && row.dataset.fixing === "true");
          const searchOk = !q || row.innerText.toLowerCase().includes(q);
          row.classList.toggle("hidden", !(typeOk && reasonOk && seasonOk && matchableOk && searchOk));
        });
      }
      [search, typeFilter, reasonFilter, seasonFilter, matchableFilter].forEach((el) => el.addEventListener("input", applyFilters));
      sort.addEventListener("input", () => {
        document.querySelectorAll("tbody").forEach((tbody) => {
          const sorted = Array.from(tbody.querySelectorAll("tr")).sort((a, b) => {
            if (sort.value === "confidence") return Number(a.dataset.confidence) - Number(b.dataset.confidence);
            if (sort.value === "newest") return (b.dataset.added || "").localeCompare(a.dataset.added || "");
            if (sort.value === "streams") return Number(b.children[18].innerText) - Number(a.children[18].innerText);
            return 0;
          });
          sorted.forEach((row) => tbody.appendChild(row));
        });
      });
      document.querySelectorAll(".copyOverride").forEach((button) => {
        button.addEventListener("click", async () => {
          await navigator.clipboard.writeText(button.dataset.override);
          document.querySelector("#copyStatus").textContent = "Override snippet copied.";
        });
      });
      document.querySelectorAll(".copyAlias").forEach((button) => {
        button.addEventListener("click", async () => {
          await navigator.clipboard.writeText(button.dataset.alias);
          document.querySelector("#copyStatus").textContent = "Alias snippet copied — paste into config/title-aliases.json.";
        });
      });
      document.querySelector("#copySummary").addEventListener("click", async () => {
        await navigator.clipboard.writeText(JSON.stringify(safeSummary, null, 2));
        document.querySelector("#copyStatus").textContent = "Safe debug summary copied.";
      });
      const view = new URLSearchParams(location.search).get("view");
      if (view === "unmatched-series") { typeFilter.value = "series"; matchableFilter.value = "fixing"; }
      if (view === "unmatched-movies") { typeFilter.value = "movie"; matchableFilter.value = "fixing"; }
      if (view === "matched-series") { typeFilter.value = "series"; reasonFilter.value = "Matched"; }
      applyFilters();
    </script>
  </body>
</html>`;
};

const stat = (label: string, value: number) => `<div class="stat"><strong>${value}</strong>${label}</div>`;

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

const escapeAttr = (value: string): string => escapeHtml(value).replace(/\n/g, "&#10;");

const sanitizeDebugText = (value: string): string =>
  value
    .replace(/https?:\/\/\S+/gi, "[redacted-url]")
    .replace(/\b(?:Bearer\s+)?[A-Za-z0-9_-]{32,}\b/g, "[redacted-token]");
