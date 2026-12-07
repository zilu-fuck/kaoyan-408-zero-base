import { escape, headingSections, lineMatches, requireAt, sourceRange, textOf } from './markdown.mjs';

const stepLabels = {
  '一句话人话版': 'brief',
  '考试怎么考 & 分值权重': 'examWeight',
  '核心公式/操作步骤（保姆流水线）': 'steps',
  '傻瓜操作步骤（照着做就会）': 'steps',
  '傻瓜例题 + 避坑红线': 'example',
  '保姆例句 + 避坑红线': 'example',
};

const csLectureGroups = {
  'cs.pre': ['PRE', 9], 'cs.ds': ['DS', 16], 'cs.co': ['CO', 14], 'cs.os': ['OS', 15],
  'cs.net': ['NET', 11], 'cs.cross': ['X', 4], 'cs.ref': ['REF', 9],
};

function csLessonCode(source, chapter, index) {
  const code = csLectureGroups[source.id][0] + String(index + 1).padStart(2, '0');
  requireAt(chapter.title.startsWith(code + ' '), source, chapter.start, '408 课节编号须为 ' + code);
  return code;
}

export function registerCsLectureLinks(sources, targets) {
  for (const [doc, [, count]] of Object.entries(csLectureGroups)) {
    const source = sources.get(doc);
    const chapters = source.headings.filter(heading => heading.depth === 2);
    requireAt(chapters.length === count, source, 0, '408 课节数量应为 ' + count);
    targets.set(doc, new Map(chapters.map((chapter, index) => {
      const code = csLessonCode(source, chapter, index);
      const anchor = chapter.title.trim().toLowerCase().replace(/ /g, '-').replace(/[^\p{L}\p{N}_-]/gu, '');
      return [anchor, { code, id: doc + '.' + code.toLowerCase() }];
    })));
  }
}

export function compileLectures(sources, model) {
  const allLessons = [];
  const readers = new Map();
  for (const source of sources.values()) {
    const lessons = [];
    if (source.role === 'lecture') {
      const chapters = headingSections(source, heading => heading.depth === 2);
      for (const [index, chapter] of chapters.entries()) {
        const result = compileLesson(source, chapter, index, model);
        lessons.push(result);
        allLessons.push(({ id: result.id, doc: source.id, title: result.title, line: result.line, scope: result.scope }));
      }
    } else if (source.role === 'guide') {
      model.record(source.id, 'guide', 'all',
        { title: [model.nodeFragment(source, source.headings[0].node, 'reader', true)] });
    }
    readers.set(source.id, {
      id: source.id,
      title: source.title,
      html: source.renderNodes(source.root.children, true),
      lessons,
    });
  }
  return { allLessons, readers };
}

function compileLesson(source, chapter, index, model) {
  const suffix = source.scope === 'cs' ? csLessonCode(source, chapter, index).toLowerCase()
    : 's' + String(index + 1).padStart(2, '0');
  const id = source.id + '.' + suffix;
  const labels = lineMatches(source, /^\s*(?:\*\*)?【([^】]+)】(?:\*\*)?[\t 　]*/, chapter.end, chapter.until)
    .filter(({ match }) => Object.hasOwn(stepLabels, match[1]));
  requireAt(labels.map(({ match }) => stepLabels[match[1]]).join(',') === 'brief,examWeight,steps,example',
    source, chapter.start, '四步教学标签顺序或数量不符');
  const fields = { title: [model.fragment(source, chapter.start, chapter.end, 'inline')] };
  const sections = [];
  const result = { id, title: chapter.title, line: chapter.line, scope: source.scope,
    brief: '', examWeight: '', steps: '', example: '', extra: '', sections, figures: [] };
  for (const [index, line] of labels.entries()) {
    const step = stepLabels[line.match[1]];
    const end = labels[index + 1]?.start ?? chapter.until;
    const range = sourceRange(source, line.start + line.match[0].length, end);
    requireAt(range.start < range.end, source, line.start, '教学步骤为空 ' + step);
    result[step] = source.renderRange(range.start, range.end, true);
    fields[step] = [model.fragment(source, range.start, range.end)];
    const sectionNodes = source.root.children.filter(node => {
      const at = node.position.start.offset;
      return at >= range.start && at < range.end;
    });
    const prefixEnd = sectionNodes[0]?.position.start.offset ?? range.end;
    const prefix = source.renderRange(range.start, prefixEnd, true);
    if (prefix) sections.push({ line: source.lineAt(range.start), html: prefix, step });
    for (const node of sectionNodes) {
      const after = Math.min(node.position.end.offset, range.end);
      const html = source.renderRange(node.position.start.offset, after, true);
      if (html) sections.push({ line: node.position.start.line, html, step });
    }
  }
  const intro = sourceRange(source, chapter.end, labels[0].start);
  result.extra = source.renderRange(intro.start, intro.end, true);
  if (result.extra) {
    sections.unshift({ line: source.lineAt(intro.start), html: result.extra, step: 'extra' });
    fields.extra = [model.fragment(source, intro.start, intro.end)];
  }
  const weightLine = source.raw.slice(labels[1].start, labels[2].start);
  if (weightLine.includes('【仅数一】')) result.scope = '301';
  if (/^\s*(?:\*\*)?【[^】]+】(?:\*\*)?\s*【仅英一】/.test(weightLine)) result.scope = '201';
  if (/^\s*(?:\*\*)?【[^】]+】(?:\*\*)?\s*【仅英二】/.test(weightLine)) result.scope = '204';
  model.record(id, 'lesson', result.scope, fields);
  return result;
}

export function compileMonths(source, model) {
  const table = source.root.children.find(node => node.type === 'table' && textOf(node.children[0].children[0]) === '月');
  requireAt(table?.children.length === 13, source, 0, '十二个月路线表必须含 12 行');
  const months = [];
  for (const row of table.children.slice(1)) {
    const [month, hours, actions, cs, check] = row.children;
    const id = 'guide.route.month-' + textOf(month);
    const combined = textOf(actions);
    const split = combined.search(/英语|^读完一篇文章|^开始限时翻译|^四科/);
    const middle = split > 0 ? split : combined.indexOf('。') + 1;
    const weekly = textOf(hours);
    const [mathHours, englishHours, csHours, politicsHours] = weekly.split('／');
    const cells = row.children.map(cell => [model.nodeFragment(source, cell, 'reader')]);
    model.record(id, 'month', 'all', { title: cells[0], hours: cells[1], mathEnglish: cells[2], cs: cells[3], check: cells[4] },
      { owner: ['guide.route'] });
    months.push({
      id, title: '第 ' + textOf(month) + ' 个月', hours: weekly,
      math: escape(combined.slice(0, middle || undefined).trim()),
      english: middle ? escape(combined.slice(middle).trim()) : '',
      cs: source.renderNode(cs), politics: politicsHours + ' 小时／周', check: source.renderNode(check),
      weekly: { math: +mathHours, english: +englishHours, cs: +csHours, politics: +politicsHours },
    });
  }
  return months;
}

export function labelFields(source, start, end, labels, marker = 'english') {
  const allowed = new Set(labels);
  const pattern = marker === 'english'
    ? /^\*\*([^*\n]+)\*\*[\t 　]*/
    : /^【([^】]+)】[\t 　]*/;
  const hits = lineMatches(source, pattern, start, end).filter(line => allowed.has(line.match[1]));
  return Object.fromEntries(hits.map((line, i) => {
    const range = sourceRange(source, line.start + line.match[0].length, hits[i + 1]?.start ?? end);
    return [line.match[1], { ...range, line: line.number }];
  }));
}

function fieldOutput(source, range) {
  return range ? source.renderRange(range.start, range.end) : '';
}

function vocabData(source, model) {
  const words = [];
  const roots = [];
  const senses = [];
  const themes = [];
  const chapters = headingSections(source, heading => heading.depth === 2);
  for (const chapter of chapters) {
    const tables = source.root.children.filter(node => node.type === 'table'
      && node.position.start.offset > chapter.end && node.position.start.offset < chapter.until);
    for (const table of tables) {
      const data = table.children.slice(1).filter(row => /^\d+$/.test(textOf(row.children[0])));
      const cols = table.children[0].children.map(textOf);
      if (!data.length) continue;
      if (cols.includes('英式音标')) {
        requireAt(data.length === 25, source, table.position.start.offset, '每个核心词主题必须有 25 行');
        themes.push(chapter.title.replace(/^核心词表\s+\d+\s*/, ''));
      }
      for (const row of data) {
        const [number, word, ...rest] = row.children.map(textOf);
        const rowLine = row.position.start.line;
        const refs = row.children.map(cell => [model.nodeFragment(source, cell, 'reader')]);
        if (cols.includes('英式音标')) {
          const [ipa, pos, meaning, en, zh] = rest;
          const id = 'en.vocab.word-' + number;
          requireAt(Boolean(word && ipa && pos && meaning && en && zh), source, row.position.start.offset, '核心词字段不完整');
          words.push({ id, number: +number, word, ipa, pos, meaning, en, zh, theme: themes.at(-1), line: rowLine });
          model.record(id, 'word', 'english', {
            number: refs[0], word: refs[1], ipa: refs[2], partOfSpeech: refs[3], meaning: refs[4], en: refs[5], zh: refs[6],
          });
        } else if (cols.includes('积木')) {
          const id = 'en.vocab.root-' + number;
          const examples = rest[0].split('；').map(piece => piece.trim());
          requireAt(examples.length >= 3 && examples.length <= 4, source, row.position.start.offset, '词根需有 3 到 4 组拆解');
          roots.push({ id, number: +number, root: word, examples, line: rowLine });
          model.record(id, 'root', 'english', { number: refs[0], root: refs[1], examples: refs[2] });
        } else if (cols.includes('高一熟义')) {
          const [common, meaning, en, zh] = rest;
          const id = 'en.vocab.sense-' + number;
          senses.push({ id, number: +number, word, common, meaning, en, zh, line: rowLine });
          model.record(id, 'sense', 'english', { number: refs[0], word: refs[1], common: refs[2], meaning: refs[3], en: refs[4], zh: refs[5] });
        }
      }
    }
  }
  requireAt(words.length === 200 && themes.length === 8 && roots.length === 20 && senses.length === 30,
    source, 0, '应有 200 个核心词、20 个词根、30 个熟词僻义');
  requireAt(words.every((word, index) => word.number === index + 1)
    && new Set(words.map(word => word.word.toLowerCase())).size === words.length, source, 0, '核心词重号或重词');
  return { words, roots, senses };
}

export function compileWorkshop(sources, model, annotations, collections) {
  const allNotes = new Map(annotations.map(note => [note.group + '/' + note.number, note]));
  if (allNotes.size !== 40) throw new Error('切豆腐须为 40 句分别登记字符区间');
  const sentences = [];
  const lessonDoc = sources.get('en.sentences');
  const practiceDoc = sources.get('en.l1');
  const lessonHeadings = headingSections(lessonDoc, heading => heading.depth === 2 && /^第\d+句/.test(heading.title));
  const exercises = collections.get('en.l1').pairs;
  for (const [index, chapter] of lessonHeadings.entries()) {
    const fields = labelFields(lessonDoc, chapter.end, chapter.until, ['原句', '主干', '切块', '直译', '顺译', '避坑']);
    append('lecture', index + 1, chapter.title, lessonDoc, fields['原句'], lessonDoc, fields,
      { main: '主干', chunks: '切块', literal: '直译', natural: '顺译', notes: '避坑' });
  }
  for (const pair of exercises) {
    const fields = labelFields(practiceDoc, pair.solution.end, pair.solution.until,
      ['生词小词典', '切豆腐成分拆解', '直译', '顺译', '避坑与采分点', '答案']);
    append('practice', pair.number, '第 ' + pair.number + ' 句', practiceDoc,
      sourceRange(practiceDoc, pair.prompt.end, pair.prompt.until), practiceDoc, fields,
      { words: '生词小词典', chunks: '切豆腐成分拆解', literal: '直译', natural: '顺译', criteria: '避坑与采分点', main: '答案' });
  }

  function append(group, number, title, originalDoc, originalRange, answerDoc, mapping, names) {
    const id = 'en.sentence.' + group + '-' + number;
    const original = originalDoc.raw.slice(originalRange.start, originalRange.end).trim();
    const line = originalDoc.lineAt(originalRange.start);
    const note = allNotes.get(group + '/' + number);
    requireAt(note?.original === original && note.line === line, originalDoc, originalRange.start, '长难句标注原句或行号不符');
    const kinds = new Set();
    const ids = [];
    const segments = note.segments.map(({ start, end, kind, label, surface }, index) => {
      requireAt(Number.isInteger(start) && Number.isInteger(end) && start >= 0 && start < end && end <= original.length
        && original.slice(start, end) === surface, originalDoc, originalRange.start, '长难句字符区间不符');
      const sid = id + '.part-' + (index + 1);
      kinds.add(kind);
      ids.push(sid);
      model.record(sid, 'segment', 'english', {
        surface: [model.fragment(originalDoc, originalRange.start + start, originalRange.start + end, 'inline')],
      }, { owner: [id] });
      return { start, end, kind, label };
    });
    requireAt(kinds.has('predicate') && kinds.has('main'), originalDoc, originalRange.start, '需标出原句谓语和主干');
    const fields = { original: [model.fragment(originalDoc, originalRange.start, originalRange.end, 'paragraph')] };
    const result = { id, number, group, title, original, line, segments, ...(note.restored && { restored: note.restored }),
      main: '', chunks: '', literal: '', natural: '', notes: '', words: '', criteria: '' };
    for (const [key, label] of Object.entries(names)) {
      const range = mapping[label];
      requireAt(Boolean(range), answerDoc, originalRange.start, '长难句缺少 ' + label);
      result[key] = fieldOutput(answerDoc, range);
      fields[key] = [model.fragment(answerDoc, range.start, range.end, 'source', 'review')];
    }
    model.record(id, 'sentence', 'english', fields, { segments: ids });
    sentences.push(result);
  }

  if (sentences.length !== 40 || new Set(sentences.map(row => row.original)).size !== 40) throw new Error('长难句必须恰好有 40 句不同原句');
  return { ...vocabData(sources.get('en.vocab'), model), sentences };
}
