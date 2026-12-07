import { requireAt, textOf } from './markdown.mjs';

const domains = {
  前置基础: 'PRE', 数据结构: 'DS', 计算机组成原理: 'CO', 操作系统: 'OS', 计算机网络: 'CN',
};
const practiceTopics = Object.keys(domains);
const choiceCounts = {
  'cs.l0': 15, 'cs.l1': 20, 'cs.l2': 20, 'cs.l3': 15, 'cs.l4': 15,
  'cs.diag': 20, 'cs.mock.1': 40, 'cs.mock.2': 40,
};

export function csQuestionMetadata(collection, source, prompt, hasOptions) {
  const opening = new RegExp('^第' + prompt.number + '题\\s+');
  const descriptor = prompt.title.replace(opening, '');
  const marks = descriptor.match(/^(.*?)（([^，]+)，(\d+)分）$/u);
  const practice = collection.code === undefined;
  const choice = prompt.number <= choiceCounts[collection.id];
  requireAt(opening.test(prompt.title) && choice === hasOptions, source, prompt.start, '408 题名或单选题分界不符');
  const knowledge = practice ? practiceTopics[Number(collection.id.at(-1))] : marks?.[2];
  requireAt(Object.hasOwn(domains, knowledge), source, prompt.start, '408 题目缺分科标签');
  const max2 = practice ? (choice ? null : collection.id === 'cs.l0' ? 10 : 20) : Number(marks[3]) * 2;
  if (!practice) {
    const expected = collection.code === 'cs-diag' ? 10 : choice ? 4 : max2;
    requireAt(max2 > 0 && max2 === expected, source, prompt.start, '408 题型或分值不符');
  }
  return { label: '第 ' + prompt.number + ' 题 · ' + (practice ? descriptor : marks[1]), knowledge, domain: domains[knowledge], max2 };
}

export function csRemediation(source, topic, end) {
  const lessons = new Set();
  let hasTopicLink = false;
  function visit(node) {
    const start = node.position?.start.offset;
    if (node.position?.end.offset <= topic.start || start >= end) return;
    if (node.type === 'link' && start >= topic.start) {
      const target = source.localLink(node.url, start)?.lesson;
      requireAt(!node.url.includes('07-408-') || target, source, start, '408 回查链接缺少具体课节');
      if (target) {
        requireAt(target.code === textOf(node), source, start, '408 回查链接文字与目标课节不符');
        lessons.add(target.id);
        hasTopicLink ||= start < topic.end;
      }
    }
    node.children?.forEach(visit);
  }
  visit(source.root);
  requireAt(hasTopicLink, source, topic.start, '408 考点缺少回查链接');
  return [...lessons];
}

function repeatedPoints(source, offset, phrase) {
  const quantity = phrase.match(/([两二三四五六七八九])(?:个|项|步|值|操作数)/u);
  const count = quantity ? '一两三四五六七八九'.indexOf(quantity[1].replace('二', '两')) + 1
    : phrase.split(/[、与及和]/u).length;
  requireAt(count >= 2, source, offset, '无法确定“各”包含几个评分项');
  return count;
}

// Practice uses phrases such as "中间两值各 1 分"; exams use parenthesized points.
export function csRubricParts(source, field, max2, practice) {
  const raw = source.raw.slice(field.start, field.end);
  const pattern = practice ? /([1-9]\d*)\s*分/gu : /（([1-9]\d*)分）/gu;
  const parts = [];
  let previous = 0;
  for (const point of raw.matchAll(pattern)) {
    const end = point.index + point[0].length;
    const between = raw.slice(previous, point.index);
    const prefix = between.match(/^[\s，；。、]*(?:-\s+)?/u)[0];
    const text = between.slice(prefix.length).trim();
    const start = field.start + previous + prefix.length;
    const points = Number(point[1]) * 2;
    previous = end;
    requireAt(Boolean(text), source, start, '408 采分项缺少正文');
    if (practice && /^(?:本题自评|共)$/u.test(text)) {
      requireAt(points === max2, source, start, '408 采分表的总分提示不符');
      continue;
    }
    const count = practice && text.endsWith('各') ? repeatedPoints(source, start, text) : 1;
    parts.push({
      start, end: field.start + end, text: count === 1 ? text : raw.slice(start - field.start, end),
      max2: points * count,
      allowed2: count === 1 ? null : Array.from({ length: count + 1 }, (_, i) => points * i),
    });
  }
  requireAt(parts.length > 0, source, field.start, '408 综合题缺少逐项采分点');
  return parts;
}

export function validateCsPaper(collection, questions, source, reviewDoc) {
  const diagnostic = collection.code === 'cs-diag';
  const expected = diagnostic ? { PRE: 80, DS: 40, CO: 30, OS: 30, CN: 20 }
    : { DS: 90, CO: 90, OS: 70, CN: 50 };
  const totals = new Map();
  for (const { domain, max2 } of questions) totals.set(domain, (totals.get(domain) ?? 0) + max2);
  requireAt(totals.size === Object.keys(expected).length && Object.entries(expected).every(([domain, max2]) => totals.get(domain) === max2),
    source, 0, '408 试卷分科分值不符');
  const prelude = source.raw.slice(0, questions[0].prompt.start);
  requireAt(new RegExp(collection.minutes + '\\s*分钟').test(prelude)
    && new RegExp(collection.max2 / 2 + '\\s*分').test(prelude), source, 0, '408 卷首时间或满分与清单不符');
  if (diagnostic) return;
  const header = reviewDoc.headings.find(heading => heading.depth === 2 && heading.title === '快速对答案');
  const table = header && reviewDoc.root.children.find(node => node.type === 'table'
    && node.position.start.offset > header.end && node.position.end.offset < reviewDoc.headings[2].start);
  requireAt(table?.children.length === 11, reviewDoc, 0, '408 模拟卷缺少 40 题速查表');
  const rows = table.children.slice(1).map(row => row.children.map(textOf));
  requireAt(rows.every(row => row.length === 8), reviewDoc, header.start, '每行应有四组题号和答案');
  const cells = rows.flat();
  requireAt(questions.slice(0, 40).every(({ number, grade }, index) => (
    cells[index * 2] === String(number) && cells[index * 2 + 1] === grade.key
  )), reviewDoc, header.start, '408 答案速查表与逐题答案不一致');
}

export function assertCsExamPrompt(source, start, end) {
  const raw = source.raw.slice(start, end);
  requireAt(!/^\s*(?:#{1,6}\s.*(?:解析|答案|速查|采分点|提示卡)|(?:\*\*)?(?:【(?:考点与难度|人话翻译题目|思路触发器|一步不跳的完整演算|傻瓜避坑提醒|采分点|答案|提示卡)】|(?:参考答案|参考代码|参考实现|答案|解析|采分点)[：:])|\|\s*(?:题号|答案)\s*\|\s*(?:答案|题号)\s*\|)/mu.test(raw),
    source, start, '408 考场题面包含答案、解析、提示、采分点或参考代码');
  const code = source.root.children.filter(node => node.type === 'code'
    && node.position.start.offset >= start && node.position.start.offset < end);
  // The second mock supplies a type definition for Q41 as part of the question.
  const typeDeclaration = 'typedef struct Node { int value; struct Node *left, *right; } Node;';
  requireAt(!code.length || (source.id === 'cs.mock.2' && raw.startsWith('### 第41题 ') && code.length === 1
    && code[0].lang === 'c' && code[0].value === typeDeclaration), source, start, '408 考场题面包含未经确认的代码块');
}
