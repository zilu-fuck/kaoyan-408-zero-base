import type { ArcadeBoardProps } from '../types';
import {
  fairFrame, replacementComparison, replacementScenarios, replayReaderGate,
  slotActorName, slotGameActors, slotProgram, slotStepLabel, slotWaiting,
  type FairBoard, type LockBoard, type OsAction, type OsBoard, type PagesBoard, type SlotBoard,
} from './os';
import './os.css';

type OsProps = ArcadeBoardProps<OsBoard, OsAction>;
const actorOrder = ['producer', 'consumer'] as const;
const slotOrders = ['ticket-first', 'mutex-first'] as const;
const lockActors = ['T1', 'T2'] as const;
const lockOrders = ['AB', 'BA'] as const;

function SlotGame({ board, act, disabled, feedback }: OsProps & { board: SlotBoard }) {
  const snapshot = feedback?.preview?.kind === 'slot' ? feedback.preview : board;
  const { slot } = snapshot;
  return <>
    <div className="arcade-board arcade-os-board">
      <div className="arcade-os-slot" data-filled={slot.filled}>
        <span className="arcade-os-slot-symbol" aria-hidden="true">{slot.filled ? '●' : '○'}</span>
        <span><strong>{snapshot.challenge === 0 ? '空槽 · 消费者先到' : '满槽 · 生产者先到'}</strong><br />
          当前餐格 {slot.filled ? '有餐' : '空'}{slot.mutexOwner && ` · ${slotActorName[slot.mutexOwner]}持有互斥锁`}
        </span>
      </div>
      <dl className="arcade-os-readouts">
        {Object.entries(slot.signals).map(([name, signal]) => <div key={name}>
          <dt>{name}</dt><dd>{signal.available}</dd>
          {signal.queue.length > 0 && <dd className="arcade-os-wait">等待 {signal.queue.map(actor => slotActorName[actor]).join('、')}</dd>}
        </div>)}
      </dl>
      {snapshot.stage === 'run' && <div className="arcade-os-programs">
        {actorOrder.map(actor => {
          const order = snapshot.orders[actor];
          const waiting = slotWaiting(slot, actor);
          if (!order) return null;
          return <div key={actor}>
            <strong>{slotActorName[actor]}</strong>
            <ol>{slotProgram(actor, order).map((step, index) => {
              const position = slot.positions[actor];
              const waitingHere = waiting && index === position - 1;
              return <li key={index} aria-current={position === index && !waiting ? 'step' : undefined}>
                <code>{slotStepLabel(step)}</code>{waitingHere ? ' · 等待' : position > index ? ' · 已执行' : ''}
              </li>;
            })}</ol>
          </div>;
        })}
      </div>}
      <p><code>P</code> 申请许可，<code>V</code> 释放许可并唤醒队首。</p>
    </div>
    {board.stage === 'setup' ? <div className="arcade-controls arcade-os-config">
      {actorOrder.map((actor, group) => <div className="arcade-os-row" role="group" aria-label={slotActorName[actor]} key={actor}>
        <strong>{slotActorName[actor]}</strong>
        <div className="arcade-picks">
          {slotOrders.map((order, index) => <button type="button" key={order} data-arcade-action={group * 2 + index + 1}
            disabled={disabled} aria-pressed={board.orders[actor] === order} onClick={() => act({ type: 'slot-order', actor, order })}>
            {slotProgram(actor, order).slice(0, 2).map(slotStepLabel).join(' → ')}
          </button>)}
        </div>
      </div>)}
      <button type="button" data-arcade-action="focus" disabled={disabled || !board.orders.consumer || !board.orders.producer}
        onClick={() => act({ type: 'slot-start' })}>开始单槽挑战</button>
    </div> : <div className="arcade-controls arcade-picks" role="group" aria-label="单步执行">
      {actorOrder.map((actor, index) => {
        const order = board.orders[actor];
        const runnable = slotGameActors(board).includes(actor);
        const operation = order && slotProgram(actor, order)[board.slot.positions[actor]];
        return <button type="button" key={actor} data-arcade-action={index + 1} disabled={disabled || !runnable}
          onClick={() => act({ type: 'slot-step', actor })}>
          {slotActorName[actor]}{operation ? ` · ${slotStepLabel(operation)}` : ' · 已完成'}
        </button>;
      })}
    </div>}
  </>;
}

function LockGame({ board, act, disabled, feedback }: OsProps & { board: LockBoard }) {
  const snapshot = feedback?.preview?.kind === 'locks' ? feedback.preview : board;
  const { table } = snapshot;
  return <>
    <div className="arcade-board arcade-os-board">
      <div className="arcade-os-locks">
        {lockActors.map(actor => {
          const held = (['A', 'B'] as const).filter(lock => table.owners[lock] === actor);
          return <div key={actor} className="arcade-os-lock-card" data-waiting={Boolean(table.waits[actor])}>
            <strong>{actor}</strong>
            <span>持有 {held.length ? held.join('、') : '无'}</span>
            {table.waits[actor] && <span className="arcade-os-wait">等待 {table.waits[actor]}</span>}
            {table.committed.includes(actor) && <span>已提交</span>}
            {board.stage === 'settle' && board.rolledBack === actor && <span>已回滚</span>}
          </div>;
        })}
      </div>
      {(table.waits.T1 || table.waits.T2) && <ul className="arcade-os-waits" aria-label="锁的等待关系">
        {lockActors.map(actor => {
          const resource = table.waits[actor];
          return resource && <li key={actor}>{actor} → 等 {resource} → {table.owners[resource]} 持有</li>;
        })}
      </ul>}
    </div>
    <div className="arcade-controls arcade-os-config">
      {board.stage === 'rescue' && <div className="arcade-picks">
        {lockActors.map((actor, index) => <button type="button" key={actor} data-arcade-action={index + 1} disabled={disabled}
          onClick={() => act({ type: 'lock-rollback', actor })}>回滚 {actor}</button>)}
        <button type="button" data-arcade-action="3" disabled={disabled} onClick={() => act({ type: 'lock-wait' })}>继续等待</button>
      </div>}
      {board.stage === 'settle' && <button type="button" data-arcade-action="1" disabled={disabled}
        onClick={() => act({ type: 'lock-settle' })}>让另一方提交</button>}
      {board.stage === 'restart' && <button type="button" data-arcade-action="1" disabled={disabled}
        onClick={() => act({ type: 'lock-restart' })}>重启 {board.rolledBack}</button>}
      {board.stage === 'order' && <>
        {lockActors.map((actor, group) => <div className="arcade-os-row" role="group" aria-label={`${actor} 的取锁顺序`} key={actor}>
          <strong>{actor}</strong>
          <div className="arcade-picks">
            {lockOrders.map((order, index) => <button type="button" key={order} data-arcade-action={group * 2 + index + 1}
              disabled={disabled} aria-pressed={board.orders[actor] === order} onClick={() => act({ type: 'lock-order', actor, order })}>
              {order.split('').join(' → ')}
            </button>)}
          </div>
        </div>)}
        <button type="button" data-arcade-action="focus" disabled={disabled || !board.orders.T1 || !board.orders.T2}
          onClick={() => act({ type: 'lock-run' })}>演练新顺序</button>
      </>}
      {board.stage === 'replay' && table.committed.length < 2 && <button type="button" data-arcade-action="1" disabled={disabled}
        onClick={() => act({ type: 'lock-step' })}>单步执行取锁</button>}
    </div>
  </>;
}

const unfairExample = replayReaderGate('bypass', 3);

function FairGame({ board, act, disabled, finished, feedback }: OsProps & { board: FairBoard }) {
  const snapshot = feedback?.preview?.kind === 'fair' ? feedback.preview : board;
  const frame = fairFrame(snapshot);
  return <>
    <div className="arcade-board arcade-os-board">
      <div className="arcade-os-locks">
        <div className="arcade-os-lock-card"><strong>读者</strong><span>{frame.readers.join('、') || '无人'}{frame.readers.length ? ' 正在读' : ''}</span></div>
        <div className="arcade-os-lock-card" data-waiting={frame.writer === '排队'}><strong>写者 W</strong><span>{frame.writer}</span></div>
      </div>
      <dl className="arcade-os-readouts">
        {Object.entries(frame.signals).filter(([name]) => name !== 'gate' || snapshot.mode === 'fifo').map(([name, signal]) => <div key={name}>
          <dt>{name}</dt><dd>{signal.available}</dd>
          {name === 'gate' && frame.gateOwner && <dd>持有 {frame.gateOwner}</dd>}
          {signal.queue.length > 0 && <dd className="arcade-os-wait">队列 {signal.queue.join(' → ')}</dd>}
        </div>)}
      </dl>
      {frame.entries.length > 0 && <p>进入顺序 <strong>{frame.entries.join(' → ')}</strong></p>}
      <p>越队 {frame.overtakes.length} · 读写重叠 {frame.overlaps}</p>
      {(snapshot.mode === 'bypass' || finished) && <details>
        <summary>连续有新读者会怎样？</summary>
        <p>取消公平闸后，新读者可以直接加入读者组。如果每批人都比上一批先到，房间就一直不空。</p>
        <p>回放中 W 连等了 {unfairExample.waitingWaves} 批。越队者依次是 {unfairExample.overtakes.join('、')}。</p>
      </details>}
    </div>
    <div className="arcade-controls arcade-picks">
      {board.mode === null ? <>
        <button type="button" data-arcade-action="1" disabled={disabled} onClick={() => act({ type: 'fair-mode', mode: 'fifo' })}>设置 FIFO 公平闸</button>
        <button type="button" data-arcade-action="2" disabled={disabled} onClick={() => act({ type: 'fair-mode', mode: 'bypass' })}>沿用读者优先</button>
      </> : <button type="button" data-arcade-action="1" disabled={disabled} onClick={() => act({ type: 'fair-step' })}>单步推进</button>}
    </div>
  </>;
}

function BeladyTable() {
  return <details className="arcade-os-belady">
    <summary>Belady 彩蛋 · FIFO 9→10</summary>
    <p>访问串相同，页框由 3 个增加到 4 个，FIFO 的缺页反而多了 1 次。</p>
    <table aria-label="页框数与缺页数对照">
      <thead><tr><th scope="col">策略</th><th scope="col">3 框缺页</th><th scope="col">4 框缺页</th></tr></thead>
      <tbody>{replacementComparison.anomaly.map(({ algorithm, counts }) => <tr key={algorithm}>
        <th scope="row">{algorithm}</th><td>{counts[0]}</td><td>{counts[1]}</td>
      </tr>)}</tbody>
    </table>
  </details>;
}

function PageGame({ level, board, act, disabled }: OsProps & { board: PagesBoard }) {
  const references = replacementScenarios[level - 4];
  const index = board.visits.length;
  const page = references[index];
  const misses = board.visits.filter(visit => !visit.hit).length;
  return <div className="arcade-board arcade-os-board">
    <p><strong>{page === undefined ? '访问完成' : `当前访问页 ${page}`}</strong> · {index} / {references.length} 次 · 缺页 {misses}</p>
    <p className="arcade-os-reference" aria-label="页面访问顺序">
      {references.map((number, position) => <span key={position} data-completed={position < index} aria-current={position === index ? 'step' : undefined}>{number}</span>)}
    </p>
    <div className="arcade-controls arcade-os-pages" role="group" aria-label="选择页框">
      {board.frames.map((slot, frame) => <button type="button" key={frame} data-arcade-action={frame + 1} disabled={disabled || page === undefined}
        onClick={() => act({ type: 'page-frame', frame })}>
        <span>第 {frame + 1} 格</span>
        <strong>{slot ? `页 ${slot.page}` : '空框'}</strong>
        {level === 4 && slot && <small>第 {slot.lastUsed + 1} 次用过</small>}
      </button>)}
    </div>
    {board.visits.length > 0 && <ul className="arcade-os-visits" aria-label="换页记录">
      {board.visits.map((visit, position) => <li key={position} data-hit={visit.hit}>
        <strong>{visit.page}</strong> {visit.hit ? '命中' : '缺页'}{visit.evicted !== null && ` · 淘汰 ${visit.evicted}`}
      </li>)}
    </ul>}
    {page === undefined && (level === 5 ? <BeladyTable /> : <p>同一串使用能预知未来的 OPT，最少缺页 {replacementComparison.shortOpt} 次。</p>)}
  </div>;
}

export default function OsGame(props: OsProps) {
  switch (props.board.kind) {
    case 'slot': return <SlotGame {...props} board={props.board} />;
    case 'locks': return <LockGame {...props} board={props.board} />;
    case 'fair': return <FairGame {...props} board={props.board} />;
    case 'pages': return <PageGame {...props} board={props.board} />;
  }
}
