import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { extractWord, parsePaper, validateQuestions } from '../server/parser.js';

test('两份真实旧版 doc：200题、160单选、40判断、全部答案和原文逐题匹配', async () => {
  const p = await extractWord('题库样例/中式面点师高级理论试卷正文1.doc', 'paper.doc');
  const a = await extractWord('题库样例/中式面点师高级理论答案1.doc', 'answers.doc');
  const r = parsePaper(p, a);
  const expected = JSON.parse(await fs.readFile('research/sample-bank.json', 'utf8'));
  assert.equal(r.questions.length, 200);
  assert.equal(r.questions.filter((q) => q.type === 'single_choice').length, 160);
  assert.equal(r.questions.filter((q) => q.type === 'true_false').length, 40);
  assert.equal(r.answerCount, 200);
  assert.equal(r.totalPoints, 100);
  assert.equal(r.duration, 120);
  assert.equal(r.standard, '2001');
  for (let i = 0; i < 200; i++) {
    const actual = r.questions[i],
      wanted = expected.questions[i];
    assert.equal(actual.number, wanted.number);
    assert.equal(actual.answer, wanted.answer);
    assert.equal(
      actual.stem.replace(/\s/g, ''),
      wanted.stem.replace(/\s/g, ''),
      `第${i + 1}题题干`,
    );
    for (const key of Object.keys(wanted.options))
      assert.equal(
        actual.options[key].replace(/\s/g, ''),
        wanted.options[key].replace(/\s/g, ''),
        `第${i + 1}题${key}选项`,
      );
    assert.equal(actual.explanation, null);
  }
  assert.deepEqual(
    r.issues.map((i) => [i.number, i.code]),
    [
      [59, 'duplicate_option'],
      [184, 'symbol'],
      [187, 'symbol'],
    ],
  );
});
test('支持全角题号、同行与多行选项、按题型独立从1编号匹配', () => {
  const r = parsePaper(
    '一、单选题（每题2分）\n１．题干\nA、苹果\n红色\nB、梨 C、香蕉 D、橙子\n二、判断题（每题1分）\n１．（）判断内容',
    '一、单选题\n１．B\n二、判断题\n１．√',
  );
  assert.equal(r.questions.length, 2);
  assert.equal(r.questions[0].options.A, '苹果 红色');
  assert.equal(r.questions[0].answer, 'B');
  assert.equal(r.questions[1].answer, '√');
  assert.equal(r.totalPoints, 3);
  assert.equal(r.issues.length, 0);
});
test('同文件答案解析、缺答案、重复答案和不支持题型不静默通过', () => {
  const r = parsePaper(
    '一、单选题\n1. 哪个？\nA、甲 B、乙 C、丙 D、丁\n答案：A\n解析：来自原文\n二、判断题\n1. 内容\n答案：错误',
  );
  assert.equal(r.questions[0].answer, 'A');
  assert.equal(r.questions[0].explanation, '来自原文');
  assert.equal(r.questions[1].answer, '×');
  assert.equal(r.issues.length, 0);
  const duplicate = parsePaper(
    '一、单选题\n1. 内容\nA、甲 B、乙 C、丙 D、丁',
    '一、单选题\n1. A 1. B',
  );
  assert.ok(duplicate.issues.some((i) => i.code === 'answer_duplicate'));
  const missing = parsePaper('一、判断题\n1. 内容');
  assert.ok(missing.issues.some((i) => i.code === 'answer'));
  const unsupported = parsePaper('一、多选题\n1. 多选？\nA、甲 B、乙 C、丙 D、丁');
  assert.ok(unsupported.issues.some((i) => i.code === 'unsupported'));
});
test('同题干不同答案进入冲突校验', () => {
  const q = {
    id: 'a',
    number: 1,
    type: 'true_false',
    stem: '内容',
    options: {},
    answer: '√',
    points: 1,
  };
  assert.ok(
    validateQuestions([q, { ...q, id: 'b', number: 2, answer: '×' }]).some(
      (i) => i.code === 'conflict',
    ),
  );
});
