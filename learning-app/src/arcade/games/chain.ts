import { listInsertionTrace, pointerNodes } from '../../visuals/cs/cs-core.ts';
import type { ArcadeGameDefinition, ArcadeLevel, ArcadeTurn } from '../types.ts';

export const chainAddresses = { ...pointerNodes, H: 0x0fc0 } as const;

export type ChainNode = keyof typeof chainAddresses;
type Pointer = ChainNode | null;
type Variable = 'head' | 'tail' | 'A' | 'S' | 'H' | 'p' | 'cur' | 'prev' | 'tmp';
type Link = 'next' | 'prior';
type Node = { next: Pointer; prior?: Pointer; released?: true };

export type ChainGraph = {
  roots: Partial<Record<Variable, Pointer>>;
  nodes: Partial<Record<ChainNode, Node>>;
  sentinel?: ChainNode;
};

export type ChainState = ChainGraph & { steps: number; last?: string };
export type ChainAction = { kind: 'assign'; left: string; right: string } | { kind: 'free' };

type ChainLevel = ArcadeLevel & {
  assignments: Readonly<Record<string, readonly string[]>>;
  optimalSteps: number;
};

const levels: readonly ChainLevel[] = [
  {
    title: '头插救援', goal: '把新结点 S 插在表头，保住旧链 A、B。',
    lectures: [{ id: 'cs.pre.pre05' }], questions: ['cs.l0.q6'],
    solution: '先写 S.next = head，让 S 记住旧表头。再写 head = S。',
    assignments: { 'S.next': ['head', 'S', 'NULL'], head: ['head', 'S', 'NULL'] }, optimalSteps: 2,
  },
  {
    title: '尾部接驳', goal: '把 S 接到 B 后面，并让 tail 指向新的表尾。',
    lectures: [{ id: 'cs.ds.ds01' }], questions: ['cs.l0.q6'],
    solution: '先写 tail.next = S 把链连上，再写 tail = S 移动尾指针。',
    assignments: { 'tail.next': ['S', 'tail', 'NULL'], tail: ['S', 'head', 'head.next', 'NULL'] }, optimalSteps: 2,
  },
  {
    title: '峡谷插队', goal: '把 S 插到 A 和 B 之间，保住 B、C 这段后继链。',
    lectures: [{ id: 'cs.ds.ds01' }], questions: ['cs.l1.q2'],
    solution: '先写 S.next = A.next，再写 A.next = S。反过来时，A.next 先变成 S，第二句会让 S 指向自己。',
    assignments: { 'S.next': ['A.next', 'S', 'NULL'], 'A.next': ['S', 'A.next', 'NULL'] }, optimalSteps: 2,
  },
  {
    title: '双环拆桥', goal: '将两边的绳结都绕过 B，再释放 p 指向的结点。',
    lectures: [{ id: 'cs.ds.ds01' }], questions: ['cs.mock.1.q3'],
    solution: '写 p.prior.next = p.next 和 p.next.prior = p.prior，两条接线可以换序。最后执行 free(p)。',
    assignments: { 'p.prior.next': ['p.next', 'p.prior', 'p', 'NULL'], 'p.next.prior': ['p.prior', 'p.next', 'p', 'NULL'] }, optimalSteps: 3,
  },
  {
    title: '三指针逆流', goal: '用手中的指针把链表倒转，再将新表头交还给 head。',
    lectures: [{ id: 'cs.ref.ref05', line: 139 }], questions: ['cs.l1.q21'],
    solution: '每轮执行 tmp = cur.next、cur.next = prev、prev = cur、cur = tmp。cur 到达 NULL 后执行 head = prev。',
    assignments: {
      tmp: ['cur.next', 'cur', 'NULL'], 'cur.next': ['prev', 'tmp', 'NULL'],
      prev: ['cur', 'NULL'], cur: ['tmp', 'prev', 'cur.next'], head: ['prev'],
    },
    optimalSteps: 13,
  },
];

function levelSpec(level: number) {
  const spec = levels[level - 1];
  if (!spec) throw new RangeError('找不到这一关。');
  return spec;
}

export function chainAssignments(level: number) {
  return levelSpec(level).assignments;
}

export function traceChain(graph: ChainGraph, root: Pointer, direction: Link = 'next') {
  const path: ChainNode[] = [];
  let cursor = root;
  while (cursor !== null) {
    const node = graph.nodes[cursor];
    if (!node || node.released) return { path, loop: null, dangling: cursor };
    if (path.length && cursor === graph.sentinel) return { path: [...path, cursor], loop: null, dangling: null };
    if (path.includes(cursor)) return { path, loop: cursor, dangling: null };
    path.push(cursor);
    cursor = node[direction] ?? null;
  }
  return { path, loop: null, dangling: null };
}

export function inspectChain(graph: ChainGraph) {
  const reachable = new Set<ChainNode>();
  const dangling = new Set<ChainNode>();
  const pending: Pointer[] = [];
  for (const [variable, address] of Object.entries(graph.roots)) {
    // free(p) leaves the address in p. Only links from the remaining live list may still reach it.
    if (variable === 'p' && address && graph.nodes[address]?.released) continue;
    pending.push(address);
  }
  for (const address of pending) {
    if (address === null || reachable.has(address)) continue;
    const node = graph.nodes[address];
    if (!node || node.released) {
      dangling.add(address);
      continue;
    }
    reachable.add(address);
    pending.push(node.next, node.prior ?? null);
  }

  let loop: Pointer = null;
  for (const address of reachable) {
    loop = traceChain(graph, address).loop ?? traceChain(graph, address, 'prior').loop;
    if (loop) break;
  }
  const lost = (Object.keys(graph.nodes) as ChainNode[])
    .filter(name => !graph.nodes[name]?.released && !reachable.has(name));
  return { reachable: [...reachable], lost, dangling: [...dangling], loop };
}

function readPointer(graph: ChainGraph, expression: string): Pointer | undefined {
  if (expression === 'NULL') return null;
  const [variable, ...links] = expression.split('.');
  let value = graph.roots[variable as Variable];
  for (const link of links) {
    const node = value && graph.nodes[value];
    if (!node || node.released) return undefined;
    value = node[link as Link] ?? null;
  }
  return value;
}

function assignPointer(state: ChainState, left: string, right: string): ChainState | undefined {
  const value = readPointer(state, right);
  if (value === undefined) return undefined;
  const dot = left.lastIndexOf('.');
  const next = { ...state, steps: state.steps + 1, last: `${left} = ${right}` };
  if (dot === -1) return { ...next, roots: { ...state.roots, [left]: value } };
  const address = readPointer(state, left.slice(0, dot));
  const node = address && state.nodes[address];
  if (!address || !node || node.released) return undefined;
  return { ...next, nodes: { ...state.nodes, [address]: { ...node, [left.slice(dot + 1)]: value } } };
}

export function chainInsertionFollowUp(preview: ChainState) {
  if (preview.last !== 'A.next = S') return undefined;
  const [, overwritten, looped] = listInsertionTrace('overwrite-first');
  if (!Object.entries(overwritten.links).every(([node, next]) => preview.nodes[node as ChainNode]?.next === next)) return undefined;
  const followUp = assignPointer(preview, 'S.next', 'A.next');
  return followUp && inspectChain(followUp).loop === looped.loop ? followUp : undefined;
}

function create(level: number): ChainState {
  const A: Node = { next: 'B' };
  const B: Node = { next: null };
  const S: Node = { next: null };
  const chain = { A, B: { next: 'C' as const }, C: { next: null } };
  switch (level) {
    case 1: return { roots: { head: 'A', S: 'S' }, nodes: { A, B, S }, steps: 0 };
    case 2: return { roots: { head: 'A', tail: 'B', S: 'S' }, nodes: { A, B, S }, steps: 0 };
    case 3: return { roots: { A: 'A', S: 'S' }, nodes: { ...chain, S }, steps: 0 };
    case 4: return {
      roots: { H: 'H', p: 'B' }, sentinel: 'H', steps: 0,
      nodes: {
        H: { next: 'A', prior: 'C' }, A: { next: 'B', prior: 'H' },
        B: { next: 'C', prior: 'A' }, C: { next: 'H', prior: 'B' },
      },
    };
    case 5: return { roots: { cur: 'A', prev: null, tmp: null, head: null }, nodes: chain, steps: 0 };
    default: throw new RangeError('找不到这一关。');
  }
}

function finished(level: number, state: ChainState) {
  const headPath = traceChain(state, state.roots.head ?? null).path.join('');
  switch (level) {
    case 1: return headPath === 'SAB';
    case 2: return headPath === 'ABS' && state.roots.tail === 'S';
    case 3: return traceChain(state, state.roots.A ?? null).path.join('') === 'ASBC';
    case 4: return state.nodes.B?.released && traceChain(state, 'H').path.join('') === 'HACH'
      && traceChain(state, 'H', 'prior').path.join('') === 'HCAH';
    case 5: return headPath === 'CBA' && state.roots.cur === null && state.roots.tmp === null && state.roots.prev === 'C';
    default: return false;
  }
}

function step(level: number, state: ChainState, action: ChainAction): ArcadeTurn<ChainState> {
  const spec = levelSpec(level);
  if (finished(level, state)) return { state, kind: 'ignore', message: '' };

  let preview: ChainState | undefined;
  if (action.kind === 'free') {
    const address = state.roots.p;
    const node = address && state.nodes[address];
    if (level !== 4 || !address || !node || node.released) return { state, kind: 'ignore', message: '' };
    preview = { ...state, last: 'free(p)', steps: state.steps + 1, nodes: { ...state.nodes, [address]: { ...node, released: true } } };
  } else {
    if (!Object.hasOwn(spec.assignments, action.left) || !spec.assignments[action.left].includes(action.right)) {
      return { state, kind: 'ignore', message: '' };
    }
    const label = `${action.left} = ${action.right}`;
    if (level === 5 && action.left === 'head' && (state.roots.cur !== null || state.roots.tmp !== null)) {
      return { state, kind: 'mistake', message: `${label} 暂时不能执行。先把 cur 和 tmp 走到 NULL，再交回新表头。` };
    }
    preview = assignPointer(state, action.left, action.right);
    if (!preview) return { state, kind: 'mistake', message: `${label} 试图通过空指针或失效地址访问结点。` };
  }

  const { lost, loop, dangling } = inspectChain(preview);
  if (dangling.length) {
    const badForward = traceChain(preview, 'H').dangling;
    const badBackward = traceChain(preview, 'H', 'prior').dangling;
    const badDirection = badForward && badBackward ? '正向和反向' : badForward ? '正向' : '反向';
    return { state, preview, kind: 'mistake', message: `${preview.last} 后，${badDirection}仍会走进已释放的 ${dangling.join('、')}。` };
  }
  if (loop) {
    const reason = preview.nodes[loop]?.next === loop || preview.nodes[loop]?.prior === loop
      ? `${loop} 指向自己，走不出这个环。` : `沿同一方向又走回 ${loop}，形成了意外环。`;
    return { state, preview, kind: 'mistake', message: `${preview.last} 后，${reason}` };
  }
  if (lost.length) {
    const nodes = lost.join('、');
    const reason = level === 1 && action.kind === 'assign' && action.left === 'head'
      ? '先让新结点记住旧表头，再换 head。' : level === 5
        ? `掉头前，${lost[0]} 的地址存在哪里？` : '覆盖箭头前，先留住原来的地址。';
    return { state, preview, kind: 'mistake', message: `${preview.last} 后，${nodes} 失去所有入口。${reason}` };
  }
  if (finished(level, preview)) return {
    state: preview, kind: 'complete', optimal: preview.steps === spec.optimalSteps,
    message: `${preview.last}。${preview.steps} 次操作完成${level === 5 ? '，新分配结点 0 个' : ''}。`,
  };
  if (action.kind === 'free') return {
    state, preview, kind: 'mistake', message: 'free(p) 后，前后两边都要能回到哨兵 H。先检查两条链是否接好。',
  };
  return { state: preview, kind: 'advance', message: `${preview.last}。现有结点仍可从手中的指针到达。` };
}

export const chainGame: ArcadeGameDefinition<ChainState, ChainAction> = { levels, create, step };
