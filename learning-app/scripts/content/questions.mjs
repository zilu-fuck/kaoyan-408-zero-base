import { escape, headingSections, lineMatches, requireAt, sourceRange, textOf } from './markdown.mjs';
import { labelFields } from './lectures.mjs';
import { assertCsExamPrompt, csQuestionMetadata, csRemediation, csRubricParts, validateCsPaper } from './cs-questions.mjs';

const mathOption = /^([A-D])\.[\t ]+(\S.*)$/;
const englishOption = /^- ([A-G])\.[\t ]+(\S.*)$/;
const mathLabels = ['考点与难度', '人话翻译题目', '思路触发器', '一步不跳的完整演算', '傻瓜避坑提醒', '采分点', '答案'];
const englishLabels = ['答案', '题意', '定位', '理由', '避坑与迁移', '生词小词典', '切豆腐成分拆解', '切豆腐',
  '直译', '顺译', '避坑与采分点', '采分点', '病句初稿', '红笔批改', '逐句解剖'];
const fillSpecs = {
  '301': [
    ['scalar', '2ln(2)-1'], ['interval', '(-5,1]'], ['scalar', '3'], ['scalar', '-e'], ['scalar', '5'], ['scalar', '25'],
  ],
  '302': [
    ['line', 'y=2x+5'], ['scalar', 'pi/2-1'], ['scalar', '4/e^2'], ['scalar', '2e'], ['scalar', '14/3'], ['pair', '(3/5,-1/5)'],
  ],
};

function numericQuestionHeadings(source, english, isReview, separated) {
  const headers = headingSections(source, heading => heading.depth === (english ? 4 : 3));
  const split = english ? source.headings.find(heading => heading.depth === 2 && heading.title === '解析')?.start : undefined;
  const pattern = english ? /^Q(\d+)$/ : /^第\s*(\d+)\s*题(解析)?(.*)$/;
  const questions = [];
  for (const heading of headers) {
    const match = heading.title.match(pattern);
    if (!match && !(english && heading.title === '迷你写作')) continue;
    if (!separated) {
      if (english) {
        requireAt(split !== undefined, source, 0, '没有独立题面和解析区');
        if ((heading.start >= split) !== isReview) continue;
      } else if (Boolean(match[2]) !== isReview) continue;
    }
    const number = match ? +match[1] : 26;
    questions.push({ ...heading, number, miniWriting: !match });
  }
  return questions;
}

function sourceLink(source, line) {
  return { doc: source.id, line };
}

function optionsIn(source, start, end, pattern, model, phase) {
  return lineMatches(source, pattern, start, end).map(line => {
    const [, key, value] = line.match;
    const beginning = line.start + line.text.indexOf(value);
    return {
      key, value: value.trim(), html: source.renderRange(beginning, line.end), line: line.number,
      ref: model.fragment(source, beginning, line.end, 'inline', phase),
    };
  });
}

function checkOrderedOptions(options, letters, source, offset) {
  requireAt(options.map(option => option.key).join('') === letters, source, offset, '选项必须完整按顺序提供 ' + letters);
  requireAt(new Set(options.map(option => canonical(option.value).toLowerCase())).size === options.length,
    source, offset, '选项重复');
}

const canonical = text => text.normalize('NFKC').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();

function paragraphsIn(source, start, end, side, model, phase) {
  const marker = side ? ' ' + side : '';
  return lineMatches(source, new RegExp('^\\*\\*P(\\d+)' + marker + '\\*\\*[\\t 　]+(.+)$'), start, end)
    .map((line, index) => {
      const num = +line.match[1];
      requireAt(num === index + 1, source, line.start, '段号不连续');
      const raw = line.match[2].trim();
      const at = line.start + line.text.indexOf(line.match[2]);
      const html = source.renderRange(at, line.end);
      return { num, raw, html, offset: at, ref: model.fragment(source, at, line.end, 'paragraph', phase) };
    });
}

const pairedPassages = {
  'en.diag': ['R1'],
  'en.l2': ['R1', 'R2', 'R3', 'R4'],
  'en.l3': ['CLOZE', 'NEW1', 'NEW2'],
  'en.mock.201': ['CLOZE', 'R1', 'R2', 'R3', 'R4', 'NEW', 'TRANS'],
  'en.mock.204': ['CLOZE', 'R1', 'R2', 'R3', 'R4', 'NEW', 'TRANS'],
};

function passageMarkers(html, owned, source, offset) {
  function button(number, contents, role) {
    const question = owned.find(item => item.number === Number(number));
    requireAt(Boolean(question), source, offset, '阅读材料标记的题号没有对应题目 Q' + number);
    return '<button type="button" class="passage-marker ' + role + '" data-question="' + question.id + '">' + contents + '</button>';
  }
  return html.replace(/\((\d+)\)\s*(_{2,}|<u>.*?<\/u>)/g, (whole, number, content) =>
    button(number, whole, content.startsWith('<u>') ? 'translation-marker' : 'cloze-marker'));
}

function precedingInstructions(source, heading, pairs) {
  const previous = source.headings.findLast(candidate => candidate.depth <= 3 && candidate.start < heading.start);
  if (!previous || previous.depth === 1 || /^Passage /.test(previous.title)
    || pairs.some(pair => pair.prompt.start > previous.start && pair.prompt.start < heading.start)) return '';
  return source.renderRange(previous.end, heading.start);
}

function passagesFor(collection, source, solution, pairs, model) {
  const passage = heading => heading.depth === 3 && /^Passage [A-Z0-9]+ \| /.test(heading.title);
  const front = headingSections(source, passage).filter(heading => pairs.some(({ prompt }) => prompt.start >= heading.end && prompt.start < heading.until));
  const after = headingSections(solution, passage).filter(heading => pairs.some(({ solution }) => solution.start >= heading.end && solution.start < heading.until));
  const expected = pairedPassages[collection.id] ?? [];
  const codeOf = heading => heading.title.split(' ')[1];
  requireAt(front.map(codeOf).join(',') === expected.join(','), source, 0, '阅读题面段落组或数量不符');
  requireAt(after.map(codeOf).join(',') === expected.join(','), solution, 0, '精翻段落组或数量不符');

  return front.map((heading, index) => {
    const reviewHeading = after[index];
    const code = codeOf(heading);
    const title = heading.title.split(' | ')[1];
    const id = collection.id + '.passage.' + code.toLowerCase();
    requireAt(heading.title === reviewHeading.title, source, heading.start, '阅读原文与解析异文或配对错误');
    const owned = pairs.filter(pair => pair.prompt.start >= heading.end && pair.prompt.start < heading.until);
    for (const pair of owned) pair.passage = id;
    const end = owned[0].prompt.start;
    const reviewEnd = owned[0].solution.start;
    const original = paragraphsIn(source, heading.end, end, '', model, 'prompt');
    const english = paragraphsIn(solution, reviewHeading.end, reviewEnd, '英', model, 'review');
    const chinese = paragraphsIn(solution, reviewHeading.end, reviewEnd, '中', model, 'review');
    requireAt(original.length && original.length === english.length && original.length === chinese.length,
      source, heading.start, '阅读原文与英中精翻段数不符');
    const paragraphs = original.map((item, i) => {
      const paragraphId = id + '.p' + item.num;
      model.record(paragraphId, 'paragraph', source.scope, {
        original: [item.ref], en: [english[i].ref], zh: [chinese[i].ref],
      }, { owner: [id] });
      return { id: paragraphId, label: 'P' + item.num, html: passageMarkers(item.html, owned, source, item.offset),
        original: item.raw, en: english[i].html, restored: english[i].raw, zh: chinese[i].html };
    });
    let options = [];
    if (code.startsWith('NEW')) {
      options = optionsIn(source, heading.end, end, englishOption, model, 'prompt');
      checkOrderedOptions(options, 'ABCDEFG', source, heading.start);
      model.record(id + '.bank', 'bank', source.scope,
        Object.fromEntries(options.map(item => ['opt' + item.key, [item.ref]])),
        { owner: [id] });
    }
    const firstParagraph = original[0].offset;
    const labelStart = source.lines[source.lineAt(firstParagraph) - 1].start;
    const subtitles = precedingInstructions(source, heading, pairs) + source.renderRange(heading.end, labelStart);
    model.record(id, 'passage', source.scope,
      { title: [model.fragment(source, heading.start, heading.end, 'inline', 'prompt')] },
      { owner: [collection.id], paragraphs: paragraphs.map(paragraph => paragraph.id),
        ...(options.length && { bank: [id + '.bank'] }) });
    return { id, code, title, html: subtitles, heading, reviewHeading, end, reviewEnd, paragraphs, options,
      questionIds: owned.map(pair => pair.id) };
  });
}

function examPoints(collection, source, prompt) {
  if (collection.code === undefined) return null;
  if (source.id.startsWith('math.')) {
    const marks = prompt.title.match(/[（(](\d+)\s*分[，,]\s*(高中|高数|线代|概率)[）)]/);
    requireAt(Boolean(marks), source, prompt.start, '数学试题缺分值与科目');
    return 2 * Number(marks[1]);
  }
  const titleStart = prompt.miniWriting ? '迷你写作' : '';
  const before = source.headings.find(heading => heading.depth === 2)?.start ?? source.raw.length;
  const table = source.root.children.find(node => node.type === 'table' && node.position.start.offset < before);
  requireAt(Boolean(table), source, 0, '英语试卷缺分值表');
  for (const row of table.children.slice(1)) {
    const [name, count, points, total] = row.children.map(textOf);
    if (titleStart && name !== '迷你写作') continue;
    if (!titleStart && !/^\d+(?:[–-]\d+)?$/.test(name)) continue;
    const [start, end = start] = name.split(/[–-]/).map(Number);
    if (!titleStart && !(prompt.number >= start && prompt.number <= end)) continue;
    const max2 = Number(points) * 2;
    requireAt(Number.isInteger(max2) && +count * +points === +total && (titleStart || +count === end - start + 1),
      source, row.position.start.offset, '英语分值表数字或小计不符');
    return max2;
  }
  requireAt(false, source, prompt.start, '英语试题没有分值');
}

function renderSubjective(source, field, max2, id, model, explicit, start, end, subject, practice) {
  const result = [];
  const criteria = [];
  function add(offset, stop, raw, maximum, allowed = null, group, originalLine = false) {
    const criterionId = id + '.criterion-' + (criteria.length + 1);
    const allowed2 = allowed ?? (maximum <= 2 ? [0, maximum] : Array.from({ length: maximum + 1 }, (_, i) => i));
    requireAt(Number.isInteger(maximum) && maximum > 0 && allowed2[0] === 0
      && allowed2.at(-1) === maximum && allowed2.every((value, i) => Number.isInteger(value) && (!i || value > allowed2[i - 1])),
      source, offset, '采分项分值范围无效');
    const sourceHtml = originalLine
      ? source.renderRange(offset, stop)
      : undefined;
    const textRef = model.fragment(source, offset, stop, 'inline', 'review');
    criteria.push({ id: criterionId, textRef, max2: maximum, allowed2 });
    result.push({ id: criterionId, html: source.renderText(raw, offset), max2: maximum, allowed2,
      ...(group && { group }), ...(sourceHtml && { sourceHtml }), line: source.lineAt(offset) });
  }
  if (subject === 'cs') {
    requireAt(Boolean(field), source, start, '408 综合题缺少采分点 ' + id);
    for (const part of csRubricParts(source, field, max2, practice)) {
      add(part.start, part.end, part.text, part.max2, part.allowed2, undefined, true);
    }
  } else if (explicit) {
    for (const item of explicit) {
      const offset = source.offsetAt(item.line);
      requireAt(offset >= start && offset < end, source, offset, '标注的采分项不在对应题解内 ' + id);
      const line = source.lines[item.line - 1];
      add(offset, line.end, item.text, item.max2, item.allowed2, item.group, true);
    }
  } else if (field && subject === 'math') {
    const rowEnd = source.lines[field.line - 1].end;
    const line = source.raw.slice(field.start, rowEnd);
    const score = /(?:^|[，、；。]\s*)((?:\$[^$\r\n]+\$|[^，、；。])*?)[\t ]*(\d+(?:\.5)?)[\t ]*分/g;
    for (const match of line.matchAll(score)) {
      const offset = field.start + match.index;
      const text = match[1].trim();
      add(offset, offset + match[0].length, text, Number(match[2]) * 2);
    }
    requireAt(criteria.length >= 2, source, field.start, '数学采分点缺少逐项分数 ' + id);
  } else if (field) {
    const line = source.raw.slice(field.start, field.end);
    const chunks = [...line.matchAll(/[①②③④⑤⑥⑦⑧⑨⑩]\s*([^①②③④⑤⑥⑦⑧⑨⑩]+)/g)];
    for (const match of chunks) {
      const offset = field.start + match.index;
      add(offset, offset + match[0].length, match[1].trim(), 1);
    }
  }
  if (max2 !== null) {
    requireAt(criteria.reduce((sum, criterion) => sum + criterion.max2, 0) === max2,
      source, field?.start ?? start, '采分明细合计与原题分值不符 ' + id);
  }
  return { result, criteria };
}

function annotatedLocation(solution, field, passage, prompt) {
  if (!field) return undefined;
  const html = solution.renderRange(field.start, field.end);
  if (!passage) return { html };
  const raw = solution.raw.slice(field.start, field.end);
  const paragraphNumber = raw.match(/\bP(\d+)\b/i)?.[1] ?? (passage.paragraphs.length === 1 ? '1' : undefined);
  const paragraph = paragraphNumber ? passage.paragraphs[+paragraphNumber - 1]
    : passage.paragraphs.find(item => item.original.includes('(' + prompt.number + ')'));
  if (!paragraph) return { html };
  const quoted = [...raw.matchAll(/[“"]([^”"]+)[”"]/g)].map(match => match[1])
    .find(value => paragraph.original.includes(value));
  const candidate = raw.replace(/^P\d+[\t 　·:：]+\s*/, '').trim();
  const quote = quoted ?? (paragraph.original.includes(candidate) ? candidate : undefined);
  return { paragraph: paragraph.id, html, ...(quote && { quote }) };
}

function quickAnswers(source, start, end) {
  const key = [];
  for (const table of source.root.children.filter(node => node.type === 'table'
    && node.position.start.offset >= start && node.position.end.offset <= end)) {
    for (const row of table.children.slice(1)) {
      const [label, letters] = row.children.map(textOf);
      if (!/^\d+[–-]\d+$/.test(label) || !/^[A-G](?:\s+[A-G])+$/.test(letters ?? '')) continue;
      const [first, last] = label.split(/[–-]/).map(Number);
      const list = letters.split(/\s+/);
      requireAt(first === key.length + 1 && last === key.length + list.length,
        source, row.position.start.offset, '答案速查表题号不连续');
      key.push(...list);
    }
    if (key.length) return key;
  }
  return key;
}

function assertPassageParity(passages, compiled, source) {
  for (const passage of passages) {
    for (const paragraph of passage.paragraphs) {
      const completed = paragraph.original.replace(/\((\d+)\)\s*_{2,}/g, (_, number) => {
        const question = compiled.find(item => item.number === +number);
        const answer = question?.options.find(option => option.key === question.grade.key);
        requireAt(Boolean(answer), source, passage.heading.start, '完形填空找不到空格对应答案');
        return answer.value;
      }).replace(/\(\d+\)\s*<u>(.*?)<\/u>/gi, '$1');
      requireAt(canonical(completed) === canonical(paragraph.restored), source, passage.heading.start,
        '填回应有答案后与精翻的英文原文不一致 ' + paragraph.label);
    }
  }
}

function scoringSegments(collection, metrics, model, source, reviewDoc, subject) {
  const parts = new Map();
  for (const metric of metrics) {
    if (!parts.has(metric.section)) parts.set(metric.section, []);
    parts.get(metric.section).push(metric);
  }
  const partIds = [];
  for (const questions of parts.values()) {
    const id = collection.id + '.part-' + (partIds.length + 1);
    const title = model.fragment(source, questions[0].prompt.start, questions[0].prompt.end, 'inline', 'prompt');
    model.record(id, 'part', source.scope, { title: [title] }, { owner: [collection.id], questions: questions.map(q => q.id) });
    partIds.push(id);
  }
  if (collection.code !== undefined) {
    requireAt(metrics.reduce((sum, item) => sum + item.max2, 0) === collection.max2, source, 0, '计时卷总分与清单不符');
    if (subject === 'cs') validateCsPaper(collection, metrics, source, reviewDoc);
    else validateMathEnglishPaper(collection, metrics, source);
  }
  const exam = collection.code === undefined ? {} : { exam: {
    code: collection.code, minutes: collection.minutes, max2: collection.max2,
  } };
  const instructionsEnd = subject === 'cs' ? source.headings.find(heading => heading.depth === 2)?.start
    : source.headings[1].start;
  model.record(collection.id, collection.code === undefined ? 'level' : 'paper', source.scope,
    { title: [model.fragment(source, source.headings[0].start, source.headings[0].end, 'heading', 'prompt')],
      ...(collection.code === undefined ? {} : {
        instructions: [model.fragment(source, source.headings[0].end, instructionsEnd, 'source', 'prompt')],
      }) },
    { questions: metrics.map(question => question.id), parts: partIds }, { subject, ...exam });
}

function validateMathEnglishPaper(collection, metrics, source) {
  const subjectTotals = Object.fromEntries([...new Set(metrics.map(item => item.knowledge))]
    .map(knowledge => [knowledge, metrics.filter(item => item.knowledge === knowledge).reduce((sum, item) => sum + item.max2, 0)]));
  const expected = {
    'math-diag': { 高中: 168, 高数: 32 }, '301': { 高数: 172, 线代: 64, 概率: 64 }, '302': { 高数: 236, 线代: 64 },
  }[collection.code];
  if (expected) requireAt(Object.entries(expected).every(([key, value]) => subjectTotals[key] === value),
    source, 0, '数学卷各科分值不符');
  const standard = collection.code === 'math-diag'
    ? (i => i <= 10 ? 12 : 16)
    : ['301', '302'].includes(collection.code) ? (i => i <= 16 ? 10 : i === 17 ? 20 : 24)
      : collection.code === 'en-diag' ? (i => i <= 10 ? 4 : i <= 18 ? 6 : i <= 22 ? 12 : i <= 25 ? 8 : 40)
        : collection.code === '201' ? (i => i <= 20 ? 1 : i <= 50 ? 4 : i === 51 ? 20 : 40)
          : (i => i <= 20 ? 1 : i <= 45 ? 4 : i === 47 ? 20 : 30);
  requireAt(metrics.every(item => item.max2 === standard(item.number)), source, 0, '题号分值与对应题型配比不符');
}

function questionScope(collection, number, sourceScope, body) {
  if (collection.id === 'math.l0' && [25, 26].includes(number)) return '301';
  if (collection.id === 'math.l1' && number >= 24) return '301';
  if (collection.id === 'en.l3') {
    if (number >= 11 && number <= 15) return '201';
    if (number >= 16 && number <= 20 || number === 22) return '204';
  }
  if (sourceScope === 'math' && /^.{0,14}【仅数一】/.test(body)) return '301';
  return sourceScope;
}

function relevantHeading(source, prompt, passage, english) {
  if (passage) return passage.title;
  const hierarchy = source.headings.filter(heading => heading.start < prompt.start && heading.depth <= (english ? 3 : 2));
  return hierarchy.at(-1)?.title ?? source.title;
}

function previewQuestion(pair, source, solutionDoc, collection, passages, model, annotations, subject) {
  const { prompt, solution, number, id } = pair;
  const english = subject === 'english';
  const cs = subject === 'cs';
  const practice = collection.code === undefined;
  if (cs && !practice) assertCsExamPrompt(source, prompt.start, prompt.until);
  const passage = passages.find(item => item.id === pair.passage);
  const sourceOptions = optionsIn(source, prompt.end, prompt.until, english ? englishOption : mathOption, model, 'prompt');
  if (sourceOptions.length) checkOrderedOptions(sourceOptions, 'ABCD', source, prompt.start);
  const options = sourceOptions.length ? sourceOptions : passage?.options ?? [];
  const fields = english
    ? labelFields(solutionDoc, solution.end, solution.until, englishLabels)
    : labelFields(solutionDoc, solution.end, solution.until, mathLabels, 'math');
  if (!english) {
    const required = cs && (!practice || !sourceOptions.length) ? mathLabels : mathLabels.filter(name => name !== '采分点');
    requireAt(required.every(name => fields[name]?.start < fields[name]?.end),
      solutionDoc, solution.start, '逐行解析缺少必要字段 ' + id);
    if (cs) requireAt(Object.keys(fields).join() === required.join(), solutionDoc, solution.start, '408 解析标签次序不符 ' + id);
  }
  const answerSection = fields['答案'] ?? sourceRange(solutionDoc, solution.end, solution.until);
  requireAt(answerSection.end > answerSection.start, solutionDoc, solution.start, '缺少题解或答案 ' + id);
  const resultLine = solutionDoc.lines[solutionDoc.lineAt(answerSection.start) - 1].end;
  const firstAnswer = solutionDoc.raw.slice(answerSection.start, Math.min(answerSection.end, resultLine)).trim();
  const csMetadata = cs ? csQuestionMetadata(collection, source, prompt, Boolean(options.length)) : undefined;
  const max2 = csMetadata ? csMetadata.max2 : examPoints(collection, source, prompt);
  const fill = !english && number >= 11 && number <= 16 ? fillSpecs[collection.code]?.[number - 11] : undefined;
  const input = options.length ? 'letter' : fill ? 'math' : 'text';
  const method = input === 'letter' ? 'letter' : fill ? fill[0] : max2 === null ? 'checklist' : 'rubric';
  const key = input === 'letter' ? firstAnswer : fill?.[1] ?? null;
  if (method === 'letter') {
    requireAt(options.some(option => option.key === key), solutionDoc, solution.start,
      '答案字母不在选项中 ' + id + '：' + key);
  }
  const explainOptions = english && options.length
    ? optionsIn(solutionDoc, solution.end, solution.until, englishOption, model, 'review') : [];
  if (english && options.length && collection.id !== 'en.l0') {
    requireAt(explainOptions.map(option => option.key).join('') === options.map(option => option.key).join(''),
      solutionDoc, solution.start, '逐项排错遗漏 ' + id);
  }
  let criterionField = fields['采分点'] ?? fields['避坑与采分点'];
  if (!criterionField && english && method === 'checklist') criterionField = fields['避坑与迁移'];
  const criterion = input !== 'text' ? { criteria: [], result: [] }
    : renderSubjective(solutionDoc, criterionField, max2, id, model, annotations.rubrics[id],
      solution.end, solution.until, subject, practice);
  const policy = prompt.miniWriting ? 'mini-writing' : null;
  const grade = { method, max2, key, criteria: criterion.result, policy };
  let promptEnd = prompt.until;
  const hintLine = !english && lineMatches(source, /^【提示卡】[\t 　]*/, prompt.end, prompt.until)[0];
  if (hintLine) promptEnd = hintLine.start;
  if (sourceOptions.length) promptEnd = source.lines[sourceOptions[0].line - 1].start;
  const region = sourceRange(source, prompt.end, promptEnd);
  requireAt(region.start < region.end, source, prompt.start, '题面为空 ' + id);
  const promptRaw = source.raw.slice(region.start, region.end);
  requireAt(!/^(?:【(?:答案|采分点|提示卡|一步不跳的完整演算)】|\*\*(?:答案|理由|采分点|P\d+ 中|P\d+ 英)\*\*|#{2,5} .*(?:解析|速查))/m.test(promptRaw),
    source, region.start, '题面包含提示、答案或解析 ' + id);
  const scope = questionScope(collection, number, source.scope, promptRaw);
  const questionFields = { prompt: [model.fragment(source, region.start, region.end, 'paragraph', 'prompt')],
    answer: [model.fragment(solutionDoc, answerSection.start, answerSection.end, 'source', 'review')] };
  if (cs) {
    questionFields.title = [model.nodeFragment(source, prompt.node, 'prompt')];
    for (const [key, label] of [['topic', '考点与难度'], ['rephrase', '人话翻译题目'], ['rubric', '采分点']]) {
      const field = fields[label];
      if (field) questionFields[key] = [model.fragment(solutionDoc, field.start, field.end, 'source', 'review')];
    }
  }
  for (const option of sourceOptions) questionFields['opt' + option.key] = [option.ref];
  if (explainOptions.length) questionFields.explanations = explainOptions.map(option => option.ref);
  const remark = !english && (hintLine
    ? { start: hintLine.start + hintLine.match[0].length, end: hintLine.end, source }
    : separateHint(source, number)) || fields['思路触发器'] && { ...fields['思路触发器'], source: solutionDoc };
  const work = fields['一步不跳的完整演算'] ?? fields['切豆腐成分拆解'] ?? fields['切豆腐'];
  const steps = work ? solutionDoc.orderedSteps(work.start, work.end) : [];
  const reason = fields['理由'] && sourceRange(solutionDoc, fields['理由'].start,
    explainOptions.length ? solutionDoc.lines[explainOptions[0].line - 1].start : fields['理由'].end);
  const pitfall = fields['傻瓜避坑提醒'] ?? fields['避坑与迁移'] ?? fields['避坑与采分点'];
  const location = english ? annotatedLocation(solutionDoc, fields['定位'], passage, prompt) : undefined;
  for (const [name, item] of Object.entries({ hint: remark, work, pitfall, reason, location: fields['定位'] })) {
    if (!item) continue;
    questionFields[name] = [model.fragment(item.source ?? solutionDoc, item.start, item.end, 'source',
      name === 'hint' ? 'hint' : name === 'work' ? 'step' : 'review')];
  }
  const heading = relevantHeading(source, prompt, passage, english);
  const label = csMetadata?.label ?? (prompt.miniWriting ? '迷你写作' : english ? 'Q' + number : '第 ' + number + ' 题');
  const knowledge = csMetadata?.knowledge ?? prompt.title.match(/分[，,]\s*(高中|高数|线代|概率)[）)]/)?.[1];
  const domain = csMetadata?.domain;
  const remediate = cs ? csRemediation(solutionDoc, fields['考点与难度'], solution.until) : annotations.remediate[id];
  requireAt(Array.isArray(remediate) && remediate.length > 0
    && remediate.every(lesson => model.records.get(lesson)?.kind === 'lesson'), source, prompt.start, '补课小节缺失或无效 ' + id);
  const refs = { owner: [collection.id], remediate,
    ...(passage && { passage: [passage.id] }), ...(passage?.options.length && { bank: [passage.id + '.bank'] }),
    ...(location?.paragraph && { paragraph: [location.paragraph] }),
  };
  model.record(id, 'question', scope, questionFields, refs,
    { grade: { ...grade, criteria: criterion.criteria }, ...(domain && { domain }) });
  const promptProjection = {
    id, number, label, scope, section: heading, max2, input, prompt: source.renderRange(region.start, region.end),
    ...(sourceOptions.length ? { options: sourceOptions.map(({ key, html }) => ({ key, html })) } : {}),
    ...(passage && { passage: passage.id }),
    ...(knowledge && { knowledge }),
    ...(domain && { domain }),
  };
  const renderField = item => item ? (item.source ?? solutionDoc).renderRange(item.start, item.end) : undefined;
  const fullReview = sourceRange(solutionDoc, solution.end, solution.until);
  const reviewProjection = {
    id, grade, hint: renderField(remark), work: renderField(work), answer: renderField(answerSection),
    review: renderField(fullReview), reason: renderField(reason), pitfall: renderField(pitfall),
    location, remediate, source: sourceLink(solutionDoc, solution.line),
    ...(steps.length && { steps }),
    ...(explainOptions.length && { explanations: explainOptions.map(({ key, html }) => ({ key, html })) }),
  };
  return { id, label, scope, prompt, number, max2, section: heading, knowledge, domain, remediate, options, grade, explainOptions,
    promptProjection, reviewProjection };
}

function separateHint(source, number) {
  const [first, last] = headingSections(source, heading => heading.depth === 2 && heading.title === '提示卡');
  if (last) throw new Error(source.path + '：提示卡目录重复');
  if (!first) return undefined;
  const matches = lineMatches(source, new RegExp('^- 第' + number + '题（★+）[\\t 　]+'),
    first.end, first.until);
  requireAt(matches.length === 1, source, first.start, '找不到对应提示卡 Q' + number);
  const match = matches[0];
  return { start: match.start + match.match[0].length, end: match.end, source };
}

export function compileCollections(manifest, sources, model, annotations) {
  const result = new Map();
  for (const collection of manifest.collections) {
    const source = sources.get(collection.prompt);
    const reviewDoc = sources.get(collection.review);
    const subject = source.scope === 'cs' ? 'cs' : collection.id.startsWith('en.') ? 'english' : 'math';
    const english = subject === 'english';
    const cs = subject === 'cs';
    const separated = source !== reviewDoc;
    const front = numericQuestionHeadings(source, english, false, separated);
    const back = numericQuestionHeadings(reviewDoc, english, true, separated);
    const expectedCount = collection.count;
    requireAt(front.length === expectedCount && back.length === expectedCount, source, 0,
      collection.id === 'en.diag' ? '应有 25 道编号题和一题无编号迷你写作' : '题面和解析数必须同为 ' + expectedCount);
    const pairs = front.map((prompt, i) => {
      const solution = back[i];
      const number = i + 1;
      requireAt(prompt.number === number && solution.number === number && prompt.miniWriting === solution.miniWriting,
        source, prompt.start, '题目或解析不连续、重号或错位');
      const id = collection.id + (prompt.miniWriting ? '.mini-writing' : '.q' + number);
      return { prompt, solution, number, id };
    });
    const passages = english ? passagesFor(collection, source, reviewDoc, pairs, model) : [];
    const compiled = pairs.map(pair => previewQuestion(pair, source, reviewDoc, collection, passages, model, annotations, subject));
    if (english) {
      const keyEnd = passages[0]?.reviewHeading.start ?? back[0].start;
      const keyStart = separated ? 0 : source.headings.find(h => h.depth === 2 && h.title === '解析').start;
      if (collection.code) {
        const quick = quickAnswers(reviewDoc, keyStart, keyEnd);
        requireAt(quick.length === (collection.code === 'en-diag' ? 22 : 45)
          && compiled.filter(item => item.grade.method === 'letter').every((item, i) => item.grade.key === quick[i]),
        reviewDoc, keyStart, '客观题速查表与逐题答案不一致');
      }
      assertPassageParity(passages, compiled, source);
    }
    scoringSegments(collection, compiled, model, source, reviewDoc, subject);
    const documentIntroEnd = source.headings.find(heading => heading.depth === 2)?.start ?? front[0].start;
    if (cs && collection.code) assertCsExamPrompt(source, 0, front[0].start);
    const intro = source.renderRange(source.headings[0].end, documentIntroEnd);
    const preludeEnd = Math.min(front[0].start, passages[0]?.heading.start ?? Infinity);
    const prelude = source.renderRange(documentIntroEnd, preludeEnd);
    const reviewStart = separated ? 0 : source.headings.find(heading => heading.depth === 2 &&
      /^(?:解析|判分|得分诊断|逐题解析|逐行详解)/.test(heading.title))?.start ?? back[0].start;
    const promptProjection = { id: collection.id, title: collection.title, intro, prelude,
      questions: compiled.map(question => question.promptProjection),
      passages: passages.map(({ id, title, html, paragraphs, options }) => ({
        id, title, html, paragraphs: paragraphs.map(({ id, label, html }) => ({ id, label, html })),
        ...(options.length && { options: options.map(({ key, html }) => ({ key, html })) }),
      })),
    };
    requireAt(!/(?:【(?:答案|采分点|提示卡)】|<strong>(?:答案|P\d+ 中|P\d+ 英)<\/strong>)/.test(JSON.stringify(promptProjection)),
      source, 0, '题面包出现答案、提示或精翻');
    const reviewProjection = {
      questions: compiled.map(question => question.reviewProjection),
      passages: passages.map(({ id, paragraphs }) => ({
        id, paragraphs: paragraphs.map(({ id, label, en, zh }) => ({ id, label, en, zh })),
      })),
      appendix: reviewDoc.renderRange(reviewStart, reviewDoc.raw.length),
    };
    const overview = {
      id: collection.id, title: collection.title, subject, scope: source.scope,
      ...(collection.code !== undefined && { code: collection.code, minutes: collection.minutes, max2: collection.max2 }),
      questions: compiled.map(({ id, label, scope, max2, remediate, knowledge, domain }) =>
        ({ id, label, scope, max2, remediate, knowledge, ...(domain && { domain }) })),
    };
    const practiceStages = collection.code === undefined ? {
      hints: { questions: reviewProjection.questions.map(({ id, hint, location }) => ({
        id, hint, ...(location?.paragraph && { location: { paragraph: location.paragraph } }),
      })) },
      steps: { questions: reviewProjection.questions.map(({ id, work, steps, reason, location }) =>
        ({ id, work, steps, reason, location })) },
    } : {};
    result.set(collection.id, { overview, pairs, compiled, prompt: promptProjection, review: reviewProjection, ...practiceStages });
  }
  const ids = new Set([...result.values()].filter(item => item.overview.subject !== 'cs')
    .flatMap(item => item.compiled.map(question => question.id)));
  if (Object.keys(annotations.remediate).length !== ids.size || Object.keys(annotations.remediate).some(id => !ids.has(id))) {
    throw new Error('补课映射必须恰好覆盖全部题目');
  }
  return result;
}
