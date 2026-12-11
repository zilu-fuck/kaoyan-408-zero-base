import { compatibleAttemptPack, STORAGE_KEY } from '../progress/model.ts';
import type { Collection, Progress, StudyIndex } from '../types/index.ts';

export function findTimedCollection(index: StudyIndex, paper?: string) {
  if (!paper) return undefined;
  return index.collections.find(({ code, id }) => code && [code, id, 'math-' + code, 'en-' + code].includes(paper));
}

export function timedAttempts(progress: Progress, collection: Collection) {
  return Object.values(progress.attempts)
    .filter(attempt => attempt.owner === collection.id && attempt.deadlineAt !== null)
    .sort((first, second) => second.startedAt - first.startedAt);
}

export function timedAttemptForRoute(progress: Progress, collection: Collection, activePackId: string, requestedAttemptId?: string, previousPackId?: string) {
  const attempts = timedAttempts(progress, collection);
  return requestedAttemptId
    ? attempts.find(attempt => attempt.id === requestedAttemptId)
    : attempts.find(attempt => attempt.status === 'in-progress' &&
        compatibleAttemptPack({ packId: activePackId, previousPackId }, collection, attempt));
}

// One rule for the shell, tutor and arcade, regardless of the current route.
export function activeTimedExams(index: StudyIndex, progress: Pick<Progress, 'attempts'>) {
  return Object.values(progress.attempts).flatMap(attempt => {
    if (!attempt || typeof attempt.deadlineAt !== 'number' || attempt.status !== 'in-progress') return [];
    const collection = index.collections.find(item => item.id === attempt.owner && item.code);
    if (!collection || !compatibleAttemptPack(index, collection, attempt)) return [];
    return [{ attempt, collection, href: `#/exam/${collection.code}/${attempt.id}` }];
  }).sort((a, b) => b.attempt.startedAt - a.attempt.startedAt);
}

// A storage event may not yet have reached React when the user clicks in a second tab.
export function readActiveTimedExam(index: StudyIndex) {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const progress = raw ? JSON.parse(raw) as Progress : undefined;
    return progress?.attempts ? activeTimedExams(index, progress)[0] : undefined;
  } catch {
    return undefined;
  }
}
