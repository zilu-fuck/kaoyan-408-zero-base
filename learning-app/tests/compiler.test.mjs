import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import { compileContent } from '../scripts/compile-content.mjs';
import { assertCsExamPrompt } from '../scripts/content/cs-questions.mjs';
import { sourceModel } from '../scripts/content/markdown.mjs';
import { appRoot, hash, loadSources, manifest, readDocuments, sourceSetHash } from '../scripts/content/source.mjs';

const original = loadSources();
const content = compileContent(original);
const { pack, stats } = content;

test('49 source documents, both pinned aggregate hashes and byte-for-byte tile reconstruction', () => {
  assert.equal(pack.documents.length, 49);
  assert.equal(pack.packId, 'e64a3fb6aa0245e8d638e19a0b13a792d21a09c806e895471c5808145225f5cc');
  const legacy = pack.documents.filter(doc => !doc.id.startsWith('cs.'));
  assert.equal(legacy.length, 32);
  assert.equal(sourceSetHash(legacy), '8f646a7df96cf6df28179c18b19375febbfb3910c189ea9152a772dc3aca7aac');
  assert.equal(sourceSetHash(legacy), content.index.previousPackId);
  assert.equal(legacy.reduce((bytes, doc) => bytes + Buffer.byteLength(doc.raw), 0), 980712);
  assert.equal(pack.documents.reduce((bytes, doc) => bytes + Buffer.byteLength(doc.raw), 0), 1633271);
  assert.equal(pack.documents.filter(doc => doc.raw.includes('\r\n')).length, 0);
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

test('CRLF checkouts reconstruct canonical LF bytes without relaxing content integrity', () => {
  const windows = new Map([...original].map(([id, bytes]) => [id,
    Buffer.from(bytes.toString('utf8').replace(/\r?\n/g, '\r\n'))]));
  assert.deepEqual(readDocuments(windows), readDocuments(original));
  const doc = manifest.documents[0];
  windows.set(doc.id, Buffer.concat([windows.get(doc.id), Buffer.from('changed')]));
  assert.throws(() => readDocuments(windows), /SHA-256 不符/);
});

test('heading, table and quote counts; all 7,686 source formulas render in HTML + MathML', () => {
  assert.deepEqual(stats.legacy.heads, [32, 179, 402, 436, 8]);
  assert.equal(stats.legacy.tableRows, 823);
  assert.equal(stats.legacy.quoteLines, 72);
  assert.equal(stats.legacy.textFences, 4);
  assert.equal(stats.legacy.formulas, 6207);
  assert.equal(stats.legacy.displayFormulas, 388);
  assert.equal(stats.cs.cFences, 19);
  assert.equal(stats.cs.textFences, 154);
  assert.equal(stats.cs.formulas, 1479);
  assert.equal(stats.cs.displayFormulas, 14);
  assert.equal(content.formulas.length, 7686);
  assert.equal(stats.displayFormulas, 402);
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

test('pack satisfies Draft 2020-12 and preserves 200 four-step lessons with resolved cross-links', () => {
  const schema = JSON.parse(readFileSync(resolve(appRoot, 'content/schema/pack.schema.json'), 'utf8'));
  const validate = new Ajv2020({ allErrors: true }).compile(schema);
  assert.ok(validate(pack), JSON.stringify(validate.errors));
  assert.equal(stats.lessonCount, 200);
  assert.equal(stats.csLessonCount, 78);
  assert.equal(content.index.lessons.filter(item => item.doc.startsWith('math.')).length, 57);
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

test('596 questions (154 math + 218 English + 224 CS), 381 choices, 12 fills and nine paper totals', () => {
  const byKind = pack.records.filter(record => record.kind === 'question');
  assert.equal(byKind.length, 596);
  assert.deepEqual(stats.questionCounts, { math: 154, english: 218, cs: 224 });
  assert.equal(stats.choiceCounts.math + stats.choiceCounts.english, 196);
  assert.equal(stats.choiceCounts.cs, 185);
  assert.equal(stats.choices, 381);
  assert.equal(stats.fills, 12);
  assert.deepEqual(stats.paperScores, [100, 100, 150, 150, 100, 100, 100, 150, 150]);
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

test('all exam prompt projections are spoiler-free; 25 math slots and 7 essay visuals resolve to eligible surfaces', () => {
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
  assert.equal(figures.length, 45);
  assert.equal(figures.filter(record => ['math', '301'].includes(record.scope)).length, 25);
  assert.equal(figures.filter(record => record.scope !== 'cs').length, 32);
  const lectureVisuals = {
    'math.hs.s03': [['curve-geometry', 173]],
    'math.hs.s04': [['unit-circle', 299]],
    'math.hs.s05': [['arc-and-inverse-trig', 487]],
    'math.hs.s06': [['sequence-series', 550]],
    'math.hs.s10': [['secant-tangent', 937]],
    'math.calc-up.s02': [['one-sided-limits', 105], ['one-sided-limits', 155]],
    'math.calc-up.s03': [['mean-value-theorem', 188]],
    'math.calc-up.s04': [['method-flows', 251]],
    'math.calc-up.s05': [['taylor-approx', 357]],
    'math.calc-up.s07': [['curve-geometry', 567]],
    'math.calc-up.s08': [['mean-value-theorem', 672]],
    'math.calc-up.s09': [['method-flows', 767]],
    'math.calc-up.s10': [['riemann-area', 860]],
    'math.calc-up.s11': [['rotation-washer', 969]],
    'math.calc-up.s12': [['arc-and-inverse-trig', 1109]],
    'math.calc-up.s13': [['ode-slope-field', 1214]],
    'math.calc-up.s14': [['ode-slope-field', 1343]],
    'math.calc-down.s01': [['gradient-and-green', 11]],
    'math.calc-down.s02': [['gradient-and-green', 108]],
    'math.calc-down.s06': [['sequence-series', 579]],
    'math.calc-down.s07': [['taylor-approx', 672]],
    'math.calc-down.s08': [['fourier-waves', 771]],
    'math.calc-down.s10': [['gradient-and-green', 996]],
    'math.linear.s01': [['linear-geometry', 5]],
    'math.linear.s04': [['linear-geometry', 300]],
    'math.linear.s07': [['linear-geometry', 553]],
    'math.prob.s02': [['prob-expectation-mle', 112]],
    'math.prob.s03': [['prob-chart-anim', 191]],
    'math.prob.s05': [['prob-expectation-mle', 427]],
    'math.prob.s06': [['prob-chart-anim', 543]],
    'math.prob.s08': [['prob-expectation-mle', 741]],
    'cs.pre.pre04': [['cs-pointers', 280]],
    'cs.pre.pre08': [['cs-twos-complement', 710]],
  };
  for (const [id, placements] of Object.entries(lectureVisuals)) {
    const doc = content.index.lessons.find(lesson => lesson.id === id).doc;
    const lesson = content.readers.get(doc).lessons.find(lesson => lesson.id === id);
    assert.deepEqual(lesson.figures.map(figure => [figure.id, figure.line]), placements, id);
  }
  for (const id of ['sequence-series', 'curve-geometry', 'prob-chart-anim',
    'taylor-approx', 'mean-value-theorem', 'arc-and-inverse-trig', 'ode-slope-field']) {
    const figure = figures.find(record => record.id === 'figure.' + id);
    assert.equal(figure.refs.lessons.length, 2);
    assert.deepEqual(figure.refs.questions, []);
  }
  for (const [id, scope, lessons] of [
    ['gradient-and-green', 'math', ['math.calc-down.s01', 'math.calc-down.s02', 'math.calc-down.s10']],
    ['fourier-waves', '301', ['math.calc-down.s08']],
    ['linear-geometry', 'math', ['math.linear.s01', 'math.linear.s04', 'math.linear.s07']],
    ['prob-expectation-mle', '301', ['math.prob.s02', 'math.prob.s05', 'math.prob.s08']],
  ]) {
    const figure = figures.find(record => record.id === 'figure.' + id);
    assert.equal(figure.scope, scope);
    assert.deepEqual(figure.refs, { lessons, questions: [] });
  }
  assert.equal(content.readers.get('en.writing').lessons.flatMap(lesson => lesson.figures).length, 4);
  assert.ok(content.collections.get('math.mock.302').review.questions[19].visuals.includes('double-integral-slices'));
  assert.match(content.readers.get('guide.route').html, /href="\.\/data\/source\/verify_math_pack\.py"/);
});

test('408 has 78 linked lessons, 110 practice prompts, and 39 written rubrics with exact totals', () => {
  const cs = [...content.collections.values()].filter(entry => entry.overview.subject === 'cs');
  const timed = cs.filter(entry => entry.overview.code);
  const practice = cs.filter(entry => !entry.overview.code);
  assert.deepEqual(practice.map(entry => entry.overview.questions.length), [20, 25, 25, 20, 20]);
  assert.deepEqual(timed.map(entry => [entry.overview.code, entry.overview.minutes, entry.overview.max2 / 2, entry.compiled.length]), [
    ['cs-diag', 45, 100, 20], ['408-1', 180, 150, 47], ['408-2', 180, 150, 47],
  ]);
  const lessons = new Map(content.index.lessons.filter(lesson => lesson.scope === 'cs').map(lesson => [lesson.id, lesson]));
  assert.equal(lessons.size, 78);
  assert.deepEqual(new Set(timed.flatMap(entry => entry.compiled.flatMap(question => question.remediate))), new Set(lessons.keys()));
  for (const [id, lesson] of lessons) {
    const data = content.readers.get(lesson.doc).lessons.find(item => item.id === id);
    assert.ok(data.brief && data.examWeight && data.steps && data.example, id);
  }
  const written = cs.flatMap(entry => entry.compiled).filter(question => question.grade.method === 'rubric');
  assert.equal(written.length, 39);
  for (const item of written) {
    assert.equal(item.grade.criteria.reduce((total, rubric) => total + rubric.max2, 0), item.max2, item.id);
  }
  for (const question of cs.flatMap(entry => entry.review.questions)) {
    for (const id of question.remediate) {
      const { doc } = lessons.get(id);
      assert.ok(question.review.includes('href="#/lectures/' + doc + '/' + id + '"'), id);
    }
  }
  assert.deepEqual(content.collections.get('cs.l0').review.questions[15].grade.criteria.at(-1).allowed2, [0, 2, 4]);
});

test('408 timed prompts contain only question material, with the mock 2 Q41 type declaration intact', () => {
  const papers = ['cs.diag', 'cs.mock.1', 'cs.mock.2'].map(id => content.collections.get(id));
  for (const entry of papers) {
    const prompt = JSON.stringify(entry.prompt);
    assert.doesNotMatch(prompt, /【(?:考点与难度|思路触发器|采分点|答案|提示卡)】|<h[2-6]>(?:快速对答案|逐题解析|得分诊断)<\/h[2-6]>|参考实现|count_equal_branches\([^)]*\)\s*\{|shortest_span\([^)]*\)\s*\{/u);
    assert.equal(entry.hints, undefined);
    assert.equal(entry.steps, undefined);
  }
  assert.match(papers[2].prompt.questions[40].prompt,
    /<code class="language-c">typedef struct Node \{ int value; struct Node \*left, \*right; \} Node;<\/code>/u);
  assert.match(papers[1].review.questions[40].work, /<code class="language-c">.*shortest_span/su);
  assert.match(papers[2].review.questions[40].work, /<code class="language-c">.*count_equal_branches/su);
  assert.match(papers[0].review.appendix, /得分诊断/);

  const source = manifest.documents.find(doc => doc.id === 'cs.mock.1');
  for (const raw of [
    '## 快速对答案\n\n| 题号 | 答案 |\n| --- | --- |\n| 1 | B |',
    '【采分点】 写出代码。',
    ['~~~c', 'int main(void) { return 0; }', '~~~'].join('\n'),
  ]) {
    const document = sourceModel({ ...source, raw }, new Map());
    assert.throws(() => assertCsExamPrompt(document, 0, raw.length), /408 考场题面包含/u);
  }
});

test('exact 13 CS lab IDs resolve to 19 lesson mounts and two review-only mounts', () => {
  const figures = pack.records.filter(record => record.kind === 'figure' && record.scope === 'cs');
  const expected = {
    'cs-pointers': ['cs.pre.pre04'],
    'cs-twos-complement': ['cs.pre.pre08'],
    'cs-circular-queue': ['cs.ds.ds02'],
    'cs-tree-mst-traversal': ['cs.ds.ds04', 'cs.ds.ds08'],
    'cs-hash-probing': ['cs.ds.ds13'],
    'cs-ieee754-float': ['cs.co.co03'],
    'cs-pipeline-hazards': ['cs.co.co12'],
    'cs-vm-cache-translation': ['cs.cross.x02', 'cs.co.co07', 'cs.os.os11'],
    'cs-cpu-scheduling-pv': ['cs.os.os04', 'cs.os.os06'],
    'cs-page-replacement': ['cs.os.os12'],
    'cs-cidr-routing': ['cs.net.net07'],
    'cs-tcp-congestion': ['cs.net.net09', 'cs.net.net10'],
    'cs-sorting-bars': ['cs.ds.ds14', 'cs.ds.ds15'],
  };
  assert.deepEqual(Object.fromEntries(figures.map(figure => [figure.id.slice(7), figure.refs.lessons])), expected);
  for (const [id, lessonIds] of Object.entries(expected)) {
    for (const lessonId of lessonIds) {
      const lesson = content.index.lessons.find(item => item.id === lessonId);
      const reader = content.readers.get(lesson.doc).lessons.find(item => item.id === lessonId);
      assert.ok(reader.figures.some(figure => figure.id === id && figure.line === lesson.line && figure.isCs));
    }
  }
  const mock = content.collections.get('cs.mock.1');
  assert.deepEqual(mock.review.questions[0].visuals, ['cs-hash-probing']);
  assert.deepEqual(mock.review.questions[43].visuals, ['cs-vm-cache-translation']);
  assert.doesNotMatch(JSON.stringify(mock.prompt), /cs-(?:hash-probing|vm-cache-translation)/);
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

test('verification manifest independently pins all three original Python files', () => {
  assert.deepEqual(manifest.validators.map(item => item.sha256), [
    'c330f279f6fd2946ccef5d72f0603f7dfa6d9f6ebeae8358f06d5ea1382f3c41',
    'a23f47ebc3c1e5ce7a3bb714a7c77d3ea6e2a59b514d71b133190f588415b8c3',
    'd8051b882057a70d9a2ebede80479e7d1f8fb2e14e46e55d1fd274f2eb081e58',
  ]);
});
