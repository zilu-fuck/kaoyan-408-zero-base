import { lazy, Suspense } from 'react';
import { localDay } from '../progress/calendar';
import type { PageProps } from '../types';
import { playArcadeSound } from './audio';
import { gameHref, StarLine } from './GameRoom';
import { arcadeGamePages } from './games/registry';
import { gameMedal, gameStars, totalStars } from './progress';
import { parseArcadeRoute } from './routes';
import { useArcade, useArcadeRoute, useArcadeTutorGate } from './session';
import { ARCADE_GAMES, ARCADE_IDS, ARCADE_MAX_STARS, type ArcadeGameId, type Stars } from './types';
import './arcade.css';

const BossArena = lazy(() => import('./boss/BossArena'));
const ArcadeData = lazy(() => import('./ArcadeData'));

function shortStart(game: ArcadeGameId, grades: Stars[]) {
  const unfinished = grades.indexOf(0);
  if (game === 'math' || game === 'english') return Math.max(1, unfinished + 1);
  if (unfinished < 2) return 1;
  return unfinished < 4 ? 3 : 5;
}

function ArcadeLobby({ index, progress: study }: PageProps) {
  const { progress, error, store } = useArcade();
  const allowed = useArcadeRoute(index);
  useArcadeTutorGate(async () => allowed());
  const day = localDay(Date.now(), study.settings.timeZone);
  const daily = progress.days.includes(day);
  const resume = progress.run?.status === 'playing' ? progress.run : undefined;
  const stars = totalStars(progress);

  function toggleSound() {
    if (!allowed()) return;
    let enabled = false;
    void store.transact(draft => {
      if (!allowed()) return;
      enabled = draft.settings.sound = !draft.settings.sound;
    }).then(result => { if (result === 'saved' && allowed()) void playArcadeSound(enabled, 'hit'); });
  }

  return <div className="arcade-page arcade-lobby stack">
    <header className="arcade-heading arcade-lobby-heading">
      <h1>副本闯关</h1>
      <div className="cluster">
        <button type="button" disabled={!!error} aria-pressed={progress.settings.sound} onClick={toggleSound}>音效{progress.settings.sound ? '已开' : '已关'}</button>
        <a className="button" href="#/arcade/data">游戏数据</a>
      </div>
    </header>

    <section className="arcade-overview card" aria-label="游戏进度">
      <div className="arcade-total">
        <p><b>{stars}</b> <span>/ {ARCADE_MAX_STARS} 星</span></p>
        <progress value={stars} max={ARCADE_MAX_STARS} aria-label="总星数" />
      </div>
      <div className="arcade-medals" aria-label="通关勋章">
        {ARCADE_IDS.map(id => <span key={id} className={gameMedal(progress, id) ? 'earned' : undefined}
          title={`${ARCADE_GAMES[id].title} · ${gameMedal(progress, id) ? '已取得勋章' : '待取得勋章'}`}
          aria-label={`${ARCADE_GAMES[id].title} · ${gameMedal(progress, id) ? '已取得勋章' : '待取得勋章'}`} role="img">{ARCADE_GAMES[id].mark}</span>)}
      </div>
      <div className={`arcade-stamp${daily ? ' earned' : ''}`}>
        <span aria-hidden="true">{daily ? '✓' : '○'}</span><div><strong>每日首通</strong><small>{daily ? '今日已盖章' : '今日待盖章'}</small></div>
      </div>
    </section>

    {resume && <div className="arcade-resume"><a className="button button-primary" href={gameHref(resume.game, resume.level, resume.short)}>
      继续《{ARCADE_GAMES[resume.game].title}》第 {resume.level} 关 →
    </a></div>}

    <div className="arcade-deck">
      {ARCADE_IDS.map(id => {
        const game = ARCADE_GAMES[id];
        const grades = gameStars(progress, id);
        return <article key={id} className={`card arcade-game-card arcade-card-${id}`}>
          <span className="arcade-game-mark" aria-hidden="true">{game.mark}</span>
          <div className="arcade-game-copy">
            <p>{game.subject}</p><h2><a href={gameHref(id)}>{game.title}</a></h2>
          </div>
          <a href={gameHref(id, shortStart(id, grades))}
            className="arcade-card-arrow button" aria-label={`开始《${game.title}》短局`}>→</a>
          <div className="arcade-game-grades" aria-label="各关星级">
            {grades.map((grade, index) => <a key={index} href={gameHref(id, index + 1, false)} aria-label={`第 ${index + 1} 关 · ${grade} 星`}>
              <StarLine stars={grade} />
            </a>)}
          </div>
        </article>;
      })}
    </div>

    <section className="card arcade-boss-invite">
      <span className="arcade-boss-mark" aria-hidden="true">▤</span>
      <div><h2>错题 Boss 讨伐战</h2><p>真实 Boss 连胜 {progress.boss.streak} 场</p></div>
      <a className="button button-primary" href="#/arcade/boss">进入讨伐战 →</a>
    </section>
  </div>;
}

function ArcadeUnavailable(page: PageProps) {
  const allowed = useArcadeRoute(page.index);
  useArcadeTutorGate(async () => allowed());
  return <section className="card stack arcade-empty">
    <h1>找不到这个副本关卡</h1>
    <div><a className="button button-primary" href="#/arcade">返回副本大厅</a></div>
  </section>;
}

export default function ArcadePage(page: PageProps) {
  const { error, canRetry, store } = useArcade();
  const parsed = parseArcadeRoute(page.segments);
  const Game = parsed.page === 'game' ? arcadeGamePages[parsed.game] : undefined;
  const short = new URLSearchParams(window.location.hash.split('?')[1]).get('play') !== 'single';
  return <div className="stack">
    {error && <aside className="status-message arcade-storage-message" role="alert">
      <span>{error}</span> {canRetry && <button type="button" onClick={() => void store.retry()}>重试保存</button>}
      <a href="#/arcade/data">游戏数据与备份</a>
    </aside>}
    <Suspense fallback={<p role="status">正在打开副本…</p>}>
      {parsed.page === 'lobby' ? <ArcadeLobby {...page} />
        : parsed.page === 'boss' ? <BossArena {...page} />
        : parsed.page === 'data' ? <ArcadeData {...page} />
        : parsed.page === 'game' && Game
          ? <Game {...page} key={`${parsed.game}/${parsed.level}/${short}`} game={parsed.game} level={parsed.level} short={short && parsed.level !== 5} />
          : <ArcadeUnavailable {...page} />}
    </Suspense>
  </div>;
}
