import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import JSZip from 'jszip';
import { extractWord, parsePaper } from '../server/parser.js';
import { inspectDocxZip } from '../server/zip-limits.js';

test('真实DOCX容器可以提取并解析同文件答案，保留中文和全角引号', async () => {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    '_rels/.rels',
    '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  const lines = [
    '一、单选题（每题2分）',
    '１．“职业道德”内容？',
    'A、甲 B、乙 C、丙 D、丁',
    '答案：C',
    '解析：原文解析。',
    '二、判断题（每题1分）',
    '１．（）判断内容',
    '答案：×',
  ];
  zip.file(
    'word/document.xml',
    '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      lines.map((t) => '<w:p><w:r><w:t>' + t + '</w:t></w:r></w:p>').join('') +
      '</w:body></w:document>',
  );
  const buffer = await zip.generateAsync({ type: 'nodebuffer' });
  inspectDocxZip(buffer);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'zhiti-docx-'));
  try {
    const filename = path.join(dir, 'sample.docx');
    await fs.writeFile(filename, buffer);
    const text = await extractWord(filename, 'sample.docx');
    const result = parsePaper(text);
    assert.equal(result.questions.length, 2);
    assert.equal(result.issues.length, 0);
    assert.equal(result.totalPoints, 3);
    assert.equal(result.questions[0].answer, 'C');
    assert.equal(result.questions[0].stem, '“职业道德”内容？');
    assert.equal(result.questions[0].explanation, '原文解析。');
    assert.equal(result.questions[1].answer, '×');
  } finally {
    assert.equal(path.dirname(path.resolve(dir)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(dir).startsWith('zhiti-docx-'));
    await fs.rm(dir, { recursive: true, force: true });
  }
  const invalid = Buffer.from(buffer);
  for (let i = 0; i + 46 < invalid.length; i++)
    if (invalid.readUInt32LE(i) === 0x02014b50) {
      invalid.writeUInt32LE(100 * 1024 * 1024, i + 24);
      break;
    }
  assert.throws(() => inspectDocxZip(invalid), /超过限制/);
});
