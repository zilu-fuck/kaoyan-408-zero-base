import { compatibleAttemptPack, STORAGE_KEY } from '../progress/model.ts';
import type { Attempt, Progress, StudyIndex } from '../types/index.ts';

export function findArcadeExam(index: StudyIndex, progress: Pick<Progress, 'attempts'>) {
  let active: { attempt: Attempt; href: string } | undefined;
  for (const attempt of Object.values(progress.attempts)) {
    if (!attempt || typeof attempt.deadlineAt !== 'number' || attempt.status !== 'in-progress') continue;
    const collection = index.collections.find(item => item.id === attempt.owner && item.code);
    if (!collection || !compatibleAttemptPack(index, collection, attempt)) continue;
    if (!active || attempt.startedAt > active.attempt.startedAt) {
      active = { attempt, href: `#/exam/${collection.code}/${attempt.id}` };
    }
  }
  return active;
}

// The storage event can arrive after a click or a pack response in another tab.
// Check the persisted flag again at the side effect itself as well as in React.
export function readArcadeExam(index: StudyIndex) {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const progress = raw ? JSON.parse(raw) as Progress : undefined;
    return progress?.attempts ? findArcadeExam(index, progress) : undefined;
  } catch {
    return undefined;
  }
}

export function arcadeRouteOpen(index: StudyIndex, route: string) {
  return window.location.hash === route && !readArcadeExam(index);
}
