import path from 'node:path';
import { restoreBackup } from './backup-lib.js';
if (!process.argv[2] || !process.argv[3])
  throw new Error('用法：npm run restore -- <备份目录> <不存在的新数据目录>');
await restoreBackup(path.resolve(process.argv[2]), path.resolve(process.argv[3]));
console.log(
  '恢复及完整性校验成功。请在停止服务后将 DATA_DIR 指向新目录，再启动服务验证。所有旧登录会话已失效。',
);
