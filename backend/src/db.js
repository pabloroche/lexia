import fs from 'node:fs';
import path from 'node:path';

/**
 * Adaptador fino dual: Postgres si existe DATABASE_URL, si no node:sqlite.
 * SQL en subconjunto portable: placeholders "?" (se traducen a $n en Postgres),
 * ids TEXT, fechas ISO TEXT, LOWER(...) LIKE en lugar de ILIKE.
 */
export async function createDb(dataDir) {
  fs.mkdirSync(path.join(dataDir, 'uploads'), { recursive: true });
  let kind, query;
  if (process.env.DATABASE_URL) {
    kind = 'postgres';
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    query = async (sql, params = []) => {
      let i = 0;
      const translated = sql.replace(/\?/g, () => `$${++i}`);
      const res = await pool.query(translated, params);
      return res.rows;
    };
  } else {
    kind = 'sqlite';
    const { DatabaseSync } = await import('node:sqlite');
    const sqlite = new DatabaseSync(path.join(dataDir, 'lexia.db'));
    sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    query = async (sql, params = []) => {
      const stmt = sqlite.prepare(sql);
      if (/^\s*(SELECT|WITH)/i.test(sql) || /RETURNING/i.test(sql)) return stmt.all(...params);
      stmt.run(...params);
      return [];
    };
  }

  const db = {
    kind,
    all: (sql, params) => query(sql, params),
    async get(sql, params) { const rows = await query(sql, params); return rows[0] || null; },
    run: (sql, params) => query(sql, params),
  };
  await migrate(db);
  return db;
}

const TABLES = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'abogado', password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS clients (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'persona',
    nif TEXT, email TEXT, phone TEXT, address TEXT, city TEXT, notes TEXT,
    status TEXT NOT NULL DEFAULT 'activo', tags TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS cases (
    id TEXT PRIMARY KEY, code TEXT, client_id TEXT NOT NULL, title TEXT NOT NULL,
    area TEXT, status TEXT NOT NULL DEFAULT 'abierto', priority TEXT NOT NULL DEFAULT 'media',
    court TEXT, autos TEXT, nig TEXT, opponent TEXT, opponent_lawyer TEXT,
    responsible TEXT, description TEXT, amount REAL, probability REAL, opened_at TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS deadlines (
    id TEXT PRIMARY KEY, case_id TEXT, title TEXT NOT NULL, due_date TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'procesal', status TEXT NOT NULL DEFAULT 'pendiente', notes TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY, case_id TEXT, client_id TEXT, title TEXT NOT NULL, due_date TEXT,
    priority TEXT NOT NULL DEFAULT 'media', status TEXT NOT NULL DEFAULT 'pendiente', assignee TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS invoices (
    id TEXT PRIMARY KEY, number TEXT, client_id TEXT, case_id TEXT, concept TEXT,
    base REAL NOT NULL DEFAULT 0, vat_rate REAL NOT NULL DEFAULT 21, irpf_rate REAL NOT NULL DEFAULT 0,
    total REAL NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'borrador',
    issued_at TEXT, due_at TEXT, paid_at TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY, client_id TEXT, case_id TEXT, channel TEXT NOT NULL DEFAULT 'portal',
    direction TEXT NOT NULL DEFAULT 'in', body TEXT NOT NULL, is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY, case_id TEXT, client_id TEXT, type TEXT NOT NULL DEFAULT 'nota',
    title TEXT NOT NULL, body TEXT, visible_client INTEGER NOT NULL DEFAULT 0, author TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS time_entries (
    id TEXT PRIMARY KEY, case_id TEXT, description TEXT, minutes INTEGER NOT NULL DEFAULT 0,
    rate REAL NOT NULL DEFAULT 0, billable INTEGER NOT NULL DEFAULT 1, amount REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, stored_name TEXT NOT NULL, mime TEXT,
    size INTEGER NOT NULL DEFAULT 0, category TEXT, visible_client INTEGER NOT NULL DEFAULT 0,
    client_id TEXT, case_id TEXT, summary TEXT, extracted_text TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS ai_log (
    id TEXT PRIMARY KEY, user_id TEXT, mode TEXT NOT NULL, anonymized INTEGER NOT NULL DEFAULT 0,
    question TEXT, reply_preview TEXT, case_id TEXT, created_at TEXT NOT NULL)`,
];

async function migrate(db) {
  for (const sql of TABLES) await db.run(sql);
}
