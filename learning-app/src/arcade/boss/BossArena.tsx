import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { gradeAnswer } from '../../exam/grading';
import { QuestionView } from '../../exam/QuestionView';
import { SelfAssessment } from '../../exam/SelfAssessment';
import { BACKUP_KEY, compatibleFullPack, decodeProgress, STORAGE_KEY } from '../../progress/model';
import { SourceHtml } from '../../reader';
import { useTutor, useTutorPageContext } from '../../tutor/context';
import type { TutorPageContext } from '../../tutor/types';
import type { PageProps, PromptPack, ReviewPack } from '../../types';
import { playArcadeSound } from '../audio';
import { useArcade, useArcadeKeys, useArcadePack, useArcadeRoute, useArcadeTutorGate } from '../session';
import type { BossAssessment, BossFilter, BossRun } from '../types';
import { abandonBoss, assessBossAnswer, bossFinished, bossHealth, chooseBossTargets, createBossRun, editBossDraft, finishBossWrite,
  freezeBossAnswer, judgeBossAnswer, markBossGuess, markBossHelp, nextBossStrike, retryBossStrike, setBossRun, syncBossWrite } from './boss-engine';
import '../../exam/workroom.css';

const filters = { all: '全部', math: '数学', english: '英语', cs: '408' } as const;
const dummyLessons: Record<string, string> = { 'math.diag.q1': 'math.hs.s01', 'en.l0.q1': 'en.grammar.s01', 'cs.l0.q1': 'cs.pre.pre02' };

function readRestoreRevision() {
  try {
    const raw = localStorage.getItem(BACKUP_KEY);
    const revision = raw && JSON.parse(raw)?.revision;
    return typeof revision === 'number' ? revision : null;
  } catch { return null; }
}

export default function BossArena({ index, progress, update }: PageProps) {
  const query = new URLSearchParams(window.location.hash.split('?')[1]);
  const filter = query.get('subject');
  const subject = filter && Object.hasOwn(filters, filter) ? filter as BossFilter : 'all';
  const { progress: arcade, store, error } = useArcade();
  const allowed = useArcadeRoute(index);
  const { openTutor, open: tutorOpen } = useTutor();
  const [revealed, setRevealed] = useState<string>();
  const [syncError, setSyncError] = useState('');
  const [pause, setPause] = useState(false);
  const board = useRef<HTMLDivElement>(null);
  const replayed = useRef<string | undefined>(undefined);
  const syncing = useRef(false);
  const starting = useRef(false);
  const run = arcade.bossRun;
  const active = run && !bossFinished(run);
  const playable = active && compatibleFullPack(index.packId, run.packId);
  const strike = playable ? run.strikes[run.cursor] : undefined;
  const owner = strike && index.collections.find(item => item.id === strike.owner);
  const link = strike && owner?.questions.find(item => item.id === strike.qid);
  const shouldReview = playable && (!!run.frozen && ['grading', 'assess', 'pending'].includes(run.phase) || strike?.id === revealed);
  const prompts = useArcadePack<PromptPack>(link && 'prompt/' + owner!.id, allowed);
  const reviews = useArcadePack<ReviewPack>(link && shouldReview ? 'review/' + owner!.id : undefined, allowed);
  const question = prompts.data?.questions.find(item => item.id === strike?.qid);
  const passage = prompts.data?.passages.find(item => item.id === question?.passage);
  const review = reviews.data?.questions.find(item => item.id === strike?.qid);
  const mistake = strike && run?.mode === 'real' ? progress.mistakes[strike.qid] : undefined;
  const lessonId = (run?.mode === 'dummy' && strike && dummyLessons[strike.qid]) || link?.remediate[0];
  const lesson = index.lessons.find(item => item.id === lessonId);
  const reasons = mistake?.reasons.join('／');
  const selection = useMemo(() => chooseBossTargets(index, progress, subject), [index, progress, subject]);
  const togglePause = useCallback(() => setPause(value => !value), []);
  useArcadeKeys(board, Boolean(tutorOpen), togglePause);

  const tutorContext = useMemo<TutorPageContext | undefined>(() => link && owner && strike ? {
    activeLesson: lesson,
    activeQuestion: {
      id: link.id, owner: owner.id, label: link.label, subject: owner.subject, domain: link.domain,
      knowledge: link.knowledge, remediate: link.remediate, prompt: question?.prompt, passage: passage?.html,
      options: question?.options ?? passage?.options, userAnswer: run?.frozen?.answer ?? run?.draft,
      loss: [reasons, mistake?.firstError, run?.message].filter(Boolean).join(' · '),
      ...(review && run?.phase !== 'answer' ? { answer: review.answer, steps: review.steps, reason: review.reason, pitfall: review.pitfall } : {}),
    },
  } : undefined, [link, owner, strike, lesson, question, passage, run, reasons, mistake, review]);
  useTutorPageContext(tutorContext);

  const transact = useCallback((expected: BossRun, action: (latest: BossRun) => BossRun) => store.transact(draft => {
    const latest = draft.bossRun;
    if (!allowed() || latest?.id !== expected.id || latest.step !== expected.step) return;
    const next = action(latest);
    if (next !== latest) setBossRun(draft, next, progress.settings.timeZone, latest.pending?.at ?? Date.now());
  }), [allowed, store, progress.settings.timeZone]);

  const tagHelp = useCallback(async () => {
    if (!allowed()) return false;
    if (!run || bossFinished(run)) return true;
    if (run.phase === 'pending') return false;
    let tagged = false;
    const result = await store.transact(draft => {
      const latest = draft.bossRun;
      if (!allowed() || latest?.id !== run.id || latest.cursor !== run.cursor || latest.phase === 'pending') return;
      tagged = true;
      draft.bossRun = markBossHelp(latest);
    });
    return tagged && result !== 'unsaved' && allowed();
  }, [allowed, run, store]);
  useArcadeTutorGate(tagHelp);

  const start = useCallback(async () => {
    if (starting.current || !allowed()) return;
    starting.current = true;
    setPause(false);
    setSyncError('');
    try {
      await store.transact(draft => {
        if (!allowed() || (draft.bossRun && !bossFinished(draft.bossRun))) return;
        const next = createBossRun(index, progress, subject, Date.now(), readRestoreRevision());
        if (next) draft.bossRun = next;
      });
    } finally { starting.current = false; }
  }, [allowed, index, progress, store, subject]);

  useEffect(() => {
    if (!run && !selection.total && !error && !tutorOpen) void start();
  }, [run, selection.total, error, tutorOpen, start]);

  useEffect(() => {
    if (error || run?.phase !== 'grading' || !review) return;
    void transact(run, latest => judgeBossAnswer(latest, review, Date.now())).then(result => {
      if (result !== 'saved' || !allowed()) return;
      const next = store.getSnapshot().progress.bossRun;
      if (next?.phase === 'retry' || next?.phase === 'lost') void playArcadeSound(arcade.settings.sound, 'miss');
      else if (next?.phase === 'won' || next?.phase === 'between') void playArcadeSound(arcade.settings.sound, next.phase === 'won' ? 'clear' : 'hit');
    });
  }, [run, review, error, transact, allowed, store, arcade.settings.sound]);

  const saveStrike = useCallback(async (force = false) => {
    if (syncing.current || error || run?.phase !== 'pending' || !review || !allowed()) return;
    const ticket = `${run.id}/${run.step}`;
    if (replayed.current === ticket && !force) return;
    replayed.current = ticket;
    syncing.current = true;
    setSyncError('');
    try {
      const result = await syncBossWrite(run, review, {
        index, update, allow: () => allowed() && store.hasPersistedBoss(run),
        readPersisted() {
          const raw = localStorage.getItem(STORAGE_KEY);
          return raw ? decodeProgress(raw, index) : undefined;
        },
        restoreRevision: readRestoreRevision,
      });
      if (!allowed()) return;
      if (result === 'retry') { setSyncError('复做待保存，请重试。'); return; }
      if (result === 'sealed') return;
      const saved = await transact(run, latest => finishBossWrite(latest, result));
      if (saved === 'saved' && allowed()) {
        void playArcadeSound(arcade.settings.sound, store.getSnapshot().progress.bossRun?.phase === 'won' ? 'clear' : 'hit');
      }
    } finally { syncing.current = false; }
  }, [allowed, arcade.settings.sound, error, index, review, run, store, transact, update]);

  useEffect(() => { void saveStrike(); }, [saveStrike]);

  async function ask() {
    if (await tagHelp()) openTutor('请用大白话带我拆解这道错题，先说我卡住的这一步。', tutorContext);
  }

  async function showAnswer() {
    if (strike && await tagHelp()) setRevealed(strike.id);
  }

  const flags = <>{selection.outOfTrack > 0 && <p className="muted">当前卷种以外的错题 {selection.outOfTrack} 道。</p>}
    {selection.unresolved > 0 && <p className="muted">旧教材中暂时找不到的错题 {selection.unresolved} 道。</p>}</>;
  const heading = <header className="arcade-heading">
    <a className="arcade-back" href="#/arcade">← 副本大厅</a>
    <h1>{playable && run.mode === 'dummy' || !active && !selection.total ? '试炼木桩 · 3 血' : '错题 Boss 讨伐战'}</h1>
  </header>;

  if (!active) return <div className="arcade-page stack">
    {heading}
    {run && <section className="card arcade-boss-summary" role="status">
      <h2>{run.phase === 'won' ? '讨伐成功' : run.phase === 'lost' ? '护盾耗尽' : '本轮已结束'}</h2>
      <p>{run.message}</p>
      <p>{run.mode === 'dummy' ? `木桩胜场 ${arcade.boss.dummyWins}` : `真实 Boss 连胜 ${arcade.boss.streak}`}</p>
      <a className="text-link" href="#/mistakes">回错题本查看复做记录 →</a>
    </section>}
    <section className="card stack">
      <div className="cluster" aria-label="按学科选题">
        {Object.entries(filters).map(([id, title]) => <a key={id} className="button" href={`#/arcade/boss${id === 'all' ? '' : `?subject=${id}`}`}
          aria-current={id === subject ? 'page' : undefined}>{title}</a>)}
      </div>
      {flags}
      {selection.targets.length ? <>
        {selection.total ? <><p>Boss {selection.targets.length} 血 · 你的护盾 3 点</p>
          <ol className="arcade-boss-lineup">{selection.targets.map(({ question: item, mistake: data, collection }) =>
            <li key={item.id}>{collection.title} · {item.label}<small>{data?.due}</small></li>)}</ol></>
          : <p>用数学、英语和 408 各一道原题练手。</p>}
        <div><button type="button" className="button-primary" disabled={!!error} onClick={() => void start()}>
          {run ? '再开一轮' : selection.total ? '开始讨伐' : '开始试炼'}
        </button></div>
      </> : <><p>当前筛选下没有可上阵的错题。</p>{subject !== 'all' && <div><a className="button" href="#/arcade/boss">切换全部</a></div>}</>}
    </section>
  </div>;

  if (!playable || !link || !strike) return <div className="arcade-page stack">
    {heading}
    <section className="card stack"><p>当前教材中找不到这轮的原题。</p>
      <div><button type="button" onClick={() => void transact(run, latest => ({ ...latest, phase: 'abandoned', message: '原题已更新，本轮已结束。' }))}>结束本轮</button></div>
    </section>
  </div>;

  const busy = pause || tutorOpen || !!error;
  const inAssessment = run.phase === 'assess' && review && run.frozen;
  const mark = inAssessment ? gradeAnswer(run.frozen!.answer, review.grade) : undefined;
  const visibleReview = review && (inAssessment || revealed === strike.id);
  const guided = strike.helped || strike.guessed || strike.attempts > 1 || run.phase === 'retry' ||
    (run.phase === 'answer' && strike.attempts > 0);

  function assess(assessment: BossAssessment) {
    if (!review || busy) return;
    void transact(run!, latest => assessBossAnswer(latest, review, assessment, Date.now())).then(result => {
      if (result !== 'saved' || !allowed()) return;
      const next = store.getSnapshot().progress.bossRun?.phase;
      if (next === 'retry' || next === 'lost') void playArcadeSound(arcade.settings.sound, 'miss');
      if (next === 'between' || next === 'won') void playArcadeSound(arcade.settings.sound, next === 'won' ? 'clear' : 'hit');
    });
  }

  return <div className="arcade-page stack" ref={board}>
    {heading}
    <div className="card arcade-boss-score">
      <div><strong>{run.mode === 'dummy' ? '木桩' : 'Boss'} {bossHealth(run)} / {run.strikes.length} 血</strong>
        <span className="arcade-life-pips" aria-hidden="true">{run.strikes.map(item => <i key={item.id} className={item.hit ? 'spent' : ''}>▤</i>)}</span></div>
      <div><strong>护盾 {run.shields} / 3</strong><span className="arcade-life-pips" aria-hidden="true">{[1, 2, 3].map(number => <i key={number} className={number > run.shields ? 'spent' : ''}>◆</i>)}</span></div>
      <span>第 {run.cursor + 1} / {run.strikes.length} 招</span>
    </div>
    {reasons && <p className="arcade-reasons">已记录错因 · {reasons}</p>}
    {run.mode === 'real' && <p className="muted">{guided ? '本招为带练' : '本招独立作答'}</p>}
    {pause && <section className="card cluster" role="status"><p>战斗已暂停。</p><button type="button" onClick={() => setPause(false)}>继续</button></section>}
    <fieldset disabled={busy} className="stack" key={`${strike.id}/${strike.attempts}/${run.phase === 'answer'}`}>
      {question ? <QuestionView question={question} passage={passage} answer={run.frozen?.answer ?? run.draft}
        onAnswer={run.phase === 'answer' ? answer => void transact(run, latest => editBossDraft(latest, answer)) : undefined}
        showSavedAnswer={run.phase !== 'answer'} />
        : <div className="card">{prompts.error ? <><p role="alert">{prompts.error}</p><button type="button" onClick={prompts.retry}>重读题目</button></>
          : <p role="status">正在打开题目…</p>}</div>}

      {run.phase === 'answer' && question && <div className="cluster">
        <button type="button" className="button-primary" data-arcade-action="focus" onClick={() => void transact(run, latest => freezeBossAnswer(latest, Date.now()))}>提交原答</button>
        {run.mode === 'real' && <button type="button" aria-pressed={strike.guessed} disabled={strike.guessed}
          onClick={() => void transact(run, markBossGuess)}>这招是猜的</button>}
      </div>}
      {run.message && <p className={'arcade-feedback' + (run.phase === 'retry' ? ' is-mistake' : '')} role="status">{run.message}</p>}
      {shouldReview && !review && <div>
        {reviews.error ? <><p role="alert">{reviews.error}</p><button type="button" onClick={reviews.retry}>重读评分资料</button></>
          : <p role="status">正在核对原答…</p>}
      </div>}
      {visibleReview && <section className="card"><h3>参考作答</h3><SourceHtml html={review.answer} /></section>}
      {run.phase === 'assess' && review && mark && (mark.status === 'rubric' && review.grade.max2 === null && !review.grade.criteria.length
        ? <section className="card stack"><h3>这题做得怎样</h3><div className="cluster">
          <button type="button" onClick={() => assess({ criteria: {}, alternateActivity: false, confirmedFill: false, manualCorrect: false })}>需要再练</button>
          <button type="button" className="button-primary" onClick={() => assess({ criteria: {}, alternateActivity: false, confirmedFill: false, manualCorrect: true })}>独立做对</button>
        </div></section>
        : <SelfAssessment grade={review.grade} mark={mark} answer={run.frozen!.answer}
          onScore={(criteria, alternateActivity, confirmedFill) => assess({ criteria, alternateActivity, confirmedFill })} />)}

      {run.phase === 'retry' && <div><button type="button" className="button-primary" data-arcade-action="focus" onClick={() => void transact(run, retryBossStrike)}>再试这一招</button></div>}
      {run.phase === 'between' && <div><button type="button" className="button-primary" data-arcade-action="focus" onClick={() => void transact(run, nextBossStrike)}>迎接下一招</button></div>}
      {run.phase === 'pending' && syncError && <div className="cluster"><p role="alert">{syncError}</p>
        <button type="button" onClick={() => void saveStrike(true)}>重试保存复做</button></div>}
      {['answer', 'assess', 'retry'].includes(run.phase) && <div className="cluster">
        <button type="button" onClick={() => void ask()}>问老师这招</button>
        {lesson && <button type="button" onClick={() => void tagHelp().then(ok => {
          if (ok) window.location.hash = `#/lectures/${lesson.doc}/${lesson.id}`;
        })}>看原讲义</button>}
        {run.phase !== 'assess' && revealed !== strike.id && <button type="button" onClick={() => void showAnswer()}>看参考作答</button>}
      </div>}
    </fieldset>
    {run.phase !== 'pending' && <div><button type="button" className="arcade-quiet" disabled={!!error} onClick={() => void transact(run, abandonBoss)}>放弃本轮</button></div>}
  </div>;
}
