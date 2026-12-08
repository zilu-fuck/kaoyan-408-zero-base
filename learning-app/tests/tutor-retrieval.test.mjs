import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import katex from 'katex';
import { searchTextBlocks } from '../scripts/content/markdown.mjs';
import { formatHandwrittenTex } from '../scripts/content/handwritten-tex.mjs';
import { safeTutorHref } from '../src/tutor/links.ts';
import { retrieveTutorChunks } from '../src/tutor/retrieval.ts';

const read = path => readFileSync(new URL(path, import.meta.url));
const searchBytes = read('../public/data/search-index.json');
const search = JSON.parse(searchBytes);
const index = JSON.parse(read('../public/data/index.json'));
const workshop = JSON.parse(read('../public/data/workshop.json'));
const context = { track: { math: '301', english: '201' }, examLocked: false };
const exactFields = ['excerpt', 'href', 'id', 'kind', 'scope', 'subtitle', 'terms', 'title'];

test('the compact search index covers every lecture, formula row, workshop card and practice prompt', () => {
  assert.equal(search.version, 1);
  assert.ok(searchBytes.length <= 650_000);
  assert.equal(search.entries.length, 882);
  assert.equal(index.lessons.length, 200);
  assert.equal(search.entries.filter(row => row.scope === 'cs' && row.kind === 'practice').length, 110);
  const lessons = new Map(index.lessons.map(lesson => [lesson.id, lesson]));
  const levels = index.collections.filter(collection => !collection.code);
  const practice = new Map(levels.flatMap(collection => collection.questions.map(question => [question.id, collection.id])));
  const vocabulary = new Set(workshop.words.map(item => item.id));
  const roots = new Set(workshop.roots.map(item => item.id));
  const senses = new Set(workshop.senses.map(item => item.id));
  const examples = new Map(workshop.sentences.filter(sentence => sentence.group === 'lecture').map(item => [item.id, item.number]));
  const formulaLines = { math: new Set(), cs: new Set() };
  const templateLines = new Set();

  for (const row of search.entries) {
    assert.deepEqual(Object.keys(row).sort(), exactFields, row.id);
    assert.ok(row.title && row.subtitle && row.excerpt && Array.isArray(row.terms), row.id);
    assert.ok(safeTutorHref(row.href), row.href);
    if (row.kind === 'lesson') {
      const lesson = lessons.get(row.id);
      assert.equal(row.href, `#/lectures/${lesson.doc}/${row.id}`);
      assert.equal(row.scope, lesson.scope);
      lessons.delete(row.id);
    } else if (row.kind === 'practice') {
      assert.equal(row.href, `#/practice/${practice.get(row.id)}/${row.id}`);
      practice.delete(row.id);
    } else if (row.kind === 'sentence') {
      assert.equal(row.href, `#/workshop/sentences/lecture/${examples.get(row.id)}`);
      examples.delete(row.id);
    } else if (row.kind === 'formula') {
      const [path, provenance] = row.href.split('?');
      assert.equal(provenance, 'pack=' + index.packId);
      const line = Number(path.split('/').at(-1).slice(1));
      if (row.scope === 'cs') {
        assert.equal(row.id, 'cs.ref.row-' + line);
        assert.match(path, /^#\/lectures\/cs\.ref\/cs\.ref\.ref0[1-4]\/l\d+$/u);
        formulaLines.cs.add(line);
      } else {
        assert.equal(row.id, 'math.formulas.row-' + line);
        assert.match(path, /^#\/lectures\/math\.formulas\/math\.formulas\.s\d+\/l\d+$/u);
        formulaLines.math.add(line);
      }
    } else if (row.kind === 'template') {
      const [path, provenance] = row.href.split('?');
      assert.equal(provenance, 'pack=' + index.packId);
      const line = Number(path.split('/').at(-1).slice(1));
      assert.equal(row.id, 'cs.ref.template-' + line);
      assert.equal(row.scope, 'cs');
      assert.match(path, /^#\/lectures\/cs\.ref\/cs\.ref\.ref0[5-9]\/l\d+$/u);
      templateLines.add(line);
    } else {
      const bucket = { word: vocabulary, root: roots, sense: senses }[row.kind];
      assert.ok(bucket.delete(row.id), row.id);
      assert.match(row.href, /^#\/lectures\/en\.vocab\/en\.vocab\.s\d+\/l\d+$/u);
    }
  }
  assert.equal(formulaLines.math.size, 80);
  assert.equal(formulaLines.cs.size, 30);
  assert.equal(templateLines.size, 5);
  for (const bucket of [lessons, practice, examples, vocabulary, roots, senses]) assert.equal(bucket.size, 0);
});

test('no timed paper data are indexed, and every practice excerpt comes only from the source question stem', () => {
  const pack = JSON.parse(read('../generated/pack.json'));
  const documents = new Map(pack.documents.map(document => [document.id, document.raw]));
  const fragments = new Map(pack.fragments.map(fragment => [fragment.id, fragment]));
  const records = new Map(pack.records.map(record => [record.id, record]));
  for (const row of search.entries) {
    assert.doesNotMatch(row.id, /\.(?:mock|diag)(?:\.|$)/u);
    assert.doesNotMatch(row.href, /#\/exam|\.mock\.|\.diag(?:\/|$)/u);
    if (row.kind !== 'practice') continue;
    assert.doesNotMatch(row.excerpt, /【(?:答案|采分点|提示卡|一步不跳的完整演算)】|P\d+\s*[中英][：:]/u);
    const question = records.get(row.id);
    const prompt = question.fields.prompt.flatMap(id => {
      const { doc, phase, start, end } = fragments.get(id);
      assert.equal(phase, 'prompt');
      assert.match(doc, /^(?:(?:math|en)\.l[0-3]|cs\.l[0-4])$/u);
      return searchTextBlocks(documents.get(doc).slice(start, end));
    }).join(' ');
    assert.ok(prompt.startsWith(row.excerpt.replace(/…$/u, '')), row.id);
  }
});

test('cross-chapter queries rank the relevant lesson first with source-backed math and grammar excerpts', () => {
  for (const [query, id, evidence] of [
    ['二倍角公式', 'math.hs.s04', /\\sin\(2x\)=2\\sin x\\cos x/u],
    ['诱导公式', 'math.hs.s04', /倍数是奇数还是偶数，再按象限检查符号/u],
    ['裂项', 'math.hs.s02', /\\dfrac\{1\}\{k\}-\\dfrac\{1\}\{k\+1\}/u],
    ['左右极限是怎么回事', 'math.calc-up.s02', /两支箭头指向的高度/u],
    ['定语从句怎么切', 'en.grammar.s06', /先行词.*定语从句/u],
    ['relative clause', 'en.grammar.s06', /the note that she wrote/u],
    ['拉格朗日', 'math.calc-up.s08', /在闭区间连续，在开区间可导/u],
    ['拉格朗日乘子法', 'math.calc-down.s03', /\\nabla f=\\lambda\\nabla g/u],
    ['贝叶斯', 'math.prob.s01', /\\frac\{45\}\{143\}/u],
    ['穿线换序', 'math.calc-down.s04', /固定横坐标 \$x\$/u],
    ['特征值与对角化', 'math.linear.s06', /特征向量/u],
  ]) {
    const matches = retrieveTutorChunks(query, search, context);
    assert.ok(matches.length >= 1 && matches.length <= 3, query);
    assert.equal(matches[0].id, id, query);
    assert.match(matches[0].excerpt, evidence, query);
  }
  assert.equal(retrieveTutorChunks('定语从句怎么切', search, context).length, 3);
  assert.deepEqual(retrieveTutorChunks('葡萄黑洞火星', search, context), []);
});

test('formula spellings, English lookup and scope match work without a network', () => {
  assert.equal(retrieveTutorChunks('sin(2x)', search, context)[0].id, 'math.hs.s04');
  assert.equal(retrieveTutorChunks('用 $f(b)-f(a)=f\'(c)(b-a)$', search, context)[0].id, 'math.calc-up.s08');
  const core = search.entries.find(row => row.kind === 'word' && row.title === 'hypothesis');
  assert.ok(core);
  assert.equal(retrieveTutorChunks('hypothesis', search, context)[0].id, core.id);

  const track = { math: '302', english: '204' };
  const mathTwo = { ...context, track };
  assert.ok(retrieveTutorChunks('把余弦展开', search, mathTwo).every(row => row.scope !== '301'));
  assert.equal(retrieveTutorChunks('Bayes theorem', search, mathTwo)[0].scope, '301');
  assert.equal(retrieveTutorChunks('傅里叶级数', search, mathTwo)[0].id, 'math.calc-down.s08');
  assert.equal(retrieveTutorChunks('写图表作文', search, mathTwo)[0].scope, '204');
  const forbiddenIndex = { get entries() { assert.fail('考场锁定后不应读取索引'); } };
  assert.deepEqual(retrieveTutorChunks('倍角', forbiddenIndex, { ...context, examLocked: true }), []);
});

test('search excerpts never truncate an embedded TeX formula', () => {
  let count = 0;
  for (const row of search.entries) {
    assert.equal((row.excerpt.match(/(?<!\\)\$/gu)?.length ?? 0) % 2, 0, row.id);
    for (const [, tex] of row.excerpt.matchAll(/\$((?:\\.|[^$\\])+)\$/gu)) {
      count++;
      assert.doesNotThrow(() => katex.renderToString(formatHandwrittenTex(tex), { throwOnError: true, strict: 'ignore' }), row.id);
    }
  }
  assert.ok(count > 1_000);
});
