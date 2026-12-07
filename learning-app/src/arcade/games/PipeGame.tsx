import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { ArcadeBoardProps } from '../types'
import {
  getPipeProgram, pipeCacheAddresses, pipeCacheBlockBytes, pipeCacheBytes, pipeInstructionText, pipeStages,
  tracePipeCache, tracePipeReorder, tracePipeSchedule,
} from './pipe'
import type { PipeAction, PipeBoard, PipeCacheWays, PipeInstructionId, PipeTrace } from './pipe'
import './pipe.css'

const stageNames = { IF: '取指', ID: '译码', EX: '执行', MEM: '访存', WB: '写回' }
type BoardProps = ArcadeBoardProps<PipeBoard, PipeAction>

function PipelineTimeline({ trace, initialCycle }: { trace: PipeTrace; initialCycle: number }) {
  const title = useId()
  const description = useId()
  const maxCycle = Math.max(trace.cycles, initialCycle)
  const [cursor, setCursor] = useState<number>()
  const cycle = Math.min(cursor ?? initialCycle, maxCycle)
  const slots = pipeStages.map((stage, index) => {
    const occupant = trace.entries.find(entry => entry.issue + index === cycle)
    const emptyLabel = stage === 'EX' && trace.bubbleCycles.includes(cycle) ? '气泡' : '空'
    return { stage, occupant, text: occupant?.instruction.id ?? emptyLabel }
  })

  return <figure className="pipe-timeline arcade-board">
    <svg className="pipe-stages" viewBox="0 0 320 88" role="img" aria-labelledby={title} aria-describedby={description}>
      <title id={title}>第 {cycle} 拍的流水线工位</title>
      <desc id={description}>{slots.map(({ stage, text }) => `${stageNames[stage]} ${text}`).join('，')}</desc>
      {slots.slice(0, -1).map(({ stage }, index) => <path key={stage} d={`M${(index + 1) * 64 - 5} 45h10`} className="pipe-belt" />)}
      {slots.map(({ stage, occupant, text }, index) => {
        const x = index * 64 + 4
        const boxClass = occupant ? 'pipe-stage is-filled' : 'pipe-stage is-empty'
        return <g key={stage}>
          <rect className={boxClass} x={x} y="9" width="56" height="70" rx="8" />
          <text className="pipe-stage-label" x={x + 28} y="31" textAnchor="middle">{stage}</text>
          <text className="pipe-stage-value" x={x + 28} y="59" textAnchor="middle">{text}</text>
        </g>
      })}
    </svg>
    <figcaption className="pipe-cycle">
      <button type="button" data-arcade-action="focus" aria-label="上一拍" disabled={cycle <= 1} onClick={() => setCursor(cycle - 1)}>←</button>
      <strong>第 {cycle} / {maxCycle} 拍</strong>
      <button type="button" data-arcade-action="focus" aria-label="下一拍" disabled={cycle >= maxCycle} onClick={() => setCursor(cycle + 1)}>→</button>
    </figcaption>
    <dl className="pipe-stage-list" aria-label="这一拍的阶段列表">
      {slots.map(({ stage, occupant, text }) => <div key={stage}>
        <dt><abbr title={stageNames[stage]}>{stage}</abbr> {stageNames[stage]}</dt>
        <dd>{occupant ? <code>{pipeInstructionText(occupant.instruction)}</code> : text}</dd>
      </div>)}
    </dl>
    {trace.forwarding.length > 0 && <p className="pipe-forwarding">
      {trace.forwarding.map(({ register, from, to, fromStage, fromCycle, toCycle }) =>
        <span key={`${from}-${to}-${register}`}>{register} 转发 <code>{fromStage}{fromCycle} → EX{toCycle}</code></span>)}
    </p>}
  </figure>
}

function ScheduleBoard({ level, board, act, feedback, disabled }: BoardProps & {
  level: 1 | 2 | 3; board: Extract<PipeBoard, { mode: 'schedule' }>
}) {
  const [picked, setPicked] = useState<readonly PipeInstructionId[]>([])
  const instructions = getPipeProgram(level)
  const issued = board.slots.filter(id => id !== null).length
  const remaining = instructions.slice(issued)
  const preview = feedback?.preview?.mode === 'schedule' ? feedback.preview : undefined
  const displayed = preview ?? board
  const trace = tracePipeSchedule(level, displayed.slots, displayed.forwarding)
  const launchCycle = board.slots.length + 1
  const hazard = trace.hazards[0]
  const visualCycle = hazard?.neededCycle ?? (remaining.length ? launchCycle : trace.cycles)

  function choose(id: PipeInstructionId) {
    setPicked(previous => previous.includes(id) ? previous.filter(item => item !== id) : [...previous, id])
  }

  function commit(action: PipeAction) {
    setPicked([])
    act(action)
  }

  return <div className="pipe-game">
    <PipelineTimeline key={`${displayed.slots.length}-${displayed.forwarding}-${Boolean(preview)}`} trace={trace} initialCycle={visualCycle} />
    {remaining.length > 0 && <section className="arcade-controls pipe-schedule-controls" aria-label="发车控制">
      {level !== 1 && <div className="pipe-command-row" role="group" aria-label="流水线转发">
        <button type="button" data-arcade-action="focus" disabled={disabled} aria-pressed={board.forwarding}
          onClick={() => act({ type: 'forwarding', enabled: true })}>开启转发</button>
        <button type="button" data-arcade-action="focus" disabled={disabled} aria-pressed={!board.forwarding}
          onClick={() => act({ type: 'forwarding', enabled: false })}>关闭转发</button>
      </div>}
      <p>第 {launchCycle} 拍待发车 · {issued}/{instructions.length} 条已发</p>
      <div className="arcade-picks pipe-cards" role="group" aria-label="本拍发射的指令">
        {remaining.map(({ id, ...instruction }, index) =>
          <button type="button" key={id} aria-pressed={picked.includes(id)} data-arcade-action={index + 1}
            disabled={disabled} onClick={() => choose(id)}>
            <b className="pipe-card-id">{id}</b><code>{pipeInstructionText({ id, ...instruction })}</code>
          </button>)}
      </div>
      <div className="pipe-command-row">
        <button type="button" className="button-primary" data-arcade-action="focus" disabled={disabled || picked.length === 0}
          onClick={() => commit({ type: 'issue', ids: picked })}>发射所选指令</button>
        <button type="button" data-arcade-action="focus" disabled={disabled} onClick={() => commit({ type: 'wait' })}>空等一拍</button>
      </div>
    </section>}
  </div>
}

function ReorderBoard({ board, act, feedback, disabled }: BoardProps & { board: Extract<PipeBoard, { mode: 'reorder' }> }) {
  const [picked, setPicked] = useState<PipeInstructionId>()
  const cards = useRef(new Map<PipeInstructionId, HTMLButtonElement>())
  const focusAfterMove = useRef<PipeInstructionId>(undefined)
  const program = getPipeProgram(4)
  const preview = feedback?.preview?.mode === 'reorder' ? feedback.preview : undefined
  const checked = preview ?? (board.checked ? board : undefined)
  const trace = checked && tracePipeReorder(checked.order)
  const locked = disabled || board.checked
  const pickedIndex = picked === undefined ? -1 : board.order.indexOf(picked)

  useLayoutEffect(() => {
    const id = focusAfterMove.current
    if (id) cards.current.get(id)?.focus()
    focusAfterMove.current = undefined
  }, [board.order])

  function move(id: PipeInstructionId, target: number, restoreFocus = false) {
    if (locked || target < 0 || target >= board.order.length || board.order[target] === id) return
    if (restoreFocus) focusAfterMove.current = id
    act({ type: 'move', id, to: target })
  }

  return <div className="pipe-game">
    {trace && <PipelineTimeline key={board.order.join('')} trace={trace} initialCycle={trace.cycles} />}
    <section className="arcade-controls pipe-reorder-controls" aria-label="指令编组">
      <div className="pipe-registers" aria-label={trace ? '写回后的寄存器' : '开局数据'}>
        {trace ? <>
          <strong>写回后</strong>
          {(['r1', 'r4', 'r6', 'r9'] as const).map(name => <code key={name}>{name}={trace.registers[name]}</code>)}
        </> : <><strong>开局</strong><code>r1=99</code><code>[r2]=6</code><code>r5=4</code><code>r7=3</code><code>r8=2</code></>}
      </div>
      <ol className="arcade-picks pipe-cards pipe-reorder-cards" aria-label="当前发射顺序">
        {board.order.map((id, index) => {
          const instruction = program.find(item => item.id === id)
          if (!instruction) return null
          return <li key={id}>
            <button type="button" disabled={locked} draggable={!locked} aria-pressed={picked === id}
              data-arcade-action={index + 1} ref={node => {
                if (node) cards.current.set(id, node)
                else cards.current.delete(id)
              }} onClick={() => setPicked(previous => previous === id ? undefined : id)}
              onKeyDown={event => {
                if (locked || event.defaultPrevented || event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || picked !== id) return
                if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
                event.preventDefault()
                move(id, index + (event.key === 'ArrowLeft' ? -1 : 1), true)
              }}
              onDragStart={event => {
                event.dataTransfer.setData('text/plain', id)
                event.dataTransfer.effectAllowed = 'move'
                setPicked(id)
              }} onDragOver={event => { if (!locked) event.preventDefault() }} onDrop={event => {
                if (locked) return
                event.preventDefault()
                const dragged = program.find(item => item.id === event.dataTransfer.getData('text/plain'))
                if (dragged) move(dragged.id, index)
              }}>
              <b className="pipe-card-id">{id}</b><code>{pipeInstructionText(instruction)}</code>
            </button>
          </li>
        })}
      </ol>
      {!board.checked && <div className="pipe-command-row">
        <button type="button" data-arcade-action="focus" disabled={locked || pickedIndex <= 0}
          onClick={() => { if (picked) move(picked, pickedIndex - 1) }}>← 左移</button>
        <button type="button" data-arcade-action="focus" disabled={locked || pickedIndex < 0 || pickedIndex >= board.order.length - 1}
          onClick={() => { if (picked) move(picked, pickedIndex + 1) }}>右移 →</button>
        <button type="button" className="button-primary" data-arcade-action="focus" disabled={locked}
          onClick={() => act({ type: 'run-order' })}>运行当前顺序</button>
      </div>}
    </section>
  </div>
}

const hexAddress = (address: number) => `0x${address.toString(16).toUpperCase().padStart(4, '0')}`
const cacheLayouts = [{ ways: 1, label: '直接映射', layout: '8 组×1 路' }, { ways: 2, label: '两路组相联', layout: '4 组×2 路' }] as const

function CacheComparison() {
  const traces = cacheLayouts.map(({ ways }) => tracePipeCache(ways))
  return <table className="pipe-cache-comparison">
    <caption>冷启动访问结果</caption>
    <thead><tr><th scope="col">比较项</th>{cacheLayouts.map(({ ways, label, layout }) =>
      <th scope="col" key={ways}>{label}<small>{layout}</small></th>)}</tr></thead>
    <tbody>
      <tr><th scope="row">命中轨迹</th>{traces.map(trace => <td key={trace.ways}>
        {trace.steps.map(step => <span key={step.address}>{step.hit ? '中' : '缺'}</span>)}
      </td>)}</tr>
      <tr><th scope="row">访存服务</th>{traces.map(trace => <td key={trace.ways}>{trace.memoryCycles} 拍</td>)}</tr>
      <tr><th scope="row">整段最后写回</th>{traces.map(trace => <td key={trace.ways}>{trace.programCycles} 拍</td>)}</tr>
    </tbody>
  </table>
}

function CacheBoard({ board, act, disabled }: BoardProps & { board: Extract<PipeBoard, { mode: 'cache' }> }) {
  const trace = board.ways === null ? undefined : tracePipeCache(board.ways, board.count)
  const address = pipeCacheAddresses[board.count]
  const configure = board.count === 0

  return <div className="pipe-game">
    <section className="arcade-board pipe-cache-board" aria-label="Cache 盘面">
      <div className="pipe-rack-heading"><strong>{pipeCacheBytes} B</strong><span>每块 {pipeCacheBlockBytes} B</span><span>{trace ? `${trace.sets.length} 组×${trace.ways} 路` : '冷启动'}</span></div>
      {trace && <ol className="pipe-rack" aria-label="各组的标签，由旧到新">
        {trace.sets.map((tags, index) => <li key={index}>
          <span>第 {index} 组</span><code>{tags.length ? tags.join(' · ') : '空'}</code>
        </li>)}
      </ol>}
      {configure && <div className="arcade-picks pipe-cards" role="group" aria-label="Cache 结构">
        {cacheLayouts.map(({ ways, label, layout }) => <button type="button" key={ways} data-arcade-action="focus"
          disabled={disabled} aria-pressed={board.ways === ways} onClick={() => act({ type: 'cache-config', ways })}>
          {label}<small>{layout}</small>
        </button>)}
      </div>}
      {trace && trace.steps.length > 0 && <ol className="pipe-accesses" aria-label="已完成的访存">
        {trace.steps.map(step => <li key={step.address}><code>{hexAddress(step.address)}</code><span data-hit={step.hit}>{step.hit ? '命中' : '缺失'}</span></li>)}
      </ol>}
    </section>
    {address !== undefined && <section className="arcade-controls" aria-label="判断 Cache 命中">
      <p>第 {board.count + 1} / {pipeCacheAddresses.length} 次加载 <strong><code>{hexAddress(address)}</code></strong></p>
      <div className="pipe-command-row">
        <button type="button" className="button-primary" data-arcade-action="1" disabled={disabled || !trace}
          onClick={() => act({ type: 'cache-answer', hit: true })}>命中</button>
        <button type="button" data-arcade-action="2" disabled={disabled || !trace}
          onClick={() => act({ type: 'cache-answer', hit: false })}>缺失</button>
      </div>
    </section>}
    {address === undefined && <CacheComparison />}
  </div>
}

export default function PipeGame(props: BoardProps) {
  const { board, level } = props
  if (board.mode === 'schedule' && (level === 1 || level === 2 || level === 3)) return <ScheduleBoard {...props} board={board} level={level} />
  if (board.mode === 'reorder') return <ReorderBoard {...props} board={board} />
  if (board.mode === 'cache') return <CacheBoard {...props} board={board} />
  return null
}
