"""Validate the supplied paired Word sample after read-only text extraction."""
import json
import re
from collections import Counter
from pathlib import Path

root = Path(__file__).parent
paper = (root / '中式面点师高级理论试卷正文1.txt').read_text(encoding='utf-8-sig')
key = (root / '中式面点师高级理论答案1.txt').read_text(encoding='utf-8-sig')
answer_pairs = re.findall(r'(?<!\d)(\d{1,3})\.\s*([A-D√×])', key)
answers = {int(n): a for n, a in answer_pairs}
starts = list(re.finditer(r'(?m)^\s*(\d{1,3})．', paper))
questions = []
issues = []
for index, match in enumerate(starts):
    number = int(match.group(1))
    end = starts[index + 1].start() if index + 1 < len(starts) else len(paper)
    block = paper[match.end():end].strip()
    if number == 160:
        block = re.split(r'\n\s*得\s*分', block)[0].strip()
    choice_matches = list(re.finditer(r'([A-D])、', block)) if number <= 160 else []
    options = {}
    for i, choice in enumerate(choice_matches):
        stop = choice_matches[i + 1].start() if i + 1 < len(choice_matches) else len(block)
        options[choice.group(1)] = block[choice.end():stop].strip()
    stem = block[:choice_matches[0].start()].strip() if choice_matches else block
    if number > 160:
        stem = re.sub(r'^\(\s*\)\s*', '', stem)
    if number <= 160 and list(options) != list('ABCD'):
        issues.append({'number': number, 'issue': '选项不完整或顺序异常'})
    if options and len(set(options.values())) != len(options):
        issues.append({'number': number, 'issue': '选项内容重复', 'options': options})
    if '}' in stem:
        issues.append({'number': number, 'issue': '题干含疑似多余符号 }，保留原文待校对'})
    questions.append({'number': number, 'type': 'single_choice' if number <= 160 else 'true_false', 'stem': stem, 'options': options, 'answer': answers.get(number), 'points': 0.5, 'explanation': None})

numbers = [q['number'] for q in questions]
assert numbers == list(range(1, 201)), '试卷题号缺失、重复或乱序'
assert len(answer_pairs) == len(answers) == 200, '答案缺失或重复'
assert set(answers) == set(numbers), '答案与题目不匹配'
assert all(q['answer'] in (q['options'] if q['type'] == 'single_choice' else ['√', '×']) for q in questions)
assert sum(q['points'] for q in questions) == 100
report = {'title': '中式面点师高级理论知识试卷1', 'occupation': '中式面点师', 'level': '高级', 'subject': '理论知识', 'standard_year_from_document': 2001, 'exam_year': None, 'duration_minutes': 120, 'total_points': 100, 'question_count': len(questions), 'answer_count': len(answers), 'counts_by_type': dict(Counter(q['type'] for q in questions)), 'validation_scope': '仅验证抽取结构及题号匹配，未核验原答案的知识正确性，未修改原文', 'issues': issues, 'questions': questions}
(root / 'sample-bank.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps({k: v for k, v in report.items() if k != 'questions'}, ensure_ascii=False, indent=2))
