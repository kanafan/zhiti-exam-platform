import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { openDatabase } from '../server/db.js';

test('第一版数据库升级保留成绩与题库，历史时长未知，重启不重复迁移', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'zhiti-migration-'));
  let db;
  try {
    db = openDatabase(root);
    db.exec(`DROP TABLE usage; DROP TABLE preferences;
      ALTER TABLE banks DROP COLUMN deleted_at;
      ALTER TABLE attempts DROP COLUMN active_seconds;
      DELETE FROM schema_version WHERE version=2;
      INSERT INTO users VALUES('legacy-user','legacy-user','unused-hash','user','2026-09-15T00:00:00Z');
      INSERT INTO banks(id,owner_id,title,category_id,created_at,updated_at) VALUES('legacy-bank','legacy-user','旧题库','cat-pastry','2026-09-15T00:00:00Z','2026-09-15T00:00:00Z');
      INSERT INTO attempts(id,user_id,title,mode,status,snapshot,total,score,started_at) VALUES('legacy-attempt','legacy-user','旧成绩','exam','submitted','[]',100,99.5,'2026-09-15T00:00:00Z');`);
    db.close();
    db = openDatabase(root);
    const attempt = db.prepare("SELECT * FROM attempts WHERE id='legacy-attempt'").get();
    assert.equal(attempt.score, 99.5);
    assert.equal(attempt.active_seconds, null);
    assert.equal(
      db.prepare("SELECT deleted_at FROM banks WHERE id='legacy-bank'").get().deleted_at,
      null,
    );
    db.prepare('INSERT INTO preferences VALUES(?,?)').run('legacy-user', '{"count":35}');
    db.prepare('INSERT INTO usage VALUES(?,?,?,?,?,?)').run(
      'legacy-user',
      150,
      Date.now(),
      1,
      'legacy-attempt',
      '2026-09-16T00:00:00Z',
    );
    db.close();
    db = openDatabase(root);
    assert.equal(db.prepare('SELECT MAX(version) v FROM schema_version').get().v, 2);
    assert.equal(db.prepare('SELECT settings FROM preferences').get().settings, '{"count":35}');
    const usage = db.prepare('SELECT * FROM usage').get();
    assert.equal(usage.total_seconds, 150);
    assert.equal(usage.active, 0);
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  } finally {
    db?.close();
    assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(root).startsWith('zhiti-migration-'));
    await fs.rm(root, { recursive: true, force: true });
  }
});
