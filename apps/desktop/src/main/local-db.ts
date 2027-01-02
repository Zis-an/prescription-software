import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  scryptSync,
} from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { app } from "electron";
import initSqlJs, { type Database, type SqlJsStatic } from "sql.js";
import { ensureDataDirs } from "./paths";

const DB_FILE = "ehr.sqlite.enc";
const KEY_FILE = "db.key";
const ALGO = "aes-256-gcm";

let SQL: SqlJsStatic | null = null;
let db: Database | null = null;
let dbPath = "";
let key: Buffer | null = null;

function resolveKey(dbDir: string): Buffer {
  const fromEnv = process.env.CLINICAL_OS_DB_KEY?.trim();
  if (fromEnv) {
    return createHash("sha256").update(fromEnv).digest();
  }
  const keyPath = path.join(dbDir, KEY_FILE);
  if (fs.existsSync(keyPath)) {
    return fs.readFileSync(keyPath);
  }
  const generated = randomBytes(32);
  fs.writeFileSync(keyPath, generated, { mode: 0o600 });
  return generated;
}

function encrypt(plain: Buffer, secret: Buffer): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGO, secret, iv);
  const enc = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  // iv(12) + tag(16) + ciphertext
  return Buffer.concat([iv, tag, enc]);
}

function decrypt(blob: Buffer, secret: Buffer): Buffer {
  const iv = blob.subarray(0, 12);
  const tag = blob.subarray(12, 28);
  const data = blob.subarray(28);
  const decipher = createDecipheriv(ALGO, secret, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]);
}

function ensureSchema(database: Database): void {
  database.run(`
    CREATE TABLE IF NOT EXISTS kv (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS outbox (
      id TEXT PRIMARY KEY NOT NULL,
      payload TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `);
}

function persist(): void {
  if (!db || !key || !dbPath) return;
  const exported = Buffer.from(db.export());
  const sealed = encrypt(exported, key);
  // Written beside and renamed, so a power cut never leaves half a database.
  const tmp = `${dbPath}.tmp`;
  fs.writeFileSync(tmp, sealed);
  try {
    fs.renameSync(tmp, dbPath);
  } catch {
    // Windows: a virus scanner may hold the file for a moment.
    fs.writeFileSync(dbPath, sealed);
    fs.rmSync(tmp, { force: true });
  }
}

async function loadSqlJs(): Promise<SqlJsStatic> {
  if (SQL) return SQL;
  const wasmCandidates = [
    path.join(__dirname, "..", "..", "node_modules", "sql.js", "dist", "sql-wasm.wasm"),
    path.join(process.cwd(), "node_modules", "sql.js", "dist", "sql-wasm.wasm"),
    path.join(app.getAppPath(), "node_modules", "sql.js", "dist", "sql-wasm.wasm"),
  ];
  const wasmFile = wasmCandidates.find((p) => fs.existsSync(p));
  if (!wasmFile) {
    throw new Error("sql.js wasm not found — run npm install in apps/desktop");
  }
  SQL = await initSqlJs({
    locateFile: (file) => (file.endsWith(".wasm") ? wasmFile : path.join(path.dirname(wasmFile), file)),
  });
  return SQL;
}

export async function initLocalDb(): Promise<{ path: string; encrypted: true }> {
  const { db: dbDir } = ensureDataDirs();
  dbPath = path.join(dbDir, DB_FILE);
  key = resolveKey(dbDir);
  const sql = await loadSqlJs();

  if (fs.existsSync(dbPath)) {
    const sealed = fs.readFileSync(dbPath);
    try {
      const plain = decrypt(sealed, key);
      db = new sql.Database(new Uint8Array(plain));
    } catch {
      // Corrupt or wrong key — start fresh but keep a backup
      const bak = `${dbPath}.bak-${Date.now()}`;
      fs.renameSync(dbPath, bak);
      db = new sql.Database();
    }
  } else {
    db = new sql.Database();
  }

  ensureSchema(db);
  persist();
  return { path: dbPath, encrypted: true };
}

function requireDb(): Database {
  if (!db) throw new Error("Local encrypted DB not initialized");
  return db;
}

export function localDbGet(keyName: string): string | null {
  const database = requireDb();
  const stmt = database.prepare("SELECT value FROM kv WHERE key = ?");
  stmt.bind([keyName]);
  if (!stmt.step()) {
    stmt.free();
    return null;
  }
  const row = stmt.getAsObject() as { value: string };
  stmt.free();
  return row.value ?? null;
}

export function localDbSet(keyName: string, value: string): void {
  const database = requireDb();
  database.run(
    `INSERT INTO kv(key, value, updated_at) VALUES(?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [keyName, value, new Date().toISOString()]
  );
  persist();
}

export function localDbDelete(keyName: string): void {
  const database = requireDb();
  database.run("DELETE FROM kv WHERE key = ?", [keyName]);
  persist();
}

export function localDbGetOutbox(): Array<{ id: string; payload: string; createdAt: string }> {
  const database = requireDb();
  const rows: Array<{ id: string; payload: string; createdAt: string }> = [];
  const stmt = database.prepare(
    "SELECT id, payload, created_at AS createdAt FROM outbox ORDER BY created_at ASC"
  );
  while (stmt.step()) {
    const row = stmt.getAsObject() as { id: string; payload: string; createdAt: string };
    rows.push(row);
  }
  stmt.free();
  return rows;
}

export function localDbSetOutbox(items: Array<{ id: string; payload: string; createdAt?: string }>): void {
  const database = requireDb();
  database.run("DELETE FROM outbox");
  const stmt = database.prepare(
    "INSERT INTO outbox(id, payload, created_at) VALUES(?, ?, ?)"
  );
  for (const item of items) {
    stmt.run([item.id, item.payload, item.createdAt || new Date().toISOString()]);
  }
  stmt.free();
  persist();
}

/** Derive a stable fingerprint of the key for diagnostics (never the key itself). */
export function localDbKeyFingerprint(): string {
  if (!key) return "";
  return scryptSync(key, "clinical-os-fp", 8).toString("hex");
}
