# BoxShelf

A beautiful Stremio library for your TorBox media.

BoxShelf is a private/local-first Stremio addon that turns media already in your TorBox dashboard into clean Stremio catalogs with friendly titles, posters, metadata, tags, and playable streams. It is not a public torrent indexer and does not search public torrent sites.

BoxShelf is now Cinemeta-first: when a library item can be confidently mapped to an IMDb ID, catalogs use the normal Cinemeta/Stremio ID such as `tt0241527` or episode IDs such as `tt0238784:5:8`, and BoxShelf focuses on providing the matching TorBox stream. BoxShelf custom `boxshelf:` metadata IDs are kept for unmatched, low-confidence, or special/debug items.

By default, catalogs use the Marvel-style grouped layout: the first Stremio dropdown is `BoxShelf`, and the second dropdown contains `Movies`, `Series`, `Anime Movies`, and the other subcategories. The setup page can switch back to legacy Movie/Series catalog grouping if a Stremio client does not handle custom catalog types reliably.

## What The Docs Check Confirmed

- Stremio addons expose resources such as `catalog`, `meta`, `stream`, and `subtitle` through `manifest.json`.
- Catalog handlers return `metas`, which are lightweight preview cards with fields such as `id`, `type`, `name`, `poster`, `background`, `releaseInfo`, `genres`, and `description`.
- Meta handlers return one detailed `meta` object. Series metadata can include `videos` with `id`, `season`, `episode`, and title/overview fields.
- Stream handlers return `streams`; BoxShelf resolves TorBox download links server-side and only returns the playable URL to Stremio.
- Catalog extras such as `search`, `genre`, and `skip` are declared in the manifest and passed to catalog endpoints.
- TMDB image URLs are built from `/configuration` image data: `secure_base_url`, a file size such as `w500`, and the returned `poster_path`/`backdrop_path`.
- TorBox docs currently use `https://api.torbox.app/v1/api`; library list endpoints are `GET /torrents/mylist` and `GET /usenet/mylist`, and download links are `GET /torrents/requestdl` and `GET /usenet/requestdl`.
- I did not find support in the Stremio addon protocol for placing addon catalogs inside the native Library tab. BoxShelf therefore implements the closest supported behavior: clearly named BoxShelf catalogs in Stremio addon catalog areas such as Discover/Home/Board.

## Setup

```bash
npm install
cp .env.example .env
npm run dev
```

Install in Stremio:

```text
http://localhost:7000/manifest.json
```

The addon runs with fake fixture data by default, so you can test it without secrets.

Open the setup page:

```text
http://localhost:7000/
```

## Environment

Put real keys only in `.env`, never in MCP configuration:

```ini
TORBOX_API_KEY=your_torbox_key
TMDB_API_KEY=your_tmdb_v4_bearer_token
PORT=7000
HOST=0.0.0.0
BASE_URL=http://localhost:7000
CACHE_TTL_MINUTES=60
USE_FIXTURES=true
REFRESH_TOKEN=change-this-local-token
ADMIN_TOKEN=
```

Set `USE_FIXTURES=false` when you want to index your live TorBox library. TorBox access stays server-side.

## Metadata Matching

Cinemeta-first does not mean BoxShelf can magically know every IMDb ID from a messy filename. BoxShelf first parses TorBox item, folder, and file names, then tries local known-title hints, manual overrides, and optional TMDB search/external IDs to find the IMDb ID that Cinemeta understands.

TMDB is optional and stays server-side, but it is recommended for real libraries. Without it, BoxShelf can still match clean releases and built-in known-title hints, but series, anime, and episode-title-only files are more likely to need manual overrides.

Series packs use parent TorBox item/folder context when possible. For example, a parent item like `The Bear S03 1080p DSNP...` with files named `Caramel.mkv` and `Focaccia.mkv` is treated as `The Bear`, not separate shows called `The Bear Caramel` or `The Bear Focaccia`. If only file order is available inside a season pack, BoxShelf can infer episode numbers with lower diagnostic confidence and show that in `/debug`.

## Catalogs

- BoxShelf - Movies
- BoxShelf - Series
- BoxShelf - Anime Movies
- BoxShelf - Anime Series
- BoxShelf - Recently Added Movies
- BoxShelf - Recently Added Series
- BoxShelf - 4K / HDR Movies
- BoxShelf - 4K / HDR Series
- BoxShelf - REMUX Movies
- BoxShelf - Needs Fixing Movies, hidden by default
- BoxShelf - Needs Fixing Series, hidden by default

Needs Fixing and Recently Added catalogs keep extras simple with `search` and `skip`. The media and quality catalogs expose narrower `genre` filters tailored to their type.

In grouped mode these appear without the `BoxShelf - ` prefix:

- `BoxShelf` / `Movies`
- `BoxShelf` / `Series`
- `BoxShelf` / `Anime Movies`
- `BoxShelf` / `Anime Series`
- `BoxShelf` / `Recently Added Movies`
- `BoxShelf` / `Recently Added Series`
- `BoxShelf` / `4K / HDR Movies`
- `BoxShelf` / `4K / HDR Series`
- `BoxShelf` / `REMUX Movies`
Needs Fixing catalogs are debug catalogs. They are hidden from Stremio by default to keep the addon polished, but they can be enabled from the setup page when you want unmatched items visible in Stremio.

## Title Aliases

`config/title-aliases.json` maps localized/foreign or messy titles to a canonical title **without** requiring an IMDb ID. The alias feeds the TMDB resolver, which finds the external IMDb ID automatically:

```json
{
  "aliases": [
    { "alias": "Il Trono Di Spade", "canonicalTitle": "Game of Thrones", "type": "series", "language": "it" },
    { "alias": "A Nova Onda do Imperador", "canonicalTitle": "The Emperor's New Groove", "type": "movie", "year": 2000, "language": "pt-BR" }
  ]
}
```

Aliases resolve *before* known hints and TMDB but *after* manual overrides. Editing this file invalidates cached "no match" failures so they are retried on the next reprocess. The `/debug` page has a "Copy alias" button per unresolved row.

## Resolver Strictness

The setup page exposes a resolver strictness preset (Strict / Balanced default / Aggressive) that sets the confidence floor and how aggressively ambiguous single-word or future-dated titles are rejected. The goal is high-confidence automatic matches, not a zero internal-unmatched count. Use "Clear metadata cache + reprocess" after changing it.

## Manual Overrides

Use `config/manual-overrides.json` for low-confidence matches:

```json
{
  "overrides": [
    {
      "match": "Lilla Jonssonligan Pa Kollo",
      "type": "movie",
      "tmdbId": 120130,
      "imdbId": "tt...",
      "year": 2004,
      "title": "Lilla Jonssonligan pa kollo"
    },
    {
      "match": "The Bear Caramel",
      "type": "series",
      "imdbId": "tt14452776",
      "title": "The Bear",
      "season": 2,
      "episode": 6
    }
  ]
}
```

The debug page has copy buttons for safe override snippets and a safe debug summary. Copied summaries redact URL-like strings and long token-like values and do not include API keys or private TorBox stream URLs.

## Useful Endpoints

- `GET /manifest.json`
- `GET /health`
- `GET /config`
- `GET /catalog/BoxShelf/movies.json`
- `GET /catalog/BoxShelf/series.json`
- `GET /meta/movie/{boxshelf-id}.json`
- `GET /stream/movie/{boxshelf-id}.json`
- `POST /config`
- `POST /config/test/torbox`
- `POST /config/test/tmdb`
- `POST /refresh`
- `POST /reprocess`
- `GET /debug`

Config editing, refresh, and cache clearing are local-only by default. For remote deployment, set `ADMIN_TOKEN` and send it as `x-boxshelf-admin-token`.

## Local Stremio Install Notes

If Stremio says it failed to fetch the manifest but the browser can open it:

- Use Stremio Desktop for local HTTP addons; Stremio Web may not reach local HTTP services.
- Keep `npm run dev` or `npm run start` running.
- Try `http://127.0.0.1:7000/manifest.json` instead of `localhost`.
- Check Windows Firewall for Node.js.
- Uninstall old BoxShelf addon entries and restart Stremio if it cached a stale manifest.

## Audio Track Names

Stremio/player audio track labels usually come from the media container itself. If an MKV has unnamed internal audio tracks, the player may show `Track1`, `Track2`, and so on. Stremio stream responses do not provide a supported way to rename those embedded audio tracks.

What BoxShelf does:

- Sets `behaviorHints.filename` for direct URL streams, using the selected TorBox file name.
- Detects audio hints from release/file names such as `MULTi`, `Dual Audio`, `TrueHD`, `DTS-HD MA`, `Atmos`, `AAC`, `AC3`, `EAC3`, `5.1`, and `7.1`.
- Shows detected audio info in the stream title/description and debug page.

What BoxShelf cannot reasonably do in the MVP:

- Rename embedded MKV audio tracks through the addon stream response.
- Remux or proxy media just to rewrite track metadata. That would be slow, storage-heavy, and risky for a local-first addon.

Properly tagged MKV audio tracks, or an external player that reads more container metadata, may display better audio names.

## Scripts

```bash
npm run dev
npm run build
npm run start
npm test
npm run lint
```

## Deployment Notes

Render, Railway, Fly.io, and a VPS all work as long as the public `BASE_URL` points to the deployed service and `.env` contains your keys. Keep the addon private because it exposes your personal TorBox library as Stremio catalogs.

## MVP Status

Working:

- Fixture-first indexing without real keys.
- TorBox torrent and usenet list/download-link client adapters.
- TMDB movie/TV matching with local fixture fallback.
- Pack splitting for multi-movie collections.
- Season pack and episode mapping for series metadata.
- Stremio manifest, catalog, meta, and stream endpoints.
- SQLite cache/index tables for TorBox items, files, media entries, metadata matches, manual overrides, and stream mappings.
- Basic manual override JSON.
- Local debug page.

Not fully implemented yet:

- Rich TMDB episode metadata fetching.
- Anime-specific AniList/Kitsu matching.
- Manual correction UI.
- Authenticated user configuration URLs.
- Watch progress integrations.

## Phase 2 Ideas

- Add AniList/Kitsu matching for anime.
- Add a small web UI for corrections and tag edits.
- Fetch TMDB season/episode details for better thumbnails.
- Add multiple debrid services.
- Add optional AIOStreams integration.
