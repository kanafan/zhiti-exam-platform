import path from 'node:path';
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import { openDatabase, id, now, json } from '../server/db.js';
import { hashPassword } from '../server/auth.js';
import { extractWord, parsePaper } from '../server/parser.js';
const args = process.argv.slice(2);
const get = (flag) => args[args.indexOf(flag) + 1];
const username = args.includes('--username') ? get('--username') : 'admin';
if (!/^[\p{L}\p{N}_-]{2,32}$/u.test(username)) throw new Error('管理员用户名不符合规则');
const password = process.env.ADMIN_PASSWORD || randomBytes(15).toString('base64url');
if (password.length < 10 || password.length > 128) throw new Error('管理员密码长度应为10–128位');
const dataDir = path.resolve(process.env.DATA_DIR || 'data');
const db = openDatabase(dataDir);
let user = db.prepare('SELECT * FROM users WHERE username=?').get(username);
if (user && user.role !== 'admin') throw new Error('该用户名属于普通用户，请选择其他管理员用户名');
if (!user) {
  user = { id: id() };
  db.prepare('INSERT INTO users VALUES(?,?,?,?,?)').run(
    user.id,
    username,
    await hashPassword(password),
    'admin',
    now(),
  );
  console.log(`管理员已创建。用户名：${username}，初始密码：${password}`);
  if (args.includes('--save-access')) {
    fs.writeFileSync(
      '.local-access.txt',
      `仅用于本机验收，请勿对外发送或提交版本库。\n访问：http://127.0.0.1:3000\n用户名：${username}\n初始密码：${password}\n`,
      { mode: 0o600 },
    );
    console.log('本机访问信息已写入 .local-access.txt');
  }
} else console.log('管理员已存在，保持原密码。');
if (args.includes('--sample')) {
  const existing = db
    .prepare("SELECT id FROM banks WHERE owner_id=? AND source='客户提供样例（原文保留）'")
    .get(user.id);
  if (existing) console.log('样例题库已存在，跳过重复导入。');
  else {
    const files = ['中式面点师高级理论试卷正文1.doc', '中式面点师高级理论答案1.doc'];
    const texts = [];
    const storedFiles = [];
    for (const name of files) {
      const source = path.resolve('题库样例', name);
      texts.push(await extractWord(source, name));
      const stored = id();
      fs.copyFileSync(source, path.join(dataDir, 'uploads', stored));
      storedFiles.push({ name, stored, size: fs.statSync(source).size });
    }
    const result = parsePaper(...texts);
    const bankId = id();
    db.prepare(
      'INSERT INTO banks(id,owner_id,title,category_id,duration,standard,source,questions,source_issues,files,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
    ).run(
      bankId,
      user.id,
      '中式面点师高级理论知识试卷1',
      'cat-pastry',
      result.duration,
      result.standard,
      '客户提供样例（原文保留）',
      json(result.questions),
      json(result.sourceIssues),
      json(storedFiles),
      now(),
      now(),
    );
    console.log(
      `已从原始 .doc 导入样例草稿：${result.questions.length}题，${result.answerCount}个答案，${result.issues.length}项校对问题。`,
    );
  }
}
db.close();
