import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export const id = () => randomUUID();
export const json = (value) => JSON.stringify(value);
export const read = (value) => JSON.parse(value);
export const now = () => new Date().toISOString();
export function openDatabase(dataDir) {
  fs.mkdirSync(path.join(dataDir, 'uploads'), { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, 'zhiti.sqlite'));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, password TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user', created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS logins(token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), csrf TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS categories(id TEXT PRIMARY KEY, occupation TEXT NOT NULL, level TEXT NOT NULL, subject TEXT NOT NULL, UNIQUE(occupation,level,subject));
    CREATE TABLE IF NOT EXISTS banks(id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL, category_id TEXT NOT NULL REFERENCES categories(id), status TEXT NOT NULL DEFAULT 'draft', visibility TEXT NOT NULL DEFAULT 'private', review TEXT NOT NULL DEFAULT 'none', review_note TEXT NOT NULL DEFAULT '', revision INTEGER NOT NULL DEFAULT 1, duration INTEGER NOT NULL DEFAULT 120, standard TEXT, source TEXT NOT NULL DEFAULT '', questions TEXT NOT NULL DEFAULT '[]', source_issues TEXT NOT NULL DEFAULT '[]', acknowledgements TEXT NOT NULL DEFAULT '[]', files TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), bank_id TEXT NOT NULL REFERENCES banks(id), status TEXT NOT NULL, error TEXT, answer_count INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS attempts(id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL, mode TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', snapshot TEXT NOT NULL, answers TEXT NOT NULL DEFAULT '{}', feedback TEXT NOT NULL DEFAULT '{}', score REAL, total REAL NOT NULL, correct INTEGER, started_at TEXT NOT NULL, expires_at TEXT, submitted_at TEXT);
    CREATE TABLE IF NOT EXISTS reviews(user_id TEXT NOT NULL REFERENCES users(id), question_key TEXT NOT NULL, snapshot TEXT NOT NULL, wrong INTEGER NOT NULL DEFAULT 0, favorite INTEGER NOT NULL DEFAULT 0, mastered INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL, PRIMARY KEY(user_id,question_key));
    CREATE TABLE IF NOT EXISTS audit(id TEXT PRIMARY KEY, user_id TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS attempts_user ON attempts(user_id,started_at);
    CREATE INDEX IF NOT EXISTS banks_owner ON banks(owner_id);
    CREATE INDEX IF NOT EXISTS jobs_user ON jobs(user_id);
    CREATE TABLE IF NOT EXISTS schema_version(version INTEGER PRIMARY KEY);
    INSERT OR IGNORE INTO schema_version VALUES(1);`);
  if (!db.prepare('SELECT version FROM schema_version WHERE version=2').get()) {
    transaction(db, () => {
      db.exec(`ALTER TABLE banks ADD COLUMN deleted_at TEXT;
        ALTER TABLE attempts ADD COLUMN active_seconds REAL;
        CREATE TABLE preferences(user_id TEXT PRIMARY KEY REFERENCES users(id), settings TEXT NOT NULL);
        CREATE TABLE usage(user_id TEXT PRIMARY KEY REFERENCES users(id), total_seconds REAL NOT NULL DEFAULT 0, last_at INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 0, attempt_id TEXT, started_at TEXT NOT NULL);
        INSERT INTO schema_version VALUES(2);`);
    });
  }
  db.prepare('UPDATE usage SET active=0, attempt_id=NULL').run();
  db.prepare('INSERT OR IGNORE INTO categories VALUES(?,?,?,?)').run(
    'cat-pastry',
    '中式面点师',
    '高级',
    '理论知识',
  );
  db.prepare(
    "UPDATE jobs SET status='failed', error='服务重启中断了解析，请重新上传源文件' WHERE status IN ('queued','running')",
  ).run();
  return db;
}
export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
