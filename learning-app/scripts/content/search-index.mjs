import { formulaKeys, tutorIndexTerms } from '../../src/tutor/retrieval.ts';
import { hasLegacyLessonLines } from '../../src/reader/lesson-lines.ts';
import { searchTextBlocks, searchTextOf, textOf } from './markdown.mjs';

const mathOrText = /\$(?:\\.|[^$\\])+\$|[^$]+|\$/gu;

function clipText(text, max) {
  if (text.length <= max) return text;
  let result = '';
  for (const [piece] of text.matchAll(mathOrText)) {
    const remaining = max - 1 - result.length;
    if (piece.length <= remaining) {
      result += piece;
    } else {
      if (!piece.startsWith('$')) result += piece.slice(0, remaining);
      break;
    }
  }
  return result.trimEnd() ? result.trimEnd() + '…' : '';
}

function units(block) {
  const pieces = block.match(/\$(?:\\.|[^$\\])+\$|[。！？]|[^$。！？]+|\$/gu) ?? [];
  const sentences = [];
  let current = '';
  for (const piece of pieces) {
    current += piece;
    if (/^[。！？]$/u.test(piece)) {
      sentences.push(current.trim());
      current = '';
    }
  }
  if (current.trim()) sentences.push(current.trim());
  return sentences;
}

function sectionExcerpt(blocks, max, terms) {
  const sentences = blocks.flatMap(units).filter(Boolean);
  const ranked = sentences.map((sentence, index) => {
    const lower = sentence.toLowerCase();
    const formulas = formulaKeys(sentence);
    const equation = formulas.length === 1 && sentence.startsWith('$') && sentence.endsWith('$') && formulas[0].includes('=');
    const topicFormula = terms.some(term => /^[a-z][a-z0-9]{3,}$/u.test(term) && formulas.some(formula => formula.includes(term)));
    // Rewritten lessons place equations on their own lines, away from the sentence that names the method.
    const score = (index === 0 ? 4 : 0)
      + terms.filter(term => lower.includes(term)).length * 2
      + Number(formulas.length > 0) + Number(equation) * 4 + Number(topicFormula) * 6;
    return { sentence, index, score };
  }).sort((a, b) => b.score - a.score || a.index - b.index);
  const selected = [];
  let used = 0;
  for (const { sentence, index } of ranked) {
    const space = max - used - Number(used > 0);
    if (space < Math.min(35, max)) break;
    const clipped = clipText(sentence, Math.min(240, space));
    if (clipped) {
      selected.push({ index, clipped });
      used += clipped.length + Number(used > 0);
    }
  }
  return selected.sort((a, b) => a.index - b.index).map(part => part.clipped).join(' ');
}

const practiceLevel = /^(?:(?:math|en)\.l[0-3]|cs\.l[0-4])$/u;

export function compileSearchIndex(sources, model, lessons, collections, workshop, packId) {
  const entries = [];
  function lessonHref(doc, id, line) {
    const section = '#/lectures/' + doc + '/' + id;
    if (!line) return section;
    return section + '/l' + line + (hasLegacyLessonLines(doc) ? '?pack=' + packId : '');
  }

  function add({ id, kind, scope, title, subtitle, href, excerpt }, searchable = excerpt, aliases) {
    if (!excerpt) throw new Error('检索条目缺少原文摘录 ' + id);
    const terms = tutorIndexTerms(id, title + ' ' + searchable, aliases);
    entries.push({ id, kind, scope, title, subtitle, href, terms, excerpt });
  }

  function field(record, name, allowedPhase) {
    return (record.fields[name] ?? []).flatMap(fragmentId => {
      const fragment = model.fragments.get(fragmentId);
      const source = sources.get(fragment.doc);
      if (fragment.phase !== allowedPhase || !['lecture', 'level'].includes(source.role)) {
        throw new Error('检索索引引用了未经允许的原文 ' + fragmentId);
      }
      return searchTextBlocks(source.raw.slice(fragment.start, fragment.end));
    });
  }

  const sections = [['brief', 96], ['examWeight', 105], ['steps', 560], ['example', 235]];
  for (const lesson of lessons) {
    const source = sources.get(lesson.doc);
    const record = model.records.get(lesson.id);
    const topics = tutorIndexTerms(lesson.id, lesson.title);
    const content = sections.map(([key, limit]) => ({ limit, blocks: field(record, key, 'reader') }));
    add({ id: lesson.id, kind: 'lesson', scope: lesson.scope, title: lesson.title, subtitle: source.title,
      href: lessonHref(lesson.doc, lesson.id),
      excerpt: content.map(({ blocks, limit }) => sectionExcerpt(blocks, limit, topics)).filter(Boolean).join('\n'),
    }, content.map(({ blocks }) => blocks.join(' ')).join(' '));
  }

  function formulaRows(doc, referenceName) {
    const source = sources.get(doc);
    const sections = lessons.filter(lesson => lesson.doc === doc);
    for (const table of source.root.children.filter(node => node.type === 'table')) {
      const useColumn = table.children[0].children.findIndex(cell => textOf(cell) === '何时用');
      for (const row of table.children.slice(1)) {
        const line = row.position.start.line;
        const lesson = sections.findLast(item => item.line <= line);
        const cells = row.children.map(cell => searchTextOf(cell).replace(/\s+/gu, ' ').trim());
        const when = (cells[useColumn] ?? '').replace(/\$(?:\\.|[^$\\])+\$/gu, '').replace(/\s+/gu, ' ').trim();
        const title = when.match(/^[^，；。]+/u)?.[0].trim() || lesson.title;
        const excerpt = cells.join(' · ');
        add({ id: doc + '.row-' + line, kind: 'formula', scope: lesson.scope,
          title: clipText(title, 55), subtitle: referenceName + ' · ' + lesson.title,
          href: lessonHref(doc, lesson.id, line), excerpt: clipText(excerpt, 310),
        }, excerpt);
      }
    }
  }
  formulaRows('math.formulas', '公式墙');
  formulaRows('cs.ref', '408 公式与算法模板');

  const manual = sources.get('cs.ref');
  const templateLessons = lessons.filter(lesson => lesson.doc === manual.id);
  for (const code of manual.root.children.filter(node => node.type === 'code' && node.lang === 'c')) {
    const line = code.position.start.line;
    const lesson = templateLessons.findLast(item => item.line <= line);
    const excerpt = clipText(code.value, 340);
    add({ id: manual.id + '.template-' + line, kind: 'template', scope: lesson.scope, title: lesson.title,
      subtitle: '408 算法模板 · C 语言', href: lessonHref(manual.id, lesson.id, line), excerpt,
    }, code.value);
  }

  const vocabLessons = lessons.filter(lesson => lesson.doc === 'en.vocab');
  function vocab(card, kind, title, subtitle, excerpt) {
    const lesson = vocabLessons.findLast(item => item.line <= card.line);
    add({ id: card.id, kind, scope: 'english', title, subtitle,
      href: lessonHref('en.vocab', lesson.id, card.line), excerpt: clipText(excerpt, 225),
    }, excerpt, [title]);
  }
  for (const word of workshop.words) {
    vocab(word, 'word', word.word, '核心词 · ' + word.theme, [word.ipa, word.pos, word.meaning, word.en, word.zh].join(' · '));
  }
  for (const root of workshop.roots) {
    vocab(root, 'root', root.root, '词根词缀', root.examples.join(' · '));
  }
  for (const sense of workshop.senses) {
    vocab(sense, 'sense', sense.word, '熟词僻义', [sense.common, sense.meaning, sense.en, sense.zh].join(' · '));
  }

  for (const sentence of workshop.sentences.filter(item => item.group === 'lecture')) {
    const components = sentence.segments.map(segment => segment.label).filter(Boolean);
    const excerpt = sentence.original + '\n' + [...new Set(components)].join(' · ');
    add({ id: sentence.id, kind: 'sentence', scope: 'english', title: sentence.title, subtitle: '长难句讲义示范',
      href: '#/workshop/sentences/lecture/' + sentence.number, excerpt: clipText(excerpt, 340),
    }, excerpt);
  }

  // Only read the compiler's prompt fragments from the practice levels.
  // Never read a review bundle, a solution field or even a timed paper prompt.
  for (const { overview, compiled } of collections.values()) {
    if (overview.code !== undefined || !practiceLevel.test(overview.id)) continue;
    for (const question of compiled) {
      const prompt = field(model.records.get(question.id), 'prompt', 'prompt').join(' ');
      add({ id: question.id, kind: 'practice', scope: question.scope,
        title: overview.title + ' · ' + question.label, subtitle: clipText(question.section, 60),
        href: '#/practice/' + overview.id + '/' + question.id, excerpt: clipText(prompt, 230),
      }, prompt + ' ' + question.section);
    }
  }

  const index = { version: 1, entries };
  if (new Set(entries.map(item => item.id)).size !== entries.length) throw new Error('检索条目编号重复');
  const bytes = Buffer.byteLength(JSON.stringify(index) + '\n');
  if (bytes > 650_000) throw new Error('教材检索索引超过 650 KB，实际为 ' + bytes + ' bytes');
  const counts = {};
  for (const item of entries) counts[item.kind] = (counts[item.kind] ?? 0) + 1;
  return { index, bytes, counts };
}
