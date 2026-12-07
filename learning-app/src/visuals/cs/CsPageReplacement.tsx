import { useState } from 'react'
import { CsChoice, CsLabShell, CsSvg } from './CsLabShell'
import { beladyPageReferences, os12PageReferences, simulatePageReplacement } from './cs-core'
import type { PageReplacementAlgorithm } from './cs-core'
import type { CsLabContext } from './registry'

const sequenceOptions = [{ value: 'os12', label: '经典序列' }, { value: 'belady', label: 'Belady 异常' }] as const
const frameOptions = [{ value: '3', label: '3 帧' }, { value: '4', label: '4 帧' }] as const
const algorithms: readonly PageReplacementAlgorithm[] = ['OPT', 'FIFO', 'LRU', 'CLOCK']
const algorithmOptions = algorithms.map(value => ({ value, label: value }))
const fifo3 = simulatePageReplacement(beladyPageReferences, 3, 'FIFO').misses
const fifo4 = simulatePageReplacement(beladyPageReferences, 4, 'FIFO').misses

type SequenceId = typeof sequenceOptions[number]['value']
type FrameCount = typeof frameOptions[number]['value']
const algorithmHints: Record<PageReplacementAlgorithm, string> = {
  OPT: '换下次最晚访问的页。并列时选帧号最小的。',
  FIFO: '换最早装入的页。命中时装入顺序不变。',
  LRU: '换最久没用过的页。命中会刷新使用时间。',
  CLOCK: '从指针开始，遇 1 清零并跳过，遇 0 就换入。命中置 1，指针不动。',
}

export function CsPageReplacement(context: CsLabContext) {
  const [algorithm, setAlgorithm] = useState<PageReplacementAlgorithm>('FIFO')
  const [sequence, setSequence] = useState<SequenceId>('os12')
  const [frames, setFrames] = useState<FrameCount>('3')
  const [count, setCount] = useState(0)
  const references = sequence === 'os12' ? os12PageReferences : beladyPageReferences
  const frameCount = Number(frames)
  const { steps } = simulatePageReplacement(references, frameCount, algorithm)
  const current = steps[count - 1]
  const misses = current?.misses ?? 0
  const rate = count ? Number((100 * misses / count).toFixed(1)) : 0
  const rateRelation = count === 0 || (misses * 1000) % count === 0 ? '=' : String.raw`\approx `
  const showPointer = algorithm === 'FIFO' || algorithm === 'CLOCK'
  const columnChunk = Math.ceil(steps.length / Math.ceil(steps.length / 6))
  const panelStarts = Array.from({ length: Math.ceil(steps.length / columnChunk) }, (_, index) => index * columnChunk)
  let currentDescription = '从全空物理帧开始。'
  if (current) {
    const result = current.hit ? `命中帧 ${current.frame}`
      : current.evicted === null ? `缺页，装入空帧 ${current.frame}`
        : `缺页，帧 ${current.frame} 换出页 ${current.evicted}`
    const frameContents = current.frames.map(page => page ?? '空').join('、')
    currentDescription = `访问页 ${current.page}，${result}。帧内依次为 ${frameContents}。`
    if (current.bits) {
      if (current.cleared.length) currentDescription += `清零帧 ${current.cleared.join('、')} 的访问位。`
      currentDescription += `访问位 ${current.bits.join('、')}。`
    }
    if (current.pointer !== null) currentDescription += `指针指向帧 ${current.pointer}。`
  }
  const summary = `${currentDescription} 缺页 ${misses} 次，命中 ${count - misses} 次，缺页率 ${rate}%。`

  return <CsLabShell context={context} prompt="物理帧都满了，下一页应该把谁挤出去？换一种规则又会怎样？"
    formula={count
      ? String.raw`\text{缺页率}=\dfrac{${misses}}{${count}}${rateRelation}${rate}\%`
      : String.raw`\text{缺页次数}=0,\quad \text{已访问次数}=0`}
    summary={summary} onStep={() => setCount(value => Math.min(steps.length, value + 1))} stepDisabled={count === steps.length} onReset={() => setCount(0)}
    controls={<>
      <CsChoice label="页访问序列" value={sequence} options={sequenceOptions} onChange={next => {
        setSequence(next)
        if (next === 'belady') setAlgorithm('FIFO')
        setCount(0)
      }} />
      <CsChoice label="物理帧数" value={frames} options={frameOptions} onChange={next => { setFrames(next); setCount(0) }} />
      <CsChoice label="页面置换算法" value={algorithm} options={algorithmOptions} onChange={next => { setAlgorithm(next); setCount(0) }} />
    </>}>
    <p className="cs-legend">{algorithmHints[algorithm]}</p>
    {sequence === 'belady' && <p className="cs-legend"><strong>同一序列用 FIFO，3 帧缺页 {fifo3} 次，4 帧缺页 {fifo4} 次。</strong></p>}
    {panelStarts.map(start => {
      const rowHeight = 23
      const rowTop = 47
      const pointerY = rowTop + frameCount * rowHeight + 14
      const lastRow = showPointer ? pointerY : pointerY - rowHeight
      const panel = steps.slice(start, start + columnChunk)
      const columnWidth = Math.floor(288 / columnChunk)
      return <CsSvg key={start} title={`页面置换记录，第 ${start + 1} 到 ${start + panel.length} 次访问`}
        description={summary} width={380} height={lastRow + 12}>
        <text className="cs-small" x="9" y="18">访问序号</text>
        <text className="cs-small" x="9" y="39">页号</text>
        {Array.from({ length: frameCount }, (_, frame) => <text key={frame} className="cs-small"
          x="9" y={rowTop + 14 + frame * rowHeight}>帧 {frame}</text>)}
        {showPointer && <text className="cs-small" x="9" y={pointerY}>下一框</text>}
        {panel.map((entry, column) => {
          const index = start + column
          const x = 73 + (column + 0.5) * columnWidth
          const completed = count > index
          const active = count === index + 1
          const resultClass = active ? entry.hit ? ' is-active' : ' is-warn' : ' is-muted'
          return <g key={index}>
            <rect className={`cs-box${resultClass}`} x={x - columnWidth / 2 + 3} y="2" width={columnWidth - 6} height={lastRow + 4} rx="4"
              strokeDasharray={active && !entry.hit ? '4 3' : undefined} />
            <text className="cs-small cs-mono" x={x} y="18" textAnchor="middle">{index + 1}</text>
            <text className="cs-label cs-mono" x={x} y="40" textAnchor="middle">{entry.page}{completed ? entry.hit ? ' ✓' : ' ×' : ''}</text>
            {entry.frames.map((value, frame) => {
              const y = rowTop + rowHeight * frame
              return <g key={frame}>
                <line className="cs-grid" x1={x - columnWidth / 2 + 5} x2={x + columnWidth / 2 - 5} y1={y} y2={y} />
                {active && frame === entry.frame && <rect className="cs-box is-active" x={x - 17} y={y + 2} width="34" height="17" rx="3" />}
                <text className="cs-label cs-mono" x={x} y={y + 15} textAnchor="middle">
                  {completed ? value ?? '—' : '·'}
                  {completed && value !== null && entry.bits && <tspan baselineShift="sub" fontSize="10">{entry.bits[frame]}</tspan>}
                </text>
              </g>
            })}
            {showPointer && <text className="cs-small cs-mono" x={x} y={pointerY} textAnchor="middle">
              {completed ? `▷ ${entry.pointer}` : '·'}
            </text>}
          </g>
        })}
      </CsSvg>
    })}
    <div className="cs-legend"><span>✓ 命中</span><span>× 缺页</span>
      {algorithm === 'CLOCK' && <span>页号下标为访问位</span>}
    </div>
  </CsLabShell>
}
