import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { groupLessonBlocks, standaloneLessonLabel } from '../src/reader/lesson-groups.ts';
import { isLegacyLineVersion, remapLessonLine } from '../src/reader/lesson-lines.ts';
import legacy from '../content/pilot-legacy-lines.json' with { type: 'json' };

const read = name => JSON.parse(readFileSync(new URL(`../public/data/${name}.json`, import.meta.url), 'utf8'));
const load = doc => read(`lectures/${doc}`).lessons;
const pilot = ['math.hs', 'math.calc-up', 'cs.pre'].flatMap(load);
const lesson = id => pilot.find(item => item.id === id);
const kindAndLines = groups => groups.map(group => [group.kind, group.blocks.map(block => block.line)]);

test('all 34 pilot sections keep their original blocks and separate the problem, solution and pitfalls', () => {
  assert.equal(pilot.length, 34);
  for (const entry of pilot) {
    const groups = groupLessonBlocks(entry.sections);
    const sections = entry.sections.filter(block => block.step === 'steps' || block.step === 'example');
    const groupedBlocks = groups.flatMap(group => group.blocks);
    assert.equal(groupedBlocks.length, sections.length, entry.id);
    groupedBlocks.forEach((block, i) => assert.equal(block, sections[i], entry.id));
    assert.equal(groups.filter(group => group.kind === 'question').length, 1, entry.id);
    assert.ok(groups.findIndex(group => group.kind === 'solution') > groups.findIndex(group => group.kind === 'question'), entry.id);
    assert.equal(groups.at(-1).kind, 'pitfalls', entry.id);
  }
});

test('function lesson reveals actions and all four solution phases without splitting equations', () => {
  const groups = groupLessonBlocks(lesson('math.calc-up.s01').sections);
  assert.deepEqual(kindAndLines(groups), [
    ['steps', [15, 17, 19, 23]], ['steps', [25, 27, 29]], ['steps', [31, 33]],
    ['question', [37, 39, 41, 43, 46]], ['solution', [48, 50, 52, 54, 58, 60, 64, 66, 68]],
    ['solution', [70, 72, 74, 78, 80]], ['solution', [82, 84, 86, 88]],
    ['solution', [90, 92, 94, 96, 98]], ['pitfalls', [100, 102]],
  ]);
  assert.equal(groups[0].label, '第1步 找能放进去的数');
  assert.deepEqual(groups.filter(group => group.kind === 'solution').map(group => group.label),
    ['找能输入的数', '找换行的位置', '送入 2', '送入 5']);
});

test('pointer lesson leaves C code with its problem and reveals the two calls separately', () => {
  const groups = groupLessonBlocks(lesson('cs.pre.pre04').sections);
  const question = groups.find(group => group.kind === 'question');
  assert.match(question.blocks.at(-1).html, /^<pre[^>]+l333/);
  assert.match(question.blocks.at(-1).html, /add_copy[\s\S]+add_at/u);
  assert.deepEqual(groups.filter(group => group.kind === 'solution').map(group => group.label), ['第一次调用', '第二次调用']);
  assert.equal(groups.at(-1).blocks[0].line, 381);
});

test('the rewritten circular queue lesson reveals its four operations, exercise and pitfalls intact', () => {
  const entry = load('cs.ds').find(item => item.id === 'cs.ds.ds02');
  const groups = groupLessonBlocks(entry.sections);
  assert.deepEqual(groups.map(group => group.kind),
    ['steps', 'steps', 'steps', 'steps', 'question', 'solution', 'solution', 'solution', 'pitfalls']);
  assert.equal(groups[2].label, '第3步 在圆桌上放两张指路牌');
  assert.equal(groups[6].label, '绕圆桌数座位');
  assert.deepEqual(groups.flatMap(group => group.blocks), entry.sections.filter(block => ['steps', 'example'].includes(block.step)));
});

test('unmarked blocks stay intact and embedded bold text does not create a new solution group', () => {
  const steps = [
    { step: 'steps', line: 5, html: '<p>先补齐条件。</p>' },
    { step: 'steps', line: 7, html: '<div class="math-scroll">式子</div>' },
    { step: 'steps', line: 11, html: '<p>然后代入。</p>' },
  ];
  const example = [
    { step: 'example', line: 15, html: '<p><strong>题目</strong></p>' },
    { step: 'example', line: 17, html: '<p>求值。</p>' },
    { step: 'example', line: 19, html: '<p><strong>解答</strong></p>' },
    { step: 'example', line: 21, html: '<p><strong>换元</strong> 后再 <strong>验根</strong></p>' },
    { step: 'example', line: 23, html: '<ul><li>先验原式。</li></ul>' },
  ];
  assert.equal(standaloneLessonLabel(example[3].html), undefined);
  assert.deepEqual(kindAndLines(groupLessonBlocks([...steps, ...example])), [
    ['steps', [5, 7, 11]], ['question', [15, 17]], ['solution', [19, 21]], ['pitfalls', [23]],
  ]);
  assert.deepEqual(kindAndLines(groupLessonBlocks([example[1], example[3], example[4]])), [
    ['example', [17, 21]], ['pitfalls', [23]],
  ]);
  assert.deepEqual(kindAndLines(groupLessonBlocks([example.at(-1)])), [['example', [23]]]);
});

test('legacy coordinates go to the same part of the rewritten lesson and preserve new lines and other documents', () => {
  assert.equal(remapLessonLine(lesson('math.hs.s02'), 50), 108);
  assert.equal(remapLessonLine(lesson('math.hs.s02'), 42), 90);
  assert.equal(remapLessonLine(lesson('math.hs.s02'), 108), 108);
  assert.equal(remapLessonLine(lesson('math.calc-up.s01'), 23), 37);
  assert.equal(remapLessonLine(lesson('cs.pre.pre04'), 132), 315);
  assert.equal(remapLessonLine({ id: 'en.grammar.s02', line: 33 }, 50), 50);
  assert.equal(remapLessonLine(lesson('math.hs.s02'), 50, legacy.beforeRewrite.fullPackId), 50);
  assert.ok(isLegacyLineVersion());
  assert.ok(isLegacyLineVersion(legacy.fullPackId));
  assert.ok(isLegacyLineVersion(legacy.mathEnglishPackId));
  assert.ok(isLegacyLineVersion(legacy.beforeRewrite.fullPackId));
  assert.ok(isLegacyLineVersion(legacy.beforeRewrite.mathEnglishPackId));
  assert.equal(isLegacyLineVersion(read('index').packId), false);
});

test('bookmarks for all 101 newly rewritten sections keep the teaching step and exact reference rows', () => {
  const activePack = read('index').packId;
  const priorPack = legacy.beforeRewrite.fullPackId;
  const steps = ['brief', 'examWeight', 'steps', 'example'];
  let total = 0;
  for (const [id, data] of Object.entries(legacy.beforeRewrite.documents)) {
    const current = load(id);
    assert.equal(current.length, data.sections.length, id);
    for (const [i, entry] of current.entries()) {
      const [heading, ...markers] = data.sections[i];
      assert.equal(remapLessonLine(entry, heading, priorPack), entry.line, entry.id);
      for (const [j, marker] of markers.entries()) {
        const currentBlock = entry.sections.find(block => block.step === steps[j]);
        assert.equal(remapLessonLine(entry, marker, priorPack), currentBlock.line, entry.id);
      }
      const lastLine = (data.sections[i + 1]?.[0] ?? data.lastLine + 1) - 1;
      for (const [line, target] of Object.entries(data.anchors ?? {})) {
        const oldLine = Number(line);
        if (oldLine < heading || oldLine > lastLine) continue;
        assert.equal(remapLessonLine(entry, oldLine, priorPack), target, entry.id);
        assert.equal(remapLessonLine(entry, target, activePack), target, entry.id);
        assert.ok([entry.brief, entry.examWeight, entry.steps, entry.example].some(html => html.includes('id="l' + target + '"')), entry.id);
      }
      total++;
    }
  }
  assert.equal(total, 101);
});
