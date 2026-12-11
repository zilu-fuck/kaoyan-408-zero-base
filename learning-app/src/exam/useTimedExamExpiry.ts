import { useEffect } from 'react';
import { loadPack } from '../data';
import { compatibleAttemptPack, recordMistake } from '../progress/model';
import { activeTimedExams } from '../tutor/exam-lock';
import type { Collection, Progress, ReviewPack, StudyIndex, UpdateProgress } from '../types';
import { freezeAttempt, submitAttempt } from './grading';

export function useTimedExamExpiry(index: StudyIndex, progress: Progress, update: UpdateProgress) {
  useEffect(() => {
    const exams = activeTimedExams(index, progress);
    if (!exams.length) return;
    let stopped = false;
    let timer: number | undefined;
    let busy = false;

    function current(draft: Progress, id: string, collection: Collection, deadline: number) {
      const latest = draft.attempts[id];
      return latest?.status === 'in-progress' && latest.deadlineAt === deadline &&
        latest.owner === collection.id && compatibleAttemptPack(index, collection, latest) ? latest : undefined;
    }

    async function tick() {
      if (stopped || busy) return;
      window.clearTimeout(timer);
      const now = Date.now();
      // A manual submission already has an immutable freeze time. Grade it
      // as soon as possible, even if the exam view has been closed.
      const due = exams.filter(({ attempt }) => attempt.frozenAt !== undefined || attempt.deadlineAt! <= now);
      if (!due.length) {
        timer = window.setTimeout(tick, Math.max(0, Math.min(...exams.map(({ attempt }) => attempt.deadlineAt!)) - now));
        return;
      }
      busy = true;
      try {
        // Freeze even when loading the grading pack fails. The original
        // deadline is preserved, and the user can return to the saved paper.
        const unfrozen = due.filter(({ attempt }) => attempt.frozenAt === undefined);
        if (unfrozen.length) await update(draft => {
          for (const { attempt, collection } of unfrozen) {
            const latest = current(draft, attempt.id, collection, attempt.deadlineAt!);
            if (latest) draft.attempts[latest.id] = freezeAttempt(latest, attempt.deadlineAt!);
          }
        });
        if (stopped) return;
        await Promise.allSettled(due.map(async ({ attempt, collection }) => {
          const review = await loadPack<ReviewPack>('review/' + collection.id);
          if (stopped) return;
          await update(draft => {
            const latest = current(draft, attempt.id, collection, attempt.deadlineAt!);
            if (!latest || latest.frozenAt === undefined) return;
            const available = new Set(review.questions.map(question => question.id));
            if (!latest.questionIds.every(id => available.has(id))) return;
            const scored = submitAttempt(latest, review.questions, latest.frozenAt);
            draft.attempts[latest.id] = scored;
            for (const id of scored.questionIds) {
              recordMistake(draft, scored, id, scored.submittedAt!, {
                note: scored.scores[id].status === 'blank' ? '本题未作答' : '',
              });
            }
          });
        }));
      } finally {
        busy = false;
        // Retry transient data/storage failures without blocking other papers.
        if (!stopped) timer = window.setTimeout(tick, 5000);
      }
    }

    void tick();
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('pageshow', tick);
    window.addEventListener('focus', tick);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('pageshow', tick);
      window.removeEventListener('focus', tick);
    };
  }, [index, progress, update]);
}
