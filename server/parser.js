import WordExtractor from 'word-extractor';
import mammoth from 'mammoth';
import fs from 'node:fs/promises';
import { inspectDocxZip } from './zip-limits.js';

const normalize = (s) =>
  s
    .replace(/[０-９Ａ-Ｄ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/\r/g, '\n')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '\n');
const sectionRe =
  /^[ \t]*[一二三四五六七八九十\d]+[、.．]\s*(单项选择题|单选题|判断题|多项选择题|多选题|填空题|简答题|论述题)[^\n]*/gm;
const typeFor = (s) =>
  /单项|单选/.test(s) ? 'single_choice' : /判断/.test(s) ? 'true_false' : 'unsupported';
const normalizeAnswer = (a) =>
  ({
    正确: '√',
    对: '√',
    错误: '×',
    错: '×',
    '✓': '√',
    '✔': '√',
    '✕': '×',
    '✗': '×',
    X: '×',
    x: '×',
  })[a] || a.toUpperCase();

function sections(text) {
  const headings = [...text.matchAll(sectionRe)];
  if (!headings.length) return [{ type: null, text, points: 1 }];
  return headings.map((h, i) => ({
    type: typeFor(h[1]),
    text: text.slice(h.index + h[0].length, headings[i + 1]?.index ?? text.length),
    points: Number(h[0].match(/每题\s*([\d.]+)\s*分/)?.[1] || 1),
  }));
}

export async function extractWord(path, name) {
  const buffer = await fs.readFile(path);
  if (/\.doc$/i.test(name)) {
    if (buffer.subarray(0, 8).toString('hex') !== 'd0cf11e0a1b11ae1')
      throw new Error('文件内容与 .doc 格式不符，请上传真正的 Word 文档');
    return (await new WordExtractor().extract(buffer)).getBody({ filterUnicode: false });
  }
  if (/\.docx$/i.test(name)) {
    if (buffer.subarray(0, 4).toString('hex') !== '504b0304')
      throw new Error('文件内容与 .docx 格式不符');
    inspectDocxZip(buffer);
    const result = await mammoth.extractRawText({ buffer });
    return result.value;
  }
  throw new Error('仅支持 .doc 和 .docx 文件');
}

export function validateQuestions(questions) {
  const issues = [];
  const numbers = new Set();
  const fingerprints = new Map();
  for (const q of questions) {
    const issue = (code, message, severity = 'error') =>
      issues.push({
        id: `${q.id}:${code}`,
        questionId: q.id,
        number: q.number,
        type: q.type,
        code,
        message,
        severity,
      });
    const key = `${q.type}:${q.number}`;
    if (numbers.has(key)) issue('duplicate_number', '同题型题号重复');
    numbers.add(key);
    if (!Number.isInteger(q.number) || q.number < 1) issue('number', '题号必须是正整数');
    if (!['single_choice', 'true_false'].includes(q.type))
      issue('unsupported', '第一版仅支持单选题和判断题');
    if (!q.stem?.trim()) issue('stem', '缺少题干');
    if (
      !Number.isFinite(q.points) ||
      q.points <= 0 ||
      q.points > 100 ||
      Math.abs(q.points * 100 - Math.round(q.points * 100)) > 1e-7
    )
      issue('points', '分值须为大于0、不超过100且至多两位小数的数值');
    const options = q.type === 'single_choice' ? Object.keys(q.options || {}) : ['√', '×'];
    if (
      q.type === 'single_choice' &&
      (options.join('') !== 'ABCD' || Object.values(q.options).some((v) => !v.trim()))
    )
      issue('options', '单选题需要完整的 A、B、C、D 选项');
    if (!q.answer || !options.includes(q.answer)) issue('answer', '缺少答案或答案不在选项中');
    const values = Object.values(q.options || {}).map((v) => v.replace(/\s/g, ''));
    if (values.length && new Set(values).size < values.length)
      issue('duplicate_option', '选项内容重复，请修改或确认保留原文', 'warning');
    if (/[{}�]/.test(q.stem)) issue('symbol', '题干含疑似异常符号，请复核原文', 'warning');
    const fingerprint = `${q.type}:${q.stem.replace(/\s/g, '')}`;
    if (fingerprints.has(fingerprint)) {
      const previous = fingerprints.get(fingerprint);
      if (
        previous.answer !== q.answer ||
        JSON.stringify(previous.options) !== JSON.stringify(q.options)
      )
        issue('conflict', '相同题干的答案或选项冲突，请校对，不能直接合并');
      else issue('duplicate_question', '发现重复题目，组合练习可去重', 'warning');
    }
    fingerprints.set(fingerprint, q);
  }
  if (!questions.length)
    issues.push({
      id: 'empty',
      code: 'empty',
      message: '未识别到题目，请检查文档排版',
      severity: 'error',
    });
  return issues;
}

export function parsePaper(paperRaw, answersRaw = '') {
  const paper = normalize(paperRaw);
  const answersText = normalize(answersRaw);
  const issues = [];
  const answers = new Map();
  let answerCount = 0;
  if (answersText)
    for (const section of sections(answersText)) {
      for (const match of section.text.matchAll(
        /(?<!\d)(\d{1,4})\s*[.．、]\s*([A-D√×✓✔✕✗Xx]|正确|错误|对|错)(?=\s|$|\d)/g,
      )) {
        const answer = normalizeAnswer(match[2]);
        const type = section.type || (/[A-D]/.test(answer) ? 'single_choice' : 'true_false');
        const key = `${type}:${Number(match[1])}`;
        answerCount++;
        if (answers.has(key))
          issues.push({
            id: `answer-duplicate-${key}`,
            code: 'answer_duplicate',
            number: Number(match[1]),
            message: '答案文档同题型题号重复，匹配不可靠；请修正源文件并重新导入',
            severity: 'error',
          });
        answers.set(key, answer);
      }
    }
  const questions = [];
  for (const section of sections(paper)) {
    const starts = [...section.text.matchAll(/^[ \t]*(\d{1,4})\s*[．.、]/gm)];
    for (let i = 0; i < starts.length; i++) {
      const number = Number(starts[i][1]);
      let block = section.text
        .slice(starts[i].index + starts[i][0].length, starts[i + 1]?.index ?? section.text.length)
        .trim();
      block = block.split(/\n\s*(?:得\s*分|评分人|第\s*\d+\s*页|试卷编号)/)[0].trim();
      const inline = block.match(
        /(?:参考答案|正确答案|答案)\s*[:：]\s*([A-D√×✓✔✕✗Xx]|正确|错误|对|错)/,
      );
      const explanation = block.match(/解析\s*[:：]([\s\S]*)/)?.[1]?.trim() || null;
      if (inline) block = block.slice(0, inline.index).trim();
      const choices = [...block.matchAll(/(?:^|\s)([A-D])[、.．:：)）]\s*/g)];
      const type = section.type || (choices.length ? 'single_choice' : 'true_false');
      const options = {};
      if (type === 'single_choice')
        choices.forEach((c, n) => {
          options[c[1]] = block
            .slice(c.index + c[0].length, choices[n + 1]?.index ?? block.length)
            .trim()
            .replace(/\s+/g, ' ');
        });
      let stem = (choices.length ? block.slice(0, choices[0].index) : block).trim();
      if (type === 'true_false') stem = stem.replace(/^[(（]\s*[)）]\s*/, '');
      stem = stem.replace(/\s+/g, ' ');
      const key = `${type}:${number}`;
      const pairedAnswer = answers.get(key);
      const inlineAnswer = inline ? normalizeAnswer(inline[1]) : null;
      if (pairedAnswer && inlineAnswer && pairedAnswer !== inlineAnswer)
        issues.push({
          id: `answer-conflict-${key}`,
          code: 'source_conflict',
          number,
          message: '正文答案与独立答案冲突，请修正源文件后重新导入',
          severity: 'error',
        });
      questions.push({
        id: `q${questions.length + 1}`,
        number,
        type,
        stem,
        options,
        answer: pairedAnswer || inlineAnswer,
        points: section.points,
        explanation,
      });
      if (!answersText && inline) answerCount++;
    }
  }
  const used = new Set(questions.map((q) => `${q.type}:${q.number}`));
  for (const key of answers.keys())
    if (!used.has(key))
      issues.push({
        id: `orphan-${key}`,
        code: 'orphan_answer',
        message: `答案 ${key} 未找到对应题目，请复核源文件`,
        severity: 'error',
      });
  const duration = Number(paper.match(/考试时间\s*[:：]\s*(\d+)\s*分钟/)?.[1] || 120);
  const standard = paper.match(/依据\s*(\d{4})\s*年/)?.[1] || null;
  return {
    questions,
    sourceIssues: issues,
    issues: [...issues, ...validateQuestions(questions)],
    answerCount,
    duration,
    standard,
    totalPoints: questions.reduce((s, q) => s + q.points, 0),
  };
}
