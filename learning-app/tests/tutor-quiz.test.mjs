import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import katex from 'katex';
import { formatHandwrittenTex } from '../scripts/content/handwritten-tex.mjs';
import { buildOfflineQuiz, gradeTutorQuizAnswer, isTutorQuizRequest, parseTutorQuizBlock,
  stripTutorQuizBlock, validateTutorQuizCard } from '../src/tutor/quiz.ts';

const index = JSON.parse(await readFile(new URL('../public/data/index.json', import.meta.url), 'utf8'));
const context = {
  route: '#/', pageTitle: '学习驾驶舱', track: { math: '301', english: '201' }, examLocked: false,
  weakSummary: { mistakeCount: 0, dueMistakes: 0, reviewDueCount: 0, topReasons: [], weakTopics: [] },
};
const lessonHref = '#/lectures/math.hs/math.hs.s02';
const fill = { kind: 'fill', difficulty: 'warmup', topic: '通分', subject: 'math',
  prompt: '给出一个等于一半的数。', answer: '1/2', hint: '可以写成分数。',
  explanation: String.raw`$\frac12$ 等于 $0.5$。`, lessonHref };
const choice = { kind: 'choice', difficulty: 'standard', topic: '定语从句', subject: 'english',
  prompt: '哪一个是定语从句？', answer: 'B', options: [
    { id: 'A', text: 'after school' }, { id: 'B', text: 'which she bought' },
    { id: 'C', text: 'reading a paper' }, { id: 'D', text: 'to a store' },
  ], hint: '先看它能不能修饰名词。', explanation: 'which she bought 可以放在 book 后。' };
const fenced = payload => `\`\`\`quiz-json\n${JSON.stringify(payload)}\n\`\`\``;

test('quiz blocks parse a single validated card and preserve all surrounding teacher prose', () => {
  const parsed = parseTutorQuizBlock(`先做一道。\r\n\r\n${fenced(fill).replaceAll('\n', '\r\n')}\r\n\r\n做完再聊。`);
  assert.deepEqual(parsed.quiz, fill);
  assert.match(parsed.reply, /^先做一道。[\s\r\n]*做完再聊。$/u);
  const following = parseTutorQuizBlock(`${fenced(choice)}\n${fenced(fill)}`);
  assert.deepEqual(following.quiz, choice);
  assert.equal(following.reply, '');
  const unrelated = '这是一段演示。\n```js\nconst example = 1;\n```';
  assert.equal(parseTutorQuizBlock(unrelated).reply, unrelated);
});

test('invalid fenced quizzes fall back to prose without exposing the raw block or unsafe links', () => {
  const invalid = [
    { ...fill, answer: 'process.exit()' },
    { ...fill, answer: '1/0' },
    { ...fill, options: choice.options },
    { ...fill, lessonHref: 'javascript:alert(1)' },
    { ...fill, lessonHref: '#/practice/math.diag' },
    { ...fill, prompt: '<img src=x onerror=alert(1)>' },
    { ...fill, hint: 'a'.repeat(651) },
    { ...fill, topic: '   ' },
    { ...fill, difficulty: 'expert' },
    { ...fill, extra: 'unexpected field' },
    { ...choice, answer: 'E' },
    { ...choice, options: choice.options.slice(1) },
    { ...choice, options: [...choice.options.slice(1), choice.options[2]] },
    { ...choice, options: [{ ...choice.options[0], text: '  WHICH SHE BOUGHT  ' }, ...choice.options.slice(1)] },
    JSON.parse('{"__proto__":{"kind":"fill"}}'),
  ];
  for (const value of invalid) {
    assert.equal(validateTutorQuizCard(value), undefined);
    assert.deepEqual(parseTutorQuizBlock(`先看原理。\n\n${fenced(value)}`), { reply: '先看原理。', quiz: undefined });
  }
  assert.match(validateTutorQuizCard({ ...fill, lessonHref: lessonHref + '?line=l17' }).lessonHref, /line=l17$/u);
  assert.match(validateTutorQuizCard({ ...fill, lessonHref: lessonHref + '/l17' }).lessonHref, /\/l17$/u);
  assert.deepEqual(parseTutorQuizBlock('先看原理。\n```quiz-json\n{malformed}\n```\n请继续。'),
    { reply: '先看原理。\n请继续。', quiz: undefined });
  assert.equal(parseTutorQuizBlock('```quiz-json\n{malformed}\n```').reply, '这道题没整理好，可以再让我出一道。');
});

test('streaming quiz text stays hidden even when the opening fence arrives one character at a time', () => {
  const intro = '先试一题。';
  const raw = `${intro}\n\n${fenced(fill)}`;
  for (let last = intro.length; last <= raw.length; last += 1) assert.equal(stripTutorQuizBlock(raw.slice(0, last)), intro);
  assert.equal(stripTutorQuizBlock(raw + '\n\n做完再聊。'), intro + '\n\n\n做完再聊。');
  assert.equal(parseTutorQuizBlock('先试一题。\n```quiz-json\n{"answer":"1/2"}').quiz, undefined);
});

test('quiz grading reuses exact math equivalence and safely handles invalid input', () => {
  for (const input of ['1/2', '0.5', '2/4', String.raw`\frac{4}{8}`, '０．５']) assert.equal(gradeTutorQuizAnswer(fill, input), true);
  for (const input of ['3/4', '0.5001', '1/0', 'undefined', ' ', '1'.repeat(300)]) assert.equal(gradeTutorQuizAnswer(fill, input), false);
  assert.equal(gradeTutorQuizAnswer({ ...fill, answer: '3/4' }, '0.75'), true);
  assert.equal(gradeTutorQuizAnswer(choice, 'Ｂ'), true);
  assert.equal(gradeTutorQuizAnswer(choice, 'C'), false);
});

test('quiz intent detects direct requests while leaving requests to explain an existing question alone', () => {
  for (const input of ['出一道更简单的热身题', '出一道二倍角题', '给我一道定语从句的练习', '考考我', '请出题', '再来一道进阶热身']) {
    assert.ok(isTutorQuizRequest(input), input);
  }
  for (const input of ['这题的第一步怎么做？', '这道题我为什么答错', '出错了吗', '定语从句怎么切？']) {
    assert.equal(isTutorQuizRequest(input), false, input);
  }
});

function build(extra) {
  return buildOfflineQuiz(context, index, [], extra);
}

test('offline quiz has math and English topic coverage with working lecture links and formula markup', () => {
  const samples = [
    ['二倍角', 'math.hs.s04'], ['裂项', 'math.hs.s02'], ['左右极限', 'math.calc-up.s02'],
    ['泰勒', 'math.calc-up.s04'], ['拉格朗日', 'math.calc-up.s08'], ['换序', 'math.calc-down.s04'],
    ['特征值', 'math.linear.s06'], ['贝叶斯', 'math.prob.s01'], ['定语从句', 'en.grammar.s06'],
    ['非谓语', 'en.grammar.s05'], ['切豆腐', 'en.sentences.s01'], ['熟词僻义', 'en.vocab.s03'],
  ];
  for (const [topic, lessonId] of samples) {
    const lesson = index.lessons.find(lesson => lesson.id === lessonId);
    assert.ok(lesson, topic);
    const initial = build({ question: `出一道${topic}热身题` });
    const easier = build({ easierThan: initial });
    const secondEasy = build({ easierThan: easier });
    const advanced = build({ harderThan: initial });
    const nextAdvanced = build({ harderThan: advanced });
    assert.equal(new Set([initial, easier, secondEasy, advanced, nextAdvanced].map(quiz => quiz.prompt)).size, 5, topic);
    for (const quiz of [initial, easier, secondEasy, advanced, nextAdvanced]) {
      assert.equal(quiz.lessonHref, `#/lectures/${lesson.doc}/${lesson.id}`);
      assert.equal(quiz.subject, lessonId.startsWith('en.') ? 'english' : 'math');
      assert.equal(quiz.topic, initial.topic);
      assert.deepEqual(validateTutorQuizCard(quiz), quiz, quiz.prompt);
      assert.equal(gradeTutorQuizAnswer(quiz, quiz.answer), true);
      const content = [quiz.prompt, quiz.hint, quiz.explanation, ...quiz.options?.map(option => option.text) ?? []].join('\n');
      for (const match of content.matchAll(/\$([^$]+)\$/gu)) {
        assert.match(katex.renderToString(formatHandwrittenTex(match[1]), { trust: false, strict: 'ignore' }), /class="katex"/u);
      }
    }
    assert.equal(initial.difficulty, 'warmup');
    assert.equal(easier.difficulty, 'warmup');
    assert.equal(advanced.difficulty, 'standard');
    assert.equal(build({ harderThan: easier }).prompt, initial.prompt);
    assert.equal(build({ easierThan: advanced }).prompt, initial.prompt);
  }
});

test('explicit memory targets outrank the current lesson and retrieval; locked contexts always reject quizzes', () => {
  const activeLesson = index.lessons.find(lesson => lesson.id === 'math.calc-up.s02');
  const profile = { topic: '非谓语经常看成谓语', subject: 'english', lessonId: 'en.grammar.s05', status: 'struggling' };
  const onMathPage = { ...context, activeLesson };
  const result = buildOfflineQuiz(onMathPage, index, [profile], { topic: profile, question: '出热身题',
    retrieved: [{ id: activeLesson.id, title: activeLesson.title }] });
  assert.equal(result.topic, profile.topic);
  assert.equal(result.kind, 'choice');
  assert.equal(result.lessonHref, '#/lectures/en.grammar/en.grammar.s05');
  const easier = buildOfflineQuiz(onMathPage, index, [], { easierThan: result });
  assert.equal(easier.topic, profile.topic);
  assert.notEqual(easier.prompt, result.prompt);
  assert.equal(buildOfflineQuiz({ ...onMathPage, examLocked: true }, index, [profile], { topic: profile, easierThan: result }), undefined);
});

test('offline quiz uses retrieved or learner topics with no active lesson and respects the 302 default scope', () => {
  const retrieved = [{ id: 'en.grammar.s06', title: '从句给谁干活', href: '#/lectures/en.grammar/en.grammar.s06' }];
  assert.equal(build({ retrieved }).topic, '定语从句');
  const memory = [{ topic: '裂项', subject: 'math', status: 'improving', href: lessonHref }];
  assert.equal(buildOfflineQuiz(context, index, memory).lessonHref, lessonHref);
  const track302 = { ...context, track: { math: '302', english: '204' } };
  const probability = [{ topic: '贝叶斯', subject: 'math', status: 'struggling' }];
  assert.match(buildOfflineQuiz(track302, index, probability).lessonHref, /math\.calc-up/u);
  assert.match(buildOfflineQuiz(track302, index, probability, { question: '出一道贝叶斯题' }).lessonHref, /math\.prob/u);
});
