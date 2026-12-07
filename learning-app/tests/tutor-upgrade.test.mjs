import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { emptyProgress } from '../src/progress/model.ts';
import {
  deleteLearnerMemory, exportLearnerMemory, importLearnerMemory, nextLearnerMemoryStatus, readLearnerMemory,
  summarizeLearnerMemory, syncLearnerMemory, upsertLearnerMemory,
} from '../src/tutor/memory.ts';
import { offlineTutor, summarizeWeaknesses } from '../src/tutor/offline-tutor.ts';
import { retrieveTutorChunks } from '../src/tutor/retrieval.ts';
import { readTutorResponse } from '../src/tutor/stream.ts';

const load = async name => JSON.parse(await readFile(new URL(`../public/data/${name}.json`, import.meta.url), 'utf8'));
const [index, searchIndex] = await Promise.all([load('index'), load('search-index')]);
const now = Date.parse('2026-12-07T02:00:00Z');
const progressState = () => emptyProgress(index.packId, now, 'Asia/Shanghai');
const note = (topic, change = {}) => ({ topic, subject: 'math', note: '', status: 'struggling', source: 'manual', ...change });

test('learner memory merges normalized topics, preserves manual details and edits by id', () => {
  const notes = upsertLearnerMemory([], note('TAYLOR 展开', { note: '先写到二阶', href: '#/lectures/math.calc-up/math.calc-up.s05' }), now);
  const merged = upsertLearnerMemory(notes, note('ｔａｙｌｏｒ展开', { source: 'auto', note: '容易漏阶乘' }), now + 1);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, notes[0].id);
  assert.equal(merged[0].note, '先写到二阶。容易漏阶乘');
  assert.equal(merged[0].href, notes[0].href);
  assert.equal(merged[0].source, 'manual');
  const edited = upsertLearnerMemory(merged, { ...merged[0], topic: '泰勒', note: '改过的备注' }, now + 2);
  assert.equal(edited.length, 1);
  assert.equal(edited[0].topic, '泰勒');
  assert.equal(edited[0].note, '改过的备注');
  const readded = upsertLearnerMemory(edited, note('Taylor展开'), now + 2);
  assert.equal(new Set(readded.map(entry => entry.id)).size, 2);
  assert.deepEqual(deleteLearnerMemory(edited, edited[0].id), []);
  const unsafe = upsertLearnerMemory([], note('外部地址', { href: 'javascript:alert(1)' }), now);
  assert.equal(unsafe[0].href, undefined);
});

test('learner memory cycles status, keeps 40 recent notes and emits eight clipped active topics', () => {
  assert.equal(nextLearnerMemoryStatus('struggling'), 'improving');
  assert.equal(nextLearnerMemoryStatus('improving'), 'mastered');
  assert.equal(nextLearnerMemoryStatus('mastered'), 'struggling');
  let list = [];
  for (let i = 0; i < 45; i++) {
    list = upsertLearnerMemory(list, note(`知识点 ${i}`, { note: '步骤'.repeat(150), status: i % 3 ? 'struggling' : 'mastered' }), now + i);
  }
  assert.equal(list.length, 40);
  const firstMastered = list.findIndex(entry => entry.status === 'mastered');
  assert.ok(firstMastered > 0);
  assert.ok(list.slice(firstMastered).every(entry => entry.status === 'mastered'));
  const profile = summarizeLearnerMemory(list);
  assert.equal(profile.length, 8);
  assert.ok(profile.every(entry => entry.status !== 'mastered' && entry.note.length === 120));
  assert.deepEqual(Object.keys(profile[0]).sort(), ['note', 'status', 'subject', 'topic']);
  assert.equal(profile[0].topic, '知识点 44');
});

test('mistake sync groups repeated weak topics, is idempotent and preserves a later mastery mark', () => {
  const progress = progressState();
  for (const id of ['math.diag.q1', 'math.diag.q3']) {
    progress.mistakes[id] = { attempts: [], due: '2026-12-07', reasons: ['计算'], firstError: '没提公因式', history: [] };
  }
  const notes = syncLearnerMemory([], index, progress, now);
  assert.equal(notes.length, 1);
  assert.equal(notes[0].lessonId, 'math.hs.s01');
  assert.equal(notes[0].href, '#/lectures/math.hs/math.hs.s01');
  assert.match(notes[0].note, /2 道.*计算.*没提公因式/u);
  assert.deepEqual(syncLearnerMemory(notes, index, progress, now + 1), notes);
  const mastered = upsertLearnerMemory(notes, { ...notes[0], status: 'mastered' }, now + 2);
  assert.deepEqual(syncLearnerMemory(mastered, index, progress, now + 3), mastered);
});

test('memory backups are isolated from progress and merge across sessions by update time', () => {
  const progress = progressState();
  const local = upsertLearnerMemory([], note('二倍角', { note: '近期备注' }), now + 1);
  let other = upsertLearnerMemory([], note('二倍角', { note: '之前的备注' }), now);
  other = upsertLearnerMemory(other, note('定语从句', { subject: 'english' }), now + 3);
  const backup = exportLearnerMemory(other);
  assert.deepEqual(Object.keys(JSON.parse(backup)).sort(), ['format', 'memory', 'version']);
  const merged = importLearnerMemory(local, backup);
  assert.deepEqual(merged.map(entry => entry.topic), ['定语从句', '二倍角']);
  assert.equal(merged[1].note, '近期备注');
  assert.deepEqual(readLearnerMemory([undefined, {}, ...merged]), merged);
  assert.throws(() => importLearnerMemory(local, JSON.stringify(progress)), /老师记忆 JSON/u);
  assert.throws(() => importLearnerMemory(local, '{'), /老师记忆 JSON/u);
});

test('offline tutor applies the cross-chapter evidence and reminds the learner of a related note', () => {
  const progress = progressState();
  const context = {
    route: '#/lectures/math.calc-up.s02', pageTitle: '讲义馆', track: { math: '301', english: '201' }, examLocked: false,
    activeLesson: { id: 'math.calc-up.s02', doc: 'math.calc-up', title: '左右极限' }, weakSummary: summarizeWeaknesses(index, progress, now),
    learnerMemory: [{ topic: '二倍角', subject: 'math', status: 'struggling', note: '会把系数写漏' }],
  };
  context.retrieved = retrieveTutorChunks('二倍角公式', searchIndex, context);
  const result = offlineTutor('二倍角公式', index, progress, context);
  assert.equal(context.retrieved[0].id, 'math.hs.s04');
  assert.match(result.reply, /\\sin\(2x\)=2\\sin x\\cos x/u);
  assert.match(result.reply, /会把系数写漏/u);
});

test('browser stream reader handles partial CRLF and UTF-8 frames, multiline data, and a final done event', async () => {
  const text = ': heartbeat\r\n\r\nevent: status\r\ndata: {"text":"读题"}\r\n\r\n' +
    'event: delta\ndata: {\ndata: "text":"先看🌱"}\n\nevent: done\ndata: {"ok":true,"reply":"先看🌱公式"}\n\n';
  const bytes = new TextEncoder().encode(text);
  const body = new ReadableStream({ start(controller) {
    for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
    controller.close();
  } });
  const seen = [];
  const reply = await readTutorResponse(new Response(body, { headers: { 'content-type': 'text/event-stream' } }),
    new AbortController().signal, { status: text => seen.push(['status', text]), delta: text => seen.push(['delta', text]) });
  assert.deepEqual(seen, [['status', '读题'], ['delta', '先看🌱']]);
  assert.equal(reply.reply, '先看🌱公式');
});

test('browser stream reader cancels the body on abort and handles stream and legacy JSON errors', async () => {
  const controller = new AbortController();
  let cancelled = false;
  const body = new ReadableStream({ cancel() { cancelled = true; } });
  const update = { status() {}, delta() {} };
  const headers = { 'content-type': 'text/event-stream' };
  const response = readTutorResponse(new Response(body, { headers }), controller.signal, update);
  controller.abort();
  await assert.rejects(response, { name: 'AbortError' });
  assert.ok(cancelled);
  const { signal } = new AbortController();
  await assert.rejects(readTutorResponse(new Response('event: error\ndata: {"error":"模型离线"}\n\n', { headers }), signal, update), /模型离线/u);
  await assert.rejects(readTutorResponse(new Response('event: delta\ndata: {"text":"只写了一半"}\n\n', { headers }), signal, update), /中途断开/u);
  const legacy = await readTutorResponse(Response.json({ ok: true, reply: '旧接口' }), signal, update);
  assert.equal(legacy.reply, '旧接口');
});
