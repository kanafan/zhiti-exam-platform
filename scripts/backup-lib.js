import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
async function sha(file) {
  return createHash('sha256')
    .update(await fs.readFile(file))
    .digest('hex');
}
export async function makeBackup(dataDir, destination) {
  await fs.mkdir(destination, { recursive: false });
  const db = new DatabaseSync(path.join(dataDir, 'zhiti.sqlite'));
  try {
    // VACUUM INTO creates a consistent SQLite snapshot while the WAL database is live.
    // It is available on the server's Node 22 SQLite binding as well as newer Node versions.
    const target = path.join(destination, 'zhiti.sqlite').replaceAll("'", "''");
    db.exec("VACUUM INTO '" + target + "'");
  } finally {
    db.close();
  }
  const copied = new DatabaseSync(path.join(destination, 'zhiti.sqlite'), { readOnly: true });
  const files = copied
    .prepare('SELECT files FROM banks')
    .all()
    .flatMap((b) => JSON.parse(b.files));
  copied.close();
  await fs.mkdir(path.join(destination, 'uploads'));
  const manifest = { version: 1, createdAt: new Date().toISOString(), files: [] };
  for (const f of files) {
    if (path.basename(f.stored) !== f.stored) throw new Error('源文件路径非法');
    const file = path.join('uploads', f.stored);
    await fs.copyFile(path.join(dataDir, file), path.join(destination, file));
    manifest.files.push({
      path: file.replaceAll('\\', '/'),
      sha256: await sha(path.join(destination, file)),
    });
  }
  manifest.files.push({
    path: 'zhiti.sqlite',
    sha256: await sha(path.join(destination, 'zhiti.sqlite')),
  });
  await fs.writeFile(path.join(destination, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return manifest;
}
export async function restoreBackup(source, destination) {
  const manifest = JSON.parse(await fs.readFile(path.join(source, 'manifest.json'), 'utf8'));
  if (manifest.version !== 1 || !manifest.files.some((f) => f.path === 'zhiti.sqlite'))
    throw new Error('备份清单无效');
  for (const f of manifest.files) {
    if (!/^(zhiti\.sqlite|uploads\/[a-zA-Z0-9_-]+)$/.test(f.path)) throw new Error('备份路径非法');
    if ((await sha(path.join(source, f.path))) !== f.sha256)
      throw new Error(`备份文件校验失败：${f.path}`);
  }
  const db = new DatabaseSync(path.join(source, 'zhiti.sqlite'), { readOnly: true });
  try {
    if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok')
      throw new Error('数据库完整性校验失败');
  } finally {
    db.close();
  }
  // Never overwrite a running or existing installation.
  await fs.mkdir(destination, { recursive: false });
  await fs.mkdir(path.join(destination, 'uploads'));
  for (const f of manifest.files)
    await fs.copyFile(path.join(source, f.path), path.join(destination, f.path));
  const restored = new DatabaseSync(path.join(destination, 'zhiti.sqlite'));
  restored.exec('DELETE FROM logins;'); // Invalidate previously backed-up sessions.
  restored.close();
  return manifest;
}
