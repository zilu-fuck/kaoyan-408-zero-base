import { activeTimedExams, readActiveTimedExam } from '../tutor/exam-lock.ts';
import type { Progress, StudyIndex } from '../types/index.ts';

export function findArcadeExam(index: StudyIndex, progress: Pick<Progress, 'attempts'>) {
  return activeTimedExams(index, progress)[0];
}
export const readArcadeExam = readActiveTimedExam;

export function arcadeRouteOpen(index: StudyIndex, route: string) {
  return window.location.hash === route && !readActiveTimedExam(index);
}
