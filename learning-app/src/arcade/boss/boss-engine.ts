import { gradeAnswer, newAttempt, saveMark, submitAttempt } from '../../exam/grading.ts';
import { localDay } from '../../progress/calendar.ts';
import { compatibleAttemptPack, recordMistake, validateProgress } from '../../progress/model.ts';
import { inScope, type Attempt, type Collection, type Grade, type Mark, type Mistake, type Progress, type QuestionLink, type ReviewQuestion, type StudyIndex, type UpdateProgress } from '../../types/index.ts';
import { findArcadeExam } from '../exam-guard.ts';
import { stampArcadeDay } from '../progress.ts';
import type { ArcadeProgress, BossAssessment, BossFilter, BossHit, BossRun } from '../types.ts';

export const DUMMY_QUESTIONS = ['math.diag.q1', 'en.l0.q1', 'cs.l0.q1'] as const;

export interface BossTarget {
  collection: Collection;
  question: QuestionLink;
  mistake?: Mistake;
}

export function chooseBossTargets(index: StudyIndex, progress: Progress, subject: BossFilter) {
  const available = new Map<string, BossTarget>();
  for (const collection of index.collections) {
    for (const question of collection.questions) available.set(question.id, { collection, question });
  }
  const mistakes = Object.entries(progress.mistakes);
  if (!mistakes.length) {
    return { targets: DUMMY_QUESTIONS.flatMap(qid => {
      const target = available.get(qid);
      return target ? [target] : [];
    }), total: 0, outOfTrack: 0, unresolved: 0 };
  }
  let outOfTrack = 0;
  let unresolved = 0;
  const targets: BossTarget[] = [];
  for (const [qid, mistake] of mistakes) {
    const target = available.get(qid);
    if (!target) { unresolved++; continue; }
    if (!inScope(target.collection.scope, progress.settings) || !inScope(target.question.scope, progress.settings)) {
      outOfTrack++;
      continue;
    }
    if (subject === 'all' || subject === target.collection.subject) targets.push({ ...target, mistake });
  }
  targets.sort((first, second) => first.mistake!.due.localeCompare(second.mistake!.due) ||
    first.question.id.localeCompare(second.question.id, 'en'));
  return { targets: targets.slice(0, 3), total: mistakes.length, outOfTrack, unresolved };
}

function mistakeBaseline(mistake: Mistake) {
  return JSON.stringify([mistake.due, mistake.attempts.length, mistake.attempts.at(-1),
    mistake.history.length, mistake.history.at(-1), mistake.firstError, mistake.reasons]);
}

export function createBossRun(index: StudyIndex, progress: Progress, subject: BossFilter, startedAt: number,
  restoreRevision: number | null, makeId = () => crypto.randomUUID()): BossRun | undefined {
  const { targets, total } = chooseBossTargets(index, progress, subject);
  if (!targets.length || (!total && targets.length !== DUMMY_QUESTIONS.length)) return;
  return {
    id: makeId(), packId: index.packId, restoreRevision, startedAt, mode: total ? 'real' : 'dummy', subject,
    step: 0, cursor: 0, shields: 3, phase: 'answer', draft: '', message: '',
    strikes: targets.map(({ collection, question, mistake }) => ({
      id: makeId(), owner: collection.id, qid: question.id, attempts: 0, helped: false, guessed: false,
      baseline: mistake && mistakeBaseline(mistake),
    })),
  };
}

export function bossHealth(run: BossRun) {
  return run.strikes.filter(strike => !strike.hit).length;
}

export function bossFinished(run: BossRun) {
  return run.phase === 'won' || run.phase === 'lost' || run.phase === 'abandoned';
}

function updateStrike(run: BossRun, change: Partial<BossRun['strikes'][number]>) {
  return run.strikes.map((strike, index) => index === run.cursor ? { ...strike, ...change } : strike);
}

export function editBossDraft(run: BossRun, answer: string): BossRun {
  return run.phase === 'answer' ? { ...run, draft: answer.slice(0, 20_000) } : run;
}

export function markBossHelp(run: BossRun): BossRun {
  if (!['answer', 'grading', 'assess', 'retry'].includes(run.phase) || run.strikes[run.cursor].helped) return run;
  return { ...run, step: run.step + 1, strikes: updateStrike(run, { helped: true }) };
}

export function markBossGuess(run: BossRun): BossRun {
  if (run.phase !== 'answer' || run.strikes[run.cursor].guessed) return run;
  return { ...run, step: run.step + 1, strikes: updateStrike(run, { guessed: true }) };
}

export function freezeBossAnswer(run: BossRun, at: number): BossRun {
  if (run.phase !== 'answer') return run;
  return {
    ...run, step: run.step + 1, phase: 'grading', frozen: { answer: run.draft, at: Math.max(at, run.startedAt) },
    strikes: updateStrike(run, { attempts: run.strikes[run.cursor].attempts + 1 }), message: '',
  };
}

function independentStrike(run: BossRun) {
  const strike = run.strikes[run.cursor];
  return run.mode === 'real' && strike.attempts === 1 && !strike.helped && !strike.guessed;
}

export function bossMarkCorrect(mark: Mark, grade: Grade, manualCorrect?: boolean) {
  if (mark.status === 'correct') return true;
  if (mark.status !== 'scored') return false;
  if (grade.max2 !== null) return mark.score2 === grade.max2;
  if (grade.criteria.length) return grade.criteria.every(item => mark.criteria?.[item.id] === item.max2);
  return manualCorrect === true;
}

function scoreLine(mark: Mark) {
  return mark.score2 !== null && mark.max2 !== null ? `得分 ${mark.score2 / 2} / ${mark.max2 / 2}。` : '';
}

function hitBoss(run: BossRun, hit: BossHit, message: string): BossRun {
  return {
    ...run, step: run.step + 1, phase: bossHealth(run) === 1 ? 'won' : 'between', message,
    strikes: updateStrike(run, { hit }), pending: undefined,
  };
}

function resolveBossMark(run: BossRun, question: ReviewQuestion, mark: Mark, at: number, assessment?: BossAssessment): BossRun {
  const score = scoreLine(mark);
  if (!bossMarkCorrect(mark, question.grade, assessment?.manualCorrect)) {
    const shields = run.shields - 1;
    const reason = mark.status === 'blank' ? '原答为空。' : mark.status === 'scored' ? '原答还有采分点未拿到。' : '原答没有对上题目的要求。';
    return { ...run, shields, step: run.step + 1, phase: shields ? 'retry' : 'lost', message: `${reason}${score} Boss 反击，扣 1 护盾。` };
  }
  if (run.mode === 'dummy') return hitBoss(run, 'dummy', `木桩受到 1 点伤害。${score}`);
  if (!independentStrike(run)) return hitBoss(run, 'guided', `带练击破，Boss 扣 1 血。${score}`);
  return {
    ...run, step: run.step + 1, phase: 'pending', message: `${score}复做待保存。`,
    pending: { strikeId: run.strikes[run.cursor].id, at: Math.max(at, run.frozen!.at), assessment },
  };
}

export function judgeBossAnswer(run: BossRun, question: ReviewQuestion, at: number): BossRun {
  if (run.phase !== 'grading' || !run.frozen || question.id !== run.strikes[run.cursor].qid) return run;
  const mark = gradeAnswer(run.frozen.answer, question.grade);
  if (mark.status === 'rubric' || mark.status === 'review') {
    return { ...run, step: run.step + 1, phase: 'assess', message: '原答已锁定。请按原题规则核对。' };
  }
  return resolveBossMark(run, question, mark, at);
}

function buildBossAttempt(run: BossRun, question: ReviewQuestion, at: number, assessment?: BossAssessment): Attempt {
  const { owner, qid, id } = run.strikes[run.cursor];
  if (!run.frozen || qid !== question.id) throw new Error('复做题目与原答不匹配。');
  const attempt = newAttempt(owner, run.packId, [qid], run.startedAt, undefined, id);
  attempt.answers[qid] = run.frozen.answer;
  const submitted = submitAttempt(attempt, [question], run.frozen.at);
  if (!assessment) return submitted;
  return saveMark(submitted, qid, question, assessment.criteria, at, assessment.alternateActivity, assessment.confirmedFill);
}

export function assessBossAnswer(run: BossRun, question: ReviewQuestion, assessment: BossAssessment, at: number): BossRun {
  if (run.phase !== 'assess' || !run.frozen || question.id !== run.strikes[run.cursor].qid) return run;
  const attempt = buildBossAttempt(run, question, at, assessment);
  return resolveBossMark(run, question, attempt.scores[question.id], at, assessment);
}

export function retryBossStrike(run: BossRun): BossRun {
  return run.phase === 'retry' ? { ...run, phase: 'answer', step: run.step + 1, draft: '', frozen: undefined, message: '' } : run;
}

export function nextBossStrike(run: BossRun): BossRun {
  return run.phase === 'between'
    ? { ...run, phase: 'answer', cursor: run.cursor + 1, step: run.step + 1, draft: '', frozen: undefined, message: '' }
    : run;
}

export function abandonBoss(run: BossRun): BossRun {
  if (run.phase === 'pending' || bossFinished(run)) return run;
  return { ...run, step: run.step + 1, phase: 'abandoned', message: '本轮已结束。' };
}

export function setBossRun(progress: ArcadeProgress, next: BossRun, timeZone: string, at: number) {
  const previous = progress.bossRun;
  progress.bossRun = next;
  if (previous?.id !== next.id || bossFinished(previous) || !bossFinished(next)) return;
  if (next.mode === 'dummy') {
    if (next.phase === 'won') progress.boss.dummyWins++;
    if (next.phase === 'lost') progress.boss.dummyLosses++;
    return;
  }
  if (next.phase === 'abandoned' && next.strikes.every(strike => strike.attempts === 0)) return;
  if (next.phase === 'won') progress.boss.wins++;
  else progress.boss.losses++;
  if (next.phase === 'won' && next.strikes.every(strike => strike.hit === 'independent')) {
    progress.boss.streak++;
    progress.boss.bestStreak = Math.max(progress.boss.bestStreak, progress.boss.streak);
    stampArcadeDay(progress, localDay(at, timeZone));
  } else {
    progress.boss.streak = 0;
  }
}

type WriteResult = 'saved' | 'newer' | 'sealed' | 'retry';

function bossWritePresent(progress: Progress | undefined, run: BossRun) {
  const { id, owner, qid } = run.strikes[run.cursor];
  const existing = progress?.attempts[id];
  return existing?.owner === owner && existing.status === 'complete' && existing.deadlineAt === null &&
    existing.questionIds.length === 1 && existing.questionIds[0] === qid &&
    !!progress?.mistakes[qid]?.history.some(item => item.attemptId === id && item.correct && item.independent);
}

interface WriteAccess {
  index: StudyIndex;
  update: UpdateProgress;
  allow: () => boolean;
  readPersisted: () => Progress | undefined;
  restoreRevision: () => number | null;
}

export async function syncBossWrite(run: BossRun, question: ReviewQuestion, access: WriteAccess): Promise<WriteResult> {
  const strike = run.strikes[run.cursor];
  const pending = run.pending;
  if (run.phase !== 'pending' || !pending || pending.strikeId !== strike.id || !independentStrike(run)) return 'retry';
  if (!access.allow()) return 'sealed';
  try {
    // Rebuild from the fixed UUID and frozen answer after the arcade marker is durable.
    const completed = buildBossAttempt(run, question, pending.at, pending.assessment);
    if (completed.status !== 'complete' || !bossMarkCorrect(completed.scores[strike.qid], question.grade, pending.assessment?.manualCorrect)) {
      return 'retry';
    }
    let result: WriteResult = 'retry';
    const stored = await access.update(draft => {
      if (!access.allow() || findArcadeExam(access.index, draft)) { result = 'sealed'; return; }
      if (bossWritePresent(draft, run)) { result = 'saved'; return; }
      const owner = access.index.collections.find(item => item.id === strike.owner);
      const current = draft.mistakes[strike.qid];
      if (!owner?.questions.some(item => item.id === strike.qid) || !compatibleAttemptPack(access.index, owner, completed) ||
        access.restoreRevision() !== run.restoreRevision || !current || mistakeBaseline(current) !== strike.baseline || draft.attempts[strike.id]) {
        result = 'newer';
        return;
      }
      draft.attempts[completed.id] = completed;
      recordMistake(draft, completed, strike.qid, pending.at, { correct: true });
      validateProgress(draft, access.index);
      result = 'saved';
    });
    if (!stored) return 'retry';
    if (!access.allow()) return 'sealed';
    if ((result as WriteResult) === 'saved' && !bossWritePresent(access.readPersisted(), run)) return 'retry';
    return result;
  } catch {
    return 'retry';
  }
}

export function finishBossWrite(run: BossRun, result: WriteResult): BossRun {
  if (run.phase !== 'pending') return run;
  if (result === 'saved') {
    return hitBoss(run, 'independent', `独立击破，Boss 扣 1 血。${run.pending?.assessment ? '已按原题自评。' : ''}错题已排到 7 天后复做。`);
  }
  if (result === 'newer') return hitBoss(run, 'independent', '本招独立做对，错题本保留了较新的记录。');
  return run;
}
