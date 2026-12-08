import { useState } from 'react'
import { CsLabShell, CsSvg } from './CsLabShell'
import { circularQueueFull, circularQueueLength, createCircularQueue, dequeueCircular, enqueueCircular, fillCircular } from './cs-core'
import type { CircularQueue } from './cs-core'
import type { CsLabContext } from './registry'

type QueueAction = 'enqueue' | 'dequeue' | 'fill'
type DemoPhase = 'fill' | 'wrap' | 'done'
interface QueueSession { queue: CircularQueue; action: string; phase: DemoPhase }
const queueActions = { enqueue: enqueueCircular, dequeue: dequeueCircular, fill: fillCircular }

function newSession(): QueueSession {
  return { queue: createCircularQueue(), action: '', phase: 'fill' }
}

function applyQueueAction(previous: CircularQueue, operation: QueueAction, phase: DemoPhase = 'fill'): QueueSession {
  const next = queueActions[operation](previous)
  const frontWrapped = next.front < previous.front
  const rearWrapped = next.rear < previous.rear
  let message: string
  if (next === previous) message = operation === 'dequeue' ? '队空，无法出队。' : '队满，无法入队。'
  else if (operation === 'dequeue') message = `出队 ${previous.slots[previous.front]}。`
  else if (operation === 'enqueue') message = `入队 ${previous.nextValue}。`
  else message = `连续入队 ${next.nextValue - previous.nextValue} 个元素。`
  if (frontWrapped) message += 'front 从槽 5 回绕到槽 0。'
  if (rearWrapped) message += 'rear 经过槽 5 回绕到槽 0。'
  return { queue: next, action: message, phase }
}

function slotPosition(index: number, size: number) {
  const angle = -Math.PI / 2 + index * 2 * Math.PI / size
  return { x: 200 + Math.cos(angle) * 113, y: 173 + Math.sin(angle) * 113 }
}

export function CsCircularQueue(context: CsLabContext) {
  const [{ queue, action, phase }, setState] = useState(newSession)
  const { front, rear, slots } = queue
  const count = circularQueueLength(queue)
  const full = circularQueueFull(queue)
  const status = full ? '队满' : count === 0 ? '队空' : '可以继续入队或出队'

  function apply(operation: QueueAction) {
    setState(({ queue: previous }) => applyQueueAction(previous, operation))
  }

  function advance() {
    setState(session => {
      if (session.phase === 'done') return session
      if (session.phase === 'wrap') return applyQueueAction(session.queue, 'enqueue', 'done')
      if (circularQueueFull(session.queue)) return applyQueueAction(session.queue, 'dequeue', 'wrap')
      return applyQueueAction(session.queue, 'enqueue')
    })
  }

  const formulas = [
    String.raw`\text{队长}=(${rear}-${front}+${slots.length})\bmod ${slots.length}=${count}`,
    String.raw`(\mathtt{rear}+1)\bmod M=${(rear + 1) % slots.length}${full ? '=' : '\\ne'}${front}=\mathtt{front}`,
  ]

  return <CsLabShell context={context} prompt="为什么 6 个槽装到 5 个就说满了？先填满，再出队一次、入队一次。"
    onStep={advance} stepDisabled={phase === 'done'} onReset={() => setState(newSession())} formula={formulas}
    summary={`${action}${status}，队长 ${count}，front = ${front}，rear = ${rear}。`}
    controls={<div className="cs-choices" role="group" aria-label="队列操作">
      <button type="button" className="cs-primary" onClick={() => apply('enqueue')}>入队</button>
      <button type="button" onClick={() => apply('dequeue')}>出队</button>
      <button type="button" onClick={() => apply('fill')}>连续填满</button>
    </div>}>
    <CsSvg title="六个环形槽位，F 指队头，R 指下一写入槽" width={400} height={325}>
      <circle cx="200" cy="173" r="102" className="cs-grid" />
      <text x="200" y="163" textAnchor="middle" className="cs-title">{count} / 5</text>
      <text x="200" y="189" textAnchor="middle" className="cs-label">{full ? '队满' : count === 0 ? '队空' : '队列长度'}</text>
      {slots.map((value, index) => {
        const { x, y } = slotPosition(index, slots.length)
        return <g key={index} transform={`translate(${x} ${y})`}>
          <rect x="-32" y="-24" width="64" height="48" rx="8"
            className={`cs-box${value !== null ? ' is-active' : index === rear ? ' is-secondary' : ''}`} />
          <text y="-6" textAnchor="middle" className="cs-small">槽 {index}</text>
          <text y="15" textAnchor="middle" className="cs-label">{value ?? '空'}</text>
        </g>
      })}
      {[{ id: 'F', index: front, direction: -1, tone: 'is-active' }, { id: 'R', index: rear, direction: 1, tone: 'is-secondary' }]
        .map(({ id, index, direction, tone }) => {
          const position = slotPosition(index, slots.length)
          const x = position.x + (front === rear ? direction * 14 : 0)
          const y = position.y - 31
          return <g key={id} style={{ transform: `translate(${x}px, ${y}px)` }}>
            <text textAnchor="middle" className={`cs-label ${tone}`}>{id} ↓</text>
          </g>
        })}
    </CsSvg>
    <p className="cs-legend"><span><b>F · front</b> 取数的位置</span><span><b>R · rear</b> 写数的位置</span></p>
  </CsLabShell>
}
