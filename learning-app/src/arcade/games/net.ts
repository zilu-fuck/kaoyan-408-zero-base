import type { ArcadeGameDefinition, ArcadeLevel, ArcadeTurn } from '../types.ts';
import {
  advanceTcpWindow, cidrDemoRoutes, initialTcpWindow, matchCidrRoutes, parseIpv4,
  type CidrRoute, type TcpCongestionEvent, type TcpWindow,
} from '../../visuals/cs/cs-core.ts';

const defaultRoute = { subnet: '0.0.0.0/0', interface: 'D' };

export const routeScenarios = [
  {
    routes: [{ subnet: '192.0.2.0/24', interface: 'A' }, defaultRoute],
    destinations: ['192.0.2.77', '198.51.100.7', '192.0.2.129', '203.0.113.8'],
  },
  {
    routes: cidrDemoRoutes,
    destinations: ['192.168.10.22', '192.168.10.130', '192.168.10.166', '8.8.8.8'],
  },
  {
    routes: [
      { subnet: '172.16.8.0/23', interface: 'A' },
      { subnet: '172.16.9.128/25', interface: 'B' },
      { subnet: '172.16.9.192/26', interface: 'C' },
      defaultRoute,
    ],
    destinations: ['172.16.8.201', '172.16.9.33', '172.16.9.129', '172.16.9.193', '172.16.10.193'],
  },
] as const;

export const tcpScenarios: readonly { initial: TcpWindow; events: readonly TcpCongestionEvent[] }[] = [
  { initial: initialTcpWindow(), events: ['ack', 'ack', 'ack', 'ack', 'ack'] },
  {
    initial: { round: 0, cwnd: 10, ssthresh: 8, phase: 'avoidance' },
    events: ['triple-ack', 'ack', 'ack', 'ack', 'ack', 'timeout'],
  },
];

export const tcpPhaseLabels = { 'slow-start': '慢开始', avoidance: '拥塞避免', recovery: '快速恢复' };

const levels: readonly ArcadeLevel[] = [
  {
    title: '默认出口', goal: '看目的地址，把四个包送到匹配前缀最长的出口。',
    lectures: [{ id: 'cs.net.net07' }], questions: ['cs.l4.q10'],
    solution: '四个包依次走 A、D、A、D。/0 匹配所有地址，匹配到更长前缀时用更长的那条路由。',
  },
  {
    title: '三层道岔', goal: '从重叠的三条网段中拨出每个包的出口。',
    lectures: [{ id: 'cs.net.net07' }], questions: ['cs.l4.q10'],
    solution: '依次走 A、B、C、D。即使调换路由表顺序，130 匹配的最长前缀仍是 /26，166 则匹配 /27。',
  },
  {
    title: '跨字节掩码', goal: '按位核对 /23，给五个包选出出口。',
    lectures: [{ id: 'cs.net.net07' }], questions: ['cs.l4.q19'],
    solution: '依次走 A、A、B、C、D。/23 的掩码是 255.255.254.0，第三字节的 8 和 9 同属 A，10 已超出。',
  },
  {
    title: '拉升窗口', goal: '连续五轮正常确认，选出每轮的窗口与门限。',
    lectures: [{ id: 'cs.net.net10' }], questions: ['cs.l4.q20'],
    solution: '依次为 (2,8)、(4,8)、(8,8)、(9,8)、(10,8)。慢开始每轮翻倍，达到门限后转入拥塞避免，每轮加 1。',
  },
  {
    title: '拥塞急转 Reno', goal: '经过冗余确认、恢复、正常确认与超时，逐次调整窗口。',
    lectures: [{ id: 'cs.net.net10' }], questions: ['cs.l4.q20'],
    solution: '依次为 (8,5)、(5,5)、(6,5)、(7,5)、(8,5)、(1,4)。快速恢复的临时窗口为门限加 3，等到覆盖恢复数据的新确认才收回到门限。',
  },
];

type RouteComparison = ReturnType<typeof matchCidrRoutes>['compared'][number];
export interface RouteEvidence {
  selected: RouteComparison;
  winner: RouteComparison | null;
  highlight: number[];
}

export interface RoutingBoard {
  kind: 'route';
  routes: readonly CidrRoute[];
  answers: readonly string[];
  evidence?: RouteEvidence;
}

export interface TcpBoard {
  kind: 'tcp';
  seed: number;
  window: TcpWindow;
  history: readonly TcpWindow[];
}

export type NetBoard = RoutingBoard | TcpBoard;
export type WindowChoice = Pick<TcpWindow, 'cwnd' | 'ssthresh'>;
export type NetAction = { type: 'route'; exit: string } | ({ type: 'window' } & WindowChoice);

function shuffle<T>(values: readonly T[], seed: number) {
  const ordered = [...values];
  let random = seed >>> 0;
  for (let i = ordered.length - 1; i > 0; i -= 1) {
    random = (Math.imul(random, 1_664_525) + 1_013_904_223) >>> 0;
    const j = Math.floor(random / 0x100000000 * (i + 1));
    [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
  }
  return ordered;
}

export function tcpEventLabel(window: TcpWindow, event: TcpCongestionEvent) {
  if (event === 'triple-ack') return '收到第 3 个冗余 ACK（重复确认）';
  if (event === 'timeout') return '等待确认超时';
  if (window.phase === 'recovery') return '收到覆盖本次恢复数据的新 ACK';
  return '整轮数据正常确认';
}

const sameWindow = (left: WindowChoice, right: WindowChoice) => left.cwnd === right.cwnd && left.ssthresh === right.ssthresh;

export function windowChoices(window: TcpWindow, event: TcpCongestionEvent, seed: number): WindowChoice[] {
  const target = advanceTcpWindow(window, event);
  const half = Math.max(2, Math.floor(window.cwnd / 2));
  const candidates = [{ cwnd: target.cwnd, ssthresh: target.ssthresh }];
  const add = (cwnd: number, ssthresh: number) => {
    const candidate = { cwnd, ssthresh };
    if (!candidates.some(choice => sameWindow(choice, candidate))) candidates.push(candidate);
  };
  if (event === 'triple-ack') {
    add(half, half);
    add(1, half);
    add(window.cwnd + 3, window.ssthresh);
  } else if (event === 'timeout') {
    add(1, window.ssthresh);
    add(half + 3, half);
    add(half, half);
  } else if (window.phase === 'recovery') {
    add(window.cwnd, window.ssthresh);
    add(window.cwnd + 1, window.ssthresh);
    add(target.cwnd + 1, target.ssthresh);
  } else {
    add(window.cwnd + 1, window.ssthresh);
    add(window.cwnd * 2, window.ssthresh);
    add(window.cwnd, window.ssthresh);
    add(1, half);
    add(window.ssthresh + 1, window.ssthresh);
  }
  // The configured board only emits events the Reno model accepts.
  return shuffle(candidates.slice(0, 4), seed + window.round);
}

function routeTurn(level: number, state: RoutingBoard, exit: string): ArcadeTurn<RoutingBoard> {
  const packets = routeScenarios[level - 1].destinations;
  const destination = packets[state.answers.length];
  if (!destination) return { state, kind: 'ignore', message: '' };
  const { compared, winner } = matchCidrRoutes(parseIpv4(destination)!, state.routes);
  const selected = compared.find(route => route.interface === exit);
  if (!selected || !winner) return { state, kind: 'ignore', message: '' };
  if (winner.interface !== selected.interface) {
    const highlight = selected.matches
      ? Array.from({ length: winner.prefix - selected.prefix }, (_, offset) => selected.prefix + offset)
      : [selected.differentBit];
    const message = selected.matches
      ? `出口 ${exit} 匹配 /${selected.prefix}，但出口 ${winner.interface} 多匹配了 ${highlight.length} 位（/${winner.prefix}）。`
      : `出口 ${exit} 与目的地址在第 ${selected.differentBit + 1} 位不同，无法走这条 /${selected.prefix} 路由。`;
    return { state, kind: 'mistake', message, preview: { ...state, evidence: { selected, winner, highlight } } };
  }
  const answers = [...state.answers, exit];
  const complete = answers.length === packets.length;
  const message = `包已从 ${exit} 口送出（/${winner.prefix}）。${complete ? '所有包均已送达。' : ''}`;
  return { state: { ...state, answers }, kind: complete ? 'complete' : 'advance', message, optimal: complete };
}

function windowRule(window: TcpWindow, event: TcpCongestionEvent, next: TcpWindow) {
  if (event === 'triple-ack') return `门限取当前在途量的一半 ${next.ssthresh}，临时窗口还要加上 3 个已离开网络的段。`;
  if (event === 'timeout') {
    const flight = window.recoveringFlight ?? window.cwnd;
    return `超时把窗口降到 1，门限按丢包前在途量 ${flight} 取半向下取整，至少为 2。`;
  }
  if (window.phase === 'recovery') return `恢复数据已获确认，窗口收回到门限 ${next.ssthresh}，进入拥塞避免。`;
  return window.phase === 'slow-start'
    ? `慢开始每轮翻倍，最多涨到门限 ${next.ssthresh}。`
    : '已经进入拥塞避免，整轮确认只让窗口加 1，门限保持原值。';
}

function tcpTurn(level: number, state: TcpBoard, choice: WindowChoice): ArcadeTurn<TcpBoard> {
  const { events } = tcpScenarios[level - 4];
  const event = events[state.window.round];
  if (!event || !windowChoices(state.window, event, state.seed).some(card => sameWindow(card, choice))) {
    return { state, kind: 'ignore', message: '' };
  }
  const window = advanceTcpWindow(state.window, event);
  const explanation = windowRule(state.window, event, window);
  if (!sameWindow(window, choice)) {
    return { state, kind: 'mistake', message: explanation };
  }
  const complete = window.round === events.length;
  return {
    state: { ...state, window, history: [...state.history, window] },
    kind: complete ? 'complete' : 'advance', message: explanation, optimal: complete,
  };
}

export const netGame: ArcadeGameDefinition<NetBoard, NetAction> = {
  levels,
  create(level, seed) {
    if (level <= 3) return { kind: 'route', routes: shuffle(routeScenarios[level - 1].routes, seed), answers: [] };
    return { kind: 'tcp', seed, window: tcpScenarios[level - 4].initial, history: [] };
  },
  step(level, state, action) {
    if (state.kind === 'route' && action.type === 'route') return routeTurn(level, state, action.exit);
    if (state.kind === 'tcp' && action.type === 'window') return tcpTurn(level, state, action);
    return { state, kind: 'ignore', message: '' };
  },
};
