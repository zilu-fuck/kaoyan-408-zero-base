import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import katex from 'katex';
import { formatHandwrittenTex } from '../scripts/content/handwritten-tex.mjs';
import { buildEnglishSentences, createEnglishGame, englishPairsInRound } from '../src/arcade/games/english.ts';
import { createMathRun, currentMathCard, MATH_CARD_TIME, mathCards, mathCardsFor, mathGame, mathMethodsFor, mathTimerRunning,
  stepMath } from '../src/arcade/games/math.ts';
import { applyArcadeAction, gameMedal, levelStars } from '../src/arcade/progress.ts';
import { emptyArcadeProgress } from '../src/arcade/storage.ts';

const readData = async path => JSON.parse(await readFile(new URL(`../public/data/${path}.json`, import.meta.url), 'utf8'));
const [index, workshop] = await Promise.all([readData('index'), readData('workshop')]);
const lessons = new Map(index.lessons.map(lesson => [lesson.id, lesson]));
const questions = new Map(index.collections.flatMap(owner => owner.questions.map(question => [question.id, { owner, question }])));
const lectureRoute = id => `#/lectures/${lessons.get(id)?.doc}/${id}`;
const practiceRoute = id => `#/practice/${questions.get(id)?.owner.id}/${id}`;
const day = '2026-12-07';

function play(progress, game, level, variant, definition, board = definition.create(level, 71, variant)) {
  progress.run = {
    id: `${game}-${level}`, ruleVersion: 1, game, level, variant, seed: 71, step: 0,
    board, hearts: 3, assisted: false, short: false, elapsedMs: 0, status: 'playing',
  };
  return (action, elapsed = 0) => {
    const { id, step } = progress.run;
    return applyArcadeAction(progress, { id, step }, definition, action, elapsed, day);
  };
}

const tex = String.raw;
const mathExpected = {
  Q1: ['U04', 'factor', ['6']],
  Q2: ['U04', 'conjugate', ['1/4']],
  Q3: ['U04', 'trig-limit', ['3/2']],
  Q11: ['U04', 'verify-lhopital', ['1']],
  Q4: ['U02', 'match-values', ['a=3']],
  Q5: ['U06', 'difference-quotient', ["f'(1)=5"]],
  U04: ['U04', 'take-log', ['e^0=1'], 312],
  U05: ['U05', 'expand-second-order', ['1/2'], 419],
  Q12: ['U09', 'integrate-terms', ['2x^3-2x^2+3x+C']],
  Q13: ['U10', 'antiderivative', ['10']],
  Q14: ['U09', 'substitute-bounds', ['15/4']],
  Q15: ['U09', 'parts-lower-degree', ['1']],
  Q16: ['U11', 'split-zero', ['5/2']],
  Q21: ['D04', 'inner-x', ['4']],
  Q22: ['D04', 'triangle-y', ['4/3']],
  Q23: ['D05', 'polar-jacobian', [tex`2\pi`]],
  Q24: ['D06', 'geometric', ['15/2']],
  Q25: ['D07', 'test-endpoints', ['[-1,3)']],
  Q27: ['D10', 'arc-length', [tex`4\sqrt{2}`]],
  Q29: ['D11', 'surface-area', [tex`2\sqrt{6}`]],
  B1: ['U05', 'expand-second-order', ['9/2']],
  B4: ['U10', 'split-zero', ['8/3']],
  B17: ['U09', 'recurrence-parts', [tex`J_n=e^2/2-\frac{n}{2}J_{n-1}`, tex`J_2=(e^2-1)/4`, tex`J_3=(e^2+3)/8`]],
  B20: ['D04', 'cubic-boundaries', ['16/35']],
};
const commonMathDecks = [
  ['Q1', 'Q2', 'Q3', 'Q11'], ['Q4', 'Q5', 'U04', 'U05'], ['Q12', 'Q13', 'Q14', 'Q15'], ['Q16', 'Q21', 'Q22', 'Q23'],
];
const mathFinal = { '301': ['Q24', 'Q25', 'Q27', 'Q29'], '302': ['B1', 'B4', 'B17', 'B20'] };
const ids = cards => cards.map(card => card.id).sort();
const seeds = [0, 71, 22_203, 0x498ac341, 0xffffffff];

function canonicalTex(source) {
  return formatHandwrittenTex(source).replace(/\s|\\left|\\right/gu, '')
    .replace(/\\[dt]?frac(?:\{([^}]+)\}|([\w]))(?:\{([^}]+)\}|([\w]))/gu,
      (_, numerator, shortNumerator, denominator, shortDenominator) => `(${numerator ?? shortNumerator})/(${denominator ?? shortDenominator})`)
    .replace(/\\sqrt([\d])/gu, '\\sqrt{$1}');
}

function sameTex(actual, expected, label) {
  assert.deepEqual(actual.map(canonicalTex), expected.map(canonicalTex), label);
}

function mathChoose(methodId, elapsed = 0) { return { type: 'choose', methodId, elapsed }; }
function mathNext(elapsed = 0) { return { type: 'next', elapsed }; }

test('数学 · 24 张牌，四关通用，第五关每卷恰有四张专属牌', () => {
  assert.equal(mathGame.levels.length, 5);
  assert.equal(mathCards.length, 24);
  assert.deepEqual(ids(mathCards), Object.keys(mathExpected).sort());
  for (const mathCode of ['301', '302']) {
    const decks = [...commonMathDecks, mathFinal[mathCode]];
    assert.deepEqual(ids(mathCardsFor(mathCode)), decks.flat().sort());
    assert.equal(mathCardsFor(mathCode).length, 20);
    for (const [slot, expected] of decks.entries()) assert.deepEqual(ids(mathCardsFor(mathCode, slot + 1)), [...expected].sort());
  }
  assert.equal(mathCardsFor('302').filter(card => mathFinal['301'].includes(card.id)).length, 0);
  assert.deepEqual(ids(mathCardsFor('302', 4)).filter(id => ['Q21', 'Q22', 'Q23'].includes(id)), ['Q21', 'Q22', 'Q23']);
});

test('数学 · 每张四个不同方法、只有一个达成指定目标，换种子只换位置', () => {
  for (const [mathCode, decks] of Object.entries(mathFinal)) {
    for (const [slot, expectedIds] of [...commonMathDecks, decks].entries()) {
      const level = slot + 1;
      for (const seed of seeds) {
        let board = mathGame.create(level, seed, { mathCode });
        const dealt = [];
        for (let position = 0; position < 4; position++) {
          const card = currentMathCard(board);
          dealt.push(card.id);
          const correct = mathExpected[card.id][1];
          assert.equal(card.correctMethod, correct, card.id);
          const methods = mathMethodsFor(card, seed);
          assert.equal(methods.length, 4, card.id);
          assert.equal(new Set(methods.map(method => method.id)).size, 4, card.id);
          assert.equal(new Set(methods.map(method => `${method.label} ${method.tex ?? ''}`.trim())).size, 4, card.id);
          assert.deepEqual(methods, mathMethodsFor(card, seed), card.id);
          assert.deepEqual(ids(methods), ids(card.methods), card.id);
          for (const method of methods) {
            const turn = stepMath(level, board, mathChoose(method.id));
            if (method.id === correct) {
              assert.equal(turn.kind, 'advance', card.id);
              assert.equal(turn.state.phase, 'solved', card.id);
            } else {
              assert.equal(turn.kind, 'mistake', `${card.id} ${method.id}`);
              assert.equal(turn.state.phase, 'play', card.id);
              assert.ok(method.reason?.length > 6, `${card.id} ${method.id}`);
              assert.equal(turn.message, method.reason, `${card.id} ${method.id}`);
            }
          }
          board = stepMath(level, stepMath(level, board, mathChoose(correct)).state, mathNext()).state;
        }
        assert.deepEqual(dealt.sort(), [...expectedIds].sort(), `${mathCode} L${level} ${seed}`);
        assert.equal(board.phase, 'complete');
      }
    }
  }
  for (const card of mathCards) {
    assert.ok(new Set(seeds.map(seed => mathMethodsFor(card, seed).map(method => method.id).join(' '))).size > 1, card.id);
  }
});

test('数学 · 全部精确值、换元后真实边界和根式变形经手写格式与 KaTeX 编译', () => {
  for (const card of mathCards) {
    sameTex(card.result, mathExpected[card.id][2], card.id);
    assert.ok(card.tex.length && card.transformed.length, card.id);
    assert.notDeepEqual(card.transformed, card.tex, card.id);
    for (const formula of [...card.tex, ...card.transformed, ...card.result, ...card.methods.flatMap(method => method.tex ?? [])]) {
      const handwritten = formatHandwrittenTex(formula);
      const html = katex.renderToString(handwritten, { throwOnError: true, trust: false, strict: 'ignore', output: 'htmlAndMathml' });
      assert.match(html, /class="katex-mathml"/u, `${card.id} ${formula}`);
      assert.doesNotMatch(html, /katex-error/u, `${card.id} ${formula}`);
    }
  }
  const card = id => mathCards.find(card => card.id === id);
  assert.match(card('Q2').transformed.join(''), /1\/\(\\sqrt\{4\+x\}\+2\)/u);
  assert.match(card('Q14').tex.join(''), /\\int_0\^1/u);
  assert.match(card('Q14').transformed.join(''), /\\int_1\^2\s*u\^3/u);
  assert.match(card('Q23').transformed.join(''), /r\^3.*\\theta/u);
  const alternative = card('Q1').methods.find(method => method.id === 'differentiate');
  assert.match(alternative.reason, /洛必达可以求值.*恒等变形/u);
});

test('数学 · 24 处讲义和 22 个题目 ID 均解析到原内容，两则例题直达新版题目', async () => {
  const [up, down, common, variants] = await Promise.all([
    readData('lectures/math.calc-up'), readData('lectures/math.calc-down'), readData('prompt/math.l1'), readData('prompt/math.mock.302'),
  ]);
  let questionCount = 0;
  for (const card of mathCards) {
    const [ref, , , line] = mathExpected[card.id];
    const library = ref.startsWith('U') ? up : down;
    const expectedLesson = `${library.id}.s${ref.slice(1)}`;
    assert.equal(card.lecture.id, expectedLesson, card.id);
    assert.equal(card.lecture.line, line, card.id);
    assert.equal(lessons.get(expectedLesson)?.doc, library.id, card.id);
    const lesson = library.lessons.find(item => item.id === expectedLesson);
    assert.ok(lesson, card.id);
    if (line !== undefined) {
      assert.match(library.html, new RegExp(`(?:id="l|data-line=")${line}"`, 'u'), card.id);
      const section = lesson.sections.find(block => block.step === 'example' && block.line === line);
      assert.match(section?.html ?? '', /<strong>题目<\/strong>/u, card.id);
    }
    const number = card.id.slice(1);
    if (card.id.startsWith('U')) {
      assert.equal(card.questionId, undefined, card.id);
      continue;
    }
    const bank = card.id.startsWith('B') ? variants : common;
    const expectedQuestion = (bank === variants ? 'math.mock.302.q' : 'math.l1.q') + number;
    assert.equal(card.questionId, expectedQuestion, card.id);
    assert.ok(questions.has(expectedQuestion), card.id);
    assert.ok(bank.questions.some(question => question.id === expectedQuestion), card.id);
    questionCount++;
  }
  assert.equal(questionCount, 22);
});

test('数学 · 恢复与老师上下文先过滤卷种，数二变式传实际题干', async () => {
  const modified = {
    B1: [tex`e^{3x}-1-3x`, tex`e^{2x}-1-2x`], B4: [tex`x-2`, tex`x|x-1|`],
    B17: [tex`J_n`, tex`I_n`], B20: [tex`y=x^3`, tex`y=x^2`],
  };
  const original = await readData('prompt/math.mock.302');
  const variant = { mathCode: '302' };
  for (const seed of seeds) {
    const wrongVolume = mathGame.create(5, seed, { mathCode: '301' });
    assert.equal(mathGame.canResume(5, wrongVolume, variant), false);
    let board = JSON.parse(JSON.stringify(mathGame.create(5, seed, variant)));
    for (let position = 0; position < 4; position++) {
      assert.equal(mathGame.canResume(5, board, variant), true);
      const card = currentMathCard(board);
      const [replacement, before] = modified[card.id];
      const recap = mathGame.recap(5, board);
      assert.deepEqual(recap.lectures, [card.lecture]);
      assert.deepEqual(recap.questions, [card.questionId]);
      assert.ok(recap.tutorPrompt.includes(replacement), card.id);
      assert.ok(!recap.tutorPrompt.includes(before), card.id);
      assert.ok(original.questions.find(question => question.id === card.questionId).prompt.includes(before), card.id);
      assert.doesNotMatch(JSON.stringify(recap), /math\.l1\.q(?:24|25|27|29)|math\.calc-down\.s(?:06|07|10|11)/u);
      assert.equal(recap.userAnswer, undefined);
      const wrong = card.methods.find(method => method.id !== card.correctMethod);
      const miss = stepMath(5, board, mathChoose(wrong.id));
      assert.equal(mathGame.recap(5, miss.state).userAnswer, wrong.label);
      board = stepMath(5, stepMath(5, board, mathChoose(card.correctMethod)).state, mathNext()).state;
    }
  }
});

test('数学 · 标准和舒缓模式首次全中均按 10 / 20 / 30 / 40 加分并获 3 星', () => {
  for (const [mode, mathCode] of [['standard', '301'], ['calm', '302']]) {
    const progress = emptyArcadeProgress();
    const act = play(progress, 'math', 5, { mathCode }, mathGame, createMathRun(5, 71, mathCode, mode));
    for (const [cursor, score] of [10, 30, 60, 100].entries()) {
      const card = currentMathCard(progress.run.board);
      const elapsed = mode === 'standard' ? (cursor + 1) * 9_000 : (cursor + 1) * 20_000;
      assert.equal(mathTimerRunning(progress.run.board), mode === 'standard');
      assert.equal(act(mathChoose(card.correctMethod, elapsed), elapsed), 'hit');
      assert.equal(progress.run.board.score, score);
      assert.equal(progress.run.board.streak, cursor + 1);
      assert.equal(progress.run.hearts, 3);
      assert.equal(mathTimerRunning(progress.run.board), false);
      assert.equal(act(mathNext(elapsed), elapsed), cursor === 3 ? 'clear' : undefined);
    }
    assert.equal(progress.run.status, 'cleared');
    assert.equal(progress.run.stars, 3);
    assert.deepEqual(progress.mathFinal, { [mathCode]: 3 });
    assert.equal(levelStars(progress, 'math', 5), 3);
  }
});

test('数学 · 第十秒超时、错牌与重按共用一次扣心，正确复位后启动下一张', () => {
  const progress = emptyArcadeProgress();
  const act = play(progress, 'math', 1, { mathCode: '301' }, mathGame);
  const first = currentMathCard(progress.run.board);
  assert.equal(MATH_CARD_TIME, 10_000);
  assert.equal(act(mathChoose(first.correctMethod, 9_999)), 'hit');
  assert.deepEqual([progress.run.board.score, progress.run.board.streak], [10, 1]);
  act(mathNext(10_000));
  assert.equal(progress.run.board.deadline, 20_000);
  const second = currentMathCard(progress.run.board);
  const wrong = second.methods.find(method => method.id !== second.correctMethod);
  const beforeTimeout = structuredClone(progress);
  assert.equal(act({ type: 'timeout', elapsed: 19_999 }), undefined);
  assert.deepEqual(progress, beforeTimeout);
  assert.equal(act({ type: 'timeout', elapsed: 20_000 }), 'miss');
  assert.match(progress.run.feedback.message, /10 秒/u);
  assert.equal(progress.run.board.streak, 0);
  assert.equal(progress.run.hearts, 2);
  assert.equal(act({ type: 'timeout', elapsed: 30_000 }), undefined);
  assert.equal(act(mathChoose(wrong.id, 30_100)), undefined);
  assert.equal(progress.run.feedback.message, wrong.reason);
  assert.equal(act(mathChoose(wrong.id, 30_200)), undefined);
  assert.equal(progress.run.hearts, 2);
  assert.equal(act(mathChoose(second.correctMethod, 30_300)), 'hit');
  assert.equal(progress.run.board.score, 10);
  assert.equal(act(mathChoose(second.correctMethod, 30_400)), undefined);
  assert.equal(progress.run.board.score, 10);
  act(mathNext(30_500));
  assert.equal(progress.run.board.deadline, 40_500);
  assert.equal(progress.run.board.struck, false);
  assert.equal(act(mathChoose(currentMathCard(progress.run.board).correctMethod, 30_600)), 'hit');
  assert.equal(progress.run.board.score, 20);
});

test('数学 · 舒缓关闭时限但照常判错，数一数二分开保存且总星取较高值', () => {
  const progress = emptyArcadeProgress();
  const act = play(progress, 'math', 5, { mathCode: '301' }, mathGame);
  act({ type: 'mode', mode: 'calm', elapsed: 4_000 });
  assert.equal(mathTimerRunning(progress.run.board), false);
  assert.equal(act({ type: 'timeout', elapsed: 20_000 }), undefined);
  assert.equal(progress.run.hearts, 3);
  const first = currentMathCard(progress.run.board);
  assert.equal(act(mathChoose(first.methods.find(method => method.id !== first.correctMethod).id, 21_000)), 'miss');
  assert.equal(progress.run.hearts, 2);
  for (let i = 0; i < 4; i++) {
    act(mathChoose(currentMathCard(progress.run.board).correctMethod, 22_000));
    act(mathNext(22_001));
  }
  assert.deepEqual(progress.mathFinal, { '301': 2 });
  const solve302 = play(progress, 'math', 5, { mathCode: '302' }, mathGame);
  for (let i = 0; i < 4; i++) {
    solve302(mathChoose(currentMathCard(progress.run.board).correctMethod, 1_000));
    solve302(mathNext(1_001));
  }
  assert.deepEqual(progress.mathFinal, { '301': 2, '302': 3 });
  assert.equal(levelStars(progress, 'math', 5), 3);
  assert.ok(!progress.stars.math || !Object.hasOwn(progress.stars.math, 5));
});

const english = createEnglishGame(workshop.sentences);
const sentences = buildEnglishSentences(workshop.sentences);
const bySentenceId = new Map(sentences.map(item => [item.id, item]));
const cutTable = [
  { lecture: ['12', '12', '12', '12', '2'], practice: ['12', '1', '12', '12', '12'], count: 18 },
  { lecture: ['13', '13', '13', '13', '12'], practice: ['1', '12', '12*', '12', '134'], count: 20 },
  { lecture: ['2', '1', '12', '16', '123'], practice: ['1', '12', '13', '1', '15'], count: 17 },
  { lecture: ['123*', '13', '14', '13', '126'], practice: ['12', '13', '1', '12', '14'], count: 21 },
];
const emphasisThat = { L16: 110, P8: 78 };
const roundFor = pair => Math.ceil(pair / 5);
const span = ({ start, end }) => ({ start, end });
const overlaps = (a, b) => a.start < b.end && b.start < a.end;

function correctCut(item, target) {
  if (target.kind === 'emphasis') return { kind: 'restore-emphasis' };
  const piece = item.pieces.find(piece => piece.targetId === target.id && piece.interactive);
  assert.ok(piece, `${item.id} ${target.id} has no playable word`);
  return { kind: 'cut', at: piece.start };
}

function openSentence(id) {
  const item = bySentenceId.get(id);
  const pair = item.sentence.number;
  const level = roundFor(pair);
  let board = english.create(level, 0, { pair });
  if (item.sentence.group === 'practice') {
    const lecture = bySentenceId.get(`L${pair}`);
    for (const target of lecture.targets) board = english.step(level, board, correctCut(lecture, target)).state;
    assert.equal(board.sentenceDone, true, lecture.id);
    board = english.step(level, board, { kind: 'next-sentence' }).state;
  }
  assert.equal(english.sentenceFor(board).id, id);
  return { level, board, item };
}

function cutText(item, text) {
  const at = item.sentence.original.indexOf(text);
  assert.ok(at >= 0, `${item.id} is missing ${text}`);
  return { kind: 'cut', at };
}

test('英语 · 四轮使用原教材 40 句，目标按原注释编号严格为 18 / 20 / 17 / 21', () => {
  assert.equal(workshop.sentences.length, 40);
  assert.equal(bySentenceId.size, 40);
  assert.equal(english.levels.length, 4);
  const totals = [];
  for (const [round, expected] of cutTable.entries()) {
    const pairs = Array.from({ length: 5 }, (_, offset) => round * 5 + offset + 1);
    assert.deepEqual(englishPairsInRound(round + 1), pairs);
    let total = 0;
    for (const group of ['lecture', 'practice']) {
      for (const [offset, pair] of pairs.entries()) {
        const item = bySentenceId.get(group[0].toUpperCase() + pair);
        const source = workshop.sentences.find(sentence => sentence.group === group && sentence.number === pair);
        assert.strictEqual(item.sentence, source, item.id);
        const modifiers = source.segments.filter(segment => segment.kind === 'modifier');
        const expectedRanges = [...expected[group][offset].replace('*', '')].map(digit => {
          const first = span(modifiers[Number(digit) - 1]);
          if (digit === '1' && expected[group][offset].endsWith('*')) {
            return ['emphasis', [first, { start: emphasisThat[item.id], end: emphasisThat[item.id] + 4 }]];
          }
          return ['modifier', [first]];
        });
        assert.deepEqual(item.targets.map(({ kind, ranges }) => [kind, ranges]), expectedRanges, item.id);
        total += item.targets.length;
      }
    }
    assert.equal(total, expected.count);
    totals.push(total);
  }
  assert.deepEqual(totals, [18, 20, 17, 21]);
  assert.equal(totals.reduce((sum, count) => sum + count, 0), 76);
});

test('英语 · 40 句切片拼回原文，切块不交叠、不越界，逐句保护原注释中的主句谓语', () => {
  for (const item of sentences) {
    const { id, sentence, pieces, targets } = item;
    const { original, segments } = sentence;
    let cursor = 0;
    for (const piece of pieces) {
      assert.equal(piece.start, cursor, id);
      assert.ok(piece.end > piece.start && piece.end <= original.length, id);
      assert.equal(piece.text, original.slice(piece.start, piece.end), id);
      cursor = piece.end;
    }
    assert.equal(cursor, original.length, id);
    assert.equal(pieces.map(piece => piece.text).join(''), original, id);
    assert.equal(new Set(targets.map(target => target.id)).size, targets.length, id);
    const ranges = targets.flatMap(target => target.ranges).sort((a, b) => a.start - b.start);
    cursor = 0;
    for (const range of ranges) {
      assert.ok(range.start >= cursor && range.end > range.start && range.end <= original.length, id);
      cursor = range.end;
    }
    for (const target of targets) {
      for (const range of target.ranges) {
        const inRange = pieces.filter(piece => overlaps(piece, range));
        assert.ok(inRange.every(piece => piece.targetId === target.id), id);
        assert.equal(inRange.map(piece => piece.text).join(''), original.slice(range.start, range.end), id);
      }
    }
    const predicates = segments.filter(segment => segment.kind === 'predicate' && segment.label.startsWith('主句谓语'));
    assert.ok(predicates.length, `${id} 无主句动词注释`);
    const { board, level } = openSentence(id);
    for (const predicate of predicates) {
      assert.ok(ranges.every(range => !overlaps(range, predicate)), `${id} ${predicate.label}`);
      const predicateWords = pieces.filter(piece => piece.interactive && overlaps(piece, predicate));
      assert.ok(predicateWords.length, id);
      for (const piece of predicateWords) {
        const wrong = english.step(level, board, { kind: 'cut', at: piece.start });
        assert.equal(piece.protection, 'predicate', `${id} ${piece.text}`);
        assert.equal(wrong.kind, 'mistake', `${id} ${piece.text}`);
        assert.match(wrong.message, /主句谓语/u, id);
        assert.deepEqual(wrong.state.cutIds, board.cutIds, id);
        assert.equal(wrong.state.score, board.score, id);
      }
    }
  }
});

test('英语 · L2 的 rang 随外层定语从句切走，woke 与真主语留在盘面', () => {
  const progress = emptyArcadeProgress();
  const act = play(progress, 'english', 1, { pair: 2 }, english);
  const item = bySentenceId.get('L2');
  assert.equal(act(cutText(item, 'rang')), 'hit');
  const [removed] = progress.run.board.cutIds;
  assert.equal(item.pieces.find(piece => piece.text === 'which').targetId, removed);
  assert.equal(item.pieces.find(piece => piece.text === 'rang').targetId, removed);
  assert.deepEqual([progress.run.board.score, progress.run.board.combo, progress.run.hearts], [10, 1, 3]);
  assert.equal(english.canResume(1, JSON.parse(JSON.stringify(progress.run.board)), { pair: 2 }), true);
  assert.equal(english.canResume(1, progress.run.board, { pair: 1 }), false);
  assert.equal(english.canResume(1, { ...progress.run.board, cutIds: [removed, removed] }, { pair: 2 }), false);
  const afterCut = structuredClone(progress);
  assert.equal(act(cutText(item, 'which')), undefined);
  assert.deepEqual(progress, afterCut);
  assert.equal(act(cutText(item, 'woke')), 'miss');
  assert.match(progress.run.feedback.message, /woke.*主句谓语/u);
  assert.equal(act(cutText(item, 'The bell')), 'miss');
  assert.match(progress.run.feedback.message, /主语/u);
  assert.deepEqual(progress.run.board.cutIds, [removed]);
  assert.deepEqual([progress.run.board.score, progress.run.board.combo, progress.run.hearts], [10, 0, 1]);
});

test('英语 · L5 保留 explained 的宾语从句，只切 until 开始的内层时间状语', () => {
  const { level, board, item } = openSentence('L5');
  const keep = english.step(level, board, cutText(item, 'that visitors'));
  assert.equal(keep.kind, 'notice');
  assert.match(keep.message, /宾语从句.*until/u);
  assert.deepEqual(keep.state, board);
  const cut = english.step(level, board, cutText(item, 'reached'));
  assert.equal(cut.kind, 'advance');
  assert.equal(cut.state.sentenceDone, true);
  assert.deepEqual(cut.state.cutIds, [item.pieces.find(piece => piece.text === 'until').targetId]);
  assert.equal(item.pieces.find(piece => piece.text === 'visitors').targetId, undefined);
});

for (const [id, predicate, thatStart] of [['L16', 'made', 110], ['P8', 'led', 78]]) {
  test(`英语 · ${id} 一次还原强调，收起 It was 与对应 that，并保留 ${predicate}`, () => {
    const { board, level, item } = openSentence(id);
    const { original } = item.sentence;
    const emphasis = item.targets.find(target => target.kind === 'emphasis');
    assert.deepEqual(emphasis.ranges, [{ start: 0, end: 6 }, { start: thatStart, end: thatStart + 4 }]);
    assert.deepEqual(emphasis.ranges.map(({ start, end }) => original.slice(start, end)), ['It was', 'that']);
    const shell = english.step(level, board, { kind: 'cut', at: thatStart });
    assert.equal(shell.kind, 'notice');
    assert.match(shell.message, /还原强调/u);
    assert.deepEqual(shell.state, board);
    const restored = english.step(level, board, { kind: 'restore-emphasis' });
    assert.equal(restored.kind, 'advance');
    assert.deepEqual(restored.state.cutIds, [emphasis.id]);
    assert.equal(restored.state.combo, board.combo + 1);
    assert.equal(restored.state.score - board.score, 10 * (board.combo + 1));
    assert.equal(item.pieces.find(piece => piece.text === predicate).targetId, undefined);
    assert.equal(english.step(level, restored.state, cutText(item, predicate)).kind, 'mistake');
    const duplicate = english.step(level, restored.state, { kind: 'restore-emphasis' });
    assert.equal(duplicate.kind, 'ignore');
    assert.deepEqual(duplicate.state, restored.state);
  });
}

test('英语 · P18 内层主语整块保留，L12 / P11 / P18 的倒装双动词受保护', () => {
  for (const [id, verb] of [['L12', 'explain'], ['P11', 'agree'], ['P18', 'realise']]) {
    const { level, board, item } = openSentence(id);
    for (const word of ['did', verb]) {
      const at = cutText(item, ` ${word} `).at + 1;
      const wrong = english.step(level, board, { kind: 'cut', at });
      assert.equal(wrong.kind, 'mistake', id);
      assert.match(wrong.message, /倒装.*实义动词/u, id);
      assert.deepEqual(wrong.state.cutIds, board.cutIds, id);
    }
    assert.ok(item.sentence.restored, id);
  }
  const { item, board, level } = openSentence('P18');
  const keep = english.step(level, board, cutText(item, 'what they had taken for a second voice'));
  assert.equal(keep.kind, 'notice');
  assert.match(keep.message, /内层从句里作主语/u);
  assert.deepEqual(keep.state, board);
  for (const [id, text, reason] of [['P6', 'to the tenants', /对谁更重要/u], ['P8', 'into the courtyard', /带到了哪里/u]]) {
    const scenario = openSentence(id);
    const keepDetail = english.step(scenario.level, scenario.board, cutText(scenario.item, text));
    assert.equal(keepDetail.kind, 'notice', id);
    assert.match(keepDetail.message, reason, id);
    assert.deepEqual(keepDetail.state, scenario.board, id);
  }
});

test('英语 · 每条回链都有原教材目标，老师收到当前原句与对应来源', async () => {
  const library = await readData('lectures/en.sentences');
  const practice = await readData('prompt/en.l1');
  for (const { id, sentence, workshopHref, sourceHref } of sentences) {
    const { level, board } = openSentence(id);
    const recap = english.recap(level, board);
    const { group, number, main, natural } = sentence;
    assert.match(main, /<p>/u, id);
    assert.match(natural, /<p>/u, id);
    assert.equal(workshopHref, `#/workshop/sentences/${group}/${number}`, id);
    assert.equal(workshop.sentences.find(entry => entry.group === group && entry.number === number), sentence, id);
    assert.equal(recap.tutorPrompt, sentence.original, id);
    if (group === 'lecture') {
      const lessonId = `en.sentences.s${String(number + 1).padStart(2, '0')}`;
      assert.ok(lessons.has(lessonId), id);
      assert.ok(library.lessons.some(lesson => lesson.id === lessonId), id);
      assert.equal(sourceHref, lectureRoute(lessonId), id);
      assert.deepEqual(recap.lectures, [{ id: lessonId }], id);
    } else {
      const questionId = `en.l1.q${number}`;
      assert.ok(questions.has(questionId), id);
      assert.ok(practice.questions.some(question => question.id === questionId), id);
      assert.equal(sourceHref, practiceRoute(questionId), id);
      assert.deepEqual(recap.questions, [questionId], id);
    }
  }
});

test('英语 · 20 局均可实判通过，轮星取五个句对最好成绩中的最低值', () => {
  const progress = emptyArcadeProgress();
  function clearPair(pair, helped = false) {
    const level = roundFor(pair);
    const act = play(progress, 'english', level, { pair }, english);
    progress.run.assisted = helped;
    for (const id of [`L${pair}`, `P${pair}`]) {
      const item = bySentenceId.get(id);
      assert.equal(english.sentenceFor(progress.run.board).id, id);
      for (const target of item.targets) act(correctCut(item, target));
      assert.equal(progress.run.board.sentenceDone, true, id);
      if (id.startsWith('L')) {
        assert.equal(progress.run.status, 'playing', id);
        act({ kind: 'next-sentence' });
      }
    }
    assert.equal(progress.run.status, 'cleared', `句对 ${pair}`);
  }
  for (let pair = 1; pair <= 20; pair++) {
    clearPair(pair, pair === 20);
    const lastInRound = pair % 5 === 0;
    assert.equal(levelStars(progress, 'english', roundFor(pair)), lastInRound ? (pair === 20 ? 1 : 3) : 0);
  }
  assert.equal(gameMedal(progress, 'english'), true);
  clearPair(20);
  assert.equal(levelStars(progress, 'english', 4), 3);
  clearPair(20, true);
  assert.equal(levelStars(progress, 'english', 4), 3);
  assert.deepEqual(progress.days, [day]);
});
