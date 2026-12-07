import { useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import type { WorkshopData } from '../../visuals/english/types';
import { GameRoom, StarLine, gameHref, type ArcadeGamePageProps } from '../GameRoom';
import { levelStars } from '../progress';
import { useArcade, useArcadePack, useArcadeRoute, useArcadeTutorGate } from '../session';
import type { ArcadeBoardProps, ArcadeProgress } from '../types';
import { createEnglishGame, englishPairsInRound, englishRounds, englishTargetText,
  type EnglishAction, type EnglishSentence, type EnglishState } from './english';
import './english.css';

function pairHref(level: number, pair: number) {
  return `${gameHref('english', level)}?pair=${pair}`;
}

function firstUnpassed(level: number, progress: ArcadeProgress) {
  return englishPairsInRound(level).find(pair => !progress.englishPairs[pair]);
}

function SentenceReview({ item }: { item: EnglishSentence }) {
  const { sentence, workshopHref, sourceHref } = item;
  return <section className="arcade-english-review" aria-label="教材对照">
    <div><h3>主干</h3><div dangerouslySetInnerHTML={{ __html: sentence.main }} /></div>
    {sentence.restored && <div><h3>还原语序</h3><p lang="en">{sentence.restored}</p></div>}
    <div><h3>顺译</h3><div dangerouslySetInnerHTML={{ __html: sentence.natural }} /></div>
    <div className="cluster">
      <a className="button" href={workshopHref}>去拆句台</a>
      <a className="button" href={sourceHref}>{sentence.group === 'lecture' ? '看对应讲义' : '去原练习'}</a>
    </div>
  </section>;
}

type BoardProps = ArcadeBoardProps<EnglishState, EnglishAction> & { item: EnglishSentence };

function EnglishBoard({ level, board, item, act, disabled, finished }: BoardProps) {
  const { progress } = useArcade();
  const { sentence, pieces, targets } = item;
  const { sentenceIndex, pair, score, cutIds, sentenceDone } = board;
  const emphasis = targets.find(target => target.kind === 'emphasis');
  const nextPair = firstUnpassed(level, progress);
  const boardRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const reviewRef = useRef<HTMLHeadingElement>(null);
  const focusAfter = useRef<{ sentenceIndex: number; cutCount: number; offset: number } | undefined>(undefined);

  function actFrom(event: MouseEvent<HTMLButtonElement>, action: EnglishAction) {
    focusAfter.current = event.detail === 0
      ? { sentenceIndex, cutCount: cutIds.length, offset: action.kind === 'cut' ? action.at : -1 }
      : undefined;
    act(action);
  }

  useLayoutEffect(() => {
    const before = focusAfter.current;
    if (!before || disabled) return;
    focusAfter.current = undefined;
    if (sentenceIndex === before.sentenceIndex && cutIds.length === before.cutCount) return;
    if (sentenceDone) {
      (nextRef.current ?? reviewRef.current)?.focus();
      return;
    }
    const words = [...boardRef.current?.querySelectorAll<HTMLButtonElement>('[data-english-offset]:enabled') ?? []];
    (words.find(word => Number(word.dataset.englishOffset) > before.offset) ?? words[0])?.focus();
  }, [cutIds, disabled, sentenceDone, sentenceIndex]);

  return <div className="arcade-board arcade-english stack" ref={boardRef}>
    <nav className="arcade-english-pairs" aria-label="本轮句对">
      {englishPairsInRound(level).map(number => <a key={number} className="button" href={pairHref(level, number)}
        aria-current={number === pair ? 'page' : undefined}>
        <span>句对 {number}</span><StarLine stars={progress.englishPairs[number] ?? 0} />
      </a>)}
    </nav>

    <article className="arcade-english-paper" data-english-sentence={item.id}>
      <header className="arcade-english-heading">
        <h2 tabIndex={-1} ref={reviewRef}>{sentenceIndex === 0 ? '讲义句' : '练习句'} {item.id}</h2>
        <div className="arcade-english-status">
          <span>已切 {cutIds.length} / {targets.length}</span><strong>{score} 分</strong>
        </div>
      </header>
      <p lang="en" className="arcade-english-line" aria-label="切句词块">
        {pieces.map(piece => {
          const cut = piece.targetId !== undefined && cutIds.includes(piece.targetId);
          if (!piece.interactive) return <span key={piece.start} aria-hidden={cut || undefined}>{piece.text}</span>;
          return <button type="button" key={piece.start} className="arcade-english-word"
            data-arcade-action="" data-english-offset={piece.start} data-cut={cut || undefined}
            disabled={disabled || finished || sentenceDone || cut} aria-hidden={cut || undefined}
            onClick={event => actFrom(event, { kind: 'cut', at: piece.start })}><span>{piece.text}</span></button>;
        })}
      </p>
      {emphasis && !sentenceDone && <button type="button" className="arcade-english-emphasis" data-arcade-action="focus"
        data-restored={cutIds.includes(emphasis.id) || undefined} disabled={disabled || cutIds.includes(emphasis.id)}
        onClick={event => actFrom(event, { kind: 'restore-emphasis' })}>
        {cutIds.includes(emphasis.id) ? '已还原强调' : '还原强调'}
      </button>}
      {cutIds.length > 0 && <ul className="arcade-english-margin" aria-label="收进页边的词块">
        {cutIds.map((id, index) => {
          const target = targets.find(entry => entry.id === id)!;
          return <li lang="en" key={id} data-last={index === cutIds.length - 1 || undefined}>
            {englishTargetText(item, target)}
          </li>;
        })}
      </ul>}
    </article>

    {sentenceDone && <SentenceReview item={item} />}
    {sentenceDone && sentenceIndex === 0 && <div>
      <button type="button" data-arcade-action="focus" className="button-primary" ref={nextRef} disabled={disabled}
        onClick={event => actFrom(event, { kind: 'next-sentence' })}>下一句 · P{pair}</button>
    </div>}
    {finished && nextPair && <div><a className="button button-primary" href={pairHref(level, nextPair)}>下一句对 · {nextPair} →</a></div>}
  </div>;
}

function PlayEnglishRound({ definition, level, requested, ...props }: ArcadeGamePageProps & {
  definition: ReturnType<typeof createEnglishGame>;
  level: number;
  requested?: number;
}) {
  const { progress } = useArcade();
  const [pair] = useState(() => {
    if (requested !== undefined) return requested;
    const run = progress.run;
    const savedPair = run?.variant && 'pair' in run.variant ? run.variant.pair : undefined;
    if (run?.game === 'english' && run.level === level && run.status === 'playing' &&
      savedPair !== undefined && englishPairsInRound(level).includes(savedPair)) return savedPair;
    return firstUnpassed(level, progress) ?? englishPairsInRound(level)[0];
  });
  const Board = useMemo(() => function PairBoard(boardProps: ArcadeBoardProps<EnglishState, EnglishAction>) {
    return <EnglishBoard {...boardProps} item={definition.sentenceFor(boardProps.board)} />;
  }, [definition]);
  return <GameRoom {...props} level={level} short={false} variant={{ pair }} definition={definition} Board={Board} />;
}

export default function EnglishGame(props: ArcadeGamePageProps) {
  const { index, level } = props;
  const { progress } = useArcade();
  const allowed = useArcadeRoute(index);
  const { data, error, retry } = useArcadePack<WorkshopData>(level === undefined ? undefined : 'workshop', allowed);
  useArcadeTutorGate(async () => allowed(), level === undefined);
  const compiled = useMemo(() => {
    if (!data) return undefined;
    try {
      return { definition: createEnglishGame(data.sentences) };
    } catch (err) {
      return { error: err instanceof Error ? err.message : '无法摆好切句盘面。' };
    }
  }, [data]);

  if (level === undefined) return <div className="arcade-page stack">
    <header className="arcade-heading">
      <a className="arcade-back" href="#/arcade">← 副本大厅</a>
      <h1>长难句快刀手</h1>
    </header>
    <section className="card stack">
      <p>每局一对，先切讲义句，再切同编号的练习句。五对都过才给本轮评星。</p>
      <ol className="arcade-levels">
        {englishRounds.map(({ title }, offset) => {
          const round = offset + 1;
          return <li key={title}><a href={gameHref('english', round)}>
            <span>{round}. {title}</span><StarLine stars={levelStars(progress, 'english', round)} /><span aria-hidden="true">→</span>
          </a></li>;
        })}
      </ol>
    </section>
  </div>;

  if (error || compiled?.error) return <section className="card stack" role="alert">
    <p>{error || compiled?.error}</p>
    <div className="cluster"><button type="button" onClick={retry}>重新读取教材</button><a href={gameHref('english')}>返回关卡</a></div>
  </section>;
  if (!compiled?.definition) return <p role="status">正在打开长难句教材…</p>;

  const requested = Number(new URLSearchParams(window.location.hash.split('?')[1]).get('pair'));
  const pair = englishPairsInRound(level).includes(requested) ? requested : undefined;
  return <PlayEnglishRound {...props} key={`${level}/${pair ?? 'auto'}`} level={level} requested={pair} definition={compiled.definition} />;
}
