import { Database } from "bun:sqlite";
import type { NameEntry } from "../shared/rpc";

export class NameStorage {
  readonly db: Database;
  readonly path: string;

  constructor(path = ":memory:") {
    this.path = path;
    this.db = new Database(path, { create: true });
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS names (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
  }

  upsertName(entry: NameEntry) {
    this.db
      .query(`
        INSERT INTO names (id, name, created_at, updated_at, deleted_at)
        VALUES ($id, $name, $createdAt, $updatedAt, $deletedAt)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          created_at = excluded.created_at,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at
      `)
      .run({
        $id: entry.id,
        $name: entry.name,
        $createdAt: entry.createdAt,
        $updatedAt: entry.updatedAt,
        $deletedAt: entry.deletedAt ?? null,
      });
    return entry;
  }

  deleteName(id: string, deletedAt = new Date().toISOString()) {
    const current = this.db
      .query<NameRow, [string]>("SELECT * FROM names WHERE id = ?")
      .get(id);
    if (!current) return null;
    const entry = fromRow({ ...current, deleted_at: deletedAt, updated_at: deletedAt });
    this.upsertName(entry);
    return entry;
  }

  replaceNames(entries: NameEntry[]) {
    const replace = this.db.transaction((next: NameEntry[]) => {
      this.db.query("DELETE FROM names").run();
      for (const entry of next) this.upsertName(entry);
    });
    replace(entries);
  }

  listNames({ includeDeleted = false } = {}) {
    const sql = includeDeleted
      ? "SELECT * FROM names ORDER BY name COLLATE NOCASE, created_at"
      : "SELECT * FROM names WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE, created_at";
    return this.db.query<NameRow, []>(sql).all().map(fromRow);
  }

  getMeta(key: string) {
    return this.db
      .query<{ value: string }, [string]>("SELECT value FROM meta WHERE key = ?")
      .get(key)?.value ?? null;
  }

  setMeta(key: string, value: string) {
    this.db
      .query("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(key, value);
  }

  stats() {
    const names = this.db.query<{ count: number }, []>("SELECT COUNT(*) AS count FROM names").get()?.count ?? 0;
    const active = this.db
      .query<{ count: number }, []>("SELECT COUNT(*) AS count FROM names WHERE deleted_at IS NULL")
      .get()?.count ?? 0;
    return { names, active };
  }

  close() {
    this.db.close();
  }
}

type NameRow = {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

function fromRow(row: NameRow): NameEntry {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(row.deleted_at ? { deletedAt: row.deleted_at } : {}),
  };
}
