import { compatibleAttemptPack } from '../progress/model.ts';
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
