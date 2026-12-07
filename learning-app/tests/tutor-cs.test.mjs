import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import katex from 'katex';
import { formatHandwrittenTex } from '../scripts/content/handwritten-tex.mjs';
import { emptyProgress } from '../src/progress/model.ts';
import { findTimedCollection, timedAttemptForRoute } from '../src/tutor/exam-lock.ts';
import { exportLearnerMemory, importLearnerMemory, summarizeLearnerMemory, upsertLearnerMemory } from '../src/tutor/memory.ts';
import { offlineTutor } from '../src/tutor/offline-tutor.ts';
import { buildOfflineQuiz, gradeTutorQuizAnswer, validateTutorQuizCard } from '../src/tutor/quiz.ts';
import { retrieveTutorChunks } from '../src/tutor/retrieval.ts';

const load = async name => JSON.parse(await readFile(new URL(`../public/data/${name}.json`, import.meta.url), 'utf8'));
const [index, search] = await Promise.all([load('index'), load('search-index')]);
const context = {
  route: '#/practice/cs.l0', pageTitle: '计算机 408 练习', track: { math: '302', english: '204' }, examLocked: false,
  weakSummary: { mistakeCount: 0, dueMistakes: 0, reviewDueCount: 0, topReasons: [], weakTopics: [] },
};

test('408 tutor retrieves the intended lecture for Chinese and English questions', () => {
  const cases = [
    ['pointer dereference', 'cs.pre.pre04'], ['链表为什么要先连后断', 'cs.ds.ds01'],
    ["two's complement", 'cs.pre.pre08'], ['移码怎么算', 'cs.pre.pre08'], ['IEEE754 单精度阶码', 'cs.co.co03'],
    ['Cache tag, set index and offset', 'cs.co.co07'], ['pipeline hazards forwarding', 'cs.co.co12'],
    ['PV 信号量', 'cs.os.os05'], ["banker's algorithm", 'cs.os.os09'],
    ['round robin 时间片', 'cs.os.os04'], ['paging page offset', 'cs.os.os10'],
    ['TLB 快表', 'cs.os.os11'], ['LRU 与 CLOCK 页面置换', 'cs.os.os12'],
    ['CIDR longest prefix match', 'cs.net.net07'], ['ARP 找下一跳', 'cs.net.net08'],
    ['TCP 拥塞窗口 cwnd', 'cs.net.net10'], ['Dijkstra 与 Floyd', 'cs.ds.ds09'],
    ['AVL 和 B trees', 'cs.ds.ds12'], ['hashing linear probing', 'cs.ds.ds13'], ['散列怎么处理冲突', 'cs.ds.ds13'],
    ['快排和堆排', 'cs.ds.ds15'],
    ['stable sort', 'cs.ds.ds14'], ['TLB、页表、磁盘、Cache 一次访存', 'cs.cross.x02'],
  ];
  for (const [query, id] of cases) {
    const hit = retrieveTutorChunks(query, search, context)[0];
    assert.equal(hit?.id, id, query);
    assert.equal(hit.scope, 'cs');
  }
});

test('408 cards cover warmups and worked applications with valid lecture links, formulas and grades', () => {
  const topics = ['C 指针', '二进制补码', '循环队列', 'AVL', '哈希表', 'IEEE 754', 'Cache', '流水线',
    '时间片', 'PV 信号量', '页面置换', 'CIDR', 'TCP'];
  const prompts = new Set();
  for (const topic of topics) {
    const initial = buildOfflineQuiz(context, index, [], { question: `出一道${topic}热身题` });
    const easier = buildOfflineQuiz(context, index, [], { easierThan: initial });
    const harder = buildOfflineQuiz(context, index, [], { harderThan: initial });
    assert.equal(initial.difficulty, 'warmup', topic);
    assert.equal(easier.difficulty, 'warmup', topic);
    assert.equal(harder.difficulty, 'standard', topic);
    for (const quiz of [initial, easier, harder]) {
      assert.equal(quiz.subject, 'cs');
      assert.equal(quiz.topic, initial.topic);
      assert.ok(index.lessons.some(lesson => quiz.lessonHref === `#/lectures/${lesson.doc}/${lesson.id}`), quiz.prompt);
      assert.deepEqual(validateTutorQuizCard(quiz), quiz, quiz.prompt);
      assert.equal(gradeTutorQuizAnswer(quiz, quiz.answer), true);
      if (quiz.kind === 'fill') assert.equal(gradeTutorQuizAnswer(quiz, `${Number(quiz.answer) * 2}/2`), true);
      prompts.add(quiz.prompt);
      const content = [quiz.prompt, quiz.hint, quiz.explanation, ...quiz.options?.map(option => option.text) ?? []].join('\n');
      for (const match of content.matchAll(/\$([^$]+)\$/gu)) {
        assert.match(katex.renderToString(formatHandwrittenTex(match[1]), { trust: false, strict: 'ignore' }), /class="katex"/u);
      }
    }
  }
  assert.equal(prompts.size, 39);
});

test('408 tutor explains the CS page and restores CS learner memory', () => {
  const progress = emptyProgress(index.packId, 10, 'Asia/Shanghai');
  const lesson = index.lessons.find(entry => entry.id === 'cs.co.co07');
  const href = `#/lectures/${lesson.doc}/${lesson.id}`;
  const notes = upsertLearnerMemory([], {
    topic: lesson.title, subject: 'cs', href, lessonId: lesson.id, note: '总忘记先数 Cache 的组数',
    status: 'struggling', source: 'manual',
  }, 20);
  assert.deepEqual(importLearnerMemory([], exportLearnerMemory(notes)), notes);
  const page = { ...context, route: href, activeLesson: lesson, learnerMemory: summarizeLearnerMemory(notes) };
  const answer = offlineTutor('用大白话再讲一遍', index, progress, page);
  assert.match(answer.reply, /块内偏移[\s\S]+组号[\s\S]+总忘记先数 Cache 的组数/u);
  assert.equal(answer.links[0].href, href);
  assert.match(answer.links[1].href, /^#\/practice\/cs\.l/u);
  const foundation = offlineTutor('补一下需要的高中基础', index, progress, page);
  assert.match(foundation.links[0].href, /cs\.pre\.pre07$/u);
  assert.equal(offlineTutor('考考我', index, progress, page).quiz?.subject, 'cs');
});

test('CS and compatible legacy exam routes lock the tutor, and timed papers stay out of source retrieval', () => {
  const progress = emptyProgress(index.packId, 10, 'Asia/Shanghai');
  const mock = findTimedCollection(index, '408-1');
  assert.equal(mock.id, 'cs.mock.1');
  const attempt = { id: 'timed', owner: mock.id, status: 'in-progress', packId: index.packId, deadlineAt: 100 };
  progress.attempts[attempt.id] = attempt;
  assert.equal(timedAttemptForRoute(progress, mock, index.packId), attempt);
  const math = findTimedCollection(index, '301');
  const legacy = { ...attempt, id: 'legacy', owner: math.id, packId: index.previousPackId };
  progress.attempts[legacy.id] = legacy;
  assert.ok(index.previousPackId);
  assert.equal(timedAttemptForRoute(progress, math, index.packId, undefined, index.previousPackId), legacy);
  assert.equal(timedAttemptForRoute(progress, math, index.packId), undefined);
  const locked = { ...context, examLocked: true };
  assert.deepEqual(retrieveTutorChunks('Cache tag', search, locked), []);
  assert.equal(buildOfflineQuiz(locked, index, [], { question: '出一道 Cache 题' }), undefined);
  assert.deepEqual(offlineTutor('这题答案是什么？', index, progress, locked), { reply: '模考中已锁定。交卷后我可以带你复盘。' });
  assert.equal(search.entries.filter(chunk => /cs\.(?:mock|diag)\b/u.test(chunk.href)).length, 0);
});
