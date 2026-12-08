import { useId, useState } from 'react'
import { CsChoice, CsLabShell, CsSvg, CsTabs } from './CsLabShell'
import { bubbleSortFrames, ds15SortInput, insertionSortFrames, quickPartitionFrames, sortingPracticeInput } from './sorting-frames'
import type { SortingFrame } from './sorting-frames'
import type { CsLabContext } from './registry'

type Mode = 'quick' | 'insertion'
type Input = 'lecture' | 'practice'
type Comparison = 'insertion' | 'bubble'

const modes = [
  { value: 'quick', label: '快排一趟挖坑' },
  { value: 'insertion', label: '插入排序逐格挪位' },
] as const
const inputs = [
  { value: 'lecture', label: '讲义例题' },
  { value: 'practice', label: '另一组数组' },
] as const
const comparisons = [
  { value: 'insertion', label: '直接插入' },
  { value: 'bubble', label: '冒泡对照' },
] as const

const quickExamples = {
  lecture: quickPartitionFrames(ds15SortInput),
  practice: quickPartitionFrames(sortingPracticeInput),
}
const comparisonExamples = {
  insertion: insertionSortFrames(sortingPracticeInput),
  bubble: bubbleSortFrames(sortingPracticeInput),
}

const baseline = 211
const slotX = (location: number | 'held') => location === 'held' ? 486 : 59 + 83 * location
const shift = (x: number, y: number) => ({ transform: `translate(${x}px, ${y}px)` })

function SortingDiagram({ frame, step, mode }: { frame: SortingFrame; step: number; mode: 'quick' | Comparison }) {
  const arrowId = useId()
  const { cells, held, pointers, ordered, compared, moves, pivotIndex } = frame
  const array = cells.map(card => card?.value ?? '_')
  const bars = cells.flatMap((card, index) => card ? [{ card, location: index as number | 'held' }] : [])
  if (held) bars.push({ card: held, location: 'held' })
  bars.sort((a, b) => a.card.id - b.card.id)
  const title = mode === 'quick' ? '快速排序枢轴与搬位柱状图' : mode === 'insertion' ? '直接插入排序的挪位柱状图' : '冒泡排序的相邻交换柱状图'
  const sharingIndex = pointers && pointers.low === pointers.high

  return <CsSvg title={title} description={`当前数组 ${array.map(value => value === '_' ? '空' : value).join('、')}。${frame.summary}`}
    width={545} height={271} className="cs-sort-svg" data-sorting-step={step}
    data-sorting-array={array.join(',')} data-sorting-pivot-index={pivotIndex}>
    <defs><marker id={arrowId} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto">
      <path d="M0 0L8 4L0 8Z" fill="context-stroke" />
    </marker></defs>
    <path d="M17 211H429" className="cs-axis" />
    {cells.map((card, index) => <g key={index} transform={`translate(${slotX(index)} 0)`}>
      <path d="M0 212v5" className="cs-axis" />
      <rect x="-29" y="74" width="58" height="136" rx="6" className="cs-sort-hole"
        opacity={card === null ? 1 : 0} />
      {card === null && <text y="164" textAnchor="middle" className="cs-label is-secondary">空</text>}
      <text y="237" textAnchor="middle" className="cs-small cs-mono">{index}</text>
    </g>)}
    {mode !== 'bubble' && <g transform={`translate(${slotX('held')} 0)`}>
      <text y="60" textAnchor="middle" className="cs-label is-secondary">{mode === 'quick' ? '暂存枢轴' : '手上的牌'}</text>
      <rect x="-33" y="74" width="66" height="136" rx="7" className="cs-sort-shelf" />
    </g>}
    {bars.map(({ card, location }) => {
      const placedPivot = location !== 'held' && location === pivotIndex
      const isOrdered = location !== 'held' && ordered && location >= ordered[0] && location <= ordered[1]
      const highlighted = location !== 'held' && compared?.includes(location)
      const height = card.value * 16
      const tone = location === 'held' || placedPivot ? 'is-secondary' : isOrdered ? 'is-active' : ''
      return <g key={card.id} style={shift(slotX(location), baseline)}>
        <rect x="-25" y={-height} width="50" height={height} rx="5"
          className={`cs-sort-bar ${tone}${highlighted ? ' is-compared' : ''}`} />
        <text y={-height + 24} textAnchor="middle" className="cs-title cs-mono">{card.value}</text>
      </g>
    })}
    {(moves ?? []).map(({ from, to, value }, index) => {
      const start = slotX(from)
      const end = slotX(to)
      const y = index === 0 ? 72 : 55
      const bend = Math.min(42, Math.abs(start - end) * 0.26)
      return <g key={index}>
        <path d={`M${start} ${y} Q${(start + end) / 2} ${y - bend} ${end} ${y}`}
          markerEnd={`url(#${arrowId})`} className="cs-line is-active" />
        <text x={(start + end) / 2} y={y - bend / 2 - 6} textAnchor="middle" className="cs-small cs-mono is-active">{value}</text>
      </g>
    })}
    {pointers && <>
      <g style={shift(slotX(pointers.low) - (sharingIndex ? 28 : 0), 258)}>
        <text textAnchor="middle" className={`cs-label cs-mono${pointers.scan === 'low' ? ' is-active' : ''}`}>low ↑</text>
      </g>
      <g style={shift(slotX(pointers.high) + (sharingIndex ? 28 : 0), 258)}>
        <text textAnchor="middle" className={`cs-label cs-mono${pointers.scan === 'high' ? ' is-secondary' : ''}`}>high ↑</text>
      </g>
    </>}
    {pivotIndex !== undefined && <text x={slotX(pivotIndex)} y="64" textAnchor="middle" className="cs-label is-secondary">枢轴</text>}
  </CsSvg>
}

export function CsSortingBars(context: CsLabContext) {
  const [mode, setMode] = useState<Mode>(context.lessonId?.endsWith('.ds14') ? 'insertion' : 'quick')
  const [input, setInput] = useState<Input>('lecture')
  const [comparison, setComparison] = useState<Comparison>('insertion')
  const [step, setStep] = useState(0)
  const quick = mode === 'quick'
  const frames = quick ? quickExamples[input] : comparisonExamples[comparison]
  const frame = frames[step]
  const sortingMode = quick ? 'quick' : comparison
  const formula = frame.pointers
    ? [String.raw`\mathtt{low}=${frame.pointers.low},\quad\mathtt{high}=${frame.pointers.high}`,
      frame.pivotIndex === undefined ? String.raw`\mathrm{pivot}=5` : String.raw`\text{枢轴下标}=${frame.pivotIndex}`]
    : String.raw`\text{当前数组}=[${frame.cells.map(card => card?.value ?? '\\square').join(',')}]`

  return <CsLabShell context={context} prompt={quick ? '取出首项后，两个指针怎样轮流填坑？'
    : comparison === 'insertion' ? '手里的牌要插进去，哪些牌只要比较，哪些得挪一格？'
    : '一次只比较相邻两项，每轮结束时哪根柱到了右边？'}
    formula={formula} summary={frame.summary}
    onStep={() => setStep(value => Math.min(value + 1, frames.length - 1))}
    stepDisabled={Boolean(frame.finished)} onReset={() => setStep(0)}>
    <CsTabs label="排序方式" options={modes} value={mode} onChange={value => { setMode(value); setStep(0) }}>
      {quick
        ? <CsChoice label="快排输入" options={inputs} value={input} onChange={value => { setInput(value); setStep(0) }} />
        : <CsChoice label="排序对照" options={comparisons} value={comparison} onChange={value => { setComparison(value); setStep(0) }} />}
      <SortingDiagram frame={frame} step={step} mode={sortingMode} />
      <p className="cs-legend">
        {quick ? <><span><b>low</b> 左指针</span><span><b>high</b> 右指针</span></> : <span><b>绿柱</b> 已排区</span>}
        {sortingMode !== 'bubble' && <span><b>虚框</b> 空位</span>}<span><b>箭头</b> 搬运</span>
      </p>
    </CsTabs>
  </CsLabShell>
}
