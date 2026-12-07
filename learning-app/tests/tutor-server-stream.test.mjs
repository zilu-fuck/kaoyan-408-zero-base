import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { createTutorHandler } from '../scripts/tutor-server.mjs';

const chatPath = '/api/tutor/chat';
const apiQuestion = {
  mode: 'openai-compatible', text: '二倍角怎么用？',
  api: { baseUrl: 'https://example.test/v1', model: 'classroom', apiKey: 'test-key' },
};

async function listen(t, handle) {
  const server = createServer(handle);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  return `http://127.0.0.1:${server.address().port}`;
}

async function tutor(t, options) {
  const origin = await listen(t, createTutorHandler(options));
  return {
    origin,
    chat(query, options = {}) {
      return fetch(origin + chatPath, {
        method: 'POST', body: JSON.stringify(query), signal: options.signal,
        headers: { 'Content-Type': 'application/json', ...options.headers },
      });
    },
  };
}

async function* frames(response) {
  const decoder = new TextDecoder();
  let pending = '';
  for await (const chunk of response.body) {
    pending += decoder.decode(chunk, { stream: true });
    const blocks = pending.split('\n\n');
    pending = blocks.pop();
    for (const block of blocks) {
      const [event, data] = block.split('\n');
      yield [event.slice(7), JSON.parse(data.slice(6))];
    }
  }
  assert.equal(pending + decoder.decode(), '');
}

function apiChunk(text) {
  return `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\r\n\r\n`;
}

test('API stream forwards split UTF-8 SSE data before completion and bounds tutor context', { timeout: 10_000 }, async t => {
  let release;
  let sent;
  const { chat } = await tutor(t, { fetchImpl: async (_, request) => {
    sent = request;
    return new Response(new ReadableStream({ start(controller) {
      const first = Buffer.from(': keepalive\r\n\r\n' + apiChunk('先看二倍角。'));
      const cut = first.indexOf(Buffer.from('先')) + 1;
      controller.enqueue(first.subarray(0, cut));
      controller.enqueue(first.subarray(cut, -1));
      controller.enqueue(first.subarray(-1));
      release = () => {
        controller.enqueue(Buffer.from('data: {"choices":[\r\ndata: {"delta":{"content":"再代入。"}}]}\r\n\r\n'));
        controller.enqueue(Buffer.from('data: [DONE]\n\n'));
        controller.close();
      };
    } }), { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } });
  } });
  const lesson = {
    kind: 'lesson', scope: 'math', title: '三角函数公式', subtitle: '二倍角',
    href: '#/lectures/math.hs/math.hs.s02', terms: ['二倍角'], excerpt: String.raw`先看 $\sin(2x)$。`,
  };
  const exam = { ...lesson, kind: 'practice', id: 'bad', href: '#/practice/math.mock1/math.mock1.q1', excerpt: '考试里的答案' };
  const learning = { topic: '记不牢公式', subject: 'math', status: 'struggling', note: '试着用和角推出二倍角', internal: '无关私有字段' };
  const response = await chat({ ...apiQuestion, stream: true, context: {
    pageTitle: '驾驶舱', retrieved: [exam, ...Array.from({ length: 5 }, (_, i) => ({ ...lesson, id: `lesson-${i}`, answer: '不应传递的字段' }))],
    learnerMemory: [{ ...learning, topic: '已经会了', status: 'mastered' }, ...Array.from({ length: 10 }, (_, i) => ({ ...learning, topic: `卡点 ${i}` }))],
  } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'text/event-stream; charset=utf-8');
  assert.equal(response.headers.get('cache-control'), 'no-cache, no-transform');
  assert.equal(response.headers.get('connection'), 'keep-alive');
  const events = frames(response);
  const status = (await events.next()).value;
  assert.deepEqual(status, ['status', { stage: 'thinking', text: '老师正在读题…' }]);
  assert.deepEqual((await events.next()).value, ['delta', { text: '先看二倍角。' }]);
  release();
  assert.deepEqual(await Array.fromAsync(events), [
    ['delta', { text: '再代入。' }],
    ['done', { ok: true, mode: apiQuestion.mode, reply: '先看二倍角。再代入。' }],
  ]);

  const data = JSON.parse(sent.body);
  assert.equal(data.stream, true);
  assert.equal(sent.headers.Accept, 'text/event-stream');
  assert.equal(sent.headers.Authorization, 'Bearer test-key');
  assert.equal(sent.redirect, 'error');
  assert.match(data.messages[0].content, /context\.retrieved[\s\S]+context\.learnerMemory[\s\S]+quiz-json/);
  const [, rawContext] = data.messages.at(-1).content.split('\n');
  const context = JSON.parse(rawContext);
  assert.equal(context.pageTitle, '驾驶舱');
  assert.deepEqual(context.retrieved.map(({ id }) => id), ['lesson-0', 'lesson-1', 'lesson-2']);
  assert.equal(context.retrieved[0].excerpt, lesson.excerpt);
  assert.equal(context.learnerMemory.length, 8);
  assert.equal(context.learnerMemory[0].topic, '卡点 0');
  assert.doesNotMatch(sent.body, /test-key|不应传递的字段|考试里的答案|已经会了|无关私有字段/);
});

test('remote tutor receives CS learning sources and memory without timed paper retrieval', async t => {
  let sent;
  const { chat } = await tutor(t, { fetchImpl: async (_, request) => {
    sent = JSON.parse(request.body);
    return Response.json({ choices: [{ message: { content: '先画出链表的箭头。' } }] });
  } });
  const practice = { id: 'cs.l4.q1', kind: 'practice', scope: 'cs', title: '指针练习',
    href: '#/practice/cs.l4/cs.l4.q1', excerpt: '画出插入结点后的链表。' };
  const template = { id: 'cs.ref.template-120', kind: 'template', scope: 'cs', title: '单链表逆置',
    href: '#/lectures/cs.ref/cs.ref.ref05/l120', excerpt: '保存后继，再反转箭头。' };
  const timed = { ...practice, id: 'cs.mock.1.q1', href: '#/practice/cs.mock.1/cs.mock.1.q1', excerpt: '模考答案' };
  const learnerMemory = [{ topic: '链表', subject: 'cs', status: 'struggling', note: '先保留后继' }];
  const response = await chat({ ...apiQuestion, text: '链表要怎么连？',
    context: { retrieved: [timed, practice, template], learnerMemory } });
  assert.equal(response.status, 200);
  await response.json();
  const [, rawContext] = sent.messages.at(-1).content.split('\n');
  const context = JSON.parse(rawContext);
  assert.deepEqual(context.retrieved.map(row => row.id), [practice.id, template.id]);
  assert.deepEqual(context.learnerMemory, learnerMemory);
  assert.doesNotMatch(JSON.stringify(sent), /模考答案/u);
});

test('Accept can request SSE, upstream JSON still works, and the old JSON call keeps its contract', async t => {
  const calls = [];
  const { chat } = await tutor(t, { fetchImpl: async (_, request) => {
    calls.push(JSON.parse(request.body));
    return Response.json({ choices: [{ message: { content: '一个完整答案。' } }] });
  } });
  const answer = { ok: true, mode: apiQuestion.mode, reply: '一个完整答案。' };
  const streamed = await chat(apiQuestion, { headers: { Accept: 'application/json, text/event-stream' } });
  const events = await Array.fromAsync(frames(streamed));
  assert.deepEqual(events.slice(1), [['delta', { text: answer.reply }], ['done', answer]]);
  const normal = await chat({ ...apiQuestion, stream: false });
  assert.equal(normal.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.deepEqual(await normal.json(), answer);
  assert.equal(calls[0].stream, true);
  assert.equal('stream' in calls[1], false);
});

test('SSE failures hide raw upstream error data', async t => {
  const { chat } = await tutor(t, { fetchImpl: async () => new Response(apiChunk('已经收到问题。') +
    'event: error\r\ndata: {"error":{"message":"private upstream error"}}\r\n\r\n',
  { headers: { 'Content-Type': 'text/event-stream' } }) });
  const response = await chat({ ...apiQuestion, stream: true });
  assert.equal(response.status, 200);
  assert.deepEqual((await Array.fromAsync(frames(response))).slice(1), [
    ['delta', { text: '已经收到问题。' }],
    ['error', { ok: false, error: 'API 的流式回答格式有误。请重试，或切换到离线伴学。' }],
  ]);
});

test('Host, Origin and exam lock checks happen before opening SSE or calling the model', async t => {
  let calls = 0;
  const { origin, chat } = await tutor(t, { fetchImpl: async () => { calls++; } });
  const body = JSON.stringify({ ...apiQuestion, stream: true });
  const viaHost = await new Promise((resolve, reject) => {
    const req = request(origin + chatPath, {
      method: 'POST', headers: { Host: 'evil.example', Accept: 'text/event-stream', 'Content-Type': 'application/json' },
    }, resolve);
    req.on('error', reject);
    req.end(body);
  });
  assert.equal(viaHost.statusCode, 421);
  viaHost.resume();
  const viaOrigin = await chat({ ...apiQuestion, stream: true }, { headers: { Origin: 'https://evil.example' } });
  assert.equal(viaOrigin.status, 403);
  assert.equal((await viaOrigin.json()).ok, false);
  const locked = await chat({ ...apiQuestion, stream: true, context: { examLocked: true } });
  assert.equal(locked.status, 403);
  assert.match((await locked.json()).error, /模考中已锁定/);
  assert.equal(calls, 0);
});

test('disconnect after an API delta closes the active upstream HTTP response', { timeout: 10_000 }, async t => {
  let upstreamClosed;
  const closed = new Promise(resolve => { upstreamClosed = resolve; });
  const upstream = await listen(t, (req, res) => {
    req.resume();
    res.once('close', upstreamClosed);
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write(apiChunk('还没完成。'));
  });
  const { chat } = await tutor(t);
  const controller = new AbortController();
  const response = await chat({ ...apiQuestion, stream: true, api: { baseUrl: upstream, model: 'mock' } }, { signal: controller.signal });
  const events = frames(response);
  await events.next();
  assert.deepEqual((await events.next()).value, ['delta', { text: '还没完成。' }]);
  controller.abort();
  await closed;
});

async function codexFixture(t, source) {
  const root = await mkdtemp(join(tmpdir(), 'kaoyan-tutor-fixture-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 3 }));
  const windows = process.platform === 'win32';
  const command = join(root, windows ? 'codex.cmd' : 'codex');
  if (windows) await writeFile(command, '@echo off\r\nnode "%~dp0mock.mjs" %*\r\n');
  const code = `
    import { spawn } from 'node:child_process';
    import { existsSync, writeFileSync } from 'node:fs';
    import { setTimeout as delay } from 'node:timers/promises';
    const emit = value => process.stdout.write(JSON.stringify(value) + '\\n');
    const marker = name => new URL(name, import.meta.url);
    if (!process.argv.includes('--json')) process.exit(2);
    for await (const chunk of process.stdin) { /* consume the prompt */ }
    writeFileSync(marker('cwd.txt'), process.cwd());
    ${source}
  `;
  await writeFile(windows ? join(root, 'mock.mjs') : command, '#!/usr/bin/env node\n' + code, { mode: 0o700 });
  return { command, root, cwd: () => readFile(join(root, 'cwd.txt'), 'utf8') };
}

test('Codex subprocess streams staged JSONL and forwards completed assistant text without repeating the snapshot', { timeout: 12_000 }, async t => {
  const mock = await codexFixture(t, `
    emit({type:'thread.started',thread_id:'test'});
    emit({type:'turn.started'});
    emit({type:'item.completed',item:{id:'r',type:'reasoning',text:'private reasoning'}});
    const message = { id:'m', type:'agent_message' };
    emit({type:'item.updated',item:{...message,text:'先通分'}});
    while (!existsSync(marker('release.txt'))) await delay(20);
    emit({type:'item.completed',item:{...message,text:'先通分，再算。'}});
    emit({type:'turn.completed'});
  `);
  const { chat } = await tutor(t, { detectCodex: () => mock.command });
  const events = frames(await chat({ mode: 'codex', text: '怎么通分？', stream: true }));
  for (let i = 0; i < 3; i++) assert.equal((await events.next()).value[0], 'status');
  assert.deepEqual((await events.next()).value, ['delta', { text: '先通分' }]);
  const working = await mock.cwd();
  assert.ok(existsSync(working));
  await writeFile(join(mock.root, 'release.txt'), '');
  assert.deepEqual(await Array.fromAsync(events), [
    ['delta', { text: '，再算。' }],
    ['done', { ok: true, mode: 'codex', reply: '先通分，再算。' }],
  ]);
  assert.equal(existsSync(working), false);
});

function processAlive(pid) {
  try { process.kill(pid, 0); } catch (error) { return error.code !== 'ESRCH'; }
  if (process.platform !== 'linux') return true;
  try { return !/\) Z /.test(readFileSync(`/proc/${pid}/stat`, 'utf8')); }
  catch (error) { return error.code !== 'ENOENT'; }
}

test('disconnect stops the Codex subprocess tree and removes its isolated directory', { timeout: 15_000 }, async t => {
  const mock = await codexFixture(t, `
    const helper = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {stdio:'ignore',windowsHide:true});
    writeFileSync(marker('pids.json'), JSON.stringify([process.pid, helper.pid]));
    emit({type:'item.completed',item:{id:'m',type:'agent_message',text:'还在整理。'}});
    setInterval(() => {}, 1000);
  `);
  const { chat } = await tutor(t, { detectCodex: () => mock.command });
  const controller = new AbortController();
  const events = frames(await chat({ mode: 'codex', text: '怎么通分？', stream: true }, { signal: controller.signal }));
  await events.next();
  assert.deepEqual((await events.next()).value, ['delta', { text: '还在整理。' }]);
  const working = await mock.cwd();
  const pids = JSON.parse(await readFile(join(mock.root, 'pids.json'), 'utf8'));
  assert.ok(pids.every(processAlive));
  t.after(() => {
    for (const pid of pids) if (processAlive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { /* process already exited */ }
  });
  controller.abort();
  const deadline = Date.now() + 8_000;
  while (Date.now() < deadline && (existsSync(working) || pids.some(processAlive))) await delay(35);
  assert.deepEqual(pids.map(processAlive), [false, false]);
  assert.equal(existsSync(working), false);
});
