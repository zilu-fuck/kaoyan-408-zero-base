import { useId, useState } from 'react'
import { LabAxes, LabRange, LabShell, LabSvg, createPlot, useLabMode, useLabSweep, useSvgDrag } from './LabShell'
import { eigenAction, eigenPresets } from './algebra-core'
import type { Matrix2, Vector2 } from './algebra-core'
import type { MathLabContext } from './registry'

const radians = Math.PI / 180

function angleOf([x, y]: Vector2) {
  const angle = Math.atan2(y, x) / radians
  return angle < 0 ? 360 + angle : angle
}

function unitAt(degrees: number): Vector2 {
  switch (degrees) {
    case 0: case 360: return [1, 0]
    case 90: return [0, 1]
    case 180: return [-1, 0]
    case 270: return [0, -1]
    default: return [Math.cos(degrees * radians), Math.sin(degrees * radians)]
  }
}

function matrixTex(matrix: Matrix2) {
  return '\\begin{pmatrix}' + matrix.map(row => row.join('&')).join('\\\\') + '\\end{pmatrix}'
}

function vectorTex([x, y]: Vector2) { return '\\binom{' + x + '}{' + y + '}' }
function directionLabel(direction: Vector2) { return '(' + direction.join(', ') + ')' }

function VectorArrow({ plot, vector, marker, className }: {
  plot: ReturnType<typeof createPlot>; vector: Vector2; marker: string; className: string
}) {
  return <line className={className} x1={plot.x(0)} y1={plot.y(0)} x2={plot.x(vector[0])} y2={plot.y(vector[1])}
    markerEnd={'url(#' + marker + ')'} />
}

function AngleGuide({ plot, input, result }: { plot: ReturnType<typeof createPlot>; input: Vector2; result: Vector2 }) {
  const cross = input[0] * result[1] - input[1] * result[0]
  const dot = input[0] * result[0] + input[1] * result[1]
  const start = Math.atan2(input[1], input[0])
  const delta = Math.atan2(cross, dot)
  const radius = plot.xMax * .35
  const arc = Array.from({ length: 25 }, (_, i) => {
    const a = start + delta * i / 24
    return plot.x(radius * Math.cos(a)) + ',' + plot.y(radius * Math.sin(a))
  }).join(' ')
  return <polyline className="lab-guide" points={arc} strokeWidth="2" fill="none" />
}

export function Eigenvector(context: MathLabContext) {
  const selection = useLabMode(context, 'math.l2.q14')
  const scenario = selection.mode === 'lesson' ? 'lesson' : selection.questionId === 'math.l2.q16' ? 'q16' : 'q14'
  const { matrix, directions } = eigenPresets[scenario]
  const [degrees, setDegrees] = useState(32)
  const [snap, setSnap] = useState<Vector2>()
  const [steps, setSteps] = useState(1)
  const [progress, setProgress] = useState(1)
  const demo = useLabSweep({ value: progress, onChange: setProgress, start: 0, end: 1, step: .01, unitsPerSecond: .4 })
  const power = scenario === 'q16' ? steps : 1
  const direction = snap ?? unitAt(degrees)
  const { unit, transformed, eigenvalue, multiplier, angle, power: powerMatrix } = eigenAction(matrix, direction, power)
  const animatedVector: Vector2 = [
    (1 - progress) * unit[0] + progress * transformed[0],
    (1 - progress) * unit[1] + progress * transformed[1],
  ]
  const marker = useId()
  const aimPlot = createPlot(-1.22, 1.22, -1.22, 1.22, 200, 200, 18)
  // Choose readable integer ticks, and state each scale on the plot.
  const tick = Math.max(1, Math.ceil(multiplier / 3))
  const imageMax = 3.3 * tick
  const imagePlot = createPlot(-imageMax, imageMax, -imageMax, imageMax, 200, 200, 18)
  const aimOffset = 5
  const imageOffset = 215
  const topOffset = 22
  function snapTo(v: Vector2) {
    setProgress(1)
    setSnap(v)
    setDegrees(Math.round(angleOf(v)))
  }
  function aim(degrees: number) {
    setProgress(1)
    setSnap(undefined)
    setDegrees(degrees)
  }
  const drag = useSvgDrag((point) => {
    const origin = aimPlot.math({ x: point.x - aimOffset, y: point.y - topOffset })
    if (Math.hypot(origin.x, origin.y) < .12) return
    const degrees = Math.round(angleOf([origin.x, origin.y]))
    const close = directions.find(v => Math.abs((degrees - angleOf(v) + 540) % 360 - 180) <= 3)
    if (close) snapTo(close)
    else aim(degrees % 360)
  })
  const reset = () => { aim(32); setSteps(1) }
  const operator = power === 1 ? 'A' : 'A^{' + power + '}'
  const angleDegrees = angle === null ? null : angle / radians
  const theta = snap ? Math.atan2(snap[1], snap[0]) : degrees * radians
  const lengthOfSnap = snap && snap[0] ** 2 + snap[1] ** 2
  const initial = snap
    ? (lengthOfSnap === 1 ? '' : '\\frac{1}{\\sqrt{' + lengthOfSnap + '}}') + vectorTex(snap)
    : '\\binom{\\cos(' + degrees + '^\\circ)}{\\sin(' + degrees + '^\\circ)}'
  const matrixLabel = scenario === 'q16' && power > 1 ? operator + '=' + matrixTex(powerMatrix) : 'A=' + matrixTex(matrix)
  const angleLine = angleDegrees === null ? '\\text{无夹角}' : '\\angle(v,' + operator + 'v)' + (eigenvalue !== null
    ? '=' + (eigenvalue < 0 && power % 2 === 1 ? '180' : '0') + '^\\circ'
    : '\\approx ' + angleDegrees.toFixed(1) + '^\\circ')
  const identity = eigenvalue !== null ? operator + 'v=' + (eigenvalue ** power === 1 ? '' : eigenvalue ** power) + 'v'
    : operator + 'v=' + matrixTex(powerMatrix) + 'v'
  const formula = [matrixLabel + ',\\quad v=' + initial, identity + ',\\quad ' + angleLine]
  const angleText = angleDegrees === null ? '无夹角' : '夹角 ' + (eigenvalue !== null ? Math.round(angleDegrees) : '约 ' + angleDegrees.toFixed(1)) + '°'
  const directionText = snap ? '方向 ' + directionLabel(snap) : '方向角 ' + degrees + '°'
  const summary = directionText + '，' + angleText + '。倍率 ' + (eigenvalue !== null
    ? multiplier + '，这是特征方向。'
    : '约 ' + multiplier.toFixed(2) + '，这是输出长度与单位输入长度的比。')
  const controls = <>
    <LabRange label="方向角（度）" min={0} max={360} step={1} value={degrees} onChange={aim} />
    <div className="cluster" role="group" aria-label="吸附特征方向">
      {directions.map(v => <button key={directionLabel(v)} type="button" aria-pressed={snap === v}
        onClick={() => snapTo(v)}>{directionLabel(v)}</button>)}
    </div>
    {scenario === 'q16' && <LabRange label="连续作用次数 k" min={1} max={5} step={1} value={steps}
      onChange={value => { setProgress(1); setSteps(value) }} />}
  </>
  return <LabShell context={context} selection={selection} demo={demo} prompt="转动左边的箭头。在哪些方向，右边的箭头只变长度？"
    formula={formula} summary={summary} controls={controls} onReset={reset} onPresetChange={reset}>
    <LabSvg title="旋转输入向量观察矩阵的作用" description="左图单位圆上的实线箭头为输入。右图虚线指示输入方向，实线箭头为输出。输出坐标轴可换比例。"
      width={420} height={248} {...drag.svg}>
      <defs>
        <marker id={marker + '-input'} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0,0L8,4L0,8Z" fill="var(--lab-primary)" />
        </marker>
        <marker id={marker + '-output'} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0,0L8,4L0,8Z" fill="var(--lab-secondary)" />
        </marker>
      </defs>
      <text className="lab-label" x="105" y="17" textAnchor="middle">输入 v</text>
      <text className="lab-label" x="315" y="17" textAnchor="middle">{power === 1 ? '输出 Av' : '输出 A' + ['','¹','²','³','⁴','⁵'][power] + 'v'}</text>
      <line className="lab-guide" x1="210" x2="210" y1="28" y2="224" />
      <g transform={'translate(' + aimOffset + ',' + topOffset + ')'}>
        <LabAxes plot={aimPlot} xTicks={[-1, 1]} yTicks={[-1, 1]} />
        <circle className="lab-guide" cx={aimPlot.x(0)} cy={aimPlot.y(0)} r={aimPlot.x(1) - aimPlot.x(0)} fill="none" />
        <VectorArrow plot={aimPlot} vector={unit} className="lab-curve" marker={marker + '-input'} />
        <circle className={eigenvalue !== null ? 'lab-point' : 'lab-open-point'} cx={aimPlot.x(unit[0])} cy={aimPlot.y(unit[1])} r="6" />
        <circle className="lab-hit lab-handle" cx={aimPlot.x(unit[0])} cy={aimPlot.y(unit[1])} r="6" {...drag.handle('direction')} />
      </g>
      <g transform={'translate(' + imageOffset + ',' + topOffset + ')'}>
        <LabAxes plot={imagePlot} xTicks={[-3 * tick, -tick, tick, 3 * tick]} yTicks={[-tick, tick]} />
        <VectorArrow plot={imagePlot} vector={[imageMax * .91 * Math.cos(theta), imageMax * .91 * Math.sin(theta)]}
          className="lab-guide" marker={marker + '-input'} />
        <AngleGuide plot={imagePlot} input={unit} result={animatedVector} />
        <VectorArrow plot={imagePlot} vector={animatedVector} className="lab-accent" marker={marker + '-output'} />
      </g>
      <text className="lab-note" x="105" y="238" textAnchor="middle">圆半径 1</text>
      <text className="lab-note" x="315" y="238" textAnchor="middle">{progress === 1 ? angleText : `移动到输出 ${Math.round(progress * 100)}%`}</text>
    </LabSvg>
  </LabShell>
}
