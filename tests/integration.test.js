import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { createApplication } from '../server/app.js';
import { makeBackup, restoreBackup } from '../scripts/backup-lib.js';

let context, server, base, root, owner, other, bankId, expected;
const clients = {};
async function request(client, route, method = 'GET', body, status = 200) {
  const form = body instanceof FormData;
  const response = await fetch(base + '/api' + route, {
    method,
    headers: {
      ...(client?.cookie ? { cookie: client.cookie, 'x-csrf-token': client.csrf } : {}),
      ...(body && !form ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? (form ? body : JSON.stringify(body)) : undefined,
  });
  const data = await response.json();
  assert.equal(
    response.status,
    status,
    `${method} ${route}: ${JSON.stringify(data).slice(0, 600)}`,
  );
  if (data?.csrf && client) {
    client.csrf = data.csrf;
    client.cookie = response.headers.get('set-cookie').split(';')[0];
    client.user = data.user;
  }
  return data;
}
async function upload(client, title = '验收样例') {
  const form = new FormData();
  form.set('title', title);
  form.set('categoryId', 'cat-pastry');
  for (const [field, file] of [
    ['paper', '中式面点师高级理论试卷正文1.doc'],
    ['answers', '中式面点师高级理论答案1.doc'],
  ])
    form.set(field, new Blob([await fs.readFile(path.join('题库样例', file))]), file);
  const job = await request(client, '/imports', 'POST', form, 202);
  for (let i = 0; i < 150; i++) {
    const state = await request(client, `/imports/${job.id}`);
    if (state.status === 'completed') return job.bankId;
    if (state.status === 'failed') assert.fail(state.error);
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail('导入超时');
}
async function publish(client, id) {
  const draft = await request(client, `/banks/${id}/edit`);
  await request(client, `/banks/${id}`, 'PUT', {
    ...draft,
    acknowledgements: draft.issues.filter((i) => i.severity === 'warning').map((i) => i.id),
    publish: true,
  });
}
async function createExam(client, id = bankId) {
  const result = await request(
    client,
    '/attempts',
    'POST',
    { bankIds: [id], original: true, mode: 'exam', order: 'original' },
    201,
  );
  return request(client, `/attempts/${result.id}`);
}
before(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'zhiti-test-'));
  context = createApplication({ dataDir: path.join(root, 'data'), testing: true });
  server = context.app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  expected = JSON.parse(await fs.readFile('research/sample-bank.json', 'utf8')).questions;
  owner = clients.owner = {};
  other = clients.other = {};
  await request(
    owner,
    '/auth/register',
    'POST',
    { username: 'owner', password: 'owner-password-123' },
    201,
  );
  await request(
    other,
    '/auth/register',
    'POST',
    { username: 'other', password: 'other-password-123' },
    201,
  );
});
after(async () => {
  await new Promise((r) => server.close(r));
  await context.close();
  assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
  assert.ok(path.basename(root).startsWith('zhiti-test-'));
  await fs.rm(root, { recursive: true, force: true });
});
test('真实上传解析：200题，未确认问题阻止发布，私有题库及原文件隔离', async () => {
  bankId = await upload(owner);
  const draft = await request(owner, `/banks/${bankId}/edit`);
  assert.equal(draft.questionCount, 200);
  assert.equal(draft.singleCount, 160);
  assert.equal(draft.judgeCount, 40);
  assert.deepEqual(
    draft.issues.map((i) => i.number),
    [59, 184, 187],
  );
  await request(owner, `/banks/${bankId}`, 'PUT', { ...draft, publish: true }, 422);
  await request(other, `/banks/${bankId}`, 'GET', null, 404);
  await request(other, `/banks/${bankId}/edit`, 'GET', null, 404);
  await request(other, `/banks/${bankId}/files/0`, 'GET', null, 404);
  await request(other, `/banks/${bankId}`, 'PUT', { ...draft }, 404);
  await publish(owner, bankId);
  const summary = await request(owner, `/banks/${bankId}`);
  assert.equal(summary.visibility, 'private');
  assert.equal(summary.totalPoints, 100);
  assert.ok(!('questions' in summary));
});
test('全对100分、全错0分、错1题99.5分；重复及并发交卷幂等；记录级隔离', async () => {
  for (const [variant, score] of [
    ['all', 100],
    ['none', 0],
    ['one', 99.5],
  ]) {
    const a = await createExam(owner);
    assert.equal(a.questions.length, 200);
    assert.ok(a.questions.every((q) => !('answer' in q) && !('explanation' in q)));
    const answers = Object.fromEntries(
      a.questions.map((q, i) => {
        const correct = expected[i].answer;
        return [
          q.key,
          variant === 'none' || (variant === 'one' && i === 0)
            ? q.type === 'single_choice'
              ? correct === 'A'
                ? 'B'
                : 'A'
              : correct === '√'
                ? '×'
                : '√'
            : correct,
        ];
      }),
    );
    await request(owner, `/attempts/${a.id}/answers`, 'PUT', { answers });
    const resumed = await request(owner, `/attempts/${a.id}`);
    assert.deepEqual(resumed.answers, answers);
    await request(owner, `/attempts/${a.id}/check`, 'POST', { key: a.questions[0].key }, 403);
    const [r1, r2] = await Promise.all([
      request(owner, `/attempts/${a.id}/submit`, 'POST'),
      request(owner, `/attempts/${a.id}/submit`, 'POST'),
    ]);
    assert.equal(r1.score, score);
    assert.equal(r2.score, score);
    assert.equal(r1.submitted_at, r2.submitted_at);
    assert.equal(r1.questions[0].answer, expected[0].answer);
    await request(other, `/attempts/${a.id}`, 'GET', null, 404);
    await request(other, `/attempts/${a.id}/submit`, 'POST', null, 404);
    await request(owner, `/attempts/${a.id}/answers`, 'PUT', { answers }, 409);
  }
  assert.equal(
    (await request(owner, '/attempts')).filter((a) => a.status === 'submitted').length,
    3,
  );
});
test('收藏不泄露进行中考试答案；错题收藏重新登录持久保留，支持掌握和重练', async () => {
  const a = await createExam(owner);
  const key = a.questions[0].key;
  await request(owner, `/attempts/${a.id}/favorite`, 'POST', { key, value: true });
  const favorites = await request(owner, '/reviews?kind=favorite');
  assert.ok(!('answer' in favorites[0].snapshot));
  await request(owner, '/auth/logout', 'POST');
  owner.cookie = null;
  owner.csrf = null;
  await request(owner, '/auth/login', 'POST', {
    username: 'owner',
    password: 'owner-password-123',
  });
  assert.equal((await request(owner, '/reviews?kind=favorite')).length, 1);
  assert.equal((await request(owner, '/reviews?kind=wrong')).length, 200);
  assert.equal((await request(other, '/reviews?kind=wrong')).length, 0);
  await request(owner, `/reviews/${encodeURIComponent(key)}`, 'PUT', { mastered: true });
  assert.equal(
    (await request(owner, '/reviews?kind=wrong')).find((r) => r.question_key === key).mastered,
    1,
  );
  const practice = await request(
    owner,
    '/attempts',
    'POST',
    { reviewKeys: [key], mode: 'practice' },
    201,
  );
  await request(owner, `/attempts/${practice.id}/answers`, 'PUT', { answers: { [key]: 'A' } });
  const feedback = await request(owner, `/attempts/${practice.id}/check`, 'POST', { key });
  assert.equal(feedback.answer, 'C');
  await request(owner, `/attempts/${practice.id}/answers`, 'PUT', { answers: { [key]: 'C' } }, 409);
  await request(owner, `/attempts/${practice.id}/submit`, 'POST');
  await request(other, '/attempts', 'POST', { reviewKeys: [key] }, 404);
});
test('题库编辑不改历史快照或进行中的题目；防止旧版本覆盖', async () => {
  const before = await createExam(owner),
    draft = await request(owner, `/banks/${bankId}/edit`);
  const changed = structuredClone(draft);
  changed.questions[0].answer = 'B';
  await request(owner, `/banks/${bankId}`, 'PUT', { ...changed, publish: true });
  await request(owner, `/banks/${bankId}`, 'PUT', { ...draft, publish: true }, 409);
  const oldResult = await request(owner, `/attempts/${before.id}/submit`, 'POST');
  assert.equal(oldResult.questions[0].answer, 'C');
  const next = await createExam(owner);
  const nextResult = await request(owner, `/attempts/${next.id}/submit`, 'POST');
  assert.equal(nextResult.questions[0].answer, 'B');
  const latest = await request(owner, `/banks/${bankId}/edit`);
  latest.questions[0].answer = 'C';
  await request(owner, `/banks/${bankId}`, 'PUT', { ...latest, publish: true });
});
test('管理员审核公开、普通用户不能越权；取消公开不抹除历史记录', async () => {
  await request(other, '/admin', 'GET', null, 403);
  await request(owner, `/banks/${bankId}/request-public`, 'POST');
  await request(other, `/admin/banks/${bankId}/review`, 'POST', { action: 'approve' }, 403);
  context.db.prepare("UPDATE users SET role='admin' WHERE id=?").run(other.user.id);
  await request(other, `/admin/banks/${bankId}/review`, 'POST', { action: 'approve' });
  assert.equal((await request(null, '/banks')).length, 1);
  const member = {};
  await request(
    member,
    '/auth/register',
    'POST',
    { username: 'member', password: 'member-password-123' },
    201,
  );
  const attempt = await createExam(member);
  await request(other, `/admin/banks/${bankId}/review`, 'POST', { action: 'unpublish' });
  await request(member, `/banks/${bankId}`, 'GET', null, 404);
  assert.equal(
    (await request(member, `/attempts/${attempt.id}/submit`, 'POST')).questions.length,
    200,
  );
});
test('同科目组合去重、跨等级明确确认、答案冲突禁止组合', async () => {
  const second = await upload(owner, '第二份题库');
  await publish(owner, second);
  let combo = await request(
    owner,
    '/attempts',
    'POST',
    { bankIds: [bankId, second], count: 400, deduplicate: true },
    201,
  );
  assert.equal((await request(owner, `/attempts/${combo.id}`)).questions.length, 200);
  combo = await request(
    owner,
    '/attempts',
    'POST',
    { bankIds: [bankId, second], count: 400, deduplicate: false },
    201,
  );
  const combined = await request(owner, `/attempts/${combo.id}`);
  assert.equal(combined.questions.length, 400);
  assert.equal(combined.total, 200);
  const category = await request(
    other,
    '/categories',
    'POST',
    { occupation: '中式面点师', level: '中级', subject: '理论知识' },
    201,
  );
  context.db.prepare('UPDATE banks SET category_id=? WHERE id=?').run(category.id, second);
  await request(owner, '/attempts', 'POST', { bankIds: [bankId, second], count: 10 }, 400);
  await request(
    owner,
    '/attempts',
    'POST',
    { bankIds: [bankId, second], count: 10, allowCrossLevel: true },
    201,
  );
  const edit = await request(owner, `/banks/${second}/edit`);
  edit.questions[0].answer = 'A';
  await request(owner, `/banks/${second}`, 'PUT', { ...edit, publish: true });
  await request(
    owner,
    '/attempts',
    'POST',
    { bankIds: [bankId, second], allowCrossLevel: true },
    422,
  );
});
test('限时考试到期服务端自动交卷、CSRF保护及伪造Word拒绝', async () => {
  const a = await createExam(owner);
  context.db
    .prepare('UPDATE attempts SET expires_at=? WHERE id=?')
    .run(new Date(Date.now() - 1000).toISOString(), a.id);
  const expired = await request(owner, `/attempts/${a.id}`);
  assert.equal(expired.status, 'submitted');
  assert.equal(expired.score, 0);
  const csrfResponse = await fetch(base + '/api/attempts', {
    method: 'POST',
    headers: { cookie: owner.cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ bankIds: [bankId] }),
  });
  assert.equal(csrfResponse.status, 403);
  const form = new FormData();
  form.set('title', '伪造文件');
  form.set('categoryId', 'cat-pastry');
  form.set('paper', new Blob(['not a word file']), 'fake.doc');
  const job = await request(owner, '/imports', 'POST', form, 202);
  let result;
  for (let i = 0; i < 50; i++) {
    result = await request(owner, `/imports/${job.id}`);
    if (result.status === 'failed') break;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.equal(result.status, 'failed');
  assert.match(result.error, /格式不符/);
});
test('SQLite在线备份、源文件哈希、恢复及完整性验证', async () => {
  const backupDir = path.join(root, 'backup'),
    restoreDir = path.join(root, 'restored');
  await makeBackup(context.dataDir, backupDir);
  await restoreBackup(backupDir, restoreDir);
  const db = new DatabaseSync(path.join(restoreDir, 'zhiti.sqlite'));
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  assert.equal(
    db.prepare('SELECT count(*) n FROM attempts').get().n,
    context.db.prepare('SELECT count(*) n FROM attempts').get().n,
  );
  assert.equal(db.prepare('SELECT count(*) n FROM logins').get().n, 0);
  db.close();
  await assert.rejects(restoreBackup(backupDir, restoreDir), /EEXIST/);
  await fs.appendFile(path.join(backupDir, 'zhiti.sqlite'), 'corruption');
  await assert.rejects(restoreBackup(backupDir, path.join(root, 'invalid')), /校验失败/);
});

test('默认乱序、题型分组乱序、刷新不重排、乱序按题号正确评分，拒绝自定义分值', async () => {
  for (const order of [undefined, 'grouped']) {
    const { id } = await request(
      owner,
      '/attempts',
      'POST',
      { bankIds: [bankId], original: true, mode: 'exam', order },
      201,
    );
    const a = await request(owner, `/attempts/${id}`);
    assert.equal(a.questions.length, 200);
    assert.equal(new Set(a.questions.map((q) => q.key)).size, 200);
    assert.notDeepEqual(
      a.questions.map((q) => q.number),
      expected.map((q) => q.number),
    );
    if (order === 'grouped') {
      assert.ok(a.questions.slice(0, 160).every((q) => q.type === 'single_choice'));
      assert.ok(a.questions.slice(160).every((q) => q.type === 'true_false'));
      assert.notDeepEqual(
        a.questions.slice(160).map((q) => q.number),
        expected.slice(160).map((q) => q.number),
      );
    }
    assert.deepEqual((await request(owner, `/attempts/${id}`)).questions, a.questions);
    const answers = Object.fromEntries(
      a.questions.map((q) => [q.key, expected.find((e) => e.number === q.number).answer]),
    );
    await request(owner, `/attempts/${id}/answers`, 'PUT', { answers });
    assert.equal((await request(owner, `/attempts/${id}/submit`, 'POST')).score, 100);
  }
  await request(
    owner,
    '/attempts',
    'POST',
    { bankIds: [bankId], pointsRule: 'uniform', points: 1 },
    400,
  );
  await request(owner, '/attempts', 'POST', { bankIds: [bankId], points: 100 }, 400);
  await request(owner, '/attempts', 'POST', { bankIds: [bankId], order: 'invalid' }, 400);
});

test('自由组题配置按账号持久保存，忽略旧分值字段并验证配置', async () => {
  const settings = {
    mode: 'exam',
    type: 'true_false',
    count: 35,
    duration: 60,
    order: 'grouped',
    deduplicate: false,
  };
  assert.equal(await request(owner, '/preferences'), null);
  await request(owner, '/preferences', 'PUT', { ...settings, points: 10, pointsRule: 'uniform' });
  assert.deepEqual(await request(owner, '/preferences'), settings);
  assert.equal(await request(other, '/preferences'), null);
  await request(owner, '/auth/logout', 'POST');
  await request(owner, '/auth/login', 'POST', {
    username: 'owner',
    password: 'owner-password-123',
  });
  assert.deepEqual(await request(owner, '/preferences'), settings);
  await request(owner, '/preferences', 'PUT', { ...settings, count: -1 }, 400);
  await request(null, '/preferences', 'GET', null, 401);
});

test('使用时长按服务端时间累计、后台暂停、断线不补计、账号隔离及管理员记录权限', async () => {
  const a = await createExam(owner);
  const beat = (active = true, attemptId = a.id) =>
    request(owner, '/usage/heartbeat', 'POST', { active, attemptId });
  const usageBefore = (await request(owner, '/usage')).total_seconds;
  await beat();
  context.db
    .prepare('UPDATE usage SET last_at=? WHERE user_id=?')
    .run(Date.now() - 15000, owner.user.id);
  await beat(false);
  let seconds = (await request(owner, '/usage')).total_seconds - usageBefore;
  assert.ok(seconds >= 15 && seconds < 16);
  assert.ok((await request(owner, `/attempts/${a.id}`)).active_seconds >= 15);
  context.db
    .prepare('UPDATE usage SET last_at=? WHERE user_id=?')
    .run(Date.now() - 15000, owner.user.id);
  await beat(true);
  const paused = (await request(owner, '/usage')).total_seconds;
  assert.equal(paused, seconds + usageBefore);
  context.db
    .prepare('UPDATE usage SET last_at=? WHERE user_id=?')
    .run(Date.now() - 90000, owner.user.id);
  await beat(true);
  assert.equal((await request(owner, '/usage')).total_seconds, paused);
  await Promise.all([beat(), beat()]);
  assert.ok(
    (await request(owner, '/usage')).total_seconds - paused < 1,
    '多标签请求不能重复累计时长',
  );
  await request(other, '/usage/heartbeat', 'POST', { active: true, attemptId: a.id }, 404);
  await request(owner, `/admin/users/${owner.user.id}/attempts`, 'GET', null, 403);
  const result = await request(other, `/admin/users/${owner.user.id}/attempts`);
  assert.ok(result.items.some((r) => r.id === a.id));
  const detail = await request(other, `/admin/users/${owner.user.id}/attempts/${a.id}`);
  assert.equal(detail.questions.length, 200);
  assert.ok(detail.questions.every((q) => !('answer' in q)));
  context.db
    .prepare('UPDATE usage SET last_at=? WHERE user_id=?')
    .run(Date.now() - 10000, owner.user.id);
  const submitted = await request(owner, `/attempts/${a.id}/submit`, 'POST');
  assert.ok(submitted.active_seconds >= 25, '交卷结算最后一个计时间隔');
  const rows = (await request(other, '/admin')).users;
  assert.ok(rows.find((u) => u.id === owner.user.id).total_seconds >= 25);
  assert.equal(
    (await request(other, `/admin/users/${owner.user.id}/attempts/${a.id}`)).status,
    'submitted',
  );
});

test('题库删除权限、解析中阻止删除、列表移除、原文件不可访问，历史错题收藏保留', async () => {
  const disposable = await upload(owner, '待删除题库');
  await publish(owner, disposable);
  const a = await createExam(owner, disposable);
  const outsider = {};
  await request(
    outsider,
    '/auth/register',
    'POST',
    { username: 'outsider', password: 'outsider-password' },
    201,
  );
  await request(outsider, `/banks/${disposable}`, 'DELETE', null, 404);
  await request(null, `/banks/${disposable}`, 'DELETE', null, 401);
  context.db.prepare("UPDATE jobs SET status='running' WHERE bank_id=?").run(disposable);
  await request(owner, `/banks/${disposable}`, 'DELETE', null, 409);
  context.db.prepare("UPDATE jobs SET status='completed' WHERE bank_id=?").run(disposable);
  await request(owner, `/attempts/${a.id}/favorite`, 'POST', {
    key: a.questions[0].key,
    value: true,
  });
  await request(owner, `/banks/${disposable}`, 'DELETE');
  await request(owner, `/banks/${disposable}`, 'GET', null, 404);
  await request(owner, `/banks/${disposable}/files/0`, 'GET', null, 404);
  await request(owner, '/attempts', 'POST', { bankIds: [disposable] }, 404);
  assert.ok(!(await request(owner, '/banks?scope=mine')).some((b) => b.id === disposable));
  assert.ok(!(await request(other, '/admin')).banks.some((b) => b.id === disposable));
  const submitted = await request(owner, `/attempts/${a.id}/submit`, 'POST');
  assert.equal(submitted.total, 100);
  assert.ok(
    (await request(owner, '/reviews?kind=favorite')).some(
      (r) => r.question_key === a.questions[0].key,
    ),
  );
  assert.ok(
    (await request(owner, '/reviews?kind=wrong')).some(
      (r) => r.question_key === a.questions[0].key,
    ),
  );
  await request(owner, `/banks/${disposable}`, 'DELETE', null, 404);
  const adminDeleted = await upload(owner, '管理员删除题库');
  await request(other, `/banks/${adminDeleted}`, 'DELETE');
  assert.ok(
    context.db
      .prepare("SELECT id FROM audit WHERE action='bank.delete' AND target=?")
      .get(adminDeleted),
  );
});
