import { isArcadeGame, validArcadeLevel } from './progress.ts';
import type { ArcadeArchive, ArcadeProgress, BossRun, BossStats } from './types.ts';

export const ARCADE_KEY = 'kaoyan-arcade-v1';
export const ARCADE_BACKUP_KEY = ARCADE_KEY + '-backup';
export const MAX_ARCADE_BYTES = 1024 * 1024;
const saveError = '尚未保存。可以重试，或导出当前游戏进度。';
const readError = '游戏存档无法读取。可以从备份恢复。';

export function emptyArcadeProgress(): ArcadeProgress {
  return {
    format: 'kaoyan-arcade', version: 1, revision: 0,
    stars: {}, mathFinal: {}, englishPairs: {}, settings: { sound: false }, days: [],
    boss: { wins: 0, losses: 0, streak: 0, bestStreak: 0, dummyWins: 0, dummyLosses: 0 },
  };
}

function ensure(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function counter(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function validDay(day: unknown): day is string {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(day)) return false;
  const time = Date.parse(day + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === day;
}

function starMap(value: unknown, validKey: (key: string) => boolean) {
  ensure(record(value), '关卡成绩格式无效。');
  for (const [key, stars] of Object.entries(value)) {
    ensure(validKey(key), '存档里有越界的关号或句对。');
    ensure(counter(stars) && stars <= 3, '每关最多 3 星。');
    if (stars === 0) delete value[key];
  }
}

const archiveFields = Object.keys(emptyArcadeProgress());
const bossCounters = Object.keys(emptyArcadeProgress().boss) as (keyof BossStats)[];

function validateArchive(value: unknown, live = false): ArcadeProgress {
  ensure(record(value) && value.format === 'kaoyan-arcade' && value.version === 1 && counter(value.revision), '这份文件的游戏存档类型或版本无效。');
  const fields = live ? [...archiveFields, 'run', 'bossRun'] : archiveFields;
  ensure(Object.keys(value).every(key => fields.includes(key)), '游戏备份含有无法恢复的字段。');
  ensure(record(value.stars), '关卡成绩格式无效。');
  for (const [game, levels] of Object.entries(value.stars)) {
    ensure(isArcadeGame(game) && game !== 'english', '存档里有未知的关卡成绩。');
    starMap(levels, key => /^[1-9]$/u.test(key) && validArcadeLevel(game, Number(key)) && (game !== 'math' || key !== '5'));
  }
  starMap(value.mathFinal, key => key === '301' || key === '302');
  starMap(value.englishPairs, key => /^(?:[1-9]|1[0-9]|20)$/u.test(key));
  const settings = value.settings;
  ensure(record(settings) && typeof settings.sound === 'boolean' &&
    (settings.mathCode === undefined || settings.mathCode === '301' || settings.mathCode === '302') &&
    Object.keys(settings).every(key => key === 'sound' || key === 'mathCode'), '游戏设置无效。');
  ensure(Array.isArray(value.days) && value.days.every(validDay) && new Set(value.days).size === value.days.length, '每日首通日期无效。');
  const boss = value.boss;
  ensure(record(boss) && Object.keys(boss).length === bossCounters.length && bossCounters.every(key => counter(boss[key])), 'Boss 战绩格式无效。');
  const scores = boss as unknown as BossStats;
  ensure(scores.streak <= scores.bestStreak && scores.bestStreak <= scores.wins, 'Boss 连胜记录无效。');
  return value as unknown as ArcadeProgress;
}

function readJson(text: string, limit: boolean): unknown {
  if (limit) ensure(text.length <= MAX_ARCADE_BYTES && new TextEncoder().encode(text).length <= MAX_ARCADE_BYTES, '游戏备份超过 1 MiB。');
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('请选择有效的 JSON 游戏备份。');
  }
}

export function decodeArcadeArchive(text: string): ArcadeArchive {
  return validateArchive(readJson(text, true));
}

export function exportArcadeArchive(progress: ArcadeProgress) {
  const { format, version, revision, stars, mathFinal, englishPairs, settings, days, boss } = progress;
  return JSON.stringify({ format, version, revision, stars, mathFinal, englishPairs, settings, days, boss }, null, 2);
}

function decodeLive(text: string): ArcadeProgress {
  const progress = validateArchive(readJson(text, false), true);
  const run = progress.run;
  if (run && (!record(run) || typeof run.game !== 'string' || !isArcadeGame(run.game) || !validArcadeLevel(run.game, run.level) ||
    run.ruleVersion !== 1 || typeof run.id !== 'string' || !counter(run.step) || !counter(run.hearts) || run.hearts > 3 ||
    !['playing', 'cleared', 'failed'].includes(run.status) || !record(run.board))) delete progress.run;
  const boss = progress.bossRun;
  if (boss && (!record(boss) || typeof boss.id !== 'string' || !counter(boss.step) || !counter(boss.shields) || boss.shields > 3 ||
    !Array.isArray(boss.strikes) || boss.strikes.length < 1 || boss.strikes.length > 3 || !counter(boss.cursor) || !boss.strikes[boss.cursor] ||
    !['real', 'dummy'].includes(boss.mode) || !['answer', 'grading', 'assess', 'retry', 'pending', 'between', 'won', 'lost', 'abandoned'].includes(boss.phase))) delete progress.bossRun;
  return progress;
}

type MutationResult = 'saved' | 'unchanged' | 'unsaved';
type Change = (draft: ArcadeProgress) => void;
type ArcadeLock = (apply: () => MutationResult) => Promise<MutationResult>;
type Operation = { change: Change; restore?: true; allowed?: () => boolean };
type StorageAccess = Pick<Storage, 'getItem' | 'setItem'>;

async function withArcadeLock(apply: () => MutationResult): Promise<MutationResult> {
  if (navigator.locks) return navigator.locks.request(ARCADE_KEY, apply);
  // Serialize synchronous localStorage access across tabs on browsers without Web Locks.
  if (!globalThis.indexedDB) return apply();
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(ARCADE_KEY + '-locks', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('writes');
    open.onerror = () => {
      try { resolve(apply()); } catch (error) { reject(error); }
    };
    open.onsuccess = () => {
      const db = open.result;
      const transaction = db.transaction('writes', 'readwrite');
      const read = transaction.objectStore('writes').get('lock');
      let result: MutationResult;
      read.onsuccess = () => {
        try { result = apply(); } catch (error) { reject(error); transaction.abort(); }
      };
      transaction.oncomplete = () => { db.close(); resolve(result); };
      transaction.onabort = () => { db.close(); reject(transaction.error ?? new Error(saveError)); };
    };
  });
}

export function createArcadeStore(storage: StorageAccess, lock: ArcadeLock = async apply => apply()) {
  let lastSaved = emptyArcadeProgress();
  let snapshot = { progress: lastSaved, error: '' as string, canRetry: false };
  let deferred: Operation | undefined;
  const listeners = new Set<() => void>();
  let queue: Promise<unknown> = Promise.resolve();

  function publish(progress: ArcadeProgress, error = '') {
    snapshot = { progress, error, canRetry: Boolean(deferred) };
    for (const listener of listeners) listener();
  }

  function read() {
    const raw = storage.getItem(ARCADE_KEY);
    return raw === null ? emptyArcadeProgress() : decodeLive(raw);
  }

  function refresh() {
    if (deferred) return;
    try {
      lastSaved = read();
      publish(lastSaved);
    } catch {
      publish(lastSaved, readError);
    }
  }
  refresh();

  function enqueue(operation: Operation, retry = false): Promise<MutationResult> {
    let preview: ArcadeProgress | undefined;
    const pending = queue.then(() => lock(() => {
      if (deferred && !retry && !operation.restore) return 'unsaved';
      if (retry && deferred !== operation) return 'unchanged';
      if (operation.allowed && !operation.allowed()) {
        if (retry) { deferred = undefined; refresh(); }
        return 'unchanged';
      }
      try { lastSaved = read(); } catch {
        if (!operation.restore) { publish(snapshot.progress, readError); return 'unsaved'; }
      }
      const next = structuredClone(lastSaved);
      operation.change(next);
      if (!operation.restore && JSON.stringify(next) === JSON.stringify(lastSaved)) {
        deferred = undefined;
        if (retry || snapshot.error || next.revision !== snapshot.progress.revision) publish(lastSaved);
        return 'unchanged';
      }
      next.revision = lastSaved.revision + 1;
      preview = next;
      if (operation.restore) storage.setItem(ARCADE_BACKUP_KEY, exportArcadeArchive(lastSaved));
      storage.setItem(ARCADE_KEY, JSON.stringify(next));
      lastSaved = next;
      deferred = undefined;
      publish(lastSaved);
      return 'saved';
    })).catch((): MutationResult => {
      deferred = operation;
      publish(operation.restore ? lastSaved : preview ?? snapshot.progress, saveError);
      return 'unsaved';
    });
    queue = pending;
    return pending;
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    sync(event: Pick<StorageEvent, 'key'>) {
      if (event.key === ARCADE_KEY || event.key === null) refresh();
    },
    transact: (change: Change) => enqueue({ change }),
    retry: () => deferred ? enqueue(deferred, true) : Promise.resolve('unchanged' as const),
    restore(candidate: ArcadeArchive, allowed?: () => boolean) {
      const checked = decodeArcadeArchive(JSON.stringify(candidate));
      return enqueue({ restore: true, allowed, change: draft => {
        delete draft.run;
        delete draft.bossRun;
        Object.assign(draft, checked);
      } });
    },
    readBackup() {
      try { return storage.getItem(ARCADE_BACKUP_KEY); } catch { return null; }
    },
    hasPersistedBoss(run: BossRun) {
      try {
        const saved = read().bossRun;
        return saved?.id === run.id && saved.step === run.step && saved.phase === 'pending' &&
          saved.pending?.strikeId === run.pending?.strikeId;
      } catch { return false; }
    },
  };
}

let browserStore: ReturnType<typeof createArcadeStore> | undefined;
export function getArcadeStore() {
  if (!browserStore) {
    browserStore = createArcadeStore({
      getItem: key => localStorage.getItem(key), setItem: (key, value) => localStorage.setItem(key, value),
    }, withArcadeLock);
    window.addEventListener('storage', browserStore.sync);
  }
  return browserStore;
}
