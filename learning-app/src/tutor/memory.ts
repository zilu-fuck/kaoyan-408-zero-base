import type { Progress, StudyIndex } from '../types/index.ts';
import { safeTutorHref } from './links.ts';

const statuses = ['struggling', 'improving', 'mastered'] as const;
export const learnerSubjects = ['math', 'english', 'cs', 'general'] as const;
export const learnerStatusLabels = { struggling: '仍吃力', improving: '好转中', mastered: '已听懂' } as const;
export const learnerSubjectLabels = { math: '数学', english: '英语', cs: '计算机 408', general: '通用' } as const;
export const memoryLimits = { entries: 40, topic: 90, note: 260, summary: 8, summaryNote: 120, backupBytes: 128 * 1024 } as const;

export type LearnerMemoryStatus = typeof statuses[number];
export type LearnerMemorySubject = typeof learnerSubjects[number];

export interface LearnerMemoryTarget {
  topic: string;
  subject: LearnerMemorySubject;
  lessonId?: string;
  href?: string;
}

export interface LearnerMemoryNote extends LearnerMemoryTarget {
  id: string;
  status: LearnerMemoryStatus;
  note: string;
  updatedAt: number;
  source: 'auto' | 'manual';
}

type MemoryChange = LearnerMemoryTarget & Pick<LearnerMemoryNote, 'status' | 'source'> & { id?: string; note?: string };

const clean = (text: unknown, limit: number) => typeof text === 'string'
  ? text.replace(/\s+/gu, ' ').trim().slice(0, limit).trimEnd() : '';

const topicKey = (topic: string) => topic.normalize('NFKC').toLowerCase().replace(/\s+/gu, '');
const sameTopic = (a: LearnerMemoryTarget, b: LearnerMemoryTarget) =>
  a.subject === b.subject && topicKey(a.topic) === topicKey(b.topic);

export function validateMemoryTarget(value: unknown): LearnerMemoryTarget | undefined {
  if (!value || typeof value !== 'object') return;
  const input = value as Partial<LearnerMemoryTarget>;
  const topic = clean(input.topic, memoryLimits.topic);
  if (!topic || !input.subject || !learnerSubjects.includes(input.subject)) return;
  const lessonId = typeof input.lessonId === 'string' && /^[a-z\d][a-z\d_.-]{0,99}$/iu.test(input.lessonId) ? input.lessonId : undefined;
  const href = typeof input.href === 'string' && input.href.length <= 200 && safeTutorHref(input.href) ? input.href : undefined;
  return { topic, subject: input.subject, lessonId, href };
}

function sorted(notes: readonly LearnerMemoryNote[]) {
  return [...notes].sort((a, b) => Number(a.status === 'mastered') - Number(b.status === 'mastered') ||
    b.updatedAt - a.updatedAt || a.id.localeCompare(b.id)).slice(0, memoryLimits.entries);
}

export function upsertLearnerMemory(notes: readonly LearnerMemoryNote[], change: MemoryChange, updatedAt: number): LearnerMemoryNote[] {
  const target = validateMemoryTarget(change);
  if (!target) return [...notes];
  const previous = notes.find(note => note.id === change.id) ?? notes.find(note => sameTopic(note, target));
  let id = previous?.id ?? `memory:${updatedAt}:${notes.length}`;
  while (!previous && notes.some(note => note.id === id)) id += '-';
  const oldNote = previous?.note ?? '';
  const newNote = change.note === undefined ? oldNote : clean(change.note, memoryLimits.note);
  const note = previous?.source === 'manual' && change.source === 'auto' && oldNote
    ? (newNote && !oldNote.includes(newNote) ? clean(`${oldNote}。${newNote}`, memoryLimits.note) : oldNote) : newNote;
  return sorted([{ ...target, id, status: change.status, note, updatedAt,
    source: previous?.source === 'manual' ? 'manual' : change.source,
    href: target.href ?? previous?.href, lessonId: target.lessonId ?? previous?.lessonId,
  }, ...notes.filter(entry => entry.id !== id && !sameTopic(entry, target))]);
}

export function nextLearnerMemoryStatus(status: LearnerMemoryStatus): LearnerMemoryStatus {
  return statuses[(statuses.indexOf(status) + 1) % statuses.length];
}

export function deleteLearnerMemory(notes: readonly LearnerMemoryNote[], id: string) {
  return notes.filter(note => note.id !== id);
}

function readMemoryNote(value: unknown): LearnerMemoryNote | undefined {
  const target = validateMemoryTarget(value);
  if (!target) return;
  const { id, note, status, source, updatedAt } = value as LearnerMemoryNote;
  if (typeof id !== 'string' || !id || id.length > 160 || typeof note !== 'string' || !statuses.includes(status) ||
    (source !== 'auto' && source !== 'manual') || !Number.isSafeInteger(updatedAt) || updatedAt < 0) return;
  return { ...target, id, note: clean(note, memoryLimits.note), status, source, updatedAt };
}

export function mergeLearnerMemory(current: readonly LearnerMemoryNote[], incoming: readonly LearnerMemoryNote[]) {
  const newest = [...current, ...incoming].sort((a, b) => b.updatedAt - a.updatedAt);
  const merged: LearnerMemoryNote[] = [];
  for (const entry of newest) {
    if (!merged.some(note => note.id === entry.id || sameTopic(note, entry))) merged.push(entry);
  }
  return sorted(merged);
}

export function readLearnerMemory(value: unknown) {
  if (!Array.isArray(value)) return [];
  return mergeLearnerMemory([], value.map(readMemoryNote).filter(note => note !== undefined));
}

export function summarizeLearnerMemory(notes: readonly LearnerMemoryNote[]) {
  return sorted(notes).filter(note => note.status !== 'mastered').slice(0, memoryLimits.summary)
    .map(({ topic, subject, status, note }) => ({ topic, subject, status, note: note.slice(0, memoryLimits.summaryNote) }));
}

export function syncLearnerMemory(notes: readonly LearnerMemoryNote[], index: StudyIndex, progress: Progress, now: number) {
  const lessons = new Map(index.lessons.map(lesson => [lesson.id, lesson]));
  const questions = new Map(index.collections.flatMap(owner => owner.questions.map(question => [question.id, { owner, question }] as const)));
  const topics = new Map<string, LearnerMemoryTarget & { count: number; reasons: Map<string, number>; firstError: string; lastAt: number }>();
  for (const [id, mistake] of Object.entries(progress.mistakes)) {
    const found = questions.get(id);
    if (!found) continue;
    const { owner, question } = found;
    const lesson = question.remediate.map(key => lessons.get(key)).find(Boolean);
    const topic = lesson?.title ?? question.knowledge ?? owner.title;
    const key = lesson?.id ?? `${owner.subject}:${topic}`;
    const group = topics.get(key) ?? {
      topic, subject: owner.subject, lessonId: lesson?.id, href: lesson && `#/lectures/${lesson.doc}/${lesson.id}`,
      count: 0, reasons: new Map<string, number>(), firstError: '', lastAt: 0,
    };
    group.count += 1;
    for (const reason of new Set(mistake.reasons)) group.reasons.set(reason, (group.reasons.get(reason) ?? 0) + 1);
    const lastAt = Math.max(mistake.history.at(-1)?.at ?? 0, ...mistake.attempts.map(id => progress.attempts[id]?.submittedAt ?? 0));
    if (mistake.firstError && (!group.firstError || lastAt >= group.lastAt)) group.firstError = mistake.firstError;
    group.lastAt = Math.max(group.lastAt, lastAt);
    topics.set(key, group);
  }
  const frequent = [...topics.values()].sort((a, b) => b.count - a.count || b.lastAt - a.lastAt).slice(0, memoryLimits.summary);
  let updated = [...notes];
  for (const { count, reasons, firstError, lastAt, ...target } of frequent) {
    const existing = updated.find(note => sameTopic(note, target)) ??
      updated.find(note => target.lessonId && target.lessonId === note.lessonId && target.subject === note.subject);
    if (existing?.source === 'manual' || (existing?.status === 'mastered' && lastAt <= existing.updatedAt)) continue;
    const reasonText = [...reasons.keys()].sort((a, b) => reasons.get(b)! - reasons.get(a)!).slice(0, 3).join('、');
    const note = clean([`错题本 ${count} 道`, reasonText && `常见错因 · ${reasonText}`, firstError && `卡点 · ${firstError}`]
      .filter(Boolean).join('。'), memoryLimits.note);
    if (existing?.note === note && existing.status !== 'mastered') continue;
    updated = upsertLearnerMemory(updated, { ...target, id: existing?.id, topic: existing?.topic ?? target.topic,
      status: existing?.status === 'improving' ? 'improving' : 'struggling', source: 'auto', note }, now);
  }
  return updated;
}

const backupFormat = 'kaoyan-tutor-memory';

export function exportLearnerMemory(notes: readonly LearnerMemoryNote[]) {
  return JSON.stringify({ format: backupFormat, version: 1, memory: notes }, null, 2);
}

export function importLearnerMemory(current: readonly LearnerMemoryNote[], text: string) {
  const invalid = '请选择本学习站导出的老师记忆 JSON。';
  let data;
  try { data = JSON.parse(text); } catch { throw new Error(invalid); }
  if (!data || data.format !== backupFormat || data.version !== 1 || !Array.isArray(data.memory) ||
    data.memory.length > memoryLimits.entries) throw new Error(invalid);
  const incoming = (data.memory as unknown[]).map(readMemoryNote);
  if (incoming.some(note => note === undefined)) throw new Error('备份里有格式不正确的记忆条目。');
  return mergeLearnerMemory(current, incoming.filter(note => note !== undefined));
}
