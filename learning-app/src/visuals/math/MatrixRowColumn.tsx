import { useState } from 'react'
import { useDemoPlayback } from '../useDemoPlayback'
import { LabShell, LabSvg, useLabMode } from './LabShell'
import { matrixCell, matrixOperands, multiplyMatrices } from './algebra-core'
import type { Index2, Matrix2 } from './algebra-core'
import type { MathLabContext } from './registry'

const indices = [0, 1] as const
const lectureMatrix: Matrix2 = [[1, 2], [3, 5]]
const lectureInverse: Matrix2 = [[-5, 2], [3, -1]]

function matrixTex(matrix: Matrix2) {
  return '\\begin{pmatrix}' + matrix.map(row => row.join('&')).join('\\\\') + '\\end{pmatrix}'
}

function cellLabel(row: Index2, col: Index2) {
  return '第 ' + (row + 1) + ' 行第 ' + (col + 1) + ' 列'
}

function MatrixGrid({ x, label, values, active, onChoose }: {
  x: number
  label: string
  values: Matrix2
  active: (r: Index2, c: Index2) => boolean
  onChoose?: (r: Index2, c: Index2) => void
}) {
  const cellWidth = onChoose ? 62 : 35
  const cellHeight = onChoose ? 62 : 46
  const top = onChoose ? 34 : 50
  const right = 2 * cellWidth + 6
  const bracketHeight = 2 * cellHeight + 4
  return <g transform={'translate(' + x + ',0)'}>
    <text className="lab-label" x={right / 2} y="21" textAnchor="middle">{label}</text>
    <path className="lab-curve" d={'M8 ' + (top - 2) + 'H2v' + bracketHeight + 'h6'
      + 'm' + (right - 14) + ' -' + bracketHeight + 'h6v' + bracketHeight + 'h-6'} />
    {indices.flatMap(row => indices.map(col => {
      const selected = active(row, col)
      const cellX = 4 + col * cellWidth
      const cellY = top + row * cellHeight
      return <g key={row + '/' + col} className={onChoose ? 'lab-matrix-choice' : undefined}
        onClick={onChoose ? () => onChoose(row, col) : undefined}>
        <rect x={cellX + 1} y={cellY + 1} width={cellWidth - 2} height={cellHeight - 2} rx="5"
          fill={selected ? 'var(--lab-fill)' : 'transparent'}
          stroke={selected ? 'var(--lab-primary)' : 'transparent'}
          strokeDasharray={onChoose ? undefined : '4 3'} strokeWidth={selected ? 2 : 1} />
        <text className="lab-label" x={cellX + cellWidth / 2} y={cellY + cellHeight / 2 + 6} textAnchor="middle">{values[row][col]}</text>
      </g>
    }))}
  </g>
}

export function MatrixRowColumn(context: MathLabContext) {
  const selection = useLabMode(context, 'math.l2.q3')
  const [cell, setCell] = useState<readonly [Index2, Index2]>([0, 0])
  const [order, setOrder] = useState<'AB' | 'BA'>('AB')
  const lecture = selection.mode === 'lesson'
  const [leftName, rightName] = lecture ? ['A', 'A⁻¹'] : order.split('')
  const left = lecture ? lectureMatrix : matrixOperands[order === 'AB' ? 'A' : 'B']
  const right = lecture ? lectureInverse : matrixOperands[order === 'AB' ? 'B' : 'A']
  const [row, col] = cell
  const demo = useDemoPlayback({
    intervalMs: 850,
    finished: row === 1 && col === 1,
    onStep: () => setCell(col === 0 ? [row, 1] : [1, 0]),
    onRestart: () => setCell([0, 0]),
  })
  const info = matrixCell(left, right, row, col)
  const values = multiplyMatrices(left, right)
  const resultLabel = lecture ? 'AA⁻¹' : order
  const resultTex = lecture ? 'AA^{-1}' : order
  const cellTex = '\\left(' + resultTex + '\\right)_{' + (row + 1) + (col + 1) + '}'
  const times = info.pairs.map(([a, b]) => a + '\\times ' + (b < 0 ? '(' + b + ')' : b))
  const sum = info.products[0] + (info.products[1] < 0 ? '- ' + -info.products[1] : '+ ' + info.products[1])
  const formula = [
    cellTex + '=' + times.join(' + ') + '=' + sum + '=' + info.total,
    resultTex + '=' + matrixTex(values),
  ]
  const summary = resultLabel + ' 的' + cellLabel(row, col) + '。'
    + info.pairs.map(([a, b], i) => a + ' × ' + b + ' = ' + info.products[i]).join('，')
    + '，相加得 ' + info.total + '。' + (lecture ? '原矩阵乘逆矩阵得到单位矩阵。' : '交换顺序后可逐格比较 AB 与 BA。')
  const reset = () => { setCell([0, 0]); setOrder('AB') }
  const controls = <>
    {!lecture && <div className="cluster" role="group" aria-label="矩阵相乘次序">
      <button type="button" aria-pressed={order === 'AB'} onClick={() => setOrder('AB')}>AB</button>
      <button type="button" aria-pressed={order === 'BA'} onClick={() => setOrder('BA')}>BA</button>
    </div>}
    <div className="cluster" role="group" aria-label="选择结果矩阵的一格">
      {indices.flatMap(r => indices.map(c => <button key={r + '/' + c} type="button"
        aria-label={cellLabel(r, c)} aria-pressed={row === r && col === c} onClick={() => setCell([r, c])}>{r + 1}, {c + 1}</button>))}
    </div>
  </>
  return <LabShell context={context} selection={selection} demo={demo}
    prompt={lecture ? '点结果中的一格。左边取哪一行，右边取哪一列？' : '点同一格，再调换两张表的顺序。乘出来的数变了吗？'}
    formula={formula} summary={summary} controls={controls} onReset={reset} onPresetChange={reset}>
    <LabSvg title="两张矩阵与计算结果" description="虚线框标出参加运算的行和列，实线框标出结果格。"
      width={348} height={172}>
      <MatrixGrid x={7} label={leftName} values={left} active={r => r === row} />
      <text className="lab-label" x="94" y="102" textAnchor="middle">×</text>
      <MatrixGrid x={106} label={rightName} values={right} active={(_, c) => c === col} />
      <text className="lab-label" x="198" y="102" textAnchor="middle">=</text>
      <MatrixGrid x={212} label={resultLabel} values={values} active={(r, c) => r === row && c === col} onChoose={(r, c) => setCell([r, c])} />
    </LabSvg>
  </LabShell>
}
