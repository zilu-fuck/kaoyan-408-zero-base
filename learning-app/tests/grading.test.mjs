import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareFill } from '../src/exam/math-answer.ts';
import {
  canEdit, freezeAttempt, gradeAnswer, hasEnglishBody, hasPending, makeClock, newAttempt,
  saveMark, scoreRubric, submitAttempt, totalScore2, writingWordCount,
} from '../src/exam/grading.ts';
import { diagnose } from '../src/exam/diagnosis.ts';
import {
  BACKUP_KEY, MAX_IMPORT_BYTES, STORAGE_KEY, compatibleAttemptPack, decodeProgress, emptyProgress, recordMistake, validateProgress,
} from '../src/progress/model.ts';
import { addDays, localDay, updateReview } from '../src/progress/calendar.ts';
import { createProgressStore } from '../src/progress/index.ts';
import { timedAttemptForRoute } from '../src/tutor/exam-lock.ts';
import manifest from '../content/manifest.json' with { type: 'json' };
import prePilot from '../content/pilot-legacy-lines.json' with { type: 'json' };

const data = path => JSON.parse(readFileSync(new URL('../public/data/' + path + '.json', import.meta.url), 'utf8'));
const index = data('index');
const collections = new Map(index.collections.map(collection => [collection.id, collection]));
const reviews = new Map(index.collections.map(collection => [collection.id, data('review/' + collection.id).questions]));
const rubric = (owner, label) => reviews.get(owner).find(question => question.id === owner + '.' + label).grade;
const full = grade => Object.fromEntries(grade.criteria.map(item => [item.id, item.max2]));
const startedAt = Date.parse('2026-12-07T01:00:00Z');
const draftEssay = 'Dear Ben,\n\nCan you join our homework group at two on Saturday afternoon? We will meet at the long table outside Room 12 in the library. Please bring your English notebook. We can use the examples on its first page to check our answers together. Send me a text on Friday evening so I can save a seat for you.\n\nLi Ming';
const up = (owner, questionIds, at = startedAt) => newAttempt(owner, index.packId,
  questionIds ?? collections.get(owner).questions.map(question => question.id), at, collections.get(owner).minutes);

test('source choice keys accept normalized letters and reject other, multiple or blank marks', () => {
  const choices = [...reviews.values()].flat().filter(question => question.grade.method === 'letter');
  assert.equal(choices.filter(question => !question.id.startsWith('cs.')).length, 196);
  assert.equal(choices.filter(question => /^cs\.(?:diag|mock\.)/.test(question.id)).length, 100);
  const fullWidth = 'ＡＢＣＤＥＦＧ';
  for (const { id, grade } of choices) {
    const expected = { status: 'correct', score2: grade.max2, max2: grade.max2 };
    const falseLetter = grade.key === 'A' ? 'B' : 'A';
    const rejected = { status: 'incorrect', score2: grade.max2 === null ? null : 0, max2: grade.max2 };
    assert.deepEqual(gradeAnswer(grade.key, grade), expected, id);
    assert.deepEqual(gradeAnswer('　' + fullWidth['ABCDEFG'.indexOf(grade.key)] + '　', grade), expected, id);
    assert.deepEqual(gradeAnswer(grade.key.toLowerCase(), grade), expected, id);
    assert.deepEqual(gradeAnswer(falseLetter, grade), rejected, id);
    assert.deepEqual(gradeAnswer(grade.key + ',' + falseLetter, grade), rejected, id);
    assert.deepEqual(gradeAnswer('　', grade), { ...rejected, status: 'blank' }, id);
  }
});

const fills = [
  ['301', 11, ['2 ln(2) − 1', 'ln(4)-1', '２ｌｎ（２）−１'], ['ln(2)-1', '2ln(2)+1']],
  ['301', 12, ['−5<x≤1', '1≥x>−5', '（−５，１］'], ['[−5,1]', '(−5,1)', '(−4,1]', '(1,−5]', '−5<x<1', '−5>x≤1']],
  ['301', 13, ['１＋２', '6/2'], ['−3', '3.001']],
  ['301', 14, ['−exp(1)', '−（e）'], ['e', '−e²']],
  ['301', 15, ['10/2', '2+3'], ['5.00001', '1/5']],
  ['301', 16, ['5²', '５×５'], ['−5²', '24.999']],
  ['302', 11, ['y−2x=5', '2y−4x=10', '2x−y=−5'], ['y=2x−5', '0=0', '(x+1)*(y−2x−5)=0']],
  ['302', 12, ['（π−２）／２', 'π×0.5-1'], ['π/2+1', 'π-1']],
  ['302', 13, ['4e^(−2)', '4/e²', '４ exp(−２)', '\\dfrac{4}{e^2}'], ['4/e^(−2)', 'e^(-2)/4']],
  ['302', 14, ['e+e', '２ｅ'], ['2e²', 'e+2']],
  ['302', 15, ['28/6', '4+2/3', '\\frac{14}{3}'], ['4.6666667', '14/6']],
  ['302', 16, ['(0.6,−0.2)', '（３／５，−１／５）'], ['(−0.2,0.6)', '(0.6,0.2)', '(0.6,−0.21)']],
];
for (const [paper, number, equivalent, incorrect] of fills) {
  test('数学 ' + paper + ' Q' + number + ' exact equivalent fill and boundary rejection', () => {
    const grade = rubric('math.mock.' + paper, 'q' + number);
    assert.equal(grade.max2, 10);
    assert.equal(compareFill(grade.key, grade.key, grade.method), 'equal');
    for (const answer of equivalent) {
      assert.deepEqual(gradeAnswer(answer, grade), { status: 'correct', score2: 10, max2: 10 }, answer);
    }
    for (const answer of incorrect) {
      assert.deepEqual(gradeAnswer(answer, grade), { status: 'incorrect', score2: 0, max2: 10 }, answer);
    }
    assert.deepEqual(gradeAnswer('', grade), { status: 'blank', score2: 0, max2: 10 });
  });
}

test('unrecognized, malformed, too-large and out-of-domain fills remain pending review', () => {
  const grade = rubric('math.mock.301', 'q13');
  for (const answer of ['unknown(3)', '3/0', '2+', '10^100', '1'.repeat(257), 'ln(0)']) {
    assert.deepEqual(gradeAnswer(answer, grade), { status: 'review', score2: null, max2: 10 }, answer);
  }
  const interval = rubric('math.mock.301', 'q12');
  assert.equal(gradeAnswer(']−5,1[', interval).status, 'review');
  const pair = rubric('math.mock.302', 'q16');
  assert.equal(gradeAnswer('(0.6,−0.2,3)', pair).status, 'review');
});

test('subjective score uses integer half-points for English I, six English II translation segments and math steps', () => {
  const halfPoint = rubric('en.mock.201', 'q46');
  assert.deepEqual(halfPoint.criteria.map(item => item.max2), [1, 1, 1, 1]);
  assert.deepEqual(gradeAnswer('我的翻译。', halfPoint), { status: 'rubric', score2: null, max2: 4 });
  assert.equal(scoreRubric(halfPoint, '我的翻译。', { [halfPoint.criteria[0].id]: 1 }).score2, 1);
  assert.throws(() => scoreRubric(halfPoint, '我的翻译。', { [halfPoint.criteria[0].id]: 0.5 }), /范围/);
  assert.throws(() => scoreRubric(halfPoint, '我的翻译。', { [halfPoint.criteria[0].id]: 2 }), /范围/);
  const translated = rubric('en.mock.204', 'q46');
  const groups = [...Map.groupBy(translated.criteria, item => item.group).values()];
  assert.deepEqual(groups.map(group => group.reduce((sum, item) => sum + item.max2, 0) / 2), [2, 3, 2, 3, 3, 2]);
  assert.equal(scoreRubric(translated, '我的翻译。', full(translated)).score2, 30);
  const mathWork = rubric('math.mock.301', 'q18');
  assert.equal(mathWork.criteria.length, 4);
  assert.equal(scoreRubric(mathWork, '写出方程组。', { [mathWork.criteria[0].id]: mathWork.criteria[0].max2 }).score2,
    mathWork.criteria[0].max2);
  assert.equal(scoreRubric(mathWork, '解出所有点。', full(mathWork)).score2, 24);
  const checklist = rubric('en.l1', 'q1');
  assert.equal(checklist.max2, null);
  assert.equal(checklist.criteria.length, 3);
  assert.equal(scoreRubric(checklist, '信封装着维修收据。', full(checklist)).score2, 3);
});

test('diagnostic mini-writing counts body words, has eight categories, caps alternate activity at 9, and blanks at 0', () => {
  const grade = rubric('en.diag', 'mini-writing');
  assert.equal(new Set(grade.criteria.map(item => item.group)).size, 8);
  assert.equal(writingWordCount(draftEssay), 58);
  assert.equal(hasEnglishBody(draftEssay), true);
  assert.equal(scoreRubric(grade, draftEssay, full(grade)).score2, 40);
  const alternate = draftEssay.replace('join our homework group', 'come to the football game');
  const capped = scoreRubric(grade, alternate, full(grade), true);
  assert.equal(capped.score2, 18);
  assert.equal(capped.alternateActivity, true);
  assert.deepEqual(Object.values(capped.criteria).slice(0, 7), [0, 0, 0, 0, 0, 0, 0]);
  for (const answer of ['', 'Dear Ben,\n\n我们周六见。\n\nLi Ming', 'Dear Ben,\n\n123456\n\nLi Ming']) {
    assert.equal(hasEnglishBody(answer), false);
    assert.equal(gradeAnswer(answer, grade).score2, 0);
    assert.equal(scoreRubric(grade, answer, full(grade)).score2, 0);
  }
  const lengthItem = grade.criteria.find(item => item.group === '正文长度');
  for (const [length, expected] of [[39, 0], [40, 2], [49, 2], [50, 4], [70, 4], [71, 2], [80, 2], [81, 0]]) {
    const body = Array.from({ length }, (_, i) => i === 1 ? '12' : 'word').join(' ');
    assert.equal(scoreRubric(grade, body, {}).criteria[lengthItem.id], expected, String(length));
  }
});

test('all nine actual papers reach their published maximum after self-assessment, and all-empty papers score 0', () => {
  const exams = index.collections.filter(collection => collection.code);
  assert.deepEqual(exams.filter(collection => collection.subject !== 'cs').map(collection => collection.max2 / 2), [100, 100, 150, 150, 100, 100]);
  assert.deepEqual(exams.filter(collection => collection.subject === 'cs').map(collection => collection.max2 / 2).sort((a, b) => a - b), [100, 150, 150]);
  for (const collection of exams) {
    const questions = reviews.get(collection.id);
    const empty = submitAttempt(up(collection.id), questions, startedAt + 2000);
    assert.equal(empty.status, 'complete', collection.id);
    assert.equal(totalScore2(empty), 0, collection.id);
    assert.equal(Object.keys(empty.scores).length, questions.length);
    assert.equal(hasPending(empty), false);
    assert.ok(Object.values(empty.scores).every(mark => mark.status === 'blank'));

    const attempt = up(collection.id);
    for (const { id, grade } of questions) attempt.answers[id] = grade.key ?? (id.endsWith('mini-writing') ? draftEssay : '独立完成书面答案。');
    let marked = submitAttempt(attempt, questions, startedAt + 2000);
    const needsSelfAssessment = questions.some(({ grade }) => grade.method === 'rubric');
    assert.equal(marked.status, needsSelfAssessment ? 'submitted' : 'complete', collection.id);
    assert.equal(hasPending(marked), needsSelfAssessment);
    for (const question of questions) {
      if (question.grade.method === 'rubric') {
        marked = saveMark(marked, question.id, question, full(question.grade), startedAt + 3000);
      } else {
        assert.equal(marked.scores[question.id].status, 'correct', question.id);
      }
    }
    assert.equal(marked.status, 'complete', collection.id);
    assert.equal(hasPending(marked), false);
    assert.equal(totalScore2(marked), collection.max2, collection.id);
  }
});

test('408 diagnostic uses the source band boundaries and reports foundational priority independently', () => {
  const collection = collections.get('cs.diag');
  const questions = reviews.get(collection.id);
  for (const [correct, band] of [[0, '0–39 分'], [7, '0–39 分'], [8, '40–64 分'], [12, '40–64 分'], [13, '65–84 分'], [16, '65–84 分'], [17, '85–100 分'], [20, '85–100 分']]) {
    const attempt = up(collection.id);
    for (const { id, grade } of questions.slice(0, correct)) attempt.answers[id] = grade.key;
    const result = diagnose(submitAttempt(attempt, questions, startedAt + 2000), collection, index);
    assert.equal(result.band, band);
    assert.deepEqual(result.subjects.map(({ domain, max2 }) => [domain, max2 / 2]), [['PRE', 40], ['DS', 20], ['CO', 15], ['OS', 15], ['CN', 10]]);
    assert.equal(result.foundationPriority, correct < 5);
  }
  const attempt = up(collection.id);
  for (const { id, grade } of questions.slice(4)) attempt.answers[id] = grade.key;
  const graded = submitAttempt(attempt, questions, startedAt + 2000);
  const result = diagnose(graded, collection, index, {}, [collection.id + '.q20']);
  assert.equal(result.band, '65–84 分');
  assert.equal(result.foundationPriority, true);
  assert.equal(result.routes[0].lessonId, 'cs.pre.pre01');
  assert.ok(result.routes.some(route => route.questionIds.includes(collection.id + '.q20')));

  const threshold = up(collection.id);
  for (const number of [1, 2, 3, 4, 5, 9, 10, 11, 13, 14, 16, 17, 19]) {
    const { id, grade } = questions[number - 1];
    threshold.answers[id] = grade.key;
  }
  const atThreshold = diagnose(submitAttempt(threshold, questions, startedAt + 2000), collection, index);
  assert.equal(atThreshold.foundationPriority, false);
  assert.deepEqual(atThreshold.subjects.filter(({ advice }) => advice).map(({ domain }) => domain), ['CN']);
  assert.match(atThreshold.subjects[4].advice, /只对 1 道/);
});

test('408 mock diagnosis reports source subject totals and links lost questions', () => {
  for (const id of ['cs.mock.1', 'cs.mock.2']) {
    const collection = collections.get(id);
    const questions = reviews.get(id);
    const attempt = up(id);
    attempt.answers[id + '.q1'] = questions[0].grade.key;
    const graded = submitAttempt(attempt, questions, startedAt + 2000);
    const result = diagnose(graded, collection, index);
    assert.deepEqual(result.subjects.map(({ domain, score2, max2 }) => [domain, score2 / 2, max2 / 2]), [
      ['DS', 2, 45], ['CO', 0, 45], ['OS', 0, 35], ['CN', 0, 25],
    ]);
    for (const route of result.routes) {
      assert.ok(index.lessons.some(({ id }) => id === route.lessonId));
      assert.ok(route.practice?.question);
    }
    assert.ok(result.routes.length);
  }
});

test('the pinned previous pack keeps math and English attempts resumable, while unrelated packs remain historical', () => {
  assert.ok(index.previousPackId);
  const progress = emptyProgress(index.previousPackId, startedAt, 'Asia/Shanghai');
  for (const owner of ['math.diag', 'en.diag']) {
    const collection = collections.get(owner);
    const attempt = { ...up(owner), packId: index.previousPackId };
    progress.attempts[attempt.id] = attempt;
    assert.equal(compatibleAttemptPack(index, collection, attempt), true);
    assert.equal(compatibleAttemptPack(index, collection, { packId: '9'.repeat(64) }), false);
  }
  assert.deepEqual(decodeProgress(JSON.stringify(progress), index), progress);
  assert.equal(compatibleAttemptPack(index, collections.get('cs.diag'), { packId: index.previousPackId }), false);
});

test('historical saves keep timed attempts and source-line positions with their original provenance', () => {
  for (const [packId, owners] of [[prePilot.fullPackId, ['cs.diag', 'math.diag', 'en.diag']],
    [prePilot.mathEnglishPackId, ['math.diag', 'en.diag']],
    [prePilot.beforeRewrite.fullPackId, ['cs.diag', 'math.diag', 'en.diag']],
    [prePilot.beforeRewrite.mathEnglishPackId, ['math.diag', 'en.diag']]]) {
    const progress = emptyProgress(packId, startedAt, 'Asia/Shanghai');
    progress.lessons['math.hs.s02'] = { position: 50 };
    progress.lessons['math.calc-up.s01'] = { position: 70, positionPackId: index.packId };
    for (const owner of owners) {
      const attempt = { ...up(owner), packId };
      progress.attempts[attempt.id] = attempt;
      assert.equal(compatibleAttemptPack(index, collections.get(owner), attempt), true);
    }
    assert.deepEqual(decodeProgress(JSON.stringify(progress), index), progress);
  }
  assert.equal(compatibleAttemptPack(index, collections.get('cs.diag'), { packId: prePilot.mathEnglishPackId }), false);
  assert.equal(compatibleAttemptPack(index, collections.get('cs.diag'), { packId: prePilot.beforeRewrite.mathEnglishPackId }), false);
});

function gradedMark(max2, score2, choice = false) {
  const status = choice ? score2 ? 'correct' : 'incorrect' : 'scored';
  return { status, max2, score2 };
}

function mathFixture(total, skip = []) {
  const attempt = up('math.diag');
  let remaining = total * 2;
  for (const question of [...collections.get('math.diag').questions].reverse()) {
    const blocked = skip.includes(+question.id.split('.q')[1]);
    const score = blocked ? 0 : Math.min(question.max2, remaining);
    attempt.scores[question.id] = gradedMark(question.max2, score);
    remaining -= score;
  }
  assert.equal(remaining, 0, 'fixture must distribute the requested score');
  return attempt;
}

function englishFixture({ vocabulary, grammar, reading, translation, writing, evidence }) {
  const attempt = up('en.diag');
  let rest = translation * 2;
  for (const question of collections.get('en.diag').questions) {
    const questionNo = +question.id.split('.q')[1];
    const max2 = question.max2;
    const choice = questionNo <= 22;
    let score2;
    if (questionNo <= 10) score2 = questionNo <= vocabulary ? max2 : 0;
    else if (questionNo <= 18) score2 = questionNo - 10 <= grammar ? max2 : 0;
    else if (questionNo <= 22) score2 = questionNo - 18 <= reading ? max2 : 0;
    else if (questionNo <= 25) {
      score2 = Math.min(rest, max2);
      rest -= score2;
    } else score2 = writing * 2;
    attempt.scores[question.id] = gradedMark(max2, score2, choice);
  }
  if (evidence !== undefined) attempt.evidence = { 'en.diag.q21': evidence };
  return attempt;
}

const routes = (attempt, losses) => diagnose(attempt, collections.get(attempt.owner), index, losses);

test('math diagnostic four score bands and Q7–8 vs Q14–15 checks select different lessons at the same total', () => {
  for (const [score, expected] of [[0, '0–39 分'], [39, '0–39 分'], [40, '40–69 分'], [69, '40–69 分'],
    [70, '70–89 分'], [89, '70–89 分'], [90, '90–100 分'], [100, '90–100 分']]) {
    const result = routes(mathFixture(score));
    assert.equal(result.band, expected, String(score));
    assert.ok(result.sourceLine >= 79 && result.sourceLine <= 82);
    assert.ok(result.routes.at(-1).practice);
  }
  const domain = mathFixture(70, [7, 8]);
  const derivative = mathFixture(70, [14, 15]);
  assert.equal(totalScore2(domain), totalScore2(derivative));
  assert.equal(routes(domain).routes[0].lessonId, 'math.calc-up.s01');
  assert.ok(routes(derivative).routes.some(route => route.lessonId === 'math.hs.s10' && route.questionIds[0] === 'math.diag.q15'));
});

test('English diagnostic applies vocabulary, grammar, reading, translation, writing and missing-evidence conditions', () => {
  const bandLimits = [
    [0, '0–39 分', 0, 0, 0, 0, 0],
    [39, '0–39 分', 5, 5, 1, 8, 0],
    [40, '40–59 分', 5, 5, 1, 8, 1],
    [59, '40–59 分', 10, 5, 2, 12, 0],
    [60, '60–79 分', 10, 5, 2, 12, 1],
    [79, '60–79 分', 10, 8, 4, 11, 0],
    [80, '80–100 分', 10, 8, 4, 12, 0],
    [100, '80–100 分', 10, 8, 4, 12, 20],
  ];
  for (const [points, band, vocabulary, grammar, reading, translation, writing] of bandLimits) {
    const attempt = englishFixture({ vocabulary, grammar, reading, translation, writing });
    assert.equal(totalScore2(attempt) / 2, points);
    assert.equal(routes(attempt).band, band, String(points));
  }
  const early = englishFixture({ vocabulary: 4, grammar: 6, reading: 1, translation: 4, writing: 0 });
  assert.equal(routes(early).band, '0–39 分');
  assert.ok(routes(early).routes.some(route => route.lessonId === 'en.vocab.s04'));
  const weakGrammar = englishFixture({ vocabulary: 5, grammar: 4, reading: 2, translation: 8, writing: 3 });
  const strongerGrammar = englishFixture({ vocabulary: 5, grammar: 5, reading: 2, translation: 8, writing: 0 });
  assert.equal(totalScore2(weakGrammar), totalScore2(strongerGrammar));
  assert.equal(routes(weakGrammar).band, '40–59 分');
  assert.equal(routes(weakGrammar).routes[0].lessonId, 'en.grammar.s02');
  assert.equal(routes(strongerGrammar).routes[0].lessonId, 'en.vocab.s03');
  const weakReading = englishFixture({ vocabulary: 8, grammar: 8, reading: 2, translation: 8, writing: 8 });
  const strongerReading = englishFixture({ vocabulary: 8, grammar: 8, reading: 3, translation: 8, writing: 2, evidence: false });
  assert.equal(totalScore2(weakReading), totalScore2(strongerReading));
  assert.equal(routes(weakReading).band, '60–79 分');
  assert.equal(routes(weakReading).routes[0].lessonId, 'en.reading.s01');
  assert.equal(routes(strongerReading).routes[0].lessonId, 'en.sentences.s03');
  assert.ok(routes(strongerReading).routes.some(route => route.lessonId === 'en.reading.s05'));
  const weakWriting = englishFixture({ vocabulary: 10, grammar: 8, reading: 4, translation: 8, writing: 4 });
  const strongerWriting = englishFixture({ vocabulary: 10, grammar: 6, reading: 3, translation: 10, writing: 14 });
  assert.equal(totalScore2(weakWriting), 160);
  assert.equal(totalScore2(weakWriting), totalScore2(strongerWriting));
  assert.equal(routes(weakWriting).band, '80–100 分');
  assert.equal(routes(weakWriting).routes[0].lessonId, 'en.writing.s02');
  assert.equal(routes(strongerWriting).routes[0].lessonId, 'en.reading.s02');
  assert.ok(!routes(weakWriting).routes.some(route => route.lessonId === 'en.translation.s02'));
  const weakness = englishFixture({ vocabulary: 10, grammar: 8, reading: 4, translation: 7, writing: 5 });
  assert.ok(routes(weakness).routes.some(route => route.lessonId === 'en.translation.s02'));
});

test('all four simulated exams aggregate lost points, attach lesson and practice IDs, and preserve the first loss', () => {
  for (const owner of ['math.mock.301', 'math.mock.302', 'en.mock.201', 'en.mock.204']) {
    const attempt = up(owner);
    const collection = collections.get(owner);
    const target = owner === 'math.mock.302' ? collection.questions[19] : collection.questions[0];
    const sameTopic = collection.questions.find(entry => entry.id !== target.id && entry.remediate[0] === target.remediate[0]);
    attempt.scores[target.id] = gradedMark(target.max2, 0);
    if (sameTopic) attempt.scores[sameTopic.id] = gradedMark(sameTopic.max2, 0);
    const details = routes(attempt, { [target.id]: '漏掉第一步的条件' });
    assert.equal(details.routes.length, 1);
    const route = details.routes[0];
    assert.equal(route.lessonId, target.remediate[0]);
    assert.equal(route.lost2, target.max2 + (sameTopic?.max2 ?? 0));
    assert.equal(route.firstLoss, '漏掉第一步的条件');
    assert.ok(route.questionIds.includes(target.id));
    assert.ok(collections.get(route.practice.owner).questions.some(item => item.id === route.practice.question));
  }
});

test('persisted 45 / 180-minute deadlines handle sleep, refresh and backwards wall-clock changes', () => {
  for (const [owner, minutes] of [['math.diag', 45], ['en.mock.204', 180]]) {
    const attempt = up(owner);
    const deadline = attempt.deadlineAt;
    const duration = minutes * 60_000;
    assert.equal(deadline, startedAt + duration);
    const clock = makeClock(deadline, startedAt, 0);
    assert.equal(clock(startedAt + 100, 100), duration - 100);
    assert.equal(clock(startedAt - 50_000, 200), duration - 200);
    assert.equal(clock(deadline - 1000, 300), 1000);
    assert.equal(clock(deadline + 1, 301), 0);
    assert.equal(clock(startedAt + 1, 302), 0);
    const restored = makeClock(deadline, deadline - 100, 400);
    assert.equal(restored(deadline - 20, 480), 20);
    assert.equal(restored(deadline + 1, 490), 0);
    assert.equal(canEdit(attempt, deadline - 1), true);
    assert.equal(canEdit(attempt, deadline), false);
  }
});

test('timed submission freezes once, produces one report, and handles an uncertain math fill', () => {
  const owner = 'math.mock.301';
  const attempt = up(owner);
  const questions = reviews.get(owner);
  const fill = questions[10];
  attempt.answers[fill.id] = 'other representation';
  const frozen = freezeAttempt(attempt, attempt.deadlineAt + 10_000);
  assert.equal(frozen.frozenAt, attempt.deadlineAt);
  assert.equal(canEdit(frozen, startedAt + 1), false);
  assert.strictEqual(freezeAttempt(frozen, startedAt + 2), frozen);
  const submitted = submitAttempt(frozen, questions, attempt.deadlineAt + 20_000);
  assert.equal(submitted.submittedAt, attempt.deadlineAt);
  assert.equal(submitted.status, 'submitted');
  assert.strictEqual(submitAttempt(submitted, questions, attempt.deadlineAt + 30_000), submitted);
  const handled = saveMark(submitted, fill.id, fill, {}, attempt.deadlineAt + 40_000, false, true);
  assert.equal(handled.status, 'complete');
  assert.equal(totalScore2(handled), 10);
  assert.strictEqual(saveMark(handled, fill.id, fill, {}, attempt.deadlineAt + 50_000), handled);
  assert.strictEqual(submitAttempt(handled, [], attempt.deadlineAt + 60_000), handled);
  assert.throws(() => submitAttempt(attempt, [], startedAt + 1), /缺少题目评分资料/);
});

function savedExample() {
  const progress = emptyProgress(index.packId, startedAt, 'Asia/Shanghai');
  progress.settings.math = '302';
  progress.settings.english = '201';
  progress.settings.theme = 'dark';
  progress.lessons['math.calc-down.s05'] = { position: 120, visitedAt: startedAt, readAt: startedAt };
  progress.months[index.months[0].id] = true;
  progress.reviews['en.vocab.word-1'] = { firstDay: '2026-12-07', step: 1, due: '2026-12-08', last: 'known' };
  progress.sentences['en.sentence.lecture-1'] = {
    translation: '盖子洗过后看得见印记。', stages: [0, 1], predicate: 'remained',
    first: { predicate: 'remained', translation: '最先写下的中文。', at: startedAt },
  };
  const owner = 'en.diag';
  const draft = up(owner);
  draft.answers['en.diag.q1'] = 'B';
  draft.answers['en.diag.mini-writing'] = draftEssay;
  draft.flagged = ['en.diag.q2'];
  const marked = submitAttempt(freezeAttempt(draft, startedAt + 1000), reviews.get(owner), startedAt + 1200);
  const question = reviews.get(owner).at(-1);
  const completed = saveMark(marked, question.id, question, full(question.grade), startedAt + 1600);
  progress.attempts[completed.id] = completed;
  recordMistake(progress, completed, 'en.diag.q2', startedAt + 1600, { reasons: ['词义'], note: '没有圈出语境' });
  const ongoing = up('math.mock.302');
  ongoing.answers['math.mock.302.q1'] = 'A';
  ongoing.flagged.push('math.mock.302.q2');
  progress.attempts[ongoing.id] = ongoing;
  return { progress, completedId: completed.id, ongoingId: ongoing.id };
}

test('progress exports and restores complete grade snapshots, drafts, mistakes, reviews and lesson state', () => {
  const { progress } = savedExample();
  const restored = decodeProgress(JSON.stringify(progress), index);
  assert.deepEqual(restored, progress);
  assert.notStrictEqual(restored, progress);
  assert.strictEqual(validateProgress(progress, index), progress);
  assert.equal(restored.settings.theme, 'dark');

  const previous = structuredClone(progress);
  const oldPack = 'a'.repeat(64);
  const legacy = emptyProgress(oldPack, startedAt, 'Asia/Shanghai');
  const unknown = newAttempt('legacy.paper', oldPack, ['legacy.question'], startedAt, 45);
  unknown.answers['legacy.question'] = '原存档的历史答案';
  legacy.attempts[unknown.id] = unknown;
  assert.equal(decodeProgress(JSON.stringify(legacy), index).attempts[unknown.id].answers['legacy.question'], '原存档的历史答案');
  assert.deepEqual(progress, previous);
});

test('pre-LF save round-trips a live 408 draft and graded English without changing their provenance', () => {
  const { progress, completedId, ongoingId } = savedExample();
  const fullId = manifest.beforeCanonicalLf.fullPackId;
  const mathEnglishId = manifest.beforeCanonicalLf.mathEnglishPackId;
  progress.packId = fullId;
  progress.attempts[completedId].packId = mathEnglishId;
  progress.attempts[ongoingId].packId = mathEnglishId;
  const cs = collections.get('cs.diag');
  const draft = up(cs.id);
  draft.packId = fullId;
  draft.answers[draft.questionIds[0]] = 'B';
  progress.attempts[draft.id] = draft;
  const restored = decodeProgress(JSON.stringify(progress), index);
  assert.deepEqual(restored, progress);
  assert.deepEqual(timedAttemptForRoute(restored, cs, index.packId, undefined, index.previousPackId), draft);
  assert.ok(compatibleAttemptPack(index, collections.get('en.diag'), restored.attempts[completedId]));
  assert.ok(compatibleAttemptPack(index, collections.get('math.mock.302'), restored.attempts[ongoingId]));
  assert.equal(compatibleAttemptPack(index, cs, { ...draft, packId: mathEnglishId }), false);
  assert.equal(compatibleAttemptPack({ ...index, packId: 'f'.repeat(64) }, cs, draft), false);
  progress.attempts[draft.id].questionIds.reverse();
  assert.throws(() => decodeProgress(JSON.stringify(progress), index), /试卷题目或顺序/);
});

test('progress validation rejects corrupt JSON, versions, missing references, scores and deadlines without changing previous state', () => {
  const { progress, completedId, ongoingId } = savedExample();
  const baseline = JSON.stringify(progress);
  assert.throws(() => decodeProgress('{malformed', index), /有效的 JSON/);
  assert.throws(() => decodeProgress(' '.repeat(MAX_IMPORT_BYTES + 1), index), /超过 8 MiB/);
  for (const [change, reason] of [
    [state => { state.schemaVersion = 2; }, /格式无效/],
    [state => { state.settings.startedOn = '2026-02-31'; }, /学习起始日/],
    [state => { state.attempts[ongoingId].deadlineAt -= 1000; }, /截止时间/],
    [state => { state.attempts[ongoingId].questionIds.reverse(); }, /试卷题目或顺序/],
    [state => { state.attempts[ongoingId].answers.fake = 'D'; }, /卷内不存在/],
    [state => { state.attempts[completedId].scores['en.diag.q1'].score2 = 100; }, /超过满分/],
    [state => { delete state.attempts[completedId].scores['en.diag.q1']; }, /缺少题目成绩/],
    [state => { state.attempts[completedId].scores['en.diag.q1'] = { status: 'rubric', score2: null, max2: 4 }; }, /仍有待评/],
    [state => { state.mistakes['en.diag.q2'].attempts = [ongoingId]; }, /答卷不存在或未包含/],
    [state => { state.lessons['bogus.lesson'] = {}; }, /未知课节/],
    [state => { const other = up('math.mock.302'); state.attempts[other.id] = other; }, /多份进行中/],
  ]) {
    const invalid = structuredClone(progress);
    change(invalid);
    assert.throws(() => decodeProgress(JSON.stringify(invalid), index), reason);
    assert.equal(JSON.stringify(progress), baseline);
  }
});

test('mistakes retain first error, deduplicate submissions, then schedule independent redo in one week', () => {
  const progress = emptyProgress(index.packId, startedAt, 'Asia/Shanghai');
  const owner = 'en.l0';
  const id = owner + '.q1';
  const question = reviews.get(owner)[0];
  const first = up(owner, [id]);
  first.answers[id] = question.grade.key === 'A' ? 'B' : 'A';
  const scored = submitAttempt(first, [question], startedAt + 1000);
  progress.attempts[scored.id] = scored;
  recordMistake(progress, scored, id, startedAt + 1000, { note: '漏看原句', reasons: ['条件漏读'] });
  recordMistake(progress, scored, id, startedAt + 1000, { note: '重复点击', reasons: ['条件漏读'] });
  assert.equal(progress.mistakes[id].history.length, 1);
  assert.equal(progress.mistakes[id].due, '2026-12-08');
  const tomorrow = startedAt + 24 * 60 * 60 * 1000;
  const retry = up(owner, [id], tomorrow);
  retry.answers[id] = question.grade.key;
  const mastered = submitAttempt(retry, [question], tomorrow + 1000);
  progress.attempts[mastered.id] = mastered;
  recordMistake(progress, mastered, id, tomorrow + 1000, { note: '再次答对', reasons: [] });
  assert.equal(progress.mistakes[id].firstError, '漏看原句');
  assert.equal(progress.mistakes[id].due, '2026-12-15');
  assert.deepEqual(progress.mistakes[id].history.map(run => [run.correct, run.independent]), [[false, true], [true, true]]);
  assert.doesNotThrow(() => validateProgress(progress, index));
});

test('vocabulary local calendar follows days 1/2/4/7, wrong answers retry the next day', () => {
  let review = updateReview(undefined, 'known', '2026-12-07');
  assert.equal(review.due, '2026-12-08');
  review = updateReview(review, 'known', review.due);
  assert.equal(review.due, '2026-12-10');
  review = updateReview(review, 'known', review.due);
  assert.equal(review.due, '2026-12-13');
  review = updateReview(review, 'known', review.due);
  assert.equal(review.step, 4);
  const retry = updateReview(review, 'again', '2026-12-31');
  assert.equal(retry.firstDay, '2026-12-07');
  assert.equal(retry.step, 4);
  assert.equal(retry.due, '2027-01-01');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(localDay(Date.parse('2026-12-07T17:00:00Z'), 'Asia/Shanghai'), '2026-12-08');
});

test('the local progress engine serializes tabs, backs up atomically and preserves a quota-blocked draft', async () => {
  const saved = new Map();
  let queue = Promise.resolve();
  let blockStorage = false;
  const globals = {
    navigator: {
      locks: {
        request(name, mutation) {
          assert.equal(name, STORAGE_KEY);
          const result = queue.then(mutation);
          queue = result.catch(() => {});
          return result;
        },
      },
    },
    localStorage: {
      getItem: key => saved.get(key) ?? null,
      setItem(key, value) {
        if (blockStorage && key === STORAGE_KEY) throw new DOMException('Storage limit', 'QuotaExceededError');
        saved.set(key, value);
      },
    },
  };
  const originals = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, value });
  try {
    const tabA = createProgressStore(index);
    const tabB = createProgressStore(index);
    assert.deepEqual(await Promise.all([
      tabA.update(draft => { draft.settings.math = '302'; }),
      tabB.update(draft => { draft.settings.english = '204'; }),
    ]), [true, true]);
    const initial = decodeProgress(saved.get(STORAGE_KEY), index);
    assert.equal(initial.settings.math, '302');
    assert.equal(initial.settings.english, '204');
    assert.equal(initial.revision, 2);
    blockStorage = true;
    assert.equal(await tabA.update(draft => { draft.settings.theme = 'dark'; }), false);
    assert.equal(tabA.getSnapshot().progress.settings.theme, 'dark');
    assert.ok(tabA.getSnapshot().storageError);
    assert.equal(decodeProgress(saved.get(STORAGE_KEY), index).settings.theme, 'light');

    const candidate = emptyProgress(index.packId, startedAt, 'Asia/Shanghai');
    assert.equal(await tabA.restore(candidate), false);
    assert.equal(decodeProgress(saved.get(STORAGE_KEY), index).revision, 2);
    blockStorage = false;
    assert.equal(await tabA.update(draft => { draft.months[index.months[0].id] = true; }), true);
    assert.equal(decodeProgress(saved.get(STORAGE_KEY), index).settings.theme, 'dark');
    assert.equal(await tabA.restore(candidate), true);
    assert.equal(tabA.getSnapshot().storageError, null);
    assert.equal(decodeProgress(saved.get(STORAGE_KEY), index).settings.math, '301');
    const backup = decodeProgress(saved.get(BACKUP_KEY), index);
    assert.equal(backup.settings.theme, 'dark');
    assert.equal(backup.months[index.months[0].id], true);
  } finally {
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});

test('line equivalence rejects a cancelled variable denominator and scalar fills reject variables', () => {
  assert.notEqual(compareFill('y=2x+5+x/x-1', 'y=2x+5', 'line'), 'equal');
  assert.notEqual(compareFill('3+x-x', '3', 'scalar'), 'equal');
});
