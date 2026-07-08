import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { schemaSql } from "./schema.js";

const dbPath = join(process.cwd(), "data", "boxshelf.sqlite");
mkdirSync(dirname(dbPath), { recursive: true });

export const db = new Database(dbPath);
db.pragma("journal_mode = WAL");

// Base schema is idempotent (CREATE TABLE IF NOT EXISTS), so it is safe to run on every boot.
db.exec(schemaSql);

/**
 * Forward-only migrations keyed on PRAGMA user_version.
 *
 * Deliberately conservative: startup NEVER drops stream_mappings, app_config,
 * manual_overrides, or metadata_matches. Rebuilding the index is an explicit action
 * (refresh/reprocess), not a boot side effect. Add a step here only for real schema
 * changes; keep destructive work out of it.
 */
type Migration = { version: number; up: (database: Database.Database) => void };

const migrations: Migration[] = [
  // v1 — baseline schema (created above). No extra work required.
];

const runMigrations = () => {
  const current = Number(db.pragma("user_version", { simple: true }) ?? 0);
  const target = migrations.reduce((max, migration) => Math.max(max, migration.version), 1);
  for (const migration of migrations) {
    if (migration.version > current) {
      db.transaction(() => migration.up(db))();
    }
  }
  if (current < target) db.pragma(`user_version = ${target}`);
};

runMigrations();

process.on("exit", () => db.close());
