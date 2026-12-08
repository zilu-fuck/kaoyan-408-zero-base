import legacy from '../../content/pilot-legacy-lines.json' with { type: 'json' };
import type { LessonBlock } from './lesson-groups.ts';

type SourceLines = { lastLine: number; sections: number[][]; anchors?: Record<string, number> };
type LineMappedLesson = { id: string; line: number; sections?: LessonBlock[] };

const beforePilot: Readonly<Record<string, SourceLines>> = legacy.documents;
const beforeRewrite: Readonly<Record<string, SourceLines>> = legacy.beforeRewrite.documents;
const fields = ['brief', 'examWeight', 'steps', 'example'] as const;

export function hasLegacyLessonLines(documentId: string) {
  return Object.hasOwn(beforePilot, documentId) || Object.hasOwn(beforeRewrite, documentId);
}

function usesPilotLineMap(packId?: string) {
  return packId === undefined || packId === legacy.fullPackId || packId === legacy.mathEnglishPackId;
}

export function isLegacyLineVersion(packId?: string) {
  return usesPilotLineMap(packId) || packId === legacy.beforeRewrite.fullPackId || packId === legacy.beforeRewrite.mathEnglishPackId;
}

function getLegacyLines(doc: string, packId?: string) {
  if (!isLegacyLineVersion(packId)) return undefined;
  // The second batch of lectures had the same line numbers in both historical packs.
  return beforeRewrite[doc] ?? (usesPilotLineMap(packId) ? beforePilot[doc] : undefined);
}

export function remapLessonLine(lesson: LineMappedLesson, line: number, packId?: string) {
  const original = getLegacyLines(lesson.id.slice(0, lesson.id.lastIndexOf('.')), packId);
  if (!original) return line;
  const chapter = Number(/\d+$/u.exec(lesson.id)?.[0]) - 1;
  // Each row records the old heading and the four source tags that started its fields.
  const lines = original.sections[chapter];
  const end = original.sections[chapter + 1]?.[0] ?? original.lastLine + 1;
  if (!lines || line < lines[0] || line >= end) return line;
  const exact = original.anchors?.[line];
  if (exact !== undefined) return exact;
  const step = fields[lines.findLastIndex(start => start <= line) - 1];
  return lesson.sections?.find(block => block.step === step)?.line ?? lesson.line;
}

export function remapSourceLine(documentId: string, lessons: readonly LineMappedLesson[], line: number, packId?: string) {
  const original = getLegacyLines(documentId, packId);
  if (!original || line > original.lastLine) return line;
  const chapter = original.sections.findLastIndex(([start]) => start <= line);
  const lesson = lessons[chapter];
  return lesson ? remapLessonLine(lesson, line, packId) : line;
}
