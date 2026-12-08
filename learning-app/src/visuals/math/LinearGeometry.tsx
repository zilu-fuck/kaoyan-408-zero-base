import { useId, useState } from 'react'
import { useDemoPlayback } from '../useDemoPlayback'
import { createPlot, LabAxes, LabRange, LabShell, LabSvg, LabTabs, useLabMode } from './LabShell'
import type { LabPlot } from './LabShell'
import type { Matrix2, Vector2 } from './algebra-core'
import {
  dependenceFrame, dependenceStartAngle, determinantFrame, determinantPresets,
  quadraticExtent, quadraticFrame, quadraticPresets, quadraticSweepAt, quadraticSweepDuration,
} from './linear-geometry-frames'
import type { DeterminantPreset } from './linear-geometry-frames'
import type { MathLabContext } from './registry'
import './animated-demos.css'

const modes = [
  { value: 'determinant', label: '行列式看面积' },
  { value: 'dependence', label: '线性相关看共线' },
  { value: 'quadratic', label: '二次型看等高线' },
] as const
type LinearMode = typeof modes[number]['value']
type DeterminantFrame = ReturnType<typeof determinantFrame>
type DependenceFrame = ReturnType<typeof dependenceFrame>
type QuadraticFrame = ReturnType<typeof quadraticFrame>

const determinantPlot = createPlot(-1.8, 4.2, -.64, 3.36, 452, 324, 34)
const dependencePlot = createPlot(-2.02, 4.98, -1.61, 3.14, 456, 330, 32)
const contourPlot = createPlot(-quadraticExtent, quadraticExtent, -quadraticExtent, quadraticExtent, 290, 290, 22)
const unitSquare = [[0, 0], [1, 0], [1, 1], [0, 1]] as const
const green = 'var(--lab-primary)'
const rust = 'var(--lab-secondary)'
const ink = 'var(--lab-ink)'

const orientationLabels = { preserved: '方向保留', reversed: '方向翻转', collapsed: '面积变成 0' } as const
const quadraticLabels = {
  'positive-definite': '正定（碗底）',
  'negative-definite': '负定（倒扣的碗）',
  'positive-semidefinite': '半正定（水槽）',
  'negative-semidefinite': '半负定（倒扣的水槽）',
  indefinite: '不定（马鞍）',
  zero: '全零（平面）',
} as const

function formatReading(value: number, digits = 3) {
  const display = Number(value.toFixed(digits))
  if (display === 0 && value !== 0) return value.toPrecision(2)
  return String(display)
}

function texReading(value: number, digits = 3) {
  const reading = formatReading(value, digits)
  const [mantissa, exponent] = reading.split('e')
  const tex = exponent === undefined ? mantissa : `${mantissa}\\times 10^{${Number(exponent)}}`
  return `${Number(reading) === value ? '=' : '\\approx'} ${tex}`
}

function matrixTex(matrix: Matrix2) {
  return '\\begin{pmatrix}' + matrix.map(row => row.join('&')).join('\\\\') + '\\end{pmatrix}'
}

function plotPoints(plot: LabPlot, points: readonly Vector2[]) {
  return points.map(([x, y]) => `${plot.x(x).toFixed(2)},${plot.y(y).toFixed(2)}`).join(' ')
}

function ArrowMarker({ id, color }: { id: string; color: string }) {
  return <marker id={id} viewBox="0 0 9 9" refX="9" refY="4.5"
    markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto">
    <path d="M0 0 9 4.5 0 9 2.3 4.5Z" fill={color} />
  </marker>
}

function VectorArrow({ plot, vector, marker, color, weight = 3 }: {
  plot: LabPlot; vector: Vector2; marker: string; color: string; weight?: number
}) {
  const [x, y] = vector
  if (x === 0 && y === 0) return null
  return <line x1={plot.x(0)} y1={plot.y(0)} x2={plot.x(x)} y2={plot.y(y)}
    stroke={color} strokeWidth={weight} strokeLinecap="round" markerEnd={`url(#${marker})`} />
}

function LegendLine({ x, y, className, label }: { x: number; y: number; className: string; label: string }) {
  return <g>
    <path d={`M${x} ${y}h26`} className={className} />
    <text x={x + 34} y={y + 5} className="lab-label">{label}</text>
  </g>
}

function DeterminantDiagram({ frame }: { frame: DeterminantFrame }) {
  const marker = useId()
  const { t, area, orientation, vectors, vertices } = frame
  const tone = orientation === 'reversed' ? rust : orientation === 'collapsed' ? ink : green
  const fill = orientation === 'reversed' ? 'lab-demo-rust-fill' : 'lab-demo-accent-fill'
  return <LabSvg width={452} height={355} className="lab-demo-svg" title="一个单位方格的面积变化"
    description="虚线是原来的单位方格。实线箭头是变换后相邻的两条边。绿表示方向保留，橙红表示翻转，压成线时面积为零。"
    data-demo-frame={t.toFixed(2)} data-linear-state={orientation}>
    <defs><ArrowMarker id={marker} color={tone} /></defs>
    <g transform="translate(0 20)">
      <LabAxes plot={determinantPlot} xTicks={[-1, 1, 2, 3, 4]} yTicks={[1, 2, 3]} />
      <polygon points={plotPoints(determinantPlot, vertices)} className={fill}
        stroke={tone} strokeWidth="2.4" strokeLinejoin="round" />
      <polygon points={plotPoints(determinantPlot, unitSquare)} className="lab-guide" />
      {vectors.map((vector, index) => <VectorArrow key={index} plot={determinantPlot} vector={vector}
        marker={marker} color={tone} weight={index === 0 ? 4 : 2.7} />)}
    </g>
    <text x="25" y="24" className="lab-label">当前面积 {formatReading(area)}</text>
    <text x="427" y="24" textAnchor="end" className="lab-label" style={{ fill: tone }}>{orientationLabels[orientation]}</text>
    <LegendLine x={34} y={328} className="lab-guide" label="原单位方格" />
    <rect x="238" y="319" width="24" height="18" rx="3" className={fill} stroke={tone} strokeWidth="2" />
    <text x="272" y="334" className="lab-label">变形后的方格</text>
  </LabSvg>
}

function DependenceDiagram({ frame }: { frame: DependenceFrame }) {
  const fixedMarker = useId()
  const rotatingMarker = useId()
  const { x, y } = dependencePlot
  const { angle, area, rank, vectors, vertices } = frame
  const startAngle = Math.atan2(vectors[0][1], vectors[0][0])
  const angleArc: Vector2[] = Array.from({ length: 25 }, (_, index) => {
    const phase = startAngle + angle * Math.PI / 180 * index / 24
    return [.72 * Math.cos(phase), .72 * Math.sin(phase)]
  })
  return <LabSvg width={456} height={355} className="lab-demo-svg" title="两根箭头张出的平面"
    description="绿色箭头固定。橙红箭头绕原点转动。两根箭头在同一条虚线上时，平行四边形的面积为零，只能张成一条线。"
    data-demo-frame={angle.toFixed(1)} data-linear-state={rank === 1 ? 'collinear' : 'independent'}>
    <defs>
      <ArrowMarker id={fixedMarker} color={green} />
      <ArrowMarker id={rotatingMarker} color={rust} />
    </defs>
    <g transform="translate(0 20)">
      <LabAxes plot={dependencePlot} xTicks={[-2, -1, 1, 2, 3, 4]} yTicks={[-1, 1, 2, 3]} />
      <polygon points={plotPoints(dependencePlot, vertices)} className="lab-demo-accent-fill"
        stroke={green} strokeWidth="1.9" strokeLinejoin="round" />
      <line x1={x(-1.98)} y1={y(-.99)} x2={x(4.7)} y2={y(2.35)} className="lab-guide" />
      {angle > 0 && <polyline points={plotPoints(dependencePlot, angleArc)} className="lab-guide" />}
      <VectorArrow plot={dependencePlot} vector={vectors[0]} marker={fixedMarker} color={green} weight={4.4} />
      <VectorArrow plot={dependencePlot} vector={vectors[1]} marker={rotatingMarker} color={rust} />
    </g>
    <text x="25" y="24" className="lab-label">张开的面积 {formatReading(area)}</text>
    <text x="431" y="24" textAnchor="end" className="lab-label" style={{ fill: green }}>
      {rank === 1 ? '共线 · 秩 1' : '张成平面 · 秩 2'}
    </text>
    <LegendLine x={34} y={328} className="lab-curve" label="固定 v₁" />
    <LegendLine x={175} y={328} className="lab-accent" label="转动 v₂" />
    <LegendLine x={309} y={328} className="lab-guide" label="v₁ 所在直线" />
  </LabSvg>
}

function QuadraticDiagram({ frame }: { frame: QuadraticFrame }) {
  const clip = useId()
  const { x, y, xMin, xMax, yMin, yMax } = contourPlot
  const { coefficients: [lambda1, lambda2], kind, contours, zeroLines, regions } = frame
  return <LabSvg width={452} height={337} className="lab-demo-svg lab-quadratic-svg" title="二次型的等高线和零线"
    description="从上方看二次型的高度。同一条线上的高度一样。绿色是正高度，橙红色是负高度，虚线或原点标记零高度。"
    data-demo-frame={`${lambda1.toFixed(2)},${lambda2.toFixed(2)}`} data-linear-state={kind}>
    <text x="25" y="26" className="lab-label">从上往下看高度</text>
    <text x="427" y="26" className="lab-label" textAnchor="end">{quadraticLabels[kind]}</text>
    <g transform="translate(18 33)">
      <defs>
        <clipPath id={clip}><rect x={x(xMin)} y={y(yMax)} width={x(xMax) - x(xMin)} height={y(yMin) - y(yMax)} /></clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        {regions.map(({ sign, points }, index) => <polygon key={index} points={plotPoints(contourPlot, points)}
          className={sign > 0 ? 'lab-demo-accent-fill' : 'lab-demo-rust-fill'} opacity=".58" />)}
        {zeroLines.map((line, index) => <polyline key={index}
          points={plotPoints(contourPlot, line)} className="lab-guide" />)}
        {contours.map(({ level, paths }) => <g key={level}>
          {paths.map((points, index) => <polyline key={index} points={plotPoints(contourPlot, points)}
            className={level > 0 ? 'lab-curve' : 'lab-accent'} />)}
        </g>)}
      </g>
      <LabAxes plot={contourPlot} xTicks={[-2, -1, 1, 2]} yTicks={[-2, -1, 1, 2]} />
      {kind !== 'zero' && <circle cx={x(0)} cy={y(0)} r="4.4" fill={ink} stroke="var(--paper)" strokeWidth="1.4" />}
    </g>
    <g opacity={lambda1 > 0 || lambda2 > 0 ? 1 : .45}>
      <LegendLine x={317} y={122} className="lab-curve" label="高于零" />
    </g>
    <g opacity={lambda1 < 0 || lambda2 < 0 ? 1 : .45}>
      <LegendLine x={317} y={165} className="lab-accent" label="低于零" />
    </g>
    {zeroLines.length > 0 ? <LegendLine x={317} y={208} className="lab-guide" label="零高度" />
      : <g>
        {kind !== 'zero' && <circle cx="330" cy="208" r="4.4" fill={ink} />}
        <text x="351" y="213" className="lab-label">{kind === 'zero' ? '全是零' : '零高度'}</text>
      </g>}
  </LabSvg>
}

function quadraticSummary(frame: QuadraticFrame) {
  const [lambda1] = frame.coefficients
  const valley = lambda1 === 0 ? 'x 轴' : 'y 轴'
  switch (frame.kind) {
    case 'positive-definite': return '一圈圈椭圆围着碗底。原点的高度是 0，朝任何方向离开原点都会上坡。'
    case 'negative-definite': return '碗倒过来了。原点是唯一的最高点，朝任何方向离开原点都会下坡。'
    case 'positive-semidefinite': return `等高线成了平行线。沿 ${valley} 一直走，高度都等于 0，像一条平平的槽底。`
    case 'negative-semidefinite': return `沿 ${valley} 走，高度保持为 0。偏离这条线就会下坡，像倒扣的水槽。`
    case 'indefinite': return '沿绿色方向走会上坡，沿橙红方向走会下坡。两条虚线上的高度正好是 0。'
    case 'zero': return '两个系数都等于 0。走到哪里，高度都一直等于 0。'
  }
}

function lessonMode(lessonId?: string): LinearMode {
  if (lessonId === 'math.linear.s04') return 'dependence'
  if (lessonId === 'math.linear.s07') return 'quadratic'
  return 'determinant'
}

export function LinearGeometry(context: MathLabContext) {
  const selection = useLabMode(context)
  const [mode, setMode] = useState(() => lessonMode(context.lessonId))
  const [preset, setPreset] = useState<DeterminantPreset>('shear')
  const [progress, setProgress] = useState(0)
  const [angle, setAngle] = useState(dependenceStartAngle)
  const [coefficients, setCoefficients] = useState<Vector2>(quadraticPresets.bowl.coefficients)
  const [quadraticTime, setQuadraticTime] = useState<number | null>(null)
  const [first, second] = quadraticTime === null ? coefficients : quadraticSweepAt(quadraticTime)
  const liveCoefficients = [Number(first.toFixed(2)), Number(second.toFixed(2))] as const

  function restart() {
    if (mode === 'determinant') setProgress(0)
    if (mode === 'dependence') setAngle(dependenceStartAngle)
    if (mode === 'quadratic') setQuadraticTime(0)
  }

  const playback = useDemoPlayback({
    intervalMs: 32,
    reducedMotionIntervalMs: 240,
    finished: mode === 'determinant' ? progress === 1 : mode === 'dependence' ? angle === 0 : quadraticTime === quadraticSweepDuration,
    onRestart: restart,
    onStep: elapsed => {
      if (mode === 'determinant') setProgress(value => Math.min(1, value + elapsed / 3400))
      if (mode === 'dependence') setAngle(value => Math.max(0, value - elapsed * dependenceStartAngle / 3400))
      if (mode === 'quadratic') setQuadraticTime(value => Math.min(quadraticSweepDuration, (value ?? 0) + elapsed))
    },
  })

  function setQuadratic(next: Vector2) {
    setCoefficients(next)
    setQuadraticTime(null)
  }

  function reset() {
    if (mode === 'quadratic') setQuadratic(quadraticPresets.bowl.coefficients)
    else restart()
    if (mode === 'determinant') setPreset('shear')
  }

  const demo = { ...playback, onToggle: () => {
    if (mode === 'quadratic' && quadraticTime === null) setQuadraticTime(0)
    playback.onToggle()
  } }

  let prompt, formula, summary, controls, diagram
  if (mode === 'determinant') {
    const frame = determinantFrame(preset, progress)
    const { area, determinant, orientation } = frame
    prompt = '把单位方格推一推。看哪种变形能铺开、翻面，或者挤成一条线。'
    formula = [
      `A=${matrixTex(determinantPresets[preset].matrix)}`,
      'A_t=(1-t)I+tA',
      `\\det A_t${texReading(determinant)}`,
      `S=|\\det A_t|${texReading(area)}`,
    ]
    summary = orientation === 'collapsed' ? '方格挤成一条线，面积刚好等于 0。'
      : `原方格的面积是 1。现在面积约为 ${formatReading(area)}，${orientation === 'reversed' ? '方格翻面了，行列式带负号。' : '方格方向保持，行列式带正号。'}`
    controls = <>
      <div className="lab-switch" role="group" aria-label="矩阵预设">
        {(Object.keys(determinantPresets) as DeterminantPreset[]).map(key => <button key={key} type="button"
          aria-pressed={preset === key} onClick={() => { setPreset(key); setProgress(0) }}>{determinantPresets[key].label}</button>)}
      </div>
      <LabRange label="变形进度 t" min={0} max={1} step={.01} value={Number(progress.toFixed(2))} onChange={setProgress} />
    </>
    diagram = <DeterminantDiagram frame={frame} />
  } else if (mode === 'dependence') {
    const frame = dependenceFrame(angle)
    prompt = '转动橙红箭头。两根箭头离同一条线越近，夹在中间的面积会怎样？'
    formula = [
      'v_1=(2,1)',
      `\\alpha${texReading(angle, 1)}^\\circ`,
      `S=|\\det(v_1,v_2)|${texReading(frame.area)}`,
      `\\operatorname{rank}(v_1,v_2)=${frame.rank}`,
    ]
    if (frame.rank === 1) formula.push(`v_2=${angle === 180 ? '-' : ''}\\tfrac34v_1`)
    summary = frame.rank === 1 ? '线性相关。橙红箭头是绿色箭头的倍数，只能张成一条线。'
      : `线性无关。两根箭头张出的面积约为 ${formatReading(frame.area)}，两个方向可以铺满平面。`
    controls = <LabRange label="两根箭头的夹角 α（度）" min={0} max={180} step={.1}
      value={Number(angle.toFixed(1))} onChange={setAngle} />
    diagram = <DependenceDiagram frame={frame} />
  } else {
    const frame = quadraticFrame(...liveCoefficients)
    const [lambda1, lambda2] = liveCoefficients
    prompt = '同一条等高线上的点一样高。把一个系数拨过 0，看看碗底怎样变成水槽和马鞍。'
    formula = ['q(x,y)=\\lambda_1 x^2+\\lambda_2 y^2', `\\lambda_1=${lambda1},\\quad\\lambda_2=${lambda2}`]
    summary = quadraticSummary(frame)
    controls = <>
      <div className="lab-switch" role="group" aria-label="二次型预设">
        {Object.values(quadraticPresets).map(({ label, coefficients: next }) => <button type="button" key={label}
          aria-pressed={liveCoefficients[0] === next[0] && liveCoefficients[1] === next[1]}
          onClick={() => setQuadratic(next)}>{label}</button>)}
      </div>
      <LabRange label="λ₁" min={-2} max={3} step={.01} value={lambda1} onChange={value => setQuadratic([value, lambda2])} />
      <LabRange label="λ₂" min={-2} max={3} step={.01} value={lambda2} onChange={value => setQuadratic([lambda1, value])} />
    </>
    diagram = <QuadraticDiagram frame={frame} />
  }

  return <LabShell context={context} selection={selection} prompt={prompt} formula={formula} summary={summary}
    controls={controls} onReset={reset} demo={demo}>
    <LabTabs label="线代几何演示" value={mode} options={modes} onChange={next => {
      playback.pause()
      setMode(next)
    }}>{diagram}</LabTabs>
  </LabShell>
}
