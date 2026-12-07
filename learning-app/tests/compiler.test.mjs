import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import { compileContent } from '../scripts/compile-content.mjs';
import { appRoot, hash, loadSources, manifest } from '../scripts/content/source.mjs';

const original = loadSources();
const content = compileContent(original);
const { pack, stats } = content;

test('32 source documents, exact aggregate hash and byte-for-byte tile reconstruction', () => {
  assert.equal(pack.documents.length, 32);
  assert.equal(pack.packId, 'b91eb43b91e64057af100411c3f4eec61c9b3f3e7181c226fcd2031e1c41d218');
  assert.equal(pack.documents.reduce((bytes, doc) => bytes + Buffer.byteLength(doc.raw), 0), 857754);
  assert.equal(pack.documents.filter(doc => doc.raw.includes('\r\n')).length, 5);
  const fragments = new Map(pack.fragments.map(record => [record.id, record]));
  for (const doc of pack.documents) {
    const reconstructed = [];
    let position = 0;
    for (const id of doc.tiles) {
      const tile = fragments.get(id);
      assert.equal(tile.doc, doc.id);
      assert.equal(tile.start, position);
      reconstructed.push(doc.raw.slice(tile.start, tile.end));
      position = tile.end;
    }
    assert.equal(position, doc.raw.length);
    const bytes = Buffer.from(reconstructed.join(''), 'utf8');
    assert.equal(hash(bytes), doc.sha256);
    assert.deepEqual(bytes, original.get(doc.id), doc.path);
  }
});

test('H1–H5 32/179/402/436/8, 815 table rows, 72 quote lines, 5 text fences and 4,053 exact KaTeX formulas', () => {
  assert.deepEqual(stats.heads, [32, 179, 402, 436, 8]);
  assert.equal(stats.tableRows, 815);
  assert.equal(stats.quoteLines, 72);
  assert.equal(stats.textFences, 5);
  assert.equal(content.formulas.length, 4053);
  assert.equal(stats.displayFormulas, 3);
  const rawByDocument = new Map(pack.documents.map(doc => [doc.id, doc.raw]));
  for (const formula of content.formulas) {
    const width = formula.display ? 2 : 1;
    const tex = rawByDocument.get(formula.doc).slice(formula.start + width, formula.end - width);
    assert.equal(formula.display ? tex.trim() : tex, formula.raw);
    assert.match(formula.html, /class="katex-mathml"/);
    assert.match(formula.html, /class="katex-html"/);
    assert.doesNotMatch(formula.html, /class="katex-error"/);
  }
});

test('pack satisfies Draft 2020-12 and preserves 122 four-step lessons with resolved cross-links', () => {
  const schema = JSON.parse(readFileSync(resolve(appRoot, 'content/schema/pack.schema.json'), 'utf8'));
  const validate = new Ajv2020({ allErrors: true }).compile(schema);
  assert.ok(validate(pack), JSON.stringify(validate.errors));
  assert.equal(stats.lessonCount, 122);
  assert.equal(content.index.months.length, 12);
  const calc = content.index.lessons.filter(item => item.doc === 'math.calc-down' && item.scope === 'math');
  assert.equal(calc.length, 4);
  assert.ok(calc.some(item => item.title.includes('极坐标')));
  const links = new Map(pack.records.map(record => [record.id, record]));
  for (const question of pack.records.filter(record => record.kind === 'question')) {
    assert.equal(question.refs.owner.length, 1);
    assert.ok(question.refs.remediate.length >= 1);
    assert.ok(question.refs.remediate.every(id => links.get(id).kind === 'lesson'));
  }
});

test('372 questions (154 math + 218 English), 196 choices, 12 fills, six totals 100/100/150/150/100/100', () => {
  const byKind = pack.records.filter(record => record.kind === 'question');
  assert.equal(byKind.length, 372);
  assert.deepEqual(stats.questionCounts, { math: 154, english: 218 });
  assert.equal(stats.choices, 196);
  assert.equal(stats.fills, 12);
  assert.deepEqual(stats.paperScores, [100, 100, 150, 150, 100, 100]);
  const english = content.collections.get('en.diag');
  assert.equal(english.prompt.questions.length, 26);
  assert.equal(english.prompt.questions.at(-1).id, 'en.diag.mini-writing');
  assert.equal(english.prompt.questions.at(-1).max2, 40);
  const rubric = english.review.questions.at(-1).grade;
  assert.equal(rubric.policy, 'mini-writing');
  assert.equal(new Set(rubric.criteria.map(criterion => criterion.group)).size, 8);
  assert.equal(rubric.criteria.reduce((sum, criterion) => sum + criterion.max2, 0), 40);
  assert.equal(content.collections.get('en.mock.204').review.questions[45].grade.criteria.length, 15);
});

test('200 words in eight themes, 20 roots, 30 senses, 40 sentences; English keys/options/paragraphs 45/195/34 and 45/195/30', () => {
  assert.deepEqual(stats.vocab, [200, 20, 30]);
  assert.equal(stats.sentences, 40);
  const counts = Map.groupBy(content.workshop.words, word => word.theme);
  assert.equal(counts.size, 8);
  assert.ok([...counts.values()].every(group => group.length === 25));
  assert.deepEqual(content.index.reviewIds, [
    ...content.workshop.words, ...content.workshop.roots, ...content.workshop.senses,
  ].map(card => card.id));
  assert.equal(new Set(content.index.reviewIds).size, 250);
  assert.deepEqual(content.index.sentenceIds, content.workshop.sentences.map(sentence => sentence.id));
  assert.equal(new Set(content.index.sentenceIds).size, 40);
  for (const sentence of content.workshop.sentences) {
    assert.ok(sentence.original && sentence.main && sentence.chunks && sentence.literal && sentence.natural);
    assert.ok(sentence.segments.every(piece => piece.start >= 0 && piece.end > piece.start && piece.end <= sentence.original.length));
  }
  assert.deepEqual(stats.englishMock, { 201: [45, 195, 34], 204: [45, 195, 30] });
  assert.equal(stats.passages, 22);
  assert.equal(stats.bilingual, 101);
  assert.deepEqual([stats.models, ...stats.paperModels], [10, 4, 4]);
});

test('all exam prompt projections are spoiler-free; 14 math slots and 7 essay visuals resolve to eligible surfaces', () => {
  const leakKeys = new Set(['grade', 'answer', 'review', 'hint', 'criteria', 'pitfall', 'remediate', 'visuals', 'keyAnswers', 'zh', 'explanations']);
  function checkKeys(value) {
    if (!value || typeof value !== 'object') return;
    for (const [key, item] of Object.entries(value)) {
      assert.ok(!leakKeys.has(key), key);
      checkKeys(item);
    }
  }
  for (const collection of content.collections.values()) {
    checkKeys(collection.prompt);
    const text = JSON.stringify(collection.prompt);
    assert.doesNotMatch(text, /<strong>(?:P\d+ [中英]|答案|采分点)<\/strong>|【(?:答案|采分点)】|客观题速查/);
    assert.equal(collection.prompt.questions.length, collection.review.questions.length);
  }
  const paper = content.collections.get('en.mock.201').prompt;
  assert.equal(paper.questions.at(-1).figure.id, 'paper-bridge');
  const cloze = paper.passages.find(item => item.id.endsWith('.cloze'));
  assert.match(cloze.paragraphs[0].html, /data-question="en.mock.201.q1"/);
  const translation = paper.passages.find(item => item.id.endsWith('.trans'));
  assert.match(translation.paragraphs[4].html, /data-question="en.mock.201.q50".*<u>/);
  const visit = content.collections.get('en.mock.204').prompt.questions.at(-1).figure.chart;
  assert.deepEqual(visit.series.map(item => item.values), [[50, 38, 28], [35, 32, 27], [15, 30, 45]]);
  const seats = content.collections.get('en.l3').prompt.questions.at(-1).figure.chart;
  assert.deepEqual(seats.series.map(item => item.values), [[50, 35, 15], [40, 35, 25]]);
  const reading = content.collections.get('en.l2');
  const hint = reading.hints.questions[0];
  assert.deepEqual(hint.location, { paragraph: reading.review.questions[0].location.paragraph });
  assert.ok(reading.prompt.passages.some(passage => passage.paragraphs.some(item => item.id === hint.location.paragraph)));
  assert.ok(reading.hints.questions.every(item => !item.location || Object.keys(item.location).join() === 'paragraph'));
  const figures = pack.records.filter(record => record.kind === 'figure');
  assert.equal(figures.length, 21);
  assert.equal(content.readers.get('en.writing').lessons.flatMap(lesson => lesson.figures).length, 4);
  assert.ok(content.collections.get('math.mock.302').review.questions[19].visuals.includes('double-integral-slices'));
  assert.match(content.readers.get('guide.route').html, /href="\.\/data\/source\/verify_math_pack\.py"/);
});

function mutate(document, edit) {
  const changed = new Map(original);
  const before = original.get(document).toString('utf8');
  const after = edit(before);
  assert.ok(before !== after, 'mutation must actually change an in-memory original');
  changed.set(document, after);
  return changed;
}

// The inner structural validators must catch omissions even with the immutable byte gate disabled.
const validateMutation = (sources, error) => assert.throws(() => compileContent(sources, { checkHashes: false }), error);

test('mutation 1 of 6: delete one source table row → compilation fails', () => {
  const changed = mutate('en.vocab', raw => raw.replace(/^\| 1 \| evidence[^\r\n]*\r?\n/m, ''));
  validateMutation(changed, /核心词主题必须有 25 行/);
});

test('mutation 2 of 6: remove the unnumbered mini-writing prompt → compilation fails', () => {
  const changed = mutate('en.diag', raw => raw.replace(/^#### 迷你写作[^\S\r\n]*\r?\n[\s\S]+?(?=^## 解析)/m, ''));
  validateMutation(changed, /25 道编号题和一题无编号迷你写作/);
});

test('mutation 3 of 6: swap the English I and English II answer keys → compilation fails', () => {
  const ids = ['en.mock.201.review', 'en.mock.204.review'];
  const [first, second] = ids.map(id => original.get(id).toString('utf8'));
  const key = /^\| 1–5 \| [A-G](?:\s+[A-G]){4} \|(?:\r?\n\| [^\r\n]+){8}/m;
  const firstKey = first.match(key)?.[0];
  const secondKey = second.match(key)?.[0];
  assert.ok(firstKey && secondKey && firstKey !== secondKey);
  const changed = new Map(original);
  changed.set(ids[0], first.replace(key, secondKey));
  changed.set(ids[1], second.replace(key, firstKey));
  validateMutation(changed, /客观题速查表与逐题答案不一致/);
});

test('mutation 4 of 6: remove a formula backslash → compilation fails', () => {
  const changed = mutate('math.hs', raw => raw.replace('$\\sqrt a$', '$sqrt a$'));
  validateMutation(changed, /公式原文 SHA-256 不符/);
});

test('mutation 5 of 6: omit a shared option → compilation fails', () => {
  const changed = mutate('en.mock.201', raw => raw.replace(/^- G\. Leave a trail that another reader can test\.\r?\n/m, ''));
  validateMutation(changed, /选项必须完整按顺序提供 ABCDEFG/);
});

test('mutation 6 of 6: alter a chart percentage → compilation fails', () => {
  const changed = mutate('en.mock.204', raw => raw.replace('| Visit to the desk | 50%', '| Visit to the desk | 51%'));
  validateMutation(changed, /百分比|chart/i);
});

test('verification manifest independently pins each of the two original Python files', () => {
  assert.deepEqual(manifest.validators.map(item => item.sha256), [
    'c330f279f6fd2946ccef5d72f0603f7dfa6d9f6ebeae8358f06d5ea1382f3c41',
    'a23f47ebc3c1e5ce7a3bb714a7c77d3ea6e2a59b514d71b133190f588415b8c3',
  ]);
});
