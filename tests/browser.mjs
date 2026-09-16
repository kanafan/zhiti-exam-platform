import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import express from 'express';
import { createApplication } from '../server/app.js';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'zhiti-browser-'));
const ctx = createApplication({
  dataDir: path.join(root, 'data'),
  testing: true,
  production: true,
});
ctx.app.use(express.static(path.resolve('dist')));
ctx.app.get('/{*path}', (req, res) => res.sendFile(path.resolve('dist/index.html')));
const server = ctx.app.listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = 'http://127.0.0.1:' + server.address().port;
let browser;
const errors = [];
await fs.mkdir('test-results', { recursive: true });
try {
  browser = await chromium.launch({
    ...(process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : process.platform === 'win32'
        ? { channel: 'chrome' }
        : {}),
    headless: true,
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1040 } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.setDefaultTimeout(15000);
  await page.goto(base);
  await page.getByRole('button', { name: '登录 / 注册', exact: true }).click();
  await page.getByRole('button', { name: '立即注册', exact: true }).click();
  await page.getByLabel('用户名', { exact: true }).fill('qa_user');
  await page.getByLabel('密码', { exact: true }).fill('qa-browser-password-2026');
  await page.getByRole('button', { name: '注册账号', exact: true }).click();
  await page.locator('.username').filter({ hasText: 'qa_user' }).waitFor();
  ctx.db.prepare("UPDATE users SET role='admin' WHERE username='qa_user'").run();
  await page.reload();
  await page.locator('nav').getByRole('link', { name: '导入题库', exact: true }).click();
  await page.locator('input[name="title"]').fill('中式面点师高级理论知识试卷1');
  await page.locator('select[name="categoryId"]').selectOption('cat-pastry');
  await page
    .locator('input[name="paper"]')
    .setInputFiles('题库样例/中式面点师高级理论试卷正文1.doc');
  await page.locator('input[name="answers"]').setInputFiles('题库样例/中式面点师高级理论答案1.doc');
  await page.getByRole('button', { name: '开始解析', exact: true }).click();
  await page.getByRole('heading', { name: '预览与校对', exact: true }).waitFor();
  await page.getByText('共 200 题', { exact: true }).waitFor();
  for (const number of [59, 184, 187]) {
    await page
      .locator('.issue-list button')
      .filter({ hasText: '第' + number + '题' })
      .click();
    await page.getByRole('heading', { name: '第 ' + number + ' 题', exact: true }).waitFor();
    await page.getByLabel('我已复核，确认保留此处原文').check();
  }
  await page.screenshot({ path: 'test-results/editor-desktop.png', fullPage: true });
  await page.getByRole('button', { name: '确认入库', exact: true }).click();
  await page.getByRole('button', { name: '申请公开', exact: true }).click();
  await page.getByText('公开审核中', { exact: true }).waitFor();
  const bankUrl = page.url();
  await page.locator('nav').getByRole('link', { name: '管理后台', exact: true }).click();
  await page.getByRole('button', { name: '通过', exact: true }).click();
  await page.getByRole('button', { name: '确认公开', exact: true }).click();
  await page.getByText('公共题库', { exact: true }).waitFor();
  await page.locator('nav').getByRole('link', { name: '学习概览', exact: true }).click();
  await page.locator('.bank-card').waitFor();
  await page.screenshot({ path: 'test-results/dashboard-desktop.png', fullPage: true });
  await page.goto(bankUrl);
  await page.getByRole('button', { name: '进入考试', exact: true }).click();
  await page.locator('.answer-option').first().waitFor();
  assert.equal(await page.getByText('正确答案：').count(), 0);
  await page.locator('.answer-option').first().click();
  await page.getByText('进度已自动保存', { exact: true }).waitFor();
  await page.getByRole('button', { name: '收藏题目', exact: true }).click();
  await page.getByRole('button', { name: '已收藏', exact: true }).waitFor();
  await page.getByRole('button', { name: '下一题', exact: true }).click();
  await page.reload();
  await page.locator('.answer-option').first().waitFor();
  await page.getByRole('button', { name: '上一题', exact: true }).click();
  assert.equal(await page.locator('.answer-option[aria-pressed="true"]').count(), 1);
  await page.screenshot({ path: 'test-results/exam-desktop.png', fullPage: true });
  await page.getByRole('button', { name: '交卷并查看成绩', exact: true }).click();
  await page.getByRole('button', { name: '确认交卷', exact: true }).click();
  await page.getByText('本次成绩', { exact: true }).waitFor();
  await page.screenshot({ path: 'test-results/result-desktop.png', fullPage: true });
  await page.locator('nav').getByRole('link', { name: '错题本', exact: true }).click();
  await page.locator('.review-list').waitFor();
  await page.locator('.review-list .button').first().click();
  await page.locator('nav').getByRole('link', { name: '收藏夹', exact: true }).click();
  await page.locator('.review-list').waitFor();
  await page.getByRole('button', { name: '重练本题', exact: true }).click();
  await page.locator('.answer-option').first().click();
  await page.getByText('进度已自动保存', { exact: true }).waitFor();
  await page.getByRole('button', { name: '提交本题', exact: true }).click();
  await page.locator('.answer-feedback').waitFor();
  assert.equal(await page.locator('.answer-option:not([disabled])').count(), 0);
  await page.getByRole('button', { name: '交卷并查看成绩', exact: true }).click();
  await page.getByRole('button', { name: '确认交卷', exact: true }).click();
  await page.getByText('本次成绩', { exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + '/#/');
  await page.locator('.welcome-banner').waitFor();
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    true,
    '手机首页不能横向溢出',
  );
  await page.screenshot({
    path: 'test-results/dashboard-mobile.png',
    fullPage: true,
    animations: 'disabled',
  });
  await page.getByRole('button', { name: '打开导航', exact: true }).click();
  await page.locator('nav').getByRole('link', { name: '导入题库', exact: true }).click();
  await page.locator('.upload-zone').first().waitFor();
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    true,
    '手机上传页不能横向溢出',
  );
  await page.screenshot({ path: 'test-results/upload-mobile.png', fullPage: true });
  await page.goto(bankUrl);
  await page.getByRole('button', { name: '开始练习', exact: true }).click();
  await page.locator('input[name="count"]').fill('3');
  await page.locator('dialog').getByRole('button', { name: '开始练习', exact: true }).click();
  await page.locator('.answer-options').waitFor();
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    true,
    '手机答题页不能横向溢出',
  );
  await page.screenshot({
    path: 'test-results/practice-mobile.png',
    fullPage: true,
    animations: 'disabled',
  });
  // Configuration persists across reload; score customization is absent.
  await page.goto(bankUrl);
  await page.getByRole('button', { name: '开始练习', exact: true }).click();
  await page.locator('input[name="count"]').waitFor();
  assert.equal(await page.locator('input[name="count"]').inputValue(), '3');
  assert.equal(await page.locator('input[name="points"]').count(), 0);
  await page.locator('input[name="count"]').fill('17');
  await page.locator('select[name="order"]').selectOption('grouped');
  await page.locator('dialog').getByRole('button', { name: '关闭', exact: true }).click();
  await page.reload();
  await page.getByRole('button', { name: '开始练习', exact: true }).click();
  await page.locator('input[name="count"]').waitFor();
  assert.equal(await page.locator('input[name="count"]').inputValue(), '17');
  assert.equal(await page.locator('select[name="order"]').inputValue(), 'grouped');
  await page.screenshot({ path: 'test-results/settings-mobile.png', fullPage: true });
  await page.locator('dialog').getByRole('button', { name: '关闭', exact: true }).click();
  await page.getByLabel('整卷题目顺序').selectOption('grouped');
  await page.getByRole('button', { name: '开始整卷刷题', exact: true }).click();
  await page.locator('.answer-options').waitFor();
  const groupedId = page.url().split('/').pop();
  const snapshot = JSON.parse(
    ctx.db.prepare('SELECT snapshot FROM attempts WHERE id=?').get(groupedId).snapshot,
  );
  assert.ok(snapshot.slice(0, 160).every((q) => q.type === 'single_choice'));
  assert.ok(snapshot.slice(160).every((q) => q.type === 'true_false'));
  // Personal and admin history are visible, including read-only answer detail.
  await page.goto(base + '/#/history');
  await page.getByRole('heading', { name: /累计使用时长/ }).waitFor();
  await page.getByRole('columnheader', { name: '有效刷题时长' }).waitFor();
  await page.screenshot({ path: 'test-results/history-mobile.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1040 });
  await page.goto(base + '/#/admin');
  await page.getByRole('button', { name: '用户列表', exact: true }).click();
  await page.getByRole('button', { name: '刷题记录', exact: true }).click();
  await page.getByRole('button', { name: '查看作答', exact: true }).first().click();
  await page.getByRole('heading', { name: '作答详情', exact: true }).waitFor();
  await page.screenshot({ path: 'test-results/admin-records-desktop.png', fullPage: true });
  await page.locator('dialog').getByRole('button', { name: '关闭', exact: true }).click();
  await page.getByRole('button', { name: '题库管理', exact: true }).click();
  await page.getByRole('button', { name: '删除题库', exact: true }).click();
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await page.getByRole('button', { name: '删除题库', exact: true }).click();
  await page.getByRole('button', { name: '确认删除', exact: true }).click();
  await page.getByText('暂无记录', { exact: true }).waitFor();
  await page.goto(base + '/#/attempt/' + groupedId);
  await page.locator('.answer-options').waitFor();
  assert.deepEqual(errors, [], '浏览器不应有运行时或控制台错误');
  console.log(
    '浏览器验收通过：注册登录、真实Word上传、三处校对、私有入库、申请公开、管理员审核、考试保存恢复、收藏、交卷、错题掌握、单题练习、组合配置；桌面1440px与手机390px无横向溢出。',
  );
  console.log('截图目录：test-results/');
} finally {
  await browser?.close();
  await new Promise((r) => server.close(r));
  await ctx.close();
  const resolved = path.resolve(root);
  if (
    !resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) ||
    !path.basename(resolved).startsWith('zhiti-browser-')
  )
    throw new Error('拒绝清理非测试目录');
  await fs.rm(resolved, { recursive: true, force: true });
}
