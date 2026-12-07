import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import { csHex } from '../../visuals/cs/cs-core';
import type { ArcadeBoardProps } from '../types';
import { chainAddresses, chainAssignments, chainInsertionFollowUp, inspectChain } from './chain';
import type { ChainAction, ChainNode, ChainState } from './chain';
import './chain.css';

const diagramWidth = 420;
const dragType = 'application/x-kaoyan-chain-left';
const position = (index: number, count: number) => diagramWidth * (index + 1) / (count + 1);

function linkPath(from: number, to: number, direction: 'next' | 'prior') {
  const next = direction === 'next';
  const y = next ? 205 : 147;
  const bend = next ? 58 : -41;
  if (from === to) return `M${from + 10} ${y} C${from + 45} ${y + bend}, ${from - 45} ${y + bend}, ${from - 10} ${y}`;
  const spread = Math.min(26, Math.abs(to - from) / 11);
  const far = y + bend + (next ? spread : -spread / 2);
  return `M${from + 8} ${y} C${from + 8} ${far}, ${to - 8} ${far}, ${to - 8} ${y}`;
}

function ChainDiagram({ board }: { board: ChainState }) {
  const id = useId();
  const nodes = Object.entries(board.nodes) as [ChainNode, NonNullable<ChainState['nodes'][ChainNode]>][];
  const roots = Object.entries(board.roots);
  const graph = inspectChain(board);
  const x = new Map(nodes.map(([name], index) => [name, position(index, nodes.length)]));
  const arrow = (warning: boolean) => `url(#${id}-${warning ? 'warning' : 'arrow'})`;
  const nodesAlt = nodes.map(([name, node]) => node.released ? `${name} 已释放` : [
    `${name} 的 next 指向 ${node.next ?? 'NULL'}`,
    node.prior !== undefined ? `prior 指向 ${node.prior ?? 'NULL'}` : '',
  ].filter(Boolean).join('，'));

  return <figure className="arcade-chain-figure">
    <svg viewBox={`0 0 ${diagramWidth} 287`} role="img" aria-labelledby={`${id}-title ${id}-desc`}>
      <title id={`${id}-title`}>指针连线图</title>
      <desc id={`${id}-desc`}>{[
        ...roots.map(([name, value]) => `${name} 持有 ${value ?? 'NULL'}`), ...nodesAlt,
        graph.lost.length ? `${graph.lost.join('、')} 已失联` : '',
        graph.loop ? `${graph.loop} 处形成意外环` : '',
      ].filter(Boolean).join('。')}</desc>
      <defs>
        <marker id={`${id}-arrow`} markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
          <path d="M0 0 6 3 0 6 1.5 3Z" className="arcade-chain-arrow" />
        </marker>
        <marker id={`${id}-warning`} markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
          <path d="M0 0 6 3 0 6 1.5 3Z" className="arcade-chain-arrow arcade-chain-arrow-warning" />
        </marker>
      </defs>
      {roots.map(([name, value], index) => {
        const from = position(index, roots.length);
        const to = value ? x.get(value) : undefined;
        const retired = value !== null && board.nodes[value]?.released;
        return <g key={name} className="arcade-chain-root">
          {to !== undefined && <path d={`M${from} 73 C${from} 113 ${to} 107 ${to} 145`}
            className="arcade-chain-thread" data-link="root" data-warning={retired || undefined} markerEnd={arrow(Boolean(retired))} />}
          <rect x={from - 39} y="23" width="78" height="50" rx="7" />
          <text x={from} y="43">{name}</text>
          <text x={from} y="63" className="arcade-chain-address">{value ? csHex(chainAddresses[value], 4) : 'NULL'}</text>
        </g>;
      })}
      {nodes.flatMap(([name, node]) => node.released ? [] : (['next', 'prior'] as const).map(direction => {
        const target = node[direction];
        const from = x.get(name)!;
        if (target === undefined) return null;
        if (target === null) return <text key={`${name}-${direction}`} x={from} y={direction === 'next' ? 233 : 131}
          className="arcade-chain-address">NULL</text>;
        const to = x.get(target);
        if (to === undefined) return null;
        const warning = Boolean(board.nodes[target]?.released || graph.loop === target || target === name);
        return <path key={`${name}-${direction}`} className="arcade-chain-thread" data-link={direction}
          data-warning={warning || undefined} data-loop={target === name || undefined} d={linkPath(from, to, direction)}
          markerEnd={arrow(warning)} />;
      }))}
      {nodes.map(([name, node]) => {
        const center = x.get(name)!;
        const lost = graph.lost.includes(name);
        return <g key={name} className="arcade-chain-node" data-lost={lost || undefined}
          data-released={node.released} data-sentinel={name === board.sentinel || undefined}>
          {lost && <path className="arcade-chain-tear" d={`M${center - 37} 207 l13 -9 9 10 13 -8 13 8 13 -9 14 9 -14 20 -14 -3 -13 6 -13 -6 -12 4Z`} />}
          <rect className="arcade-chain-node-paper" x={center - 32} y="147" width="64" height="58" rx="5" />
          {name === board.sentinel && <rect x={center - 28} y="151" width="56" height="50" rx="4" className="arcade-chain-sentinel" />}
          <circle cx={center + 8} cy="205" r="3" className="arcade-chain-knot" />
          <text x={center} y="172">{name}</text>
          <text x={center} y="193" className="arcade-chain-address">{node.released ? '已释放' : csHex(chainAddresses[name], 4)}</text>
        </g>;
      })}
    </svg>
    <figcaption>
      <span>实线 next{board.sentinel ? ' · 虚线 prior' : ''}</span>
      <span>{graph.lost.length ? `失联 ${graph.lost.join('、')}` : graph.loop ? `意外环 ${graph.loop}` : '绳结标出出线口'}</span>
    </figcaption>
  </figure>;
}

type Selection = { kind: 'assign'; left: string; right?: string } | { kind: 'free' };
type PreviewView = { preview: ChainState; mode: 'safe' | 'follow-up' };

export default function ChainGame({ level, board, act, feedback, disabled, finished }: ArcadeBoardProps<ChainState, ChainAction>) {
  const [selection, setSelection] = useState<Selection>();
  const [view, setView] = useState<PreviewView>();
  const firstLeft = useRef<HTMLButtonElement>(null);
  const firstRight = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const nextFocus = useRef<'left' | 'right' | 'confirm' | undefined>(undefined);
  const assignments = chainAssignments(level);
  const leftChoices = Object.keys(assignments);
  const left = selection?.kind === 'assign' ? selection.left : undefined;
  const right = selection?.kind === 'assign' ? selection.right : undefined;
  const rightChoices = left ? assignments[left] ?? [] : [];
  const preview = feedback?.kind === 'mistake' ? feedback.preview : undefined;
  const mode = preview && view?.preview === preview ? view.mode : undefined;
  const followUp = preview && chainInsertionFollowUp(preview);
  const visible = mode === 'follow-up' ? followUp ?? preview ?? board : mode === 'safe' ? board : preview ?? board;
  const previewing = visible !== board;
  const action = selection?.kind === 'free' ? selection : left && right ? { kind: 'assign' as const, left, right } : undefined;

  useLayoutEffect(() => {
    if (disabled) return;
    const target = nextFocus.current;
    nextFocus.current = undefined;
    if (target === 'left') firstLeft.current?.focus();
    if (target === 'right') firstRight.current?.focus();
    if (target === 'confirm') confirm.current?.focus();
  });

  function safeView() {
    if (preview) setView({ preview, mode: 'safe' });
  }

  function selectLeft(name: string, dragging = false) {
    safeView();
    if (!dragging) nextFocus.current = 'right';
    setSelection({ kind: 'assign', left: name });
  }

  function commit(chosen: ChainAction) {
    if (disabled || finished) return;
    nextFocus.current = 'left';
    setSelection(undefined);
    setView(undefined);
    act(chosen);
  }

  function drop(event: DragEvent<HTMLButtonElement>, value: string) {
    const source = event.dataTransfer.getData(dragType);
    if (!Object.hasOwn(assignments, source) || !assignments[source].includes(value)) return;
    event.preventDefault();
    commit({ kind: 'assign', left: source, right: value });
  }

  return <div className="arcade-board arcade-chain" data-settled={finished || undefined}>
    <div className="arcade-chain-diagram">
      <ChainDiagram key={previewing ? visible.last : 'safe'} board={visible} />
      <p className="arcade-chain-count">已执行 {board.steps} 次操作{level === 5 ? ' · 新分配结点 0 个' : ''}</p>
      {previewing && <div className="arcade-chain-replay">
        {mode === 'follow-up' && <p>若再写 <code>S.next = A.next</code>，S 会指向自己。B、C 仍然失联。</p>}
        {mode !== 'follow-up' && followUp && preview && <button type="button" onClick={() => setView({ preview, mode: 'follow-up' })}>
          看下一步预演
        </button>}
        <button type="button" onClick={safeView}>回到安全盘面</button>
      </div>}
    </div>
    {!finished && <fieldset disabled={disabled} className="arcade-controls arcade-chain-controls" aria-label="指针操作">
      <div role="group" aria-label="左值 · 改哪个位置" className="arcade-chain-choice-group">
        <p>左值 · 改哪个位置</p>
        <div className="arcade-picks arcade-chain-picks">
          {leftChoices.map((name, index) => <button type="button" key={name} ref={index === 0 ? firstLeft : undefined}
            data-arcade-action={selection ? 'focus' : ''} aria-label={`左值 ${name}`} aria-pressed={left === name}
            draggable={!disabled} onDragStart={event => {
              event.dataTransfer.setData(dragType, name);
              event.dataTransfer.effectAllowed = 'move';
              selectLeft(name, true);
            }} onClick={() => selectLeft(name)}><code>{name}</code></button>)}
          {level === 4 && <button type="button" data-arcade-action={selection ? 'focus' : ''}
            aria-pressed={selection?.kind === 'free'} onClick={() => {
              safeView();
              nextFocus.current = 'confirm';
              setSelection({ kind: 'free' });
            }}><code>free(p)</code></button>}
        </div>
      </div>
      {left && <div role="group" aria-label="右值 · 填什么地址" className="arcade-chain-choice-group">
        <p>右值 · 填什么地址</p>
        <div className="arcade-picks arcade-chain-picks">
          {rightChoices.map((value, index) => <button type="button" key={value} ref={index === 0 ? firstRight : undefined}
            data-arcade-action="" aria-label={`右值 ${value}`} aria-pressed={right === value}
            onDragOver={event => {
              if (!event.dataTransfer.types.includes(dragType)) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
            }} onDrop={event => drop(event, value)} onClick={() => {
              nextFocus.current = 'confirm';
              setSelection({ kind: 'assign', left, right: value });
            }}><code>{value}</code></button>)}
        </div>
      </div>}
      <div className="arcade-chain-submit">
        {selection && <code>{selection.kind === 'free' ? 'free(p)' : `${left} = ${right ?? '…'}`}</code>}
        <button type="button" className="button-primary" data-arcade-action="focus" ref={confirm}
          disabled={!action} onClick={() => { if (action) commit(action); }}>确认操作</button>
      </div>
    </fieldset>}
  </div>;
}
