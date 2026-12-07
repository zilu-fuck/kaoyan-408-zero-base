import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentType, type MouseEvent } from 'react';
import { localDay } from '../progress/calendar';
import { useTutor, useTutorPageContext } from '../tutor/context';
import type { TutorPageContext } from '../tutor/types';
import type { PageProps } from '../types';
import { playArcadeSound } from './audio';
import { applyArcadeAction, levelStars } from './progress';
import { useArcade, useArcadeKeys, useArcadeRoute, useArcadeTutorGate } from './session';
import { ARCADE_GAMES, type ArcadeBoardProps, type ArcadeGameDefinition, type ArcadeGameId, type ArcadeRecap, type ArcadeRun, type ArcadeVariant, type Stars } from './types';

export interface ArcadeGamePageProps extends PageProps {
  game: ArcadeGameId;
  level?: number;
  short: boolean;
  variant?: ArcadeVariant;
}

type GameProps<State, Action> = ArcadeGamePageProps & {
  definition: ArcadeGameDefinition<State, Action>;
  Board: ComponentType<ArcadeBoardProps<State, Action>>;
};

export function gameHref(game: ArcadeGameId, level?: number, short = true) {
  return `#/arcade/${game}${level === undefined ? '' : `/${level}${short ? '' : '?play=single'}`}`;
}

export function StarLine({ stars }: { stars: Stars }) {
  return <span className="arcade-stars" aria-label={`${stars} 星`}>
    <span aria-hidden="true">{'★'.repeat(stars)}</span><span aria-hidden="true" className="arcade-star-empty">{'☆'.repeat(3 - stars)}</span>
  </span>;
}

function Levels<State, Action>({ game, definition, index }: GameProps<State, Action>) {
  const { progress } = useArcade();
  const allowed = useArcadeRoute(index);
  useArcadeTutorGate(async () => allowed());
  const title = ARCADE_GAMES[game].title;
  const grouped = game === 'chain' || game === 'pipe' || game === 'os' || game === 'net';
  return <div className="arcade-page stack">
    <header className="arcade-heading"><a className="arcade-back" href="#/arcade">← 副本大厅</a><h1>{title}</h1></header>
    {grouped && <section className="card stack">
      <h2>短局 · 约 2 分钟</h2>
      <div className="cluster">
        {[[1, 2], [3, 4], [5]].filter(levels => levels.at(-1)! <= definition.levels.length).map(levels =>
          <a key={levels[0]} className="button" href={gameHref(game, levels[0], levels.length > 1)}>{levels.length === 1 ? '第 5 关' : `第 ${levels[0]}–${levels[1]} 关`}</a>)}
      </div>
    </section>}
    <section className="card stack">
      <h2>选一关单练</h2>
      <ol className="arcade-levels">
        {definition.levels.map(({ title: levelTitle }, index) => <li key={levelTitle}>
          <a href={gameHref(game, index + 1, false)}><span>{index + 1}. {levelTitle}</span><StarLine stars={levelStars(progress, game, index + 1)} /><span aria-hidden="true">→</span></a>
        </li>)}
      </ol>
    </section>
  </div>;
}

function subscribeToVisibility(update: () => void) {
  document.addEventListener('visibilitychange', update);
  return () => document.removeEventListener('visibilitychange', update);
}

function isVisible() { return !document.hidden; }

function usePlayClock(previous: number, ticking: boolean) {
  const sum = useRef(previous);
  const start = useRef<number | null>(null);
  const [display, setDisplay] = useState(previous);
  const elapsed = useCallback(() => Math.round(sum.current + (start.current === null ? 0 : performance.now() - start.current)), []);
  useEffect(() => {
    if (!ticking) return;
    start.current = performance.now();
    const timer = window.setInterval(() => setDisplay(elapsed()), 1000);
    return () => {
      sum.current = elapsed();
      start.current = null;
      window.clearInterval(timer);
    };
  }, [ticking, elapsed]);
  return { elapsed, display };
}

function formatClock(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function BoardSession<State, Action>({ run, definition, Board, index, progress: study, restart }: GameProps<State, Action> & { run: ArcadeRun<State>; restart: () => void }) {
  const { progress, store, error } = useArcade();
  const allowed = useArcadeRoute(index);
  const { openTutor, open } = useTutor();
  const [paused, setPaused] = useState(false);
  const [review, setReview] = useState(false);
  const visible = useSyncExternalStore(subscribeToVisibility, isVisible);
  const controls = useRef<HTMLDivElement>(null);
  const disabled = paused || open || !visible || !!error;
  const clock = usePlayClock(run.elapsedMs, !disabled && !review && run.status === 'playing');
  const level = definition.levels[run.level - 1];
  const recap = useMemo<ArcadeRecap>(() => definition.recap?.(run.level, run.board) ?? level,
    [definition, level, run.level, run.board]);
  const game = ARCADE_GAMES[run.game];
  const exit = useCallback(() => {
    if (review) setReview(false);
    else setPaused(value => !value);
  }, [review]);
  useArcadeKeys(controls, open || !visible, exit);

  const lessons = recap.lectures.flatMap(ref => {
    const lesson = index.lessons.find(item => item.id === ref.id);
    return lesson ? [{ lesson, href: `#/lectures/${lesson.doc}/${lesson.id}${ref.line ? `?line=${ref.line}` : ''}` }] : [];
  });
  const firstLesson = lessons[0]?.lesson;
  const mathCode = run.variant && 'mathCode' in run.variant ? run.variant.mathCode : undefined;
  const englishCode = study.settings.english;
  const tutorContext = useMemo<TutorPageContext>(() => {
    const qid = recap.questions[0];
    const owner = index.collections.find(collection => collection.questions.some(question => question.id === qid));
    const match = owner?.questions.find(question => question.id === qid);
    const activeLesson = firstLesson && !match && recap.tutorPrompt ? { ...firstLesson, example: recap.tutorPrompt } : firstLesson;
    return { activeLesson, ...(mathCode ? { track: { math: mathCode, english: englishCode } } : {}),
      ...(owner && match ? { activeQuestion: {
      id: match.id, label: match.label, owner: owner.id, subject: owner.subject, domain: match.domain, knowledge: match.knowledge,
      loss: `${game.title} · ${level.title}。${run.feedback?.message || level.goal}`, remediate: recap.lectures.map(item => item.id),
      ...(recap.tutorPrompt ? { prompt: recap.tutorPrompt } : {}),
      ...(recap.userAnswer ? { userAnswer: recap.userAnswer } : {}),
    } } : {}) };
  }, [index, firstLesson, game.title, level, recap, run.feedback?.message, mathCode, englishCode]);
  useTutorPageContext(tutorContext);

  const playHelp = useCallback(async () => {
    if (!allowed()) return false;
    if (run.status !== 'playing') return true;
    let accepted = false;
    const result = await store.transact(draft => {
      const latest = draft.run;
      if (!allowed() || latest?.id !== run.id) return;
      accepted = true;
      if (latest.status !== 'playing' || latest.assisted) return;
      latest.assisted = true;
      latest.step++;
    });
    return accepted && result !== 'unsaved' && allowed();
  }, [allowed, run.id, run.status, store]);
  useArcadeTutorGate(playHelp);

  function act(action: Action) {
    if (disabled || review || run.status !== 'playing') return;
    let sound: 'hit' | 'miss' | 'clear' | undefined;
    const elapsed = clock.elapsed();
    const day = localDay(Date.now(), study.settings.timeZone);
    void store.transact(draft => {
      if (allowed()) sound = applyArcadeAction(draft, run, definition, action, elapsed, day);
    }).then(result => {
      if (result === 'saved' && allowed() && sound) void playArcadeSound(progress.settings.sound, sound);
    });
  }

  function recover() {
    void store.transact(draft => {
      const latest = draft.run;
      if (!allowed() || latest?.id !== run.id || latest.step !== run.step || latest.status !== 'playing') return;
      delete latest.feedback;
      latest.step++;
    });
  }

  async function reveal() { if (await playHelp()) setReview(true); }

  async function ask() {
    if (await playHelp()) {
      const question = recap.tutorPrompt ? `\n${recap.tutorPrompt}` : '';
      openTutor(`我在玩《${game.title}》的「${level.title}」。${run.feedback?.message || level.goal}${question}\n请讲讲这一步。`, tutorContext);
    }
  }

  function reading(event: MouseEvent<HTMLAnchorElement>, href: string) {
    if (run.status !== 'playing') return;
    event.preventDefault();
    void playHelp().then(ok => { if (ok) window.location.hash = href; });
  }

  const nextInRound = run.short && (run.level === 1 || run.level === 3) && run.level < definition.levels.length;
  return <div className="arcade-page stack" ref={controls}>
    <header className="arcade-heading arcade-stage-heading">
      <div><a className="arcade-back" href={gameHref(run.game)}>← {game.title}</a><h1>{level.title}</h1></div>
      <div className="arcade-stage-meta">
        <span>护心 {run.hearts} / 3 <span aria-hidden="true" className="arcade-hearts">{'♥'.repeat(run.hearts)}{'♡'.repeat(3 - run.hearts)}</span></span>
        <span aria-label="已用时间">{formatClock(run.status === 'playing' ? clock.display : run.elapsedMs)}</span>
      </div>
    </header>
    <p className="arcade-goal">{level.goal}</p>
    {paused && <section className="card cluster" role="status"><p>游戏已暂停。</p><button type="button" onClick={() => setPaused(false)}>继续</button></section>}
    <div className="arcade-stage-grid">
      <div className="card arcade-play-panel stack">
        <Board level={run.level} board={run.board} act={act} feedback={run.feedback}
          disabled={disabled || review || run.status === 'failed'} finished={run.status === 'cleared'} reviewing={review} elapsed={clock.elapsed} />
        <div className="arcade-turn-status" aria-live="polite">
          {run.feedback?.message && <p className={`arcade-feedback${run.feedback.kind === 'mistake' ? ' is-mistake' : ''}`}>{run.feedback.message}</p>}
          {run.status === 'cleared' && <div className="cluster"><strong>通关</strong><StarLine stars={run.stars ?? 0} /></div>}
          {run.status === 'failed' && <p>护心用完了，可以重开这一关。</p>}
        </div>
        {run.status === 'playing' && run.feedback?.kind === 'mistake' && <div>
          <button type="button" disabled={disabled || review} onClick={recover}>再试这一步</button>
        </div>}
        <div className="cluster">
          {run.status === 'playing' && !paused && <button type="button" className="arcade-quiet" onClick={() => setPaused(true)}>暂停</button>}
          {(run.status !== 'cleared' || !nextInRound) && <button type="button" disabled={!!error} onClick={restart}>重开本关</button>}
          {run.status === 'cleared' && nextInRound && <a className="button button-primary" href={gameHref(run.game, run.level + 1)}>继续短局 · 下一关 →</a>}
          {run.status === 'cleared' && !nextInRound && <a className="button button-primary" href={gameHref(run.game)}>返回关卡</a>}
        </div>
      </div>
      <aside className="card arcade-recap stack">
        <h2>复盘</h2>
        <button type="button" className="tutor-page-button" onClick={() => void ask()}>问老师</button>
        <button type="button" aria-expanded={review} onClick={() => review ? setReview(false) : void reveal()}>{review ? '收起完整解法' : '看完整解法'}</button>
        {review && <p className="arcade-solution">{recap.solution}</p>}
        <ul>{lessons.map(({ lesson, href }) => <li key={href}><a href={href} onClick={event => reading(event, href)}>讲义 · {lesson.title}</a></li>)}
          {recap.questions.map(qid => {
            const owner = index.collections.find(collection => collection.questions.some(question => question.id === qid));
            const href = `#/practice/${owner?.id}/${qid}`;
            return owner && <li key={qid}><a href={href} onClick={event => reading(event, href)}>练习 · {owner.title} · {owner.questions.find(item => item.id === qid)?.label}</a></li>;
          })}</ul>
      </aside>
    </div>
  </div>;
}

function PlayLevel<State, Action>(props: GameProps<State, Action> & { level: number }) {
  const { game, level, definition, index, short, variant } = props;
  const { progress, store, error } = useArcade();
  const allowed = useArcadeRoute(index);
  const key = JSON.stringify(variant ?? null);
  const matches = useCallback((run?: ArcadeRun) => run?.game === game && run.level === level && run.short === short &&
    JSON.stringify(run.variant ?? null) === key && (definition.canResume?.(level, run.board, variant) ?? true),
    [game, level, short, key, definition, variant]);
  const run = matches(progress.run) ? progress.run as ArcadeRun<State> : undefined;
  const start = useCallback((replay = false, expected?: string) => {
    const id = crypto.randomUUID();
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    void store.transact(draft => {
      if (!allowed() || (replay ? draft.run?.id !== expected : matches(draft.run))) return;
      draft.run = { id, game, level, short, variant, ruleVersion: 1, seed, step: 0,
        board: definition.create(level, seed, variant), hearts: 3, assisted: false, elapsedMs: 0, status: 'playing' };
    });
  }, [allowed, definition, game, level, matches, short, store, variant]);

  useEffect(() => { if (!run && !error) start(); }, [run, error, start]);

  if (!run) return <section className="card"><h1>{definition.levels[level - 1].title}</h1>
    {!error && <p role="status">正在摆好棋盘…</p>}<a href={gameHref(game)}>返回关卡</a>
  </section>;
  return <BoardSession {...props} key={run.id} run={run} restart={() => start(true, run.id)} />;
}

export function GameRoom<State, Action>(props: GameProps<State, Action>) {
  return props.level === undefined ? <Levels {...props} /> : <PlayLevel {...props} level={props.level} />;
}
