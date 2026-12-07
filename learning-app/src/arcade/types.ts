import type { MathCode, Subject } from '../types/index.ts';

export const ARCADE_GAMES = {
  chain: { title: '断链危机', levels: 5, subject: '408 · 数据结构', mark: '↪' },
  pipe: { title: '流水线调度官', levels: 5, subject: '408 · 计算机组成', mark: '▤' },
  os: { title: '死锁急救室', levels: 5, subject: '408 · 操作系统', mark: '▦' },
  net: { title: '路由器道岔手', levels: 5, subject: '408 · 计算机网络', mark: '⇄' },
  math: { title: '数学拆弹专家', levels: 5, subject: '数学', mark: '√' },
  english: { title: '长难句快刀手', levels: 4, subject: '英语', mark: '✂' },
} as const;

export type ArcadeGameId = keyof typeof ARCADE_GAMES;
export const ARCADE_IDS = Object.keys(ARCADE_GAMES) as ArcadeGameId[];
export const ARCADE_LEVELS = ARCADE_IDS.reduce((count, id) => count + ARCADE_GAMES[id].levels, 0);
export const ARCADE_MAX_STARS = ARCADE_LEVELS * 3;
export type Stars = 0 | 1 | 2 | 3;
export type EarnedStars = Exclude<Stars, 0>;

export interface ArcadeLevel {
  title: string;
  goal: string;
  lectures: readonly { id: string; line?: number }[];
  questions: readonly string[];
  solution: string;
}

export interface ArcadeFeedback<State = unknown> {
  kind: 'advance' | 'mistake' | 'complete' | 'notice';
  message: string;
  preview?: State;
}

export interface ArcadeTurn<State> {
  state: State;
  kind: ArcadeFeedback['kind'] | 'ignore';
  message: string;
  preview?: State;
  optimal?: boolean;
}

export interface ArcadeGameDefinition<State, Action> {
  levels: readonly ArcadeLevel[];
  create(level: number, seed: number, variant?: ArcadeVariant): State;
  canResume?(level: number, board: unknown, variant?: ArcadeVariant): boolean;
  recap?(level: number, board: State): ArcadeRecap;
  step(level: number, state: State, action: Action): ArcadeTurn<State>;
}

export interface ArcadeRecap extends Pick<ArcadeLevel, 'lectures' | 'questions' | 'solution'> {
  tutorPrompt?: string;
  userAnswer?: string;
}

export interface ArcadeBoardProps<State, Action> {
  level: number;
  board: State;
  act: (action: Action) => void;
  feedback?: ArcadeFeedback<State>;
  disabled: boolean;
  finished: boolean;
  reviewing: boolean;
  elapsed: () => number;
}

export type ArcadeVariant = { mathCode: MathCode } | { pair: number };

export interface ArcadeRun<State = unknown> {
  id: string;
  game: ArcadeGameId;
  ruleVersion: 1;
  level: number;
  variant?: ArcadeVariant;
  seed: number;
  step: number;
  board: State;
  hearts: number;
  assisted: boolean;
  short: boolean;
  elapsedMs: number;
  status: 'playing' | 'cleared' | 'failed';
  stars?: EarnedStars;
  feedback?: ArcadeFeedback<State>;
}

export type BossFilter = 'all' | Subject;
export type BossPhase = 'answer' | 'grading' | 'assess' | 'retry' | 'pending' | 'between' | 'won' | 'lost' | 'abandoned';
export type BossHit = 'independent' | 'guided' | 'dummy';

export interface BossStrike {
  id: ReturnType<Crypto['randomUUID']>;
  owner: string;
  qid: string;
  baseline?: string;
  attempts: number;
  helped: boolean;
  guessed: boolean;
  hit?: BossHit;
}

export interface BossAssessment {
  criteria: Record<string, number>;
  alternateActivity: boolean;
  confirmedFill: boolean;
  manualCorrect?: boolean;
}

export interface BossPending {
  strikeId: string;
  at: number;
  assessment?: BossAssessment;
}

export interface BossRun {
  id: string;
  packId: string;
  restoreRevision: number | null;
  startedAt: number;
  mode: 'real' | 'dummy';
  subject: BossFilter;
  step: number;
  cursor: number;
  shields: number;
  strikes: BossStrike[];
  phase: BossPhase;
  draft: string;
  frozen?: { answer: string; at: number };
  pending?: BossPending;
  message: string;
}

export interface BossStats {
  wins: number;
  losses: number;
  streak: number;
  bestStreak: number;
  dummyWins: number;
  dummyLosses: number;
}

export interface ArcadeArchive {
  format: 'kaoyan-arcade';
  version: 1;
  revision: number;
  stars: Partial<Record<ArcadeGameId, Partial<Record<number, EarnedStars>>>>;
  mathFinal: Partial<Record<MathCode, EarnedStars>>;
  englishPairs: Partial<Record<number, EarnedStars>>;
  settings: { sound: boolean; mathCode?: MathCode };
  days: string[];
  boss: BossStats;
}

export interface ArcadeProgress extends ArcadeArchive {
  run?: ArcadeRun;
  bossRun?: BossRun;
}
