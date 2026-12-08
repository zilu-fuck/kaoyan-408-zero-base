import legacy from '../../content/pilot-legacy-lines.json' with { type: 'json' };
import type { LessonBlock } from './lesson-groups.ts';

const previousSections = legacy.documents;
const fields = ['brief', 'examWeight', 'steps', 'example'] as const;

export function isPilotLecture(documentId: string) {
  return Object.hasOwn(previousSections, documentId);
}

export function isLegacyLineVersion(packId?: string) {
  return packId === undefined || packId === legacy.fullPackId || packId === legacy.mathEnglishPackId;
}

export function remapLessonLine(lesson: { id: string; line: number; sections?: LessonBlock[] }, line: number) {
  const suffix = lesson.id.lastIndexOf('.');
  const doc = lesson.id.slice(0, suffix);
  if (!isPilotLecture(doc)) return line;
  const original = previousSections[doc as keyof typeof previousSections];
  const chapter = Number(/\d+$/u.exec(lesson.id)?.[0]) - 1;
  // Each row records the old heading and the four source tags that started its fields.
  const lines = original.sections[chapter];
  const end = original.sections[chapter + 1]?.[0] ?? original.lastLine + 1;
  if (!lines || line < lines[0] || line >= end) return line;
  const step = fields[lines.findLastIndex(start => start <= line) - 1];
  return lesson.sections?.find(block => block.step === step)?.line ?? lesson.line;
}
