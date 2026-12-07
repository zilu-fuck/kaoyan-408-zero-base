import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { dirname } from 'node:path';
import test from 'node:test';
import katex from 'katex';
import { createTutorHandler } from '../scripts/tutor-server.mjs';
import { newAttempt, submitAttempt } from '../src/exam/grading.ts';
import { emptyProgress, recordMistake } from '../src/progress/model.ts';
import { offlineTutor, summarizeTutorExam, summarizeWeaknesses } from '../src/tutor/offline-tutor.ts';
import { TUTOR_PROMPTS } from '../src/tutor/types.ts';

const pack = async (name) => JSON.parse(await readFile(new URL(`../public/data/${name}.json`, import.meta.url), 'utf8'));
const [index, lectures, prompt, review, examReview] = await Promise.all([
  pack('index'), pack('lectures/math.calc-up'), pack('prompt/math.l1'), pack('review/math.l1'), pack('review/math.diag'),
]);
const date = Date.parse('2026-12-07T02:00:00Z');
const progressState = () => emptyProgress(index.packId, date, 'Asia/Shanghai');
const context = (progress, extra) => ({
  route: '#/', pageTitle: '学习驾驶舱', track: { math: '301', english: '201' }, examLocked: false,
  weakSummary: summarizeWeaknesses(index, progress, date), ...extra,
});
const lesson = { ...lectures.lessons.find(entry => entry.id === 'math.calc-up.s02'), doc: 'math.calc-up' };
const lessonHref = '#/lectures/math.calc-up/math.calc-up.s02';

function ask(preset, progress = progressState(), extra) {
  return offlineTutor(preset, index, progress, context(progress, extra));
}

function paths(reply) {
  for (const { href } of reply.links) {
    const [, route, owner, id] = href.split('/');
    if (route === 'lectures') assert.ok(index.lessons.some(lesson => lesson.doc === owner && lesson.id === id), href);
    else if (route === 'practice') assert.ok(index.collections.some(collection => collection.id === owner && collection.questions.some(question => question.id === id)), href);
    else assert.equal(href, '#/mistakes');
  }
  return reply.links.map(link => link.href);
}

test('offline tutor gives a starting action and valid links for an empty mistake book', () => {
  const result = ask(TUTOR_PROMPTS.weaknesses);
  assert.match(result.reply, /错题本还是空的/);
  assert.match(result.reply, /三步安排/);
  assert.equal(paths(result).at(-1), '#/mistakes');
  assert.equal(result.links.length, 3);
});

test('offline tutor groups mistakes, detects due review cards, and links three remediation actions', () => {
  const progress = progressState();
  for (const [qid, reasons, due] of [
    ['math.l1.q4', ['计算', '方法', '条件漏读'], '2026-12-07'],
    ['math.l1.q5', ['计算', '方法', '时间'], '2026-12-10'],
    ['en.l1.q1', ['主干', '词义', '定位', '偷换概念', '干扰项'], '2026-12-07'],
  ]) progress.mistakes[qid] = { reasons, due, attempts: [], firstError: '', history: [] };
  progress.reviews[index.reviewIds[0]] = { firstDay: '2026-12-07', due: '2026-12-07', step: 0, last: 'again' };
  const summary = summarizeWeaknesses(index, progress, date);
  assert.equal(summary.mistakeCount, 3);
  assert.equal(summary.dueMistakes, 2);
  assert.equal(summary.reviewDueCount, 1);
  assert.deepEqual(new Map(summary.topReasons.map(({ reason, count }) => [reason, count])), new Map([
    ['条件漏读', 1], ['方法', 2], ['计算', 2], ['词义', 1], ['主干', 1], ['定位', 1], ['干扰项', 1], ['时间', 1],
  ]));
  const result = ask(TUTOR_PROMPTS.weaknesses, progress, { route: '#/mistakes' });
  assert.match(result.reply, /计算 2 道/);
  assert.match(result.reply, /先处理这些卡点/);
  assert.deepEqual(paths(result).map(href => href.split('/')[1]), ['lectures', 'practice', 'mistakes']);
});

test('offline tutor explains the actual current lesson with KaTeX and its practice link', () => {
  const result = ask(TUTOR_PROMPTS.explain, undefined, { activeLesson: lesson, route: lessonHref });
  assert.match(result.reply, /左右极限、连续与三类间断点/);
  assert.match(result.reply, /两边接近同一个高度/);
  const formulas = [...result.reply.matchAll(/\$([^$]+)\$/gu)].map(match => match[1]);
  assert.ok(formulas.length > 0);
  for (const tex of formulas) assert.match(katex.renderToString(tex, { trust: false }), /class="katex"/);
  assert.deepEqual(paths(result), [lessonHref, '#/practice/math.l1/math.l1.q4']);
});

test('offline tutor walks through the current question and includes the submitted answer', () => {
  const id = 'math.l1.q4';
  const question = { ...prompt.questions.find(item => item.id === id), ...review.questions.find(item => item.id === id),
    owner: 'math.l1', userAnswer: '我直接把右边的值当极限。' };
  const result = ask(TUTOR_PROMPTS.steps, undefined, { activeQuestion: question, route: `#/practice/math.l1/${id}` });
  assert.match(result.reply, /第 4 题/);
  assert.match(result.reply, /我直接把右边的值当极限/);
  assert.match(result.reply, /1\. .+[\s\S]+2\. .+/);
  assert.match(result.reply, /参考答案/);
  assert.deepEqual(paths(result), [lessonHref, `#/practice/math.l1/${id}`]);
});

test('offline tutor finds a relevant high-school prerequisite and gives a simpler warm-up', () => {
  const foundation = ask(TUTOR_PROMPTS.foundation, undefined, { activeLesson: lesson });
  assert.match(foundation.reply, /基础/);
  assert.ok(paths(foundation).some(href => href.startsWith('#/lectures/math.hs/')));
  const warmup = ask(TUTOR_PROMPTS.warmup, undefined, { activeLesson: lesson });
  assert.match(warmup.reply, /先做一题热身[\s\S]+左右极限/);
  assert.match(warmup.reply, /做完再核对/);
  assert.equal(paths(warmup)[0], lessonHref);
});

test('offline tutor uses the requested submitted result and honors the exam lock', () => {
  const progress = progressState();
  const paper = index.collections.find(collection => collection.code === 'math-diag');
  const ids = paper.questions.map(question => question.id);
  const draft = newAttempt(paper.id, index.packId, ids, date, paper.minutes);
  const finished = submitAttempt({ ...draft, frozenAt: date + 1000 }, examReview.questions, date + 1000);
  progress.attempts[finished.id] = finished;
  const reopened = { ...newAttempt(paper.id, index.packId, ids, date + 2000, paper.minutes), id: 'still-timed' };
  progress.attempts[reopened.id] = reopened;
  recordMistake(progress, finished, ids[0], date + 1000, { reasons: ['方法'] });
  assert.equal(context(progress).weakSummary.recentExam.id, finished.id);
  assert.equal(summarizeTutorExam(index, progress, reopened.id), undefined);
  assert.equal(summarizeTutorExam(index, progress, finished.id).max2, 200);
  const result = ask(TUTOR_PROMPTS.exam, progress, { examAttemptId: finished.id });
  assert.match(result.reply, /先看这几处失分/);
  assert.ok(paths(result).some(href => href.startsWith('#/practice/math.diag/')));
  assert.deepEqual(ask(TUTOR_PROMPTS.exam, progress, { activeLesson: lesson, examLocked: true }), { reply: '模考中已锁定。交卷后我可以带你复盘。' });
});

async function tutorHttp(t, options = {}) {
  const handle = createTutorHandler(options);
  const server = createServer((req, res) => {
    if (!handle(req, res)) { res.writeHead(404); res.end('static-fallback'); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
    server.closeAllConnections();
  }));
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  const send = (path, { method = 'GET', headers, body, chunks } = {}) => new Promise((resolve, reject) => {
    const req = request(origin + path, { method, headers }, response => {
      const received = [];
      response.on('data', chunk => received.push(chunk));
      response.on('end', () => {
        const text = Buffer.concat(received).toString('utf8');
        const json = text && response.headers['content-type']?.startsWith('application/json') ? JSON.parse(text) : undefined;
        resolve({ status: response.statusCode, headers: response.headers, text, json });
      });
      response.on('error', reject);
    });
    req.on('error', reject);
    for (const chunk of chunks ?? []) req.write(chunk);
    req.end(body);
  });
  const chat = (body, headers) => send('/api/tutor/chat', { method: 'POST', body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...headers } });
  return { origin, port, send, chat };
}

test('tutor API validates the actual loopback port, both same origins, methods and JSON', async t => {
  const { origin, port, send, chat } = await tutorHttp(t, { detectCodex: () => null });
  const query = { mode: 'offline', text: '怎么学？' };
  assert.equal((await chat(query, { Host: 'evil.example:' + port })).status, 421);
  assert.equal((await chat(query, { Host: '127.0.0.1:1' })).status, 421);
  assert.equal((await chat(query, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await chat(query, { Origin: 'null' })).status, 403);
  assert.equal((await chat(query, { Origin: `http://localhost:${port}` })).status, 403);
  assert.equal((await chat(query, { Host: `localhost:${port}`, Origin: `http://localhost:${port}` })).status, 200);
  assert.equal((await chat(query, { Origin: origin })).status, 200);
  assert.equal((await chat({ ...query, context: { examLocked: true } })).status, 403);
  assert.equal((await chat(query, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await send('/api/tutor/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' })).status, 400);
  const head = await send('/api/tutor/status', { method: 'HEAD' });
  assert.equal(head.status, 405);
  assert.equal(head.headers.allow, 'GET');
  for (const url of ['/', '/api/tutor/other', '/api/tutor/chat/extra']) {
    assert.equal((await send(url, { method: 'POST' })).text, 'static-fallback');
  }
});

test('tutor rejects both declared and streamed bodies over 128 KiB', async t => {
  const { send } = await tutorHttp(t);
  const large = 'a'.repeat(128 * 1024 + 12);
  const headers = { 'Content-Type': 'application/json' };
  const declared = await send('/api/tutor/chat', { method: 'POST', headers: { ...headers, 'Content-Length': large.length }, body: large });
  const streamed = await send('/api/tutor/chat', { method: 'POST', headers, chunks: [large.slice(0, 70000), large.slice(70000)] });
  assert.equal(declared.status, 413);
  assert.equal(streamed.status, 413);
});

test('status reports deterministic Codex or offline defaults without probing login', async t => {
  for (const command of ['codex-test.exe', null]) {
    const { send } = await tutorHttp(t, { detectCodex: () => command });
    const status = await send('/api/tutor/status');
    assert.equal(status.status, 200);
    assert.equal(status.headers['cache-control'], 'no-store');
    assert.deepEqual(status.json, { ok: true, codexAvailable: Boolean(command), codexCommandHint: command,
      defaultMode: command ? 'codex' : 'offline', modes: ['codex', 'openai-compatible', 'offline'] });
  }
});

test('Codex mock receives an isolated readonly invocation, opt-in model and prompt on stdin', async t => {
  const invocations = [];
  const { chat } = await tutorHttp(t, { runCodex: async call => {
    invocations.push(call);
    assert.deepEqual(await readdir(call.cwd), []);
    assert.equal(dirname(call.outputFile), call.cwd);
    await writeFile(call.outputFile, '先从左右两边看。\n');
  } });
  const query = { mode: 'codex', text: '怎么算 $x^2$？', context: { pageTitle: '讲义馆' },
    history: [{ role: 'assistant', content: '先看定义。' }] };
  assert.deepEqual((await chat(query)).json, { ok: true, mode: 'codex', reply: '先从左右两边看。' });
  assert.equal((await chat({ ...query, codex: { model: 'gpt-6.2-sol', reasoningEffort: 'high' } })).status, 200);
  const [first, second] = invocations;
  assert.deepEqual(first.args.slice(0, 6), ['exec', '--sandbox', 'read-only', '--skip-git-repo-check', '--color', 'never']);
  assert.ok(first.args.includes('model_reasoning_effort="low"'));
  assert.ok(first.args.includes('--ephemeral'));
  assert.ok(first.args.includes('--ignore-user-config'));
  assert.equal(first.args.at(-1), '-');
  assert.equal(first.args[first.args.indexOf('--output-last-message') + 1], first.outputFile);
  assert.ok(first.prompt.includes('高一基础') && first.prompt.includes('严禁执行命令'));
  for (const text of [query.text, query.context.pageTitle, query.history[0].content]) {
    assert.ok(first.prompt.includes(text));
    assert.ok(!first.args.includes(text));
  }
  assert.ok(second.args.includes('model_reasoning_effort="high"'));
  assert.equal(second.args[second.args.indexOf('--model') + 1], 'gpt-6.2-sol');
  assert.equal(existsSync(first.cwd), false);
  assert.equal(existsSync(second.cwd), false);
  assert.equal((await chat({ ...query, codex: { model: 'model & echo bad' } })).status, 400);
  assert.equal(invocations.length, 2);
});

test('tutor scrubs Codex errors and cleans up the work directory on failure and timeout', async t => {
  const query = { mode: 'codex', text: '怎样学？' };
  const missing = await tutorHttp(t, { detectCodex: () => null });
  assert.equal((await missing.chat(query)).status, 503);
  let failedCwd;
  const failed = await tutorHttp(t, { runCodex: ({ cwd }) => { failedCwd = cwd; throw new Error('private-cli-stderr'); } });
  const failure = await failed.chat(query);
  assert.equal(failure.status, 502);
  assert.match(failure.json.error, /codex login/);
  assert.doesNotMatch(failure.text, /private-cli-stderr/);
  assert.equal(existsSync(failedCwd), false);

  let timedCwd;
  let didAbort = false;
  const timeout = await tutorHttp(t, { timeouts: { codex: 100 }, runCodex: ({ cwd, signal }) => {
    timedCwd = cwd;
    return new Promise((_, reject) => {
      function aborted() { didAbort = true; reject(signal.reason); }
      if (signal.aborted) aborted();
      else signal.addEventListener('abort', aborted, { once: true });
    });
  } });
  assert.equal((await timeout.chat(query)).status, 504);
  assert.equal(didAbort, true);
  assert.equal(existsSync(timedCwd), false);
});

test('closing the browser request aborts the running Codex job', { timeout: 10_000 }, async t => {
  let started;
  let interrupted;
  const running = new Promise(resolve => { started = resolve; });
  const aborted = new Promise(resolve => { interrupted = resolve; });
  const server = await tutorHttp(t, { runCodex: ({ signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => { interrupted(); reject(signal.reason); }, { once: true });
    started();
  }) });
  const controller = new AbortController();
  const response = fetch(server.origin + '/api/tutor/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'codex', text: '为什么？' }), signal: controller.signal });
  await running;
  controller.abort();
  await assert.rejects(response, { name: 'AbortError' });
  await aborted;
});

test('OpenAI-compatible mode posts to the chosen endpoint with the key only in the request header', async t => {
  const calls = [];
  const { chat } = await tutorHttp(t, { fetchImpl: async (url, options) => {
    calls.push({ url, options });
    return Response.json({ choices: [{ message: { content: '**先读题。**' } }] });
  } });
  const query = { mode: 'openai-compatible', text: '我卡住了', api: { baseUrl: 'https://example.test/v1/', apiKey: 'TEST_KEY', model: 'classroom' } };
  const first = await chat(query);
  assert.deepEqual(first.json, { ok: true, mode: query.mode, reply: '**先读题。**' });
  assert.doesNotMatch(first.text, /TEST_KEY/);
  assert.equal(calls[0].url, 'https://example.test/v1/chat/completions');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer TEST_KEY');
  assert.equal(calls[0].options.redirect, 'error');
  assert.doesNotMatch(calls[0].options.body, /TEST_KEY/);
  const data = JSON.parse(calls[0].options.body);
  assert.equal(data.model, 'classroom');
  assert.equal(data.messages[0].role, 'system');
  assert.match(data.messages.at(-1).content, /我卡住了/);
  const local = await chat({ ...query, api: { baseUrl: 'http://127.0.0.1:11434/v1', model: 'local-model' } });
  assert.equal(local.status, 200);
  assert.equal(calls[1].url, 'http://127.0.0.1:11434/v1/chat/completions');
  assert.equal(calls[1].options.headers.Authorization, undefined);
  for (const baseUrl of ['file:///private', 'http://example.test/v1', 'http://127.0.0.1.example.test/v1', 'https://user:pw@example.test/v1']) {
    assert.equal((await chat({ ...query, api: { ...query.api, baseUrl } })).status, 400);
  }
  assert.equal(calls.length, 2);
});
