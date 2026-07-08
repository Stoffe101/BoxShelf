export const schemaSql = `
CREATE TABLE IF NOT EXISTS torbox_items (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  raw_name TEXT NOT NULL,
  added_at TEXT,
  payload_json TEXT NOT NULL,
  indexed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS torbox_files (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_size INTEGER,
  payload_json TEXT NOT NULL,
  FOREIGN KEY(item_id) REFERENCES torbox_items(id)
);

CREATE TABLE IF NOT EXISTS media_entries (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  raw_name TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  added_at TEXT,
  confidence REAL NOT NULL,
  needs_fixing INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS metadata_matches (
  key TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  tmdb_id INTEGER,
  payload_json TEXT NOT NULL,
  confidence REAL NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS manual_overrides (
  match TEXT PRIMARY KEY,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stream_mappings (
  entry_id TEXT NOT NULL,
  torbox_item_id TEXT NOT NULL,
  source TEXT NOT NULL,
  file_id TEXT,
  payload_json TEXT NOT NULL,
  PRIMARY KEY(entry_id, torbox_item_id, file_id)
);

CREATE TABLE IF NOT EXISTS app_config (
  key TEXT PRIMARY KEY,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS index_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  level TEXT NOT NULL,
  message TEXT NOT NULL,
  context_json TEXT,
  created_at TEXT NOT NULL
);
`;
