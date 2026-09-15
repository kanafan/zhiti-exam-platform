import path from 'node:path';
import fs from 'node:fs/promises';
import { makeBackup } from './backup-lib.js';
const base = path.resolve('backups');
await fs.mkdir(base, { recursive: true });
const destination = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(base, new Date().toISOString().replace(/[:.]/g, '-'));
const manifest = await makeBackup(path.resolve(process.env.DATA_DIR || 'data'), destination);
console.log(
  `备份成功：${destination}，共${manifest.files.length}个文件。请将完整备份目录加密保存至服务器以外的位置。`,
);
