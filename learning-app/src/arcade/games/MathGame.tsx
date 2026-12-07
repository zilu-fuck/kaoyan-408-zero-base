import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import { formatHandwrittenTex } from '../../../scripts/content/handwritten-tex.mjs';
import type { MathCode } from '../../types';
import { GameRoom, type ArcadeGamePageProps } from '../GameRoom';
import { useArcade, useArcadeRoute } from '../session';
import type { ArcadeBoardProps } from '../types';
import {
  currentMathCard, mathGame, mathMethodsFor, mathTimerRunning, MATH_CARDS_PER_RUN, MATH_CARD_TIME,
  type MathAction, type MathRun,
} from './math';
import './math.css';

function MathTex({ value, display = false }: { value: string; display?: boolean }) {
  const html = useMemo(() => katex.renderToString(formatHandwrittenTex(value, { displayMode: display }), {
    displayMode: display, trust: false,
  }), [value, display]);
  return <span className={display ? 'arcade-math-tex' : undefined} dangerouslySetInnerHTML={{ __html: html }} />;
}

function Timer({ deadline, elapsed, paused, act }: {
  deadline: number;
  elapsed: () => number;
  paused: boolean;
  act: (action: MathAction) => void;
}) {
  const [remaining, setRemaining] = useState(MATH_CARD_TIME / 1000);
  useEffect(() => {
    if (paused) return;
    function readClock() {
      const now = elapsed();
      setRemaining(Math.max(0, Math.ceil((deadline - now) / 1000)));
      if (now < deadline) return;
      window.clearInterval(timer);
      act({ type: 'timeout', elapsed: now });
    }
    const timer = window.setInterval(readClock, 100);
    readClock();
    return () => window.clearInterval(timer);
  }, [deadline, elapsed, paused, act]);
  return <div className="arcade-math-timer" data-low={remaining <= 3 || undefined}>
    <span role="timer" aria-label="剩余时间">{remaining} 秒</span>
    {paused && <span className="arcade-math-clock-label">暂停</span>}
    <progress value={remaining} max={MATH_CARD_TIME / 1000} aria-hidden="true" />
  </div>;
}

export function MathGame({ board, act, disabled, finished, elapsed, reviewing }: ArcadeBoardProps<MathRun, MathAction>) {
  const card = currentMathCard(board);
  const methods = mathMethodsFor(card, board.seed);
  const next = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const focus = useRef<'next' | 'methods' | undefined>(undefined);
  const transformed = board.phase !== 'play' || reviewing;

  useLayoutEffect(() => {
    if (disabled) return;
    const target = focus.current === 'next' ? next.current : focus.current === 'methods' && board.phase === 'play' ? first.current : null;
    if (!target) return;
    target.focus({ preventScroll: true });
    focus.current = undefined;
  }, [board.phase, board.cursor, disabled]);

  return <div className="arcade-board arcade-math" data-math-card={card.id}>
    <div className="arcade-math-head">
      <div className="arcade-math-readout" aria-label="拆弹进度">
        <span>第 {board.cursor + 1} / {MATH_CARDS_PER_RUN} 张</span>
        <strong>{board.score} 分</strong>
        <span>连击 {board.streak}</span>
      </div>
      {!finished && <div className="arcade-math-mode" role="group" aria-label="拆弹模式">
        <button type="button" aria-pressed={board.mode === 'standard'} disabled={disabled}
          onClick={() => act({ type: 'mode', mode: 'standard', elapsed: elapsed() })}>标准模式</button>
        <button type="button" aria-pressed={board.mode === 'calm'} disabled={disabled}
          onClick={() => act({ type: 'mode', mode: 'calm', elapsed: elapsed() })}>舒缓模式</button>
      </div>}
    </div>

    <section className="arcade-math-card" data-transformed={transformed || undefined}>
      <header className="arcade-math-card-heading">
        <h2>{card.title}</h2>
        {mathTimerRunning(board) && <Timer key={board.deadline} deadline={board.deadline} elapsed={elapsed} paused={disabled} act={act} />}
        {board.mode === 'calm' && board.phase === 'play' && <span className="arcade-math-clock-label">不限时</span>}
      </header>
      <p className="arcade-math-prompt">{card.prompt}</p>
      <div className="arcade-math-formula" data-math-formula aria-label={transformed ? '变形后的式子' : '题目公式'}>
        {(transformed ? card.transformed : card.tex).map(line => <MathTex key={line} value={line} display />)}
        {transformed && <div className="arcade-math-result" data-math-result>
          <strong>结果</strong>
          {card.result.map(line => <MathTex key={line} value={line} />)}
        </div>}
      </div>
    </section>

    {board.phase === 'play' && <fieldset disabled={disabled} className="arcade-controls arcade-math-methods" aria-label="方法牌">
      <legend>选择第一步</legend>
      <div className="arcade-picks">
        {methods.map((method, index) => <button type="button" key={method.id} className="arcade-math-method"
          ref={index === 0 ? first : undefined} data-arcade-action={index + 1} data-math-method={method.id}
          onClick={() => {
            const now = elapsed();
            focus.current = method.id === card.correctMethod && !(mathTimerRunning(board) && now >= board.deadline) ? 'next' : undefined;
            act({ type: 'choose', methodId: method.id, elapsed: now });
          }}>
          <kbd aria-hidden="true">{index + 1}</kbd>
          <span>{method.label}{method.tex && <span className="arcade-math-method-tex"><MathTex value={method.tex} /></span>}</span>
        </button>)}
      </div>
    </fieldset>}
    {board.phase === 'solved' && !finished && <button type="button" className="button-primary arcade-math-next"
      ref={next} data-arcade-action="focus" disabled={disabled} onClick={() => {
        focus.current = 'methods';
        act({ type: 'next', elapsed: elapsed() });
      }}>{board.cursor + 1 === MATH_CARDS_PER_RUN ? '结算本局' : '下一张牌'}</button>}
  </div>;
}

const mathVolume: Record<MathCode, string> = { '301': '数一 301', '302': '数二 302' };

export default function MathGamePage(props: ArcadeGamePageProps) {
  const { progress, store, error } = useArcade();
  const allowed = useArcadeRoute(props.index);
  const dashboard = props.progress.settings.math;
  const mathCode = progress.settings.mathCode ?? dashboard;
  const variant = useMemo(() => ({ mathCode }), [mathCode]);

  function changeVolume(volume: string) {
    if (!allowed()) return;
    void store.transact(draft => {
      if (!allowed()) return;
      const previous = draft.settings.mathCode ?? dashboard;
      if (volume === '301' || volume === '302') draft.settings.mathCode = volume;
      else delete draft.settings.mathCode;
      if (previous !== (draft.settings.mathCode ?? dashboard) && draft.run?.game === 'math') delete draft.run;
    });
  }

  return <>
    <label className="arcade-math-volume">数学卷种
      <select disabled={!!error} value={progress.settings.mathCode ?? ''} onChange={event => changeVolume(event.currentTarget.value)}>
        <option value="">跟随驾驶舱（{mathVolume[dashboard]}）</option>
        <option value="301">{mathVolume['301']}</option>
        <option value="302">{mathVolume['302']}</option>
      </select>
    </label>
    <GameRoom {...props} short={false} variant={variant} definition={mathGame} Board={MathGame} />
  </>;
}
