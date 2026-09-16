import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { Worker } from 'node:worker_threads';
import { openDatabase, id, now, json, read, transaction } from './db.js';
import { hashPassword, checkPassword, token, digest } from './auth.js';
import { validateQuestions } from './parser.js';

const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const safeQuestion = ({ answer, explanation, ...q }) => q;
const numberIn = (v, min, max, label) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) fail(400, `${label}应为 ${min}–${max} 的整数`);
  return n;
};
const shortText = (v, name, max = 100) => {
  if (typeof v !== 'string' || !v.trim() || v.length > max)
    fail(400, `${name}不能为空且最多 ${max} 个字符`);
  return v.trim();
};

export function createApplication({
  dataDir = path.resolve(process.env.DATA_DIR || 'data'),
  production = false,
  testing = false,
} = {}) {
  const db = openDatabase(dataDir);
  const app = express();
  if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: production
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'"],
              imgSrc: ["'self'", 'data:'],
              connectSrc: ["'self'"],
              upgradeInsecureRequests: process.env.COOKIE_SECURE === 'true' ? [] : null,
            },
          }
        : false,
      strictTransportSecurity: process.env.COOKIE_SECURE === 'true' ? undefined : false,
    }),
  );
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use(express.json({ limit: '3mb' }));
  app.use((req, res, next) => {
    req.body ??= {};
    next();
  });
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: testing ? 10000 : 40,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: '操作过于频繁，请稍后再试' },
  });
  app.use(
    '/api',
    rateLimit({
      windowMs: 60_000,
      limit: testing ? 100000 : 600,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: { error: '请求频繁，请稍后再试' },
    }),
  );
  app.use('/api', (req, res, next) => {
    const raw = req.headers.cookie
      ?.split(';')
      .map((s) => s.trim())
      .find((s) => s.startsWith('zhiti_session='))
      ?.slice(14);
    if (raw) {
      const login = db
        .prepare(
          'SELECT l.*, u.username, u.role FROM logins l JOIN users u ON u.id=l.user_id WHERE token=? AND expires>?',
        )
        .get(digest(raw), Date.now());
      if (login) {
        req.user = { id: login.user_id, username: login.username, role: login.role };
        req.login = login;
      }
    }
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origin = req.headers.origin;
      const expected = process.env.APP_ORIGIN || `${req.protocol}://${req.get('host')}`;
      if (origin && origin !== expected)
        return res.status(403).json({ error: '请求来源不匹配，请从本站页面操作' });
      if (req.user && req.headers['x-csrf-token'] !== req.login.csrf)
        return res.status(403).json({ error: '会话验证失败，请刷新页面后重试' });
    }
    next();
  });
  const loginRequired = (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: '请先登录' });
    next();
  };
  const adminRequired = (req, res, next) => {
    if (req.user?.role !== 'admin') return res.status(403).json({ error: '需要管理员权限' });
    next();
  };
  const audit = (u, action, target) =>
    db.prepare('INSERT INTO audit VALUES(?,?,?,?,?)').run(id(), u, action, target, now());
  const getBank = (bankId, user, edit = false) => {
    const bank = db
      .prepare(
        'SELECT b.*, c.occupation,c.level,c.subject,u.username owner_name FROM banks b JOIN categories c ON c.id=b.category_id JOIN users u ON u.id=b.owner_id WHERE b.id=?',
      )
      .get(bankId);
    if (
      !bank ||
      bank.deleted_at ||
      (edit
        ? bank.owner_id !== user?.id && user?.role !== 'admin'
        : bank.visibility !== 'public' && bank.owner_id !== user?.id && user?.role !== 'admin')
    )
      fail(404, '题库不存在或无权访问');
    return bank;
  };
  const bankSummary = (b) => {
    const questions = read(b.questions);
    const { questions: _, files, source_issues, acknowledgements, ...rest } = b;
    return {
      ...rest,
      questionCount: questions.length,
      totalPoints: Math.round(questions.reduce((s, q) => s + q.points, 0) * 100) / 100,
      singleCount: questions.filter((q) => q.type === 'single_choice').length,
      judgeCount: questions.filter((q) => q.type === 'true_false').length,
      warningCount: validateQuestions(questions).filter((i) => i.severity === 'warning').length,
    };
  };
  const getAttempt = (attemptId, user) => {
    const a = db.prepare('SELECT * FROM attempts WHERE id=? AND user_id=?').get(attemptId, user.id);
    if (!a) fail(404, '练习记录不存在');
    return a;
  };
  const upsertReview = (userId, q, field, value) => {
    const old = db
      .prepare('SELECT * FROM reviews WHERE user_id=? AND question_key=?')
      .get(userId, q.key);
    const values = {
      wrong: old?.wrong || 0,
      favorite: old?.favorite || 0,
      mastered: old?.mastered || 0,
      [field]: value ? 1 : 0,
    };
    if (field === 'wrong' && value) values.mastered = 0;
    db.prepare(
      'INSERT INTO reviews VALUES(?,?,?,?,?,?,?) ON CONFLICT(user_id,question_key) DO UPDATE SET wrong=excluded.wrong,favorite=excluded.favorite,mastered=excluded.mastered,updated_at=excluded.updated_at',
    ).run(userId, q.key, json(q), values.wrong, values.favorite, values.mastered, now());
  };
  const recordUsage = (userId, active, attemptId) => {
    const timestamp = Date.now();
    const previous = db.prepare('SELECT * FROM usage WHERE user_id=?').get(userId);
    const elapsed = previous ? (timestamp - previous.last_at) / 1000 : 0;
    const seconds = previous?.active && elapsed > 0 && elapsed <= 45 ? elapsed : 0;
    if (seconds && previous.attempt_id)
      db.prepare(
        "UPDATE attempts SET active_seconds=COALESCE(active_seconds,0)+? WHERE id=? AND user_id=? AND status='active'",
      ).run(seconds, previous.attempt_id, userId);
    db.prepare(
      `INSERT INTO usage(user_id,total_seconds,last_at,active,attempt_id,started_at) VALUES(?,?,?,?,?,?)
      ON CONFLICT(user_id) DO UPDATE SET total_seconds=usage.total_seconds+excluded.total_seconds,last_at=excluded.last_at,active=excluded.active,attempt_id=excluded.attempt_id`,
    ).run(userId, seconds, timestamp, active ? 1 : 0, active ? attemptId : null, now());
  };
  const finish = (a) => {
    if (a.status === 'submitted') return a;
    return transaction(db, () => {
      const usage = db
        .prepare('SELECT attempt_id,active FROM usage WHERE user_id=?')
        .get(a.user_id);
      if (usage?.attempt_id === a.id) recordUsage(a.user_id, !!usage.active, null);
      const snapshot = read(a.snapshot),
        answers = read(a.answers);
      let cents = 0,
        correct = 0;
      for (const q of snapshot) {
        if (answers[q.key] === q.answer) {
          cents += Math.round(q.points * 100);
          correct++;
        } else upsertReview(a.user_id, q, 'wrong', true);
      }
      db.prepare(
        "UPDATE attempts SET status='submitted',score=?,correct=?,submitted_at=? WHERE id=? AND status='active'",
      ).run(cents / 100, correct, now(), a.id);
      return db.prepare('SELECT * FROM attempts WHERE id=?').get(a.id);
    });
  };
  const expire = (a) =>
    a.status === 'active' && a.expires_at && Date.parse(a.expires_at) <= Date.now() ? finish(a) : a;
  const expiryTimer = setInterval(() => {
    for (const a of db
      .prepare(
        "SELECT * FROM attempts WHERE status='active' AND expires_at IS NOT NULL AND expires_at<=?",
      )
      .all(now()))
      finish(a);
  }, 15000);
  expiryTimer.unref();
  const cleanupTimer = setInterval(() => {
    const referenced = new Set(
      db
        .prepare('SELECT files FROM banks')
        .all()
        .flatMap((b) => read(b.files).map((f) => f.stored)),
    );
    const uploadDir = path.join(dataDir, 'uploads');
    for (const file of fs.readdirSync(uploadDir, { withFileTypes: true })) {
      if (!file.isFile() || referenced.has(file.name)) continue;
      const target = path.join(uploadDir, file.name);
      if (fs.statSync(target).mtimeMs < Date.now() - 86400000) fs.rmSync(target);
    }
    db.prepare('DELETE FROM logins WHERE expires<?').run(Date.now());
  }, 3600000);
  cleanupTimer.unref();
  const attemptView = (a) => {
    const { snapshot, ...rest } = a;
    const favorites = new Set(
      db
        .prepare('SELECT question_key FROM reviews WHERE user_id=? AND favorite=1')
        .all(a.user_id)
        .map((r) => r.question_key),
    );
    return {
      ...rest,
      answers: read(a.answers),
      feedback: read(a.feedback),
      questions: read(snapshot).map((q) => ({
        ...(a.status === 'submitted' ? q : safeQuestion(q)),
        favorite: favorites.has(q.key),
      })),
      serverNow: now(),
    };
  };
  const session = (req, res, user) => {
    if (req.login) db.prepare('DELETE FROM logins WHERE token=?').run(req.login.token);
    db.prepare('DELETE FROM logins WHERE expires<?').run(Date.now());
    const raw = token(),
      csrf = token();
    db.prepare('INSERT INTO logins VALUES(?,?,?,?)').run(
      digest(raw),
      user.id,
      csrf,
      Date.now() + 7 * 86400000,
    );
    res.cookie('zhiti_session', raw, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.COOKIE_SECURE === 'true',
      maxAge: 7 * 86400000,
      path: '/',
    });
    return { user: { id: user.id, username: user.username, role: user.role }, csrf };
  };
  app.get('/api/health', (req, res) => res.json({ ok: db.prepare('SELECT 1 ok').get().ok === 1 }));
  app.get('/api/me', (req, res) =>
    res.json({
      user: req.user || null,
      csrf: req.login?.csrf || null,
      registrationOpen: process.env.REGISTRATION_OPEN !== 'false',
    }),
  );
  app.post('/api/auth/register', authLimiter, async (req, res) => {
    if (process.env.REGISTRATION_OPEN === 'false') fail(403, '注册暂未开放');
    const username = shortText(req.body.username, '用户名', 32);
    const password = req.body.password;
    if (!/^[\p{L}\p{N}_-]{2,32}$/u.test(username))
      fail(400, '用户名为2–32位中文、字母、数字、下划线或短横线');
    if (typeof password !== 'string' || password.length < 10 || password.length > 128)
      fail(400, '密码长度应为10–128位');
    if (db.prepare('SELECT id FROM users WHERE username=?').get(username))
      fail(409, '用户名已存在');
    const user = { id: id(), username, role: 'user' };
    const hashed = await hashPassword(password);
    try {
      db.prepare('INSERT INTO users VALUES(?,?,?,?,?)').run(
        user.id,
        username,
        hashed,
        user.role,
        now(),
      );
    } catch (e) {
      if (e.message.includes('UNIQUE')) fail(409, '用户名已存在');
      throw e;
    }
    res.status(201).json(session(req, res, user));
  });
  app.post('/api/auth/login', authLimiter, async (req, res) => {
    const username = shortText(req.body.username, '用户名', 32);
    if (typeof req.body.password !== 'string' || req.body.password.length > 128)
      fail(400, '密码格式错误');
    const user = db.prepare('SELECT * FROM users WHERE username=?').get(username);
    const dummy = '0'.repeat(32) + ':' + '0'.repeat(128);
    const valid = await checkPassword(req.body.password, user?.password || dummy);
    if (!user || !valid) fail(401, '用户名或密码错误');
    res.json(session(req, res, user));
  });
  app.post('/api/auth/logout', loginRequired, (req, res) => {
    transaction(db, () => recordUsage(req.user.id, false, null));
    db.prepare('DELETE FROM logins WHERE token=?').run(req.login.token);
    res.clearCookie('zhiti_session', { path: '/' });
    res.json({ ok: true });
  });
  app.get('/api/categories', (req, res) =>
    res.json(db.prepare('SELECT * FROM categories ORDER BY occupation,level,subject').all()),
  );
  app.post('/api/categories', loginRequired, adminRequired, (req, res) => {
    const c = {
      id: id(),
      occupation: shortText(req.body.occupation, '职业'),
      level: shortText(req.body.level, '等级'),
      subject: shortText(req.body.subject, '科目'),
    };
    if (
      db
        .prepare('SELECT id FROM categories WHERE occupation=? AND level=? AND subject=?')
        .get(c.occupation, c.level, c.subject)
    )
      fail(409, '该分类已存在');
    db.prepare('INSERT INTO categories VALUES(?,?,?,?)').run(
      c.id,
      c.occupation,
      c.level,
      c.subject,
    );
    audit(req.user.id, 'category.create', c.id);
    res.status(201).json(c);
  });
  app.get('/api/banks', (req, res) => {
    const mine = req.query.scope === 'mine';
    const available = req.query.scope === 'available' && !!req.user;
    if (mine && !req.user) fail(401, '请先登录');
    const rows = db
      .prepare(
        `SELECT b.*,c.occupation,c.level,c.subject,u.username owner_name FROM banks b JOIN categories c ON b.category_id=c.id JOIN users u ON u.id=b.owner_id WHERE b.deleted_at IS NULL AND ${mine ? 'b.owner_id=?' : available ? "(b.visibility='public' OR b.owner_id=?) AND b.status='ready'" : "b.visibility='public' AND b.status='ready'"} ORDER BY b.updated_at DESC`,
      )
      .all(...(mine || available ? [req.user.id] : []));
    res.json(rows.map(bankSummary));
  });
  app.get('/api/banks/:id', (req, res) => res.json(bankSummary(getBank(req.params.id, req.user))));
  app.get('/api/banks/:id/edit', loginRequired, (req, res) => {
    const b = getBank(req.params.id, req.user, true);
    const questions = read(b.questions),
      sourceIssues = read(b.source_issues);
    res.json({
      ...bankSummary(b),
      questions,
      files: read(b.files).map((f, index) => ({ name: f.name, index })),
      issues: [...sourceIssues, ...validateQuestions(questions)],
      acknowledgements: read(b.acknowledgements),
    });
  });
  app.get('/api/banks/:id/files/:index', loginRequired, (req, res) => {
    const bank = getBank(req.params.id, req.user, true);
    const file = read(bank.files)[Number(req.params.index)];
    if (!file) fail(404, '源文件不存在');
    res.download(path.join(dataDir, 'uploads', file.stored), file.name);
  });
  app.put('/api/banks/:id', loginRequired, (req, res) => {
    const bank = getBank(req.params.id, req.user, true);
    if (
      db
        .prepare("SELECT id FROM jobs WHERE bank_id=? AND status IN ('queued','running')")
        .get(bank.id)
    )
      fail(409, '题库仍在解析中，请等待完成后再校对');
    if (Number(req.body.revision) !== bank.revision)
      fail(409, '题库已在其他页面更新，请刷新后重新校对');
    const title = shortText(req.body.title, '题库名称', 120);
    const duration = numberIn(req.body.duration, 1, 480, '考试时长');
    if (!Array.isArray(req.body.questions) || req.body.questions.length > 2000)
      fail(400, '题库最多2000题');
    const ids = new Set();
    const questions = req.body.questions.map((q, index) => {
      const qid = typeof q.id === 'string' && q.id.length < 80 ? q.id : `q${index + 1}`;
      if (ids.has(qid)) fail(400, '题目ID重复');
      ids.add(qid);
      const options = {};
      if (q.type === 'single_choice')
        for (const option of 'ABCD')
          options[option] = String(q.options?.[option] || '').slice(0, 5000);
      return {
        id: qid,
        number: Number(q.number),
        type: q.type,
        stem: String(q.stem || '').slice(0, 12000),
        options,
        answer: String(q.answer || ''),
        points: Number(q.points),
        explanation: q.explanation ? String(q.explanation).slice(0, 12000) : null,
      };
    });
    const issues = [...read(bank.source_issues), ...validateQuestions(questions)];
    const acknowledgements = Array.isArray(req.body.acknowledgements)
      ? req.body.acknowledgements.filter((a) => typeof a === 'string')
      : [];
    const publish = req.body.publish === true;
    if (publish && issues.some((i) => i.severity === 'error' || !acknowledgements.includes(i.id)))
      fail(422, '存在未修正的错误或未确认的校对提示，已阻止入库；可先保存草稿');
    const standard = req.body.standard ? shortText(req.body.standard, '标准版本', 80) : null;
    const source = String(req.body.source || '').slice(0, 300);
    db.prepare(
      "UPDATE banks SET title=?, duration=?,standard=?,source=?,questions=?,acknowledgements=?,status=?,visibility='private',review='none',review_note='',revision=revision+1,updated_at=? WHERE id=?",
    ).run(
      title,
      duration,
      standard,
      source,
      json(questions),
      json(acknowledgements),
      publish ? 'ready' : 'draft',
      now(),
      bank.id,
    );
    audit(req.user.id, publish ? 'bank.publish-private' : 'bank.save-draft', bank.id);
    res.json({ id: bank.id, revision: bank.revision + 1 });
  });
  app.post('/api/banks/:id/request-public', loginRequired, (req, res) => {
    const bank = getBank(req.params.id, req.user, true);
    if (bank.status !== 'ready') fail(400, '请先完成校对并确认入库');
    db.prepare("UPDATE banks SET review='pending',review_note='',updated_at=? WHERE id=?").run(
      now(),
      bank.id,
    );
    res.json({ ok: true });
  });
  const upload = multer({
    dest: path.join(dataDir, 'uploads'),
    limits: { fileSize: 10 * 1024 * 1024, files: 2, fields: 5 },
    fileFilter: (req, file, callback) =>
      callback(
        /\.(doc|docx)$/i.test(file.originalname)
          ? null
          : Object.assign(new Error('仅允许上传 .doc / .docx'), { status: 400 }),
        /\.(doc|docx)$/i.test(file.originalname),
      ),
  }).fields([
    { name: 'paper', maxCount: 1 },
    { name: 'answers', maxCount: 1 },
  ]);
  const queue = [];
  let running = false,
    activeWorker = null;
  function runNext() {
    if (running || !queue.length) return;
    running = true;
    const task = queue.shift();
    db.prepare("UPDATE jobs SET status='running' WHERE id=?").run(task.jobId);
    const worker = new Worker(new URL('./import-worker.js', import.meta.url), {
      workerData: task.files,
      resourceLimits: { maxOldGenerationSizeMb: 192, maxYoungGenerationSizeMb: 32 },
    });
    activeWorker = worker;
    let done = false;
    const complete = (message) => {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      if (message.error)
        db.prepare("UPDATE jobs SET status='failed',error=? WHERE id=?").run(
          String(message.error).slice(0, 500),
          task.jobId,
        );
      else {
        const r = message.result;
        if (r.questions.length > 2000)
          db.prepare(
            "UPDATE jobs SET status='failed',error='题目超过2000题，请拆分上传' WHERE id=?",
          ).run(task.jobId);
        else
          transaction(db, () => {
            db.prepare(
              'UPDATE banks SET questions=?,source_issues=?,duration=?,standard=?,updated_at=? WHERE id=?',
            ).run(
              json(r.questions),
              json(r.sourceIssues),
              r.duration,
              r.standard,
              now(),
              task.bankId,
            );
            db.prepare("UPDATE jobs SET status='completed',answer_count=? WHERE id=?").run(
              r.answerCount,
              task.jobId,
            );
          });
      }
      worker.terminate().finally(() => {
        activeWorker = null;
        running = false;
        runNext();
      });
    };
    const timeout = setTimeout(
      () => complete({ error: '文档解析超过60秒，请拆分文件或检查格式' }),
      60000,
    );
    worker.once('message', complete);
    worker.once('error', (e) => complete({ error: `文档解析失败：${e.message}` }));
    worker.once('exit', () => {
      if (!done) complete({ error: '解析进程退出，请检查文件大小及格式' });
    });
  }
  app.post('/api/imports', loginRequired, (req, res, next) => {
    if (
      db
        .prepare("SELECT count(*) n FROM jobs WHERE user_id=? AND status IN ('queued','running')")
        .get(req.user.id).n >= 3 ||
      queue.length >= 20
    )
      return res.status(429).json({ error: '解析队列已满，请等待当前任务完成' });
    upload(req, res, (error) => {
      const files = Object.values(req.files || {}).flat();
      try {
        if (error) throw error;
        const title = shortText(req.body.title, '题库名称', 120);
        if (!db.prepare('SELECT id FROM categories WHERE id=?').get(req.body.categoryId || ''))
          fail(400, '请选择有效分类');
        if (!req.files?.paper?.[0]) fail(400, '请上传试卷正文');
        const totalSize = db
          .prepare('SELECT files FROM banks WHERE owner_id=?')
          .all(req.user.id)
          .reduce((s, b) => s + read(b.files).reduce((t, f) => t + (f.size || 0), 0), 0);
        if (totalSize + files.reduce((s, f) => s + f.size, 0) > 200 * 1024 * 1024)
          fail(413, '个人源文件总容量达到200MB，请联系管理员');
        const bankId = id(),
          jobId = id();
        const convert = (f) => ({
          path: f.path,
          name: Buffer.from(f.originalname, 'latin1').toString('utf8'),
          stored: f.filename,
          size: f.size,
        });
        const paper = convert(req.files.paper[0]),
          answers = req.files.answers?.[0] ? convert(req.files.answers[0]) : null;
        transaction(db, () => {
          db.prepare(
            'INSERT INTO banks(id,owner_id,title,category_id,files,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',
          ).run(
            bankId,
            req.user.id,
            title,
            req.body.categoryId,
            json([paper, ...(answers ? [answers] : [])].map(({ path: _, ...f }) => f)),
            now(),
            now(),
          );
          db.prepare(
            'INSERT INTO jobs(id,user_id,bank_id,status,created_at) VALUES(?,?,?,?,?)',
          ).run(jobId, req.user.id, bankId, 'queued', now());
        });
        queue.push({ bankId, jobId, files: { paper, answers } });
        runNext();
        res.status(202).json({ id: jobId, bankId });
      } catch (e) {
        for (const file of files) fs.rmSync(file.path, { force: true });
        next(e);
      }
    });
  });
  app.get('/api/imports/:id', loginRequired, (req, res) => {
    const job = db
      .prepare('SELECT * FROM jobs WHERE id=? AND user_id=?')
      .get(req.params.id, req.user.id);
    if (!job) fail(404, '任务不存在');
    res.json(job);
  });
  app.post('/api/attempts', loginRequired, (req, res) => {
    if (
      (req.body.pointsRule && req.body.pointsRule !== 'original') ||
      req.body.points !== undefined
    )
      fail(400, '组题仅支持保留原题分值');
    const order = req.body.order || (req.body.shuffle === false ? 'original' : 'random');
    if (!['random', 'grouped', 'original'].includes(order)) fail(400, '题目顺序无效');
    const mode = req.body.mode === 'exam' ? 'exam' : 'practice';
    let questions,
      title,
      duration = numberIn(req.body.duration || 120, 1, 480, '时长');
    if (req.body.reviewKeys) {
      if (
        !Array.isArray(req.body.reviewKeys) ||
        !req.body.reviewKeys.length ||
        req.body.reviewKeys.length > 2000
      )
        fail(400, '请选择复习题目');
      questions = [...new Set(req.body.reviewKeys)].map((key) => {
        const row = db
          .prepare('SELECT snapshot FROM reviews WHERE user_id=? AND question_key=?')
          .get(req.user.id, key);
        if (!row) fail(404, '复习题目不存在');
        return read(row.snapshot);
      });
      title = req.body.reviewKind === 'favorite' ? '收藏题目重练' : '错题巩固练习';
    } else {
      if (
        !Array.isArray(req.body.bankIds) ||
        !req.body.bankIds.length ||
        req.body.bankIds.length > 20
      )
        fail(400, '请选择1–20个题库');
      const banks = [...new Set(req.body.bankIds)].map((bankId) => getBank(bankId, req.user));
      if (banks.some((b) => b.status !== 'ready')) fail(400, '题库尚未完成校对');
      if (banks.some((b) => b.occupation !== banks[0].occupation || b.subject !== banks[0].subject))
        fail(400, '组合练习需为同一职业和科目');
      if (!req.body.allowCrossLevel && banks.some((b) => b.level !== banks[0].level))
        fail(400, '跨等级练习需要明确勾选确认');
      questions = banks.flatMap((b) =>
        read(b.questions).map((q) => ({
          ...q,
          key: `${b.id}:${b.revision}:${q.id}`,
          bankId: b.id,
          bankTitle: b.title,
          revision: b.revision,
        })),
      );
      const seen = new Map();
      for (const q of questions) {
        const fingerprint = `${q.type}:${q.stem.replace(/\s/g, '')}`;
        const old = seen.get(fingerprint);
        if (old && (old.answer !== q.answer || json(old.options) !== json(q.options)))
          fail(422, `题目“${q.stem.slice(0, 28)}”在选中题库中存在答案或选项冲突，请校对后组合`);
        seen.set(fingerprint, q);
      }
      if (req.body.original) {
        if (banks.length !== 1) fail(400, '原卷模式只能选择一个题库');
        duration = banks[0].duration;
      } else {
        if (req.body.type && req.body.type !== 'all')
          questions = questions.filter((q) => q.type === req.body.type);
        if (req.body.deduplicate !== false) {
          const seen = new Set();
          questions = questions.filter((q) => {
            const key = `${q.type}:${q.stem.replace(/\s/g, '')}:${json(q.options)}:${q.answer}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          });
        }
        if (order !== 'original')
          for (let i = questions.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [questions[i], questions[j]] = [questions[j], questions[i]];
          }
        const count = numberIn(req.body.count || 20, 1, 2000, '题量');
        questions = questions.slice(0, count);
      }
      title =
        banks.length === 1 ? banks[0].title : `${banks[0].occupation} · ${banks.length}库组合练习`;
    }
    if (req.body.original || req.body.reviewKeys) {
      if (order !== 'original')
        for (let i = questions.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [questions[i], questions[j]] = [questions[j], questions[i]];
        }
    }
    if (order === 'grouped')
      questions.sort(
        (a, b) => (a.type === 'single_choice' ? 0 : 1) - (b.type === 'single_choice' ? 0 : 1),
      );
    if (!questions.length || questions.length > 2000)
      fail(400, '当前范围没有可用题目，或超过2000题');
    const attemptId = id();
    db.prepare(
      'INSERT INTO attempts(id,user_id,title,mode,snapshot,total,started_at,expires_at,active_seconds) VALUES(?,?,?,?,?,?,?,?,0)',
    ).run(
      attemptId,
      req.user.id,
      title,
      mode,
      json(questions),
      questions.reduce((s, q) => s + Math.round(q.points * 100), 0) / 100,
      now(),
      mode === 'exam' ? new Date(Date.now() + duration * 60000).toISOString() : null,
    );
    res.status(201).json({ id: attemptId });
  });
  app.get('/api/attempts', loginRequired, (req, res) => {
    const rows = db
      .prepare('SELECT * FROM attempts WHERE user_id=? ORDER BY started_at DESC LIMIT 200')
      .all(req.user.id)
      .map(expire);
    res.json(
      rows.map((a) => ({
        id: a.id,
        title: a.title,
        mode: a.mode,
        status: a.status,
        score: a.score,
        total: a.total,
        correct: a.correct,
        count: read(a.snapshot).length,
        answered: Object.keys(read(a.answers)).length,
        started_at: a.started_at,
        submitted_at: a.submitted_at,
        active_seconds: a.active_seconds,
      })),
    );
  });
  app.get('/api/attempts/:id', loginRequired, (req, res) =>
    res.json(attemptView(expire(getAttempt(req.params.id, req.user)))),
  );
  app.put('/api/attempts/:id/answers', loginRequired, (req, res) => {
    const a = expire(getAttempt(req.params.id, req.user));
    if (a.status !== 'active') fail(409, '本次练习已交卷');
    const questions = read(a.snapshot),
      answers = read(a.answers),
      feedback = read(a.feedback);
    if (
      !req.body.answers ||
      typeof req.body.answers !== 'object' ||
      Array.isArray(req.body.answers)
    )
      fail(400, '作答格式错误');
    for (const [key, value] of Object.entries(req.body.answers)) {
      const q = questions.find((q) => q.key === key);
      if (!q || !(q.type === 'single_choice' ? Object.keys(q.options) : ['√', '×']).includes(value))
        fail(400, '作答题目或选项无效');
      if (feedback[key] && answers[key] !== value)
        fail(409, '已查看答案的题目不能修改，可在错题本中重新练习');
      answers[key] = value;
    }
    db.prepare('UPDATE attempts SET answers=? WHERE id=?').run(json(answers), a.id);
    res.json({ ok: true, savedAt: now() });
  });
  app.post('/api/attempts/:id/check', loginRequired, (req, res) => {
    const a = expire(getAttempt(req.params.id, req.user));
    if (a.mode !== 'practice' || a.status !== 'active') fail(403, '模拟考试交卷后才可查看答案');
    const q = read(a.snapshot).find((q) => q.key === req.body.key);
    if (!q || !read(a.answers)[q.key]) fail(400, '请先选择并保存答案');
    const correct = read(a.answers)[q.key] === q.answer;
    const feedback = read(a.feedback);
    feedback[q.key] = { answer: q.answer, explanation: q.explanation, correct };
    transaction(db, () => {
      db.prepare('UPDATE attempts SET feedback=? WHERE id=?').run(json(feedback), a.id);
      if (!correct) upsertReview(req.user.id, q, 'wrong', true);
    });
    res.json(feedback[q.key]);
  });
  app.post('/api/attempts/:id/submit', loginRequired, (req, res) =>
    res.json(attemptView(finish(getAttempt(req.params.id, req.user)))),
  );
  app.post('/api/attempts/:id/favorite', loginRequired, (req, res) => {
    const a = getAttempt(req.params.id, req.user),
      q = read(a.snapshot).find((q) => q.key === req.body.key);
    if (!q) fail(404, '题目不存在');
    upsertReview(req.user.id, q, 'favorite', req.body.value === true);
    res.json({ ok: true });
  });
  app.get('/api/reviews', loginRequired, (req, res) => {
    const kind = req.query.kind === 'favorite' ? 'favorite' : 'wrong';
    const rows = db
      .prepare(`SELECT * FROM reviews WHERE user_id=? AND ${kind}=1 ORDER BY updated_at DESC`)
      .all(req.user.id);
    // A favorite saved during an active exam must not expose the answer through another endpoint.
    const hidden = new Set(
      db
        .prepare("SELECT snapshot,feedback FROM attempts WHERE user_id=? AND status='active'")
        .all(req.user.id)
        .flatMap((a) =>
          read(a.snapshot)
            .filter((q) => !read(a.feedback)[q.key])
            .map((q) => q.key),
        ),
    );
    res.json(
      rows.map((r) => ({
        ...r,
        snapshot: hidden.has(r.question_key) ? safeQuestion(read(r.snapshot)) : read(r.snapshot),
      })),
    );
  });
  app.put('/api/reviews/:key', loginRequired, (req, res) => {
    const r = db
      .prepare('SELECT * FROM reviews WHERE user_id=? AND question_key=?')
      .get(req.user.id, req.params.key);
    if (!r) fail(404, '题目不存在');
    if (typeof req.body.mastered === 'boolean')
      upsertReview(req.user.id, read(r.snapshot), 'mastered', req.body.mastered);
    if (typeof req.body.favorite === 'boolean')
      upsertReview(req.user.id, read(r.snapshot), 'favorite', req.body.favorite);
    res.json({ ok: true });
  });
  app.get('/api/stats', loginRequired, (req, res) => {
    const completed = db
      .prepare(
        "SELECT * FROM attempts WHERE user_id=? AND status='submitted' ORDER BY submitted_at",
      )
      .all(req.user.id);
    const total = completed.reduce((s, a) => s + read(a.snapshot).length, 0),
      correct = completed.reduce((s, a) => s + a.correct, 0);
    const review = db
      .prepare(
        'SELECT SUM(wrong=1 AND mastered=0) wrong, SUM(favorite) favorites FROM reviews WHERE user_id=?',
      )
      .get(req.user.id);
    const days = new Set(
      completed.map((a) =>
        new Date(Date.parse(a.submitted_at) + 8 * 3600000).toISOString().slice(0, 10),
      ),
    );
    res.json({
      completed: completed.length,
      answered: total,
      accuracy: total ? Math.round((correct / total) * 100) : 0,
      wrong: review.wrong || 0,
      favorites: review.favorites || 0,
      studyDays: days.size,
      recent: completed.slice(-7).map((a) => ({
        date: a.submitted_at,
        accuracy: Math.round((a.correct / read(a.snapshot).length) * 100),
      })),
    });
  });
  app.get('/api/admin', loginRequired, adminRequired, (req, res) =>
    res.json({
      users: db
        .prepare(
          'SELECT u.id,u.username,u.role,u.created_at,COALESCE(g.total_seconds,0) total_seconds,g.started_at tracking_since,(SELECT COUNT(*) FROM attempts a WHERE a.user_id=u.id) attempt_count FROM users u LEFT JOIN usage g ON g.user_id=u.id ORDER BY u.created_at DESC',
        )
        .all(),
      banks: db
        .prepare(
          'SELECT b.*,c.occupation,c.level,c.subject,u.username owner_name FROM banks b JOIN categories c ON c.id=b.category_id JOIN users u ON u.id=b.owner_id WHERE b.deleted_at IS NULL ORDER BY b.updated_at DESC',
        )
        .all()
        .map(bankSummary),
      jobs: db
        .prepare(
          'SELECT j.*,u.username FROM jobs j JOIN users u ON u.id=j.user_id ORDER BY created_at DESC LIMIT 50',
        )
        .all(),
      audit: db
        .prepare(
          'SELECT a.*,u.username FROM audit a JOIN users u ON u.id=a.user_id ORDER BY a.created_at DESC LIMIT 50',
        )
        .all(),
    }),
  );
  app.post('/api/admin/banks/:id/review', loginRequired, adminRequired, (req, res) => {
    const b = getBank(req.params.id, req.user, true);
    if (!['approve', 'reject', 'unpublish'].includes(req.body.action)) fail(400, '审核动作无效');
    if (req.body.action === 'approve' && (b.status !== 'ready' || b.review !== 'pending'))
      fail(400, '题库需要先确认入库并申请公开');
    const approve = req.body.action === 'approve';
    const note = String(req.body.note || '').slice(0, 500);
    db.prepare('UPDATE banks SET visibility=?,review=?,review_note=?,updated_at=? WHERE id=?').run(
      approve ? 'public' : 'private',
      approve ? 'approved' : 'rejected',
      note,
      now(),
      b.id,
    );
    audit(req.user.id, `bank.${req.body.action}`, b.id);
    res.json({ ok: true });
  });
  app.delete('/api/banks/:id', loginRequired, (req, res) => {
    const bank = getBank(req.params.id, req.user, true);
    if (
      db
        .prepare("SELECT id FROM jobs WHERE bank_id=? AND status IN ('queued','running')")
        .get(bank.id)
    )
      fail(409, '请等待题库解析结束后再删除');
    transaction(db, () => {
      db.prepare(
        "UPDATE banks SET deleted_at=?, visibility='private', review='none', updated_at=? WHERE id=?",
      ).run(now(), now(), bank.id);
      audit(req.user.id, 'bank.delete', bank.id);
    });
    res.json({ ok: true });
  });
  app.get('/api/preferences', loginRequired, (req, res) => {
    const row = db.prepare('SELECT settings FROM preferences WHERE user_id=?').get(req.user.id);
    res.json(row ? read(row.settings) : null);
  });
  app.put('/api/preferences', loginRequired, (req, res) => {
    const body = req.body;
    if (
      !['practice', 'exam'].includes(body.mode) ||
      !['all', 'single_choice', 'true_false'].includes(body.type) ||
      !['random', 'grouped', 'original'].includes(body.order)
    )
      fail(400, '组题配置无效');
    const settings = {
      mode: body.mode,
      type: body.type,
      order: body.order,
      count: numberIn(body.count, 1, 2000, '题量'),
      duration: numberIn(body.duration, 1, 480, '时长'),
      deduplicate: body.deduplicate !== false,
    };
    db.prepare(
      'INSERT INTO preferences VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET settings=excluded.settings',
    ).run(req.user.id, json(settings));
    res.json(settings);
  });
  const usageView = (userId) => {
    const row = db
      .prepare('SELECT total_seconds,started_at FROM usage WHERE user_id=?')
      .get(userId);
    return { total_seconds: row?.total_seconds || 0, tracking_since: row?.started_at || null };
  };
  app.get('/api/usage', loginRequired, (req, res) => res.json(usageView(req.user.id)));
  app.post('/api/usage/heartbeat', loginRequired, (req, res) => {
    const active = req.body.active === true;
    const attemptId = req.body.attemptId || null;
    if (attemptId) getAttempt(attemptId, req.user);
    transaction(db, () => recordUsage(req.user.id, active, attemptId));
    res.json(usageView(req.user.id));
  });
  app.get('/api/admin/users/:id/attempts', loginRequired, adminRequired, (req, res) => {
    const user = db.prepare('SELECT id,username FROM users WHERE id=?').get(req.params.id);
    if (!user) fail(404, '用户不存在');
    const page = numberIn(req.query.page || 1, 1, 1000000, '页码');
    const rows = db
      .prepare('SELECT * FROM attempts WHERE user_id=? ORDER BY started_at DESC LIMIT 50 OFFSET ?')
      .all(user.id, (page - 1) * 50)
      .map(expire);
    res.json({
      user,
      ...usageView(user.id),
      page,
      total: db.prepare('SELECT COUNT(*) n FROM attempts WHERE user_id=?').get(user.id).n,
      items: rows.map(({ snapshot, answers, feedback, ...a }) => ({
        ...a,
        count: read(snapshot).length,
        answered: Object.keys(read(answers)).length,
      })),
    });
  });
  app.get('/api/admin/users/:userId/attempts/:id', loginRequired, adminRequired, (req, res) => {
    res.json(attemptView(expire(getAttempt(req.params.id, { id: req.params.userId }))));
  });
  app.use('/api', (req, res) => res.status(404).json({ error: '接口不存在' }));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status || (err instanceof multer.MulterError ? 400 : 500);
    if (status === 500) console.error(err);
    res.status(status).json({
      error:
        status === 500
          ? '服务器暂时无法完成请求，请稍后重试'
          : err.code === 'LIMIT_FILE_SIZE'
            ? '单个文件不能超过10MB'
            : err.message,
    });
  });
  return {
    app,
    db,
    dataDir,
    close: async () => {
      clearInterval(expiryTimer);
      clearInterval(cleanupTimer);
      queue.length = 0;
      if (activeWorker) {
        activeWorker.removeAllListeners();
        await activeWorker.terminate();
      }
      db.close();
    },
  };
}
