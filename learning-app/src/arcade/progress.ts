import { ARCADE_GAMES, ARCADE_IDS, type ArcadeArchive, type ArcadeGameDefinition, type ArcadeGameId, type ArcadeProgress,
  type ArcadeRun, type ArcadeVariant, type EarnedStars, type Stars } from './types.ts';

export function isArcadeGame(value: string): value is ArcadeGameId {
  return Object.hasOwn(ARCADE_GAMES, value);
}

export function validArcadeLevel(game: ArcadeGameId, level: number) {
  return Number.isInteger(level) && level >= 1 && level <= ARCADE_GAMES[game].levels;
}

export function levelStars(progress: ArcadeArchive, game: ArcadeGameId, level: number): Stars {
  if (!validArcadeLevel(game, level)) return 0;
  if (game === 'math' && level === 5) {
    return Math.max(progress.mathFinal['301'] ?? 0, progress.mathFinal['302'] ?? 0) as Stars;
  }
  if (game === 'english') {
    const first = (level - 1) * 5 + 1;
    const pairs = Array.from({ length: 5 }, (_, offset) => progress.englishPairs[first + offset] ?? 0);
    return Math.min(...pairs) as Stars;
  }
  return progress.stars[game]?.[level] ?? 0;
}

export function gameStars(progress: ArcadeArchive, game: ArcadeGameId) {
  return Array.from({ length: ARCADE_GAMES[game].levels }, (_, index) => levelStars(progress, game, index + 1));
}

export function totalStars(progress: ArcadeArchive) {
  return ARCADE_IDS.flatMap(game => gameStars(progress, game)).reduce<number>((sum, stars) => sum + stars, 0);
}

export function gameMedal(progress: ArcadeArchive, game: ArcadeGameId) {
  return gameStars(progress, game).every(stars => stars > 0);
}

export function earnStars(progress: ArcadeArchive, game: ArcadeGameId, level: number, stars: EarnedStars, variant?: ArcadeVariant) {
  if (!validArcadeLevel(game, level)) throw new RangeError('这关不存在。');
  if (game === 'math' && level === 5) {
    if (!variant || !('mathCode' in variant)) throw new Error('请先选择数学卷种。');
    if (stars > (progress.mathFinal[variant.mathCode] ?? 0)) progress.mathFinal[variant.mathCode] = stars;
    return;
  }
  if (game === 'english') {
    const first = (level - 1) * 5 + 1;
    if (!variant || !('pair' in variant) || !Number.isInteger(variant.pair) || variant.pair < first || variant.pair > first + 4) {
      throw new Error('句对超出本轮的范围。');
    }
    if (stars > (progress.englishPairs[variant.pair] ?? 0)) progress.englishPairs[variant.pair] = stars;
    return;
  }
  const levels = progress.stars[game] ??= {};
  if (stars > (levels[level] ?? 0)) levels[level] = stars;
}

export function awardForClear(hearts: number, helped: boolean, optimal: boolean): EarnedStars {
  if (!helped && hearts === 3 && optimal) return 3;
  if (!helped && hearts >= 2) return 2;
  return 1;
}

export function stampArcadeDay(progress: ArcadeArchive, day: string) {
  if (!progress.days.includes(day)) progress.days.push(day);
}

export function applyArcadeAction<State, Action>(progress: ArcadeProgress, expected: Pick<ArcadeRun, 'id' | 'step'>,
  definition: ArcadeGameDefinition<State, Action>, action: Action, elapsed: number, day: string) {
  const run = progress.run as ArcadeRun<State> | undefined;
  if (run?.id !== expected.id || run.step !== expected.step || run.status !== 'playing') return;
  const result = definition.step(run.level, run.board, action);
  if (result.kind === 'ignore') return;
  run.board = result.state;
  run.feedback = { kind: result.kind, message: result.message, preview: result.preview };
  run.elapsedMs = Math.max(run.elapsedMs, elapsed);
  run.step++;
  if (result.kind === 'mistake') {
    run.hearts--;
    if (run.hearts === 0) run.status = 'failed';
    return 'miss';
  }
  if (result.kind === 'complete') {
    run.status = 'cleared';
    run.stars = awardForClear(run.hearts, run.assisted, result.optimal !== false);
    earnStars(progress, run.game, run.level, run.stars, run.variant);
    if (!run.short || ![1, 3].includes(run.level)) stampArcadeDay(progress, day);
    return 'clear';
  }
  if (result.kind === 'advance') return 'hit';
}
