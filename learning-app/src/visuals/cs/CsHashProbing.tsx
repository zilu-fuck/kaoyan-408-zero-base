import { useState } from 'react'
import { CsLabShell, CsSvg } from './CsLabShell'
import { q1HashTable, traceHashProbing } from './cs-core'
import type { HashOperation, HashSlot } from './cs-core'
import type { CsLabContext } from './registry'

const actions = [
  { id: 'find', label: '查找' }, { id: 'insert', label: '插入' }, { id: 'delete', label: '删除' },
] as const
const operationLabels = { find: '查找', insert: '插入', delete: '删除' } as const

interface HashRun {
  table: readonly HashSlot[]
  operation: HashOperation
  key: number
}

const startingRun: HashRun = { table: q1HashTable, operation: 'find', key: 15 }

export function CsHashProbing(context: CsLabContext) {
  const [run, setRun] = useState(startingRun)
  const [draft, setDraft] = useState('15')
  const [count, setCount] = useState(0)
  const steps = traceHashProbing(run.table, run.operation, run.key)
  const step = steps[count - 1]
  const currentTable = step?.table ?? run.table
  const path = steps.slice(0, count).map(({ index }) => index)
  const draftNumber = Number(draft.trim())
  const isValid = /^-?\d+$/.test(draft.trim()) && Number.isSafeInteger(draftNumber)
  const start = steps[0].index
  const checked = step?.index ?? start
  const note = !step ? `准备${operationLabels[run.operation]} ${run.key}，从槽 ${start} 开始。` : {
    occupied: `槽 ${checked} 的键不同，继续探测。`,
    marked: run.operation === 'insert'
      ? `记下首个删除标记所在的槽 ${step.firstDeleted}，继续查重。`
      : `槽 ${checked} 有删除标记，继续探测。`,
    found: `在槽 ${checked} 找到 ${run.key}。`,
    inserted: `查重完成，槽 ${step.target} 写入 ${run.key}。`,
    removed: `槽 ${checked} 删除 ${run.key}，留下删除标记。`,
    duplicate: `槽 ${checked} 已有 ${run.key}，无需重复插入。`,
    missing: `找不到 ${run.key}。`,
    full: '所有槽位都被占用，插入失败。',
  }[step.result]
  const summary = `${note}${path.length ? ` 探测序列 ${path.join(' → ')}。` : ''}`

  function begin(operation: HashOperation, key: number) {
    setRun({ table: currentTable, operation, key })
    setDraft(String(key))
    setCount(0)
  }

  function reset() {
    setRun(startingRun)
    setDraft('15')
    setCount(0)
  }

  return <CsLabShell context={context} prompt="查找遇到“删”格还能往前走吗？插入时要先查重，再回到哪一格？"
    formula={String.raw`h(${run.key})=${start},\quad h_{${Math.max(0, count - 1)}}=\bigl(${start}+${Math.max(0, count - 1)}\bigr)\bmod ${currentTable.length}=${checked}`}
    summary={summary} onStep={() => setCount(value => Math.min(steps.length, value + 1))} stepDisabled={count === steps.length} onReset={reset}
    controls={<>
      <div className="cs-choices" role="group" aria-label="卷一第 1 题预设">
        <button type="button" onClick={() => begin('find', 15)}>查找 15</button>
        <button type="button" onClick={() => begin('insert', 22)}>插入 22</button>
      </div>
      <div className="cs-input-row" role="group" aria-label="自定义散列操作">
        <label>关键字<input className="cs-text-input" value={draft} inputMode="text" size={11} aria-invalid={!isValid}
          onChange={event => setDraft(event.currentTarget.value)}
          onKeyDown={event => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            if (isValid) begin('find', draftNumber)
          }} /></label>
        {actions.map(({ id, label }) => <button key={id} type="button" disabled={!isValid}
          onClick={() => begin(id, draftNumber)}>{label}</button>)}
      </div>
      {!isValid && <p>请输入整数，范围为 ±{Number.MAX_SAFE_INTEGER}。</p>}
    </>}>
    <CsSvg title="表长为 7 的线性探测表" description={summary} width={420} height={127}>
      {currentTable.map((slot, index) => {
        const x = 8 + index * 58
        const value = slot === null ? '空' : slot === 'deleted' ? '删' : String(slot)
        const current = step?.index === index
        const target = step?.target === index
        const visited = path.includes(index)
        const marked = slot === 'deleted'
        const style = target || current ? ' is-active' : marked ? ' is-warn' : visited ? ' is-secondary' : ''
        return <g key={index} transform={`translate(${x} 0)`}>
          <text className="cs-small cs-mono" x="26" y="20" textAnchor="middle">{index}</text>
          <rect className={`cs-box${style}`} x="0" y="30" width="52" height="48" rx="6"
            strokeDasharray={marked ? '4 3' : undefined} />
          <text className="cs-label cs-mono" x="26" y="59" textAnchor="middle">
            {value.length > 5 ? <><title>{value}</title>{value.slice(0, 4) + '…'}</> : value}
          </text>
          {current && <path className="cs-line is-active" d="M22 88l4-6 4 6Z" />}
          {target && <text className="cs-small" x="26" y="106" textAnchor="middle">{step.result === 'inserted' ? '写入' : step.result === 'removed' ? '删除' : '同键'}</text>}
        </g>
      })}
    </CsSvg>
    <div className="cs-legend">
      <span>探测序列 <strong>{path.join(' → ') || '等待开始'}</strong></span>
      {run.operation === 'insert' && step?.firstDeleted != null && <span>首个删除标记 <strong>槽 {step.firstDeleted}</strong></span>}
    </div>
  </CsLabShell>
}
