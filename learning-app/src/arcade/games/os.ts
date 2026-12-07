import type { ArcadeGameDefinition, ArcadeLevel, ArcadeTurn } from '../types.ts';
import { beladyPageReferences, os12PageReferences, simulatePageReplacement } from '../../visuals/cs/cs-core.ts';

const levels: readonly ArcadeLevel[] = [
  {
    title: '单格传餐 PV', goal: '给生产者和消费者安排申请顺序，让空槽、满槽两张挑战都能收尾。',
    lectures: [{ id: 'cs.os.os05' }], questions: ['cs.l3.q17'],
    solution: '生产者先 P(empty)，消费者先 P(full)，双方拿到票以后才 P(mutex)。放餐或取餐后先 V(mutex)，再发另一种票。',
  },
  {
    title: '两锁急救', goal: '用一次回滚解开等待环，再排出两边都能安全执行的取锁顺序。',
    lectures: [{ id: 'cs.os.os09' }, { id: 'cs.os.os07' }], questions: ['cs.mock.1.q26'],
    solution: '可回滚 T1 或 T2，先撤掉它的等待、归还它的锁，让另一边完成，再重启。下一轮两边都按 A→B 或都按 B→A 取锁。',
  },
  {
    title: '写者排队公平闸', goal: 'R1、R2 已经在读。让等待的写者先于后来读者进入，且读写不重叠。',
    lectures: [{ id: 'cs.os.os06' }], questions: ['cs.mock.2.q27'],
    solution: '用先进先出的 gate=1。写者持闸等 room，后来的读者在闸外排队。老读者只需 countLock 就能离开，最后一个释放 room。',
  },
  {
    title: '三格 LRU', goal: '命中时刷新这页的使用次序，满格时淘汰距上次访问最久的页。',
    lectures: [{ id: 'cs.os.os12' }], questions: ['cs.l3.q13'],
    solution: '访问 1、2、3、1、4、2、5 时，轨迹是缺、缺、缺、中、缺、缺、缺。淘汰顺序 2、3、1。',
  },
  {
    title: '预知换页 OPT', goal: '查看未来访问串，满格时淘汰下次最晚才会用到的页。',
    lectures: [{ id: 'cs.os.os12' }], questions: ['cs.l3.q13', 'cs.l3.q19'],
    solution: '未来再也不用的页视为最远，可以任选其中一页。最少 7 次缺页。并列选低框时依次淘汰 3、4、1、3。',
  },
];

type Semaphore<Actor> = { available: number; queue: readonly Actor[] };

function requestPermit<Actor>(signal: Semaphore<Actor>, actor: Actor): Semaphore<Actor> {
  if (signal.available === 0) return { available: 0, queue: [...signal.queue, actor] };
  return { ...signal, available: signal.available - 1 };
}

function releasePermit<Actor>(signal: Semaphore<Actor>): Semaphore<Actor> {
  if (signal.queue.length) return { available: 0, queue: signal.queue.slice(1) };
  return { ...signal, available: signal.available + 1 };
}

export type SlotActor = 'producer' | 'consumer';
export type SlotOrder = 'ticket-first' | 'mutex-first';
type SlotPermit = 'empty' | 'full' | 'mutex';
type SlotStep = { op: 'P' | 'V'; signal: SlotPermit } | { op: 'store' | 'take' };
const slotActors: readonly SlotActor[] = ['producer', 'consumer'];
export const slotActorName = { producer: '生产者', consumer: '消费者' };

export interface SingleSlot {
  filled: boolean;
  signals: Record<SlotPermit, Semaphore<SlotActor>>;
  positions: Record<SlotActor, number>;
  mutexOwner: SlotActor | null;
}

export function createSingleSlot(filled: boolean): SingleSlot {
  return {
    filled, mutexOwner: null, positions: { producer: 0, consumer: 0 },
    signals: {
      empty: { available: Number(!filled), queue: [] }, full: { available: Number(filled), queue: [] },
      mutex: { available: 1, queue: [] },
    },
  };
}

export function slotProgram(actor: SlotActor, order: SlotOrder): readonly SlotStep[] {
  const producer = actor === 'producer';
  const ticket = producer ? 'empty' : 'full';
  const first = order === 'ticket-first' ? ticket : 'mutex';
  const second = order === 'ticket-first' ? 'mutex' : ticket;
  return [
    { op: 'P', signal: first }, { op: 'P', signal: second }, { op: producer ? 'store' : 'take' },
    { op: 'V', signal: 'mutex' }, { op: 'V', signal: producer ? 'full' : 'empty' },
  ];
}

export function slotWaiting(state: SingleSlot, actor: SlotActor) {
  return (['empty', 'full', 'mutex'] as const).find(signal => state.signals[signal].queue.includes(actor));
}

export function singleSlotActors(state: SingleSlot) {
  return slotActors.filter(actor => state.positions[actor] < 5 && !slotWaiting(state, actor));
}

export function singleSlotDone(state: SingleSlot) {
  return slotActors.every(actor => state.positions[actor] === 5);
}

export function singleSlotDeadlocked(state: SingleSlot) {
  return !singleSlotDone(state) && singleSlotActors(state).length === 0;
}

export function slotStepLabel(step: SlotStep) {
  if ('signal' in step) return `${step.op}(${step.signal})`;
  return step.op === 'store' ? '放餐' : '取餐';
}

export function stepSingleSlot(state: SingleSlot, orders: Record<SlotActor, SlotOrder>, actor: SlotActor): SingleSlot {
  if (!singleSlotActors(state).includes(actor)) return state;
  const operation = slotProgram(actor, orders[actor])[state.positions[actor]];
  const next = { ...state, positions: { ...state.positions, [actor]: state.positions[actor] + 1 } };
  if ('signal' in operation) {
    const { op, signal } = operation;
    const previous = state.signals[signal];
    const changed = op === 'P' ? requestPermit(previous, actor) : releasePermit(previous);
    next.signals = { ...state.signals, [signal]: changed };
    if (signal === 'mutex') {
      if (op === 'P' && previous.available > 0) next.mutexOwner = actor;
      if (op === 'V') next.mutexOwner = previous.queue[0] ?? null;
    }
  } else {
    next.filled = operation.op === 'store';
  }
  return next;
}

export interface SlotBoard {
  kind: 'slot';
  challenge: 0 | 1;
  stage: 'setup' | 'run';
  orders: Record<SlotActor, SlotOrder | null>;
  slot: SingleSlot;
}

type SlotAction =
  | { type: 'slot-order'; actor: SlotActor; order: SlotOrder }
  | { type: 'slot-start' }
  | { type: 'slot-step'; actor: SlotActor };

export function slotGameActors(board: SlotBoard): readonly SlotActor[] {
  const actors = singleSlotActors(board.slot);
  if (board.slot.positions.consumer > 0 || board.slot.positions.producer > 0) return actors;
  return board.challenge === 0 ? ['consumer'] as const : ['producer'] as const;
}

function initialSlotBoard(): SlotBoard {
  return { kind: 'slot', challenge: 0, stage: 'setup', orders: { producer: null, consumer: null }, slot: createSingleSlot(false) };
}

function slotTurn(board: SlotBoard, action: SlotAction): ArcadeTurn<SlotBoard> {
  if (action.type === 'slot-order' && board.stage === 'setup') {
    return { state: { ...board, orders: { ...board.orders, [action.actor]: action.order } }, kind: 'advance', message: '' };
  }
  const { producer, consumer } = board.orders;
  if (action.type === 'slot-start' && board.stage === 'setup' && producer && consumer) {
    return { state: { ...board, stage: 'run' }, kind: 'advance', message: '空槽挑战开始，先让消费者运行。' };
  }
  if (action.type !== 'slot-step' || board.stage !== 'run' || !producer || !consumer || !slotGameActors(board).includes(action.actor)) {
    return { state: board, kind: 'ignore', message: '' };
  }
  const { actor } = action;
  const orders = { producer, consumer };
  const step = slotProgram(actor, orders[actor])[board.slot.positions[actor]];
  const slot = stepSingleSlot(board.slot, orders, actor);
  const state: SlotBoard = { ...board, slot };
  if (singleSlotDeadlocked(slot)) {
    const holder = slot.mutexOwner!;
    const other = holder === 'producer' ? 'consumer' : 'producer';
    const message = `${slotActorName[holder]}拿着 mutex 等 ${slotWaiting(slot, holder)}，${slotActorName[other]}堵在 P(mutex)。两边都走不了。`;
    return { state: { ...initialSlotBoard(), orders }, kind: 'mistake', message, preview: state };
  }
  if (singleSlotDone(slot)) {
    if (board.challenge === 0) return {
      state: { ...state, challenge: 1, slot: createSingleSlot(true) }, kind: 'advance',
      message: '空槽挑战完成，终态 (1,0,1)。现在是满槽，先让生产者运行。',
    };
    return { state, kind: 'complete', message: '满槽挑战完成，终态 (0,1,1)。两个挑战里双方都各执行了一次。', optimal: true };
  }
  const waiting = slotWaiting(slot, actor);
  const woke = 'signal' in step && step.op === 'V' ? board.slot.signals[step.signal].queue[0] : undefined;
  const detail = waiting ? `等待 ${waiting}。另一方还可运行。` : woke ? `唤醒${slotActorName[woke]}。` : '';
  return { state, kind: 'advance', message: `${slotActorName[actor]} ${slotStepLabel(step)}。${detail}` };
}

export type LockActor = 'T1' | 'T2';
type LockResource = 'A' | 'B';
type LockOrder = 'AB' | 'BA';
const lockActors: readonly LockActor[] = ['T1', 'T2'];
const lockResources: readonly LockResource[] = ['A', 'B'];

export interface LockTable {
  owners: Record<LockResource, LockActor | null>;
  waits: Record<LockActor, LockResource | null>;
  committed: readonly LockActor[];
}

const unlocked = (): LockTable => ({ owners: { A: null, B: null }, waits: { T1: null, T2: null }, committed: [] });

function acquireLock(table: LockTable, actor: LockActor, resource: LockResource): LockTable {
  return table.owners[resource] === null
    ? { ...table, owners: { ...table.owners, [resource]: actor } }
    : { ...table, waits: { ...table.waits, [actor]: resource } };
}

function releaseLocks(table: LockTable, actor: LockActor): LockTable {
  const next = { ...table, owners: { ...table.owners }, waits: { ...table.waits, [actor]: null } };
  const other = actor === 'T1' ? 'T2' : 'T1';
  for (const resource of lockResources) {
    if (table.owners[resource] !== actor) continue;
    const wake = table.waits[other] === resource;
    next.owners[resource] = wake ? other : null;
    if (wake) next.waits[other] = null;
  }
  return next;
}

function commitLockTransaction(table: LockTable, actor: LockActor): LockTable {
  return { ...releaseLocks(table, actor), committed: [...table.committed, actor] };
}

export function twoLockCycle({ owners, waits }: LockTable) {
  return waits.T1 !== null && waits.T2 !== null && owners[waits.T1] === 'T2' && owners[waits.T2] === 'T1';
}

const lockOrder = { AB: lockResources, BA: ['B', 'A'] as const };

export function replayLockOrders(orders: Record<LockActor, LockOrder>) {
  let table = unlocked();
  const frames = [];
  while (table.committed.length < 2 && !twoLockCycle(table)) {
    for (const actor of lockActors) {
      if (table.committed.includes(actor) || table.waits[actor]) continue;
      const resource = lockOrder[orders[actor]].find(lock => table.owners[lock] !== actor);
      table = resource ? acquireLock(table, actor, resource) : commitLockTransaction(table, actor);
      const label = resource ? `${actor} ${table.waits[actor] ? '等待' : '取得'}锁 ${resource}` : `${actor} 提交，归还两把锁`;
      frames.push({ table, label });
    }
  }
  return frames;
}

export interface LockBoard {
  kind: 'locks';
  stage: 'rescue' | 'settle' | 'restart' | 'order' | 'replay';
  table: LockTable;
  rolledBack: LockActor | null;
  orders: Record<LockActor, LockOrder | null>;
  step: number;
}

type LockAction =
  | { type: 'lock-wait' | 'lock-settle' | 'lock-restart' | 'lock-run' | 'lock-step' }
  | { type: 'lock-rollback'; actor: LockActor }
  | { type: 'lock-order'; actor: LockActor; order: LockOrder };

function initialLockBoard(): LockBoard {
  return {
    kind: 'locks', stage: 'rescue', rolledBack: null, step: 0,
    table: { owners: { A: 'T1', B: 'T2' }, waits: { T1: 'B', T2: 'A' }, committed: [] },
    orders: { T1: null, T2: null },
  };
}

function lockTurn(board: LockBoard, action: LockAction): ArcadeTurn<LockBoard> {
  if (board.stage === 'rescue') {
    if (action.type === 'lock-wait') return {
      state: board, kind: 'mistake', message: 'T1 等 T2 的 B，T2 等 T1 的 A。继续等待不能解开这个环。',
    };
    if (action.type === 'lock-rollback') return {
      state: { ...board, stage: 'settle', rolledBack: action.actor, table: releaseLocks(board.table, action.actor) },
      kind: 'advance', message: `${action.actor} 的等待已撤销，它归还的锁由另一方接手。`,
    };
  }
  const { rolledBack } = board;
  if (board.stage === 'settle' && action.type === 'lock-settle' && rolledBack) {
    const other = rolledBack === 'T1' ? 'T2' : 'T1';
    return {
      state: { ...board, stage: 'restart', table: commitLockTransaction(board.table, other) },
      kind: 'advance', message: `${other} 已提交，归还两把锁。`,
    };
  }
  if (board.stage === 'restart' && action.type === 'lock-restart' && rolledBack) {
    const reacquired = acquireLock(acquireLock(board.table, rolledBack, 'A'), rolledBack, 'B');
    return {
      state: { ...board, stage: 'order', table: commitLockTransaction(reacquired, rolledBack) },
      kind: 'advance', message: `${rolledBack} 重启后拿齐两把锁并提交。给下一轮安排取锁顺序。`,
    };
  }
  if (board.stage === 'order' && action.type === 'lock-order') {
    return { state: { ...board, orders: { ...board.orders, [action.actor]: action.order } }, kind: 'advance', message: '' };
  }
  const { T1, T2 } = board.orders;
  if (board.stage === 'order' && action.type === 'lock-run' && T1 && T2) {
    return { state: { ...board, stage: 'replay', table: unlocked(), step: 0 }, kind: 'advance', message: '两事务都从没有锁开始。' };
  }
  if (board.stage === 'replay' && action.type === 'lock-step' && T1 && T2) {
    const frame = replayLockOrders({ T1, T2 })[board.step];
    if (!frame) return { state: board, kind: 'ignore', message: '' };
    const next = { ...board, step: board.step + 1, table: frame.table };
    if (twoLockCycle(frame.table)) return {
      state: { ...board, step: 0, stage: 'order', table: unlocked() }, kind: 'mistake', preview: next,
      message: `双方各持一把锁并等待对方。统一取锁顺序就能避免这个环。`,
    };
    if (frame.table.committed.length === 2) return {
      state: next, kind: 'complete', message: '救援只回滚了一次。统一顺序后，两事务也都完成了提交。', optimal: true,
    };
    return { state: next, kind: 'advance', message: frame.label + '。' };
  }
  return { state: board, kind: 'ignore', message: '' };
}

type FairActor = 'W' | `R${number}`;
type FairMode = 'fifo' | 'bypass';
type FairPermit = 'gate' | 'countLock' | 'room';
type FairStep = { op: 'P' | 'V'; signal: FairPermit; noReaders?: boolean } | { op: 'enter' | 'leave' };
const fairPermits: readonly FairPermit[] = ['gate', 'countLock', 'room'];

interface FairFrame {
  label: string;
  readers: readonly FairActor[];
  writer: '未到达' | '排队' | '写入中' | '写完';
  signals: Record<FairPermit, Semaphore<FairActor>>;
  gateOwner: FairActor | null;
  entries: readonly FairActor[];
  overtakes: readonly FairActor[];
  overlaps: number;
}

export function replayReaderGate(mode: FairMode, waves = 1) {
  const gates = mode === 'fifo';
  const entry: FairStep[] = [
    { op: 'P', signal: 'gate' }, { op: 'P', signal: 'countLock' }, { op: 'P', signal: 'room', noReaders: true },
    { op: 'enter' }, { op: 'V', signal: 'countLock' }, { op: 'V', signal: 'gate' },
  ];
  const exit: FairStep[] = [
    { op: 'P', signal: 'countLock' }, { op: 'leave' }, { op: 'V', signal: 'room', noReaders: true }, { op: 'V', signal: 'countLock' },
  ];
  const writer: FairStep[] = [
    { op: 'P', signal: 'gate' }, { op: 'P', signal: 'room' }, { op: 'V', signal: 'gate' },
    { op: 'enter' }, { op: 'leave' }, { op: 'V', signal: 'room' },
  ];
  const modeSteps = (steps: FairStep[]) => gates ? steps : steps.filter(step => !('signal' in step) || step.signal !== 'gate');
  const entrySteps = modeSteps(entry);
  const readerSteps = [...entrySteps, ...exit];
  const writerSteps = modeSteps(writer);
  const writerLeave = writerSteps.findIndex(step => step.op === 'leave');
  const positions = new Map<FairActor, number>([['W', 0], ['R1', entrySteps.length], ['R2', entrySteps.length]]);
  const frames: FairFrame[] = [];
  const signals: FairFrame['signals'] = {
    gate: { available: 1, queue: [] }, countLock: { available: 1, queue: [] }, room: { available: 0, queue: [] },
  };
  let readers: FairActor[] = ['R1', 'R2'];
  let gateOwner: FairActor | null = null;
  let writerStatus: FairFrame['writer'] = '未到达';
  let overlaps = 0;
  let waitingWaves = 0;
  const entries: FairActor[] = [];
  const overtakes: FairActor[] = [];

  function frame(label: string) {
    frames.push({ label, readers: [...readers], writer: writerStatus, signals: { ...signals }, gateOwner,
      entries: [...entries], overtakes: [...overtakes], overlaps });
  }

  function run(actor: FairActor, stopAt?: number, showRead = false) {
    const program = actor === 'W' ? writerSteps : readerSteps;
    const start = positions.get(actor)!;
    const blocked = () => fairPermits.some(signal => signals[signal].queue.includes(actor));
    let position = start;
    while (position < (stopAt ?? program.length) && !blocked()) {
      const step = program[position++];
      if ('signal' in step) {
        if (step.noReaders && readers.length) continue;
        const { signal, op } = step;
        const before = signals[signal];
        signals[signal] = op === 'P' ? requestPermit(before, actor) : releasePermit(before);
        if (signal === 'gate') {
          if (op === 'P' && before.available > 0) gateOwner = actor;
          if (op === 'V') gateOwner = before.queue[0] ?? null;
        }
      } else if (step.op === 'enter') {
        entries.push(actor);
        if (actor === 'W') {
          writerStatus = '写入中';
          if (readers.length) overlaps += 1;
          frame('W 拿到 room，开始写入。');
        } else {
          readers.push(actor);
          if (!entries.includes('W')) overtakes.push(actor);
          if (writerStatus === '写入中') overlaps += 1;
          if (showRead) frame(`${actor} 进入数据区读取。`);
        }
      } else if (actor === 'W') {
        writerStatus = '写完';
      } else {
        readers = readers.filter(reader => reader !== actor);
      }
    }
    positions.set(actor, position);
    return position !== start;
  }

  frame('R1、R2 已在读，读者组占着 room。');
  writerStatus = '排队';
  run('W');
  frame(gates ? 'W 拿住 gate，等读者组交还 room。' : 'W 在 room 外等读者组退出。');
  let previous: FairActor[] = ['R1', 'R2'];
  for (let wave = 0; wave < waves; wave += 1) {
    const lateReaders: FairActor[] = [`R${3 + 2 * wave}`, `R${4 + 2 * wave}`];
    for (const reader of lateReaders) {
      positions.set(reader, 0);
      run(reader, entrySteps.length);
      frame(gates ? `${reader} 到达，在 gate 外排队。` : `${reader} 到达并加入已经持有 room 的读者组。`);
    }
    for (const reader of previous) {
      if (run(reader)) frame(`${reader} 退组。`);
    }
    if (signals.room.queue.includes('W')) waitingWaves += 1;
    previous = lateReaders;
  }
  let moved = true;
  while (moved) {
    moved = false;
    for (const actor of positions.keys()) {
      const aboutToWrite = actor === 'W' && positions.get(actor)! < writerLeave;
      if (!run(actor, aboutToWrite ? writerLeave : undefined, true)) continue;
      moved = true;
      if (aboutToWrite) continue;
      const waiting = fairPermits.find(signal => signals[signal].queue.includes(actor));
      if (waiting) frame(`${actor} 等待 ${waiting}。`);
      else frame(actor === 'W' ? 'W 写完并释放 room。' : `${actor} 结束本轮读操作。`);
    }
  }
  return { frames, waitingWaves, entries, overtakes, overlaps, writerStatus: frames.at(-1)!.writer };
}

const fairPaths = { fifo: replayReaderGate('fifo'), bypass: replayReaderGate('bypass') };

export interface FairBoard {
  kind: 'fair';
  mode: FairMode | null;
  step: number;
}

type FairAction = { type: 'fair-mode'; mode: FairMode } | { type: 'fair-step' };

export function fairFrame(board: FairBoard) {
  return fairPaths[board.mode ?? 'fifo'].frames[board.step];
}

function fairTurn(board: FairBoard, action: FairAction): ArcadeTurn<FairBoard> {
  if (action.type === 'fair-mode' && board.mode === null) {
    return { state: { ...board, mode: action.mode }, kind: 'advance', message: '入口已设置，单步观察后到读者怎么走。' };
  }
  if (action.type !== 'fair-step' || !board.mode) return { state: board, kind: 'ignore', message: '' };
  const frames = fairPaths[board.mode].frames;
  const step = board.step + 1;
  const frame = frames[step];
  if (!frame) return { state: board, kind: 'ignore', message: '' };
  const state = { ...board, step };
  if (frame.overtakes.length || frame.overlaps) return {
    state: { ...board, mode: null, step: 0 }, kind: 'mistake', preview: state,
    message: frame.overtakes.length ? `${frame.overtakes[0]} 在 W 已经等待时加入读者组，越过了写者。`
      : '读者在 W 写入时进入了数据区，读写发生重叠。',
  };
  if (step === frames.length - 1) return {
    state, kind: 'complete', message: 'W 先完成写入，R3、R4 再进入。越队 0 次，读写重叠 0 次。', optimal: true,
  };
  return { state, kind: 'advance', message: frame.label };
}

export const replacementScenarios = [os12PageReferences, beladyPageReferences] as const;

export const replacementComparison = {
  shortOpt: simulatePageReplacement(os12PageReferences, 3, 'OPT').misses,
  anomaly: (['FIFO', 'LRU', 'OPT'] as const).map(algorithm => ({
    algorithm, counts: [3, 4].map(count => simulatePageReplacement(beladyPageReferences, count, algorithm).misses),
  })),
};

interface PageSlot { page: number; lastUsed: number }
interface PageVisit { page: number; hit: boolean; evicted: number | null }

export interface PagesBoard {
  kind: 'pages';
  frames: readonly (PageSlot | null)[];
  visits: readonly PageVisit[];
}

type PageAction = { type: 'page-frame'; frame: number };

export function pageTargets(level: number, board: PagesBoard) {
  const index = board.visits.length;
  const references: readonly number[] = replacementScenarios[level - 4];
  const page = references[index];
  if (page === undefined) return [];
  const hit = board.frames.findIndex(frame => frame?.page === page);
  if (hit !== -1) return [hit];
  const empty = board.frames.flatMap((frame, slot) => frame === null ? [slot] : []);
  if (empty.length) return empty;
  if (level === 4) {
    const oldest = Math.min(...board.frames.map(frame => frame!.lastUsed));
    return board.frames.flatMap((frame, slot) => frame!.lastUsed === oldest ? [slot] : []);
  }
  const distance = board.frames.map(frame => {
    const next = references.indexOf(frame!.page, index + 1);
    return next === -1 ? Infinity : next;
  });
  const farthest = Math.max(...distance);
  return distance.flatMap((next, slot) => next === farthest ? [slot] : []);
}

function replacementTurn(level: number, board: PagesBoard, action: PageAction): ArcadeTurn<PagesBoard> {
  const index = board.visits.length;
  const references = replacementScenarios[level - 4];
  const page = references[index];
  const slot = board.frames[action.frame];
  if (page === undefined || slot === undefined) return { state: board, kind: 'ignore', message: '' };
  const hit = board.frames.findIndex(frame => frame?.page === page);
  if (!pageTargets(level, board).includes(action.frame)) {
    let message = level === 4 ? '需要换掉上次使用最早的一页。命中的页也要刷新使用时间。'
      : '需要换掉下次使用最晚的一页。若有多页以后都不用，可以任选其中一页。';
    if (hit !== -1) message = `页 ${page} 已在第 ${hit + 1} 格。命中时点它就能刷新，无需淘汰其他页。`;
    else if (board.frames.some(frame => frame === null)) message = `页 ${page} 缺页，仍有空框。先放入一个空框。`;
    return { state: board, kind: 'mistake', message };
  }
  const frames = board.frames.map((frame, position) => position === action.frame ? { page, lastUsed: index } : frame);
  const evicted = hit === -1 ? slot?.page ?? null : null;
  const visits = [...board.visits, { page, hit: hit !== -1, evicted }];
  const complete = visits.length === references.length;
  const misses = visits.filter(visit => !visit.hit).length;
  const message = hit !== -1 ? `页 ${page} 命中，已刷新第 ${hit + 1} 格。`
    : evicted === null ? `页 ${page} 缺页，已放入空框。` : `页 ${page} 缺页，淘汰页 ${evicted}。`;
  return { state: { ...board, frames, visits }, kind: complete ? 'complete' : 'advance',
    message: complete ? `${message}共 ${misses} 次缺页。` : message, optimal: complete };
}

export type OsBoard = SlotBoard | LockBoard | FairBoard | PagesBoard;
export type OsAction = SlotAction | LockAction | FairAction | PageAction;

export const osGame: ArcadeGameDefinition<OsBoard, OsAction> = {
  levels,
  create(level) {
    if (level === 1) return initialSlotBoard();
    if (level === 2) return initialLockBoard();
    if (level === 3) return { kind: 'fair', mode: null, step: 0 };
    return { kind: 'pages', frames: [null, null, null], visits: [] };
  },
  step(level, board, action) {
    switch (board.kind) {
      case 'slot':
        if (action.type === 'slot-order' || action.type === 'slot-start' || action.type === 'slot-step') return slotTurn(board, action);
        break;
      case 'locks':
        if (action.type === 'lock-wait' || action.type === 'lock-settle' || action.type === 'lock-restart' || action.type === 'lock-run' ||
            action.type === 'lock-step' || action.type === 'lock-rollback' || action.type === 'lock-order') return lockTurn(board, action);
        break;
      case 'fair':
        if (action.type === 'fair-mode' || action.type === 'fair-step') return fairTurn(board, action);
        break;
      case 'pages':
        if (action.type === 'page-frame') return replacementTurn(level, board, action);
        break;
    }
    return { state: board, kind: 'ignore', message: '' };
  },
};
