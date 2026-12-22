import initSqlJs from 'sql.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let SQL = null;
let raw = null;
let filePath = null;
let persistEnabled = true;

export async function initDb() {
  const wasmDir = path.join(process.cwd(), 'node_modules', 'sql.js', 'dist');
  SQL = await initSqlJs({ locateFile: (f) => path.join(wasmDir, f) });
  filePath = process.env.DB_PATH || path.join(process.cwd(), 'data', 'jozour.sqlite');
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  raw = fs.existsSync(filePath) ? new SQL.Database(fs.readFileSync(filePath)) : new SQL.Database();
  const schemaPath = path.join(__dirname, '..', 'database', 'schema.sql');
  raw.exec(fs.readFileSync(schemaPath, 'utf8'));
  raw.exec('PRAGMA foreign_keys = ON');
  persist();
  return raw;
}

export function all(sql, params = []) {
  const stmt = raw.prepare(sql);
  try {
    stmt.bind(params);
    const rows = [];
    while (stmt.step()) rows.push(stmt.getAsObject());
    return rows;
  } finally {
    stmt.free();
  }
}

export function get(sql, params = []) {
  const rows = all(sql, params);
  return rows.length ? rows[0] : undefined;
}

export function run(sql, params = []) {
  raw.run(sql, params);
  const meta = get('SELECT last_insert_rowid() AS id, changes() AS changes');
  if (persistEnabled) persist();
  return { lastInsertRowid: meta?.id ?? null, changes: meta?.changes ?? 0 };
}

export function tx(fn) {
  raw.run('BEGIN');
  const prev = persistEnabled;
  persistEnabled = false;
  try {
    const out = fn();
    raw.run('COMMIT');
    persistEnabled = prev;
    if (persistEnabled) persist();
    return out;
  } catch (err) {
    try { raw.run('ROLLBACK'); } catch { /* ignore */ }
    persistEnabled = prev;
    throw err;
  }
}

export function setPersist(v) {
  persistEnabled = !!v;
}

export function persist() {
  if (!raw || !filePath) return;
  const data = Buffer.from(raw.export());
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, filePath);
}

export function dbPath() {
  return filePath;
}
