import { parentPort, workerData } from 'node:worker_threads';
import { extractWord, parsePaper } from './parser.js';
try {
  const paper = await extractWord(workerData.paper.path, workerData.paper.name);
  const answers = workerData.answers
    ? await extractWord(workerData.answers.path, workerData.answers.name)
    : '';
  if (paper.length + answers.length > 2_000_000) throw new Error('文档内容过大，请拆分为较小题库');
  parentPort.postMessage({ result: parsePaper(paper, answers) });
} catch (error) {
  parentPort.postMessage({ error: error.message || 'Word 解析失败' });
}
