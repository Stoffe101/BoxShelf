import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { schemaSql } from "./schema.js";

const dbPath = join(process.cwd(), "data", "boxshelf.sqlite");
mkdirSync(dirname(dbPath), { recursive: true });

export const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.exec("DROP TABLE IF EXISTS stream_mappings;");
db.exec(schemaSql);

process.on("exit", () => db.close());
