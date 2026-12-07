import type { ArcadeBoardProps } from '../types';
import { advanceTcpWindow, ipv4Bits, parseIpv4 } from '../../visuals/cs/cs-core';
import {
  routeScenarios, tcpEventLabel, tcpPhaseLabels, tcpScenarios, windowChoices,
  type NetAction, type NetBoard, type RouteEvidence, type RoutingBoard, type TcpBoard,
} from './net';
import './net.css';

type NetProps = ArcadeBoardProps<NetBoard, NetAction>;

function BinaryRouteComparison({ evidence, destination }: { evidence: RouteEvidence; destination: string }) {
  const { selected, winner, highlight } = evidence;
  const rows = [
    { label: '目的地址', bits: ipv4Bits(parseIpv4(destination)!) },
    { label: `所选 ${selected.interface} /${selected.prefix}`, bits: selected.routePrefix },
  ];
  if (selected.matches && winner) {
    rows.push({ label: `较长 ${winner.interface} /${winner.prefix}`, bits: winner.routePrefix });
  }
  const reason = selected.matches ? '粗线标出了额外匹配的位。短横表示该前缀不比较这一位。' : '粗线标出了第一处不同。';
  return <figure className="arcade-net-binary">
    <figcaption>{reason}</figcaption>
    <div>
      {rows.map(({ label, bits }) => <div className="arcade-net-bit-row" key={label}>
        <span>{label}</span>
        <div className="arcade-net-octets" role="img" aria-label={bits || '无前缀位'}>
          {[0, 8, 16, 24].map(offset => <code key={offset} aria-hidden="true">
            {Array.from({ length: 8 }, (_, index) => {
              const position = index + offset;
              return <span key={position} className={highlight.includes(position) ? 'arcade-net-bit-mark' : undefined}>
                {bits[position] ?? '–'}
              </span>;
            })}
          </code>)}
        </div>
      </div>)}
    </div>
  </figure>;
}

function RoutingGame({ level, board, act, disabled, feedback }: NetProps & { board: RoutingBoard }) {
  const packets = routeScenarios[level - 1].destinations;
  const destination = packets[board.answers.length];
  const evidence = feedback?.preview?.kind === 'route' ? feedback.preview.evidence : undefined;
  return <>
    <div className="arcade-board arcade-net-board">
      <div className="arcade-net-mail">
        <span className="arcade-net-postmark" aria-hidden="true">IP</span>
        <div><span>{destination ? '目的地址' : '送达进度'}</span><br />
          <strong>{destination ? <code>{destination}</code> : '所有包已送达'}</strong>
        </div>
        <small>{board.answers.length} / {packets.length} 包</small>
      </div>
      <table className="arcade-net-routes" aria-label="路由表">
        <thead><tr><th scope="col">目的网段</th><th scope="col">出口</th></tr></thead>
        <tbody>{board.routes.map(route => <tr key={route.interface}>
          <td><code>{route.subnet}</code></td><td><strong>{route.interface}</strong></td>
        </tr>)}</tbody>
      </table>
      {level === 3 && <p><code>/23</code> 掩码 <code>255.255.254.0</code></p>}
      {destination && evidence && <BinaryRouteComparison evidence={evidence} destination={destination} />}
      {board.answers.length > 0 && <p>送达记录 <strong>{board.answers.join(' → ')}</strong></p>}
    </div>
    <div className="arcade-controls arcade-picks" role="group" aria-label="选择出口">
      {board.routes.toSorted((left, right) => left.interface.localeCompare(right.interface)).map(route => (
        <button key={route.interface} type="button" data-arcade-action={route.interface.charCodeAt(0) - 64} disabled={disabled || !destination}
          onClick={() => act({ type: 'route', exit: route.interface })}>出口 {route.interface}</button>
      ))}
    </div>
  </>;
}

function WindowGame({ level, board, act, disabled }: NetProps & { board: TcpBoard }) {
  const { window, history, seed } = board;
  const { events } = tcpScenarios[level - 4];
  const event = events[window.round];
  const timeoutAtRecovery = level === 5 && !event && history[0]
    ? advanceTcpWindow(history[0], 'timeout')
    : undefined;
  return <>
    <div className="arcade-board arcade-net-board">
      <dl className="arcade-net-window">
        <div><dt>窗口 cwnd</dt><dd>{window.cwnd}</dd></div>
        <div><dt>门限 ssthresh</dt><dd>{window.ssthresh}</dd></div>
        <div><dt>当前阶段</dt><dd>{tcpPhaseLabels[window.phase]}</dd></div>
      </dl>
      <div className="arcade-net-segments" aria-hidden="true">
        {Array.from({ length: window.cwnd }, (_, index) => <span key={index} data-threshold={index >= window.ssthresh}>{index + 1}</span>)}
      </div>
      <p>单位 MSS（一个最大报文段）</p>
      {event && <p className="arcade-net-event"><strong>{tcpEventLabel(window, event)}</strong>
        <span>{window.round + 1} / {events.length}</span>
      </p>}
      {history.length > 0 && <ol className="arcade-net-history" aria-label="窗口调整记录">
        {history.map(row => <li key={row.round}><code>({row.cwnd}, {row.ssthresh})</code> {tcpPhaseLabels[row.phase]}</li>)}
      </ol>}
      {timeoutAtRecovery && <details className="arcade-net-recovery">
        <summary>如果快速恢复中立即超时？</summary>
        <p>从 (8, 5) 降到 ({timeoutAtRecovery.cwnd}, {timeoutAtRecovery.ssthresh})。进入快速恢复前在途的 10 段仍是计算门限的依据。</p>
      </details>}
    </div>
    {event && <div className="arcade-controls arcade-picks" role="group" aria-label="选择窗口与门限">
      {windowChoices(window, event, seed).map(({ cwnd, ssthresh }, index) => (
        <button key={`${cwnd}-${ssthresh}`} type="button" data-arcade-action={index + 1} disabled={disabled}
          onClick={() => act({ type: 'window', cwnd, ssthresh })}>窗口 {cwnd} · 门限 {ssthresh}</button>
      ))}
    </div>}
  </>;
}

export default function NetGame(props: NetProps) {
  return props.board.kind === 'route' ? <RoutingGame {...props} board={props.board} /> : <WindowGame {...props} board={props.board} />;
}
