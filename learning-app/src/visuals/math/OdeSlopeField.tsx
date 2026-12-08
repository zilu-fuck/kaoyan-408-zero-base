import { useState } from 'react'
import { useDemoPlayback } from '../useDemoPlayback'
import { advanceSweep, createPlot, curvePath, LabAxes, LabRange, LabShell, LabSvg, LabTabs, useLabMode } from './LabShell'
import { secondOrderCases, secondOrderFrame, secondOrderMaxX, secondOrderValue, slopeFieldFrame,
  slopeFieldMaxX, slopeFieldTicks, slopeFieldValue } from './ode-frames'
import type { SecondOrderKind } from './ode-frames'
import type { MathLabContext } from './registry'
import './animated-demos.css'

type OdeMode = 'slope-field' | 'second-order'
const modes: readonly { value: OdeMode; label: string }[] = [
  { value: 'slope-field', label: '一阶斜率场水流' },
  { value: 'second-order', label: '二阶特征根三种解曲线' },
]

const startHeights = [-1, 0, 1, 2, 3]
const familyHeights = [-1, 1, 3]
const caseOptions = [
  { value: 'real', label: '不等实根', summary: '两个根都在实轴上，曲线一路降向 0。' },
  { value: 'repeated', label: '相等重根', summary: '两个根叠在同一点，曲线也一路降向 0。' },
  { value: 'complex', label: '共轭复根', summary: '两个根在实轴上下一样远，曲线边上下摆动，边靠近 0。' },
] as const satisfies readonly { value: SecondOrderKind; label: string; summary: string }[]

const fieldPlot = createPlot(0, slopeFieldMaxX, -1.5, 3.5, 480, 280, 39)
const solutionPlot = createPlot(0, secondOrderMaxX, -0.72, 1.15, 322, 280, 38)
const rootPlot = createPlot(-2.65, .55, -2.6, 2.6, 132, 192, 18)

const fieldArrows = slopeFieldTicks.map(({ x, y, slope }) => {
  const dx = fieldPlot.x(1) - fieldPlot.x(0)
  const dy = (fieldPlot.y(1) - fieldPlot.y(0)) * slope
  const angle = Math.atan2(dy, dx) * 180 / Math.PI
  return { x: fieldPlot.x(x), y: fieldPlot.y(y), angle }
})

const familyCurves = familyHeights.map(height => ({
  height,
  path: curvePath(fieldPlot, x => slopeFieldValue(height, x), 0, slopeFieldMaxX),
}))

function SlopeFieldDiagram({ initialHeight, frame }: { initialHeight: number; frame: ReturnType<typeof slopeFieldFrame> }) {
  const { x, y } = fieldPlot
  return <LabSvg width={480} height={310} className="lab-demo-svg" title="小纸船沿着斜率箭头走"
    description="每个箭头都指向当地的坡度。小纸船从选中的高度出发，沿着解曲线向右走，逐渐靠近高度为 1 的水平线。"
    data-demo-frame={frame.x.toFixed(2)}>
    <LabAxes plot={fieldPlot} xTicks={[1, 2, 3, 4]} yTicks={[-1, 2, 3]} />
    <g fill="none" stroke="var(--muted)" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" opacity=".63" aria-hidden="true">
      {fieldArrows.map(arrow => <path key={`${arrow.x}/${arrow.y}`} d="M-9 0h18m-4-3 4 3-4 3"
        transform={`translate(${arrow.x} ${arrow.y}) rotate(${arrow.angle})`} />)}
    </g>
    {familyCurves.map(({ height, path }) => <path key={height} d={path}
      className={height === 1 ? 'lab-guide' : 'lab-curve'} opacity={height === 1 ? 1 : .35} />)}
    {frame.x > 0 && <path className="lab-curve" d={curvePath(fieldPlot, xValue => slopeFieldValue(initialHeight, xValue), 0, frame.x)} />}
    <g transform={`translate(${x(frame.x)} ${y(frame.y)})`}>
      <path d="M-12-9H12l-5 6H-7ZM-7-9l5-7 8 7" className="lab-demo-cart" strokeLinejoin="round" />
      <circle r="5.5" className="lab-demo-moving-point" />
    </g>
    <path d="M39 283h22m-4-3 4 3-4 3" stroke="var(--muted)" strokeWidth="1.35" fill="none" />
    <text x="69" y="288" className="lab-note" style={{ fontSize: 16 }}>水流方向</text>
    <path d="M162 283h22" className="lab-guide" />
    <text x="192" y="288" className="lab-note" style={{ fontSize: 16 }}>平水位 y = 1</text>
    <path d="M326 283h22" className="lab-curve" />
    <text x="356" y="288" className="lab-note" style={{ fontSize: 16 }}>纸船走过的路</text>
  </LabSvg>
}

function RootPlane({ frame }: { frame: ReturnType<typeof secondOrderFrame> }) {
  const { x, y, xMin, xMax, yMin, yMax } = rootPlot
  const roots = frame.discriminant === 0 ? frame.roots.slice(0, 1) : frame.roots
  const symbol = frame.discriminant === 0 ? '=' : frame.discriminant > 0 ? '>' : '<'
  return <g transform="translate(327 31)">
    <rect width="134" height="224" rx="11" fill="var(--surface)" stroke="var(--line)" />
    <text x="67" y="25" textAnchor="middle" className="lab-label" style={{ fontSize: 18 }}>特征根</text>
    <g transform="translate(0 22)">
      <path className="lab-axis" d={`M${x(xMin)} ${y(0)}H${x(xMax) + 4}m-4-3 4 3-4 3
        M${x(0)} ${y(yMin)}V${y(yMax)}m-3 4 3-4 3 4`} />
      <text x="125" y={y(0) + 21} textAnchor="end" className="lab-note">实</text>
      <text x={x(0) - 9} y={y(yMax) + 8} textAnchor="end" className="lab-note">虚</text>
      {[-2, -1].map(tick => <g key={tick}>
        <path className="lab-axis" d={`M${x(tick)} ${y(0) - 3}v6`} />
        <text x={x(tick)} y={y(0) + 21} textAnchor="middle" className="lab-tick">{tick}</text>
      </g>)}
      {roots.map(root => <g key={`${root.real}/${root.imaginary}`}>
        {root.imaginary !== 0 && <>
          <line x1={x(root.real)} x2={x(root.real)} y1={y(0)} y2={y(root.imaginary)} className="lab-guide" />
          <text x={x(root.real) - 12} y={y(root.imaginary) + 5} textAnchor="end" className="lab-note">{root.imaginary}i</text>
        </>}
        {frame.discriminant === 0 && <>
          <circle cx={x(root.real)} cy={y(0)} r="9" fill="none" stroke="var(--lab-primary)" />
          <text x={x(root.real)} y={y(0) - 17} textAnchor="middle" className="lab-note">×2</text>
        </>}
        <circle cx={x(root.real)} cy={y(root.imaginary)} r="5.5" className="lab-point" />
      </g>)}
    </g>
    <text x="67" y="211" textAnchor="middle" className="lab-label" style={{ fontSize: 18 }}>Δ {symbol} 0</text>
  </g>
}

function SecondOrderDiagram({ kind, frame }: { kind: SecondOrderKind; frame: ReturnType<typeof secondOrderFrame> }) {
  const { x, y } = solutionPlot
  const solve = (at: number) => secondOrderValue(kind, at)
  return <LabSvg width={480} height={310} className="lab-demo-svg" title="三种特征根对应的解曲线"
    description="左侧从同一个起点沿曲线向右走，右侧标出对应方程的两个特征根。根有重合时在同一点画出两圈。"
    data-demo-frame={frame.x.toFixed(2)}>
    <LabAxes plot={solutionPlot} xTicks={[1, 2, 3, 4, 5, 6]} yTicks={[-.5, .5, 1]} />
    <path d={curvePath(solutionPlot, solve, 0, secondOrderMaxX)} className="lab-curve" opacity=".26" />
    {frame.x > 0 && <path d={curvePath(solutionPlot, solve, 0, frame.x)} className="lab-curve" />}
    <circle cx={x(frame.x)} cy={y(frame.y)} r="6" className="lab-demo-moving-point" />
    <RootPlane frame={frame} />
    <path d="M42 281h25" className="lab-curve" />
    <text x="77" y="287" className="lab-note" style={{ fontSize: 16 }}>已经走过</text>
    <path d="M180 281h25" className="lab-curve" opacity=".26" />
    <text x="215" y="287" className="lab-note" style={{ fontSize: 16 }}>接下来走</text>
  </LabSvg>
}

export function OdeSlopeField(context: MathLabContext) {
  const selection = useLabMode(context)
  const [mode, setMode] = useState<OdeMode>(context.lessonId === 'math.calc-up.s14' ? 'second-order' : 'slope-field')
  const [initialHeight, setInitialHeight] = useState(2)
  const [selectedCase, setSelectedCase] = useState<(typeof caseOptions)[number]>(caseOptions[0])
  const [fieldPosition, setFieldPosition] = useState(0)
  const [solutionPosition, setSolutionPosition] = useState(0)
  const inField = mode === 'slope-field'
  const position = inField ? fieldPosition : solutionPosition
  const setPosition = inField ? setFieldPosition : setSolutionPosition
  const end = inField ? slopeFieldMaxX : secondOrderMaxX
  const kind = selectedCase.value
  const reset = () => setPosition(0)
  const demo = useDemoPlayback({
    intervalMs: 40,
    reducedMotionIntervalMs: 240,
    finished: position === end,
    onRestart: reset,
    onStep: elapsed => setPosition(current => advanceSweep(current, end, .01, end / 4.8, elapsed)),
  })

  const field = slopeFieldFrame(initialHeight, fieldPosition)
  const solution = secondOrderFrame(kind, solutionPosition)
  const rootFormula = kind === 'complex' ? String.raw`r_{1,2}=-0.3\pm2i`
    : String.raw`r_1=${solution.roots[0].real},\quad r_2=${solution.roots[1].real}`
  const delta = solution.discriminant
  const deltaFormula = delta === 0 ? '0' : `${delta}${delta > 0 ? '>' : '<'}0`
  const formula = inField ? [
    String.raw`y'=1-y,\quad y(0)=${initialHeight}`,
    String.raw`y=1+Ce^{-x},\quad C=${field.c}`,
    String.raw`y(${field.x.toFixed(2)})\approx ${field.y.toFixed(3)}`,
  ] : [
    `y''+${solution.p}y'+${solution.q === 1 ? '' : solution.q}y=0`,
    String.raw`y(0)=1,\quad y'(0)=0`,
    String.raw`${rootFormula},\quad \Delta=${deltaFormula}`,
    secondOrderCases[kind].solutionTex,
  ]
  const fieldSummary = initialHeight === 1 ? '纸船从平水位出发，一直沿水平线走。'
    : initialHeight < 1 ? '纸船从下方上升，离平水位越来越近。' : '纸船从上方下降，离平水位越来越近。'
  const prompt = inField ? '把小纸船放到不同高度。它顺着箭头走，最后朝哪条线靠拢？'
    : '用相同的起点，换三种特征根，看看曲线怎样回到 0 附近。'
  const summary = inField ? fieldSummary : selectedCase.summary
  return <LabShell context={context} selection={selection} prompt={prompt} formula={formula} summary={summary} demo={demo} onReset={reset}
    controls={<>
      {inField ? <div className="lab-switch" role="group" aria-label="起点高度">
        <span>起点高度</span>
        {startHeights.map(height => <button key={height} type="button" aria-pressed={height === initialHeight} onClick={() => {
          setInitialHeight(height)
          setFieldPosition(0)
        }}>{height}</button>)}
      </div> : <div className="lab-switch" role="group" aria-label="特征根类型">
        {caseOptions.map(option => <button key={option.value} type="button" aria-pressed={option.value === kind} onClick={() => {
          setSelectedCase(option)
          setSolutionPosition(0)
        }}>{option.label}</button>)}
      </div>}
      <LabRange label={inField ? '纸船位置 x' : '曲线位置 x'} min={0} max={end} step={.01}
        value={Number(position.toFixed(2))} onChange={setPosition} />
    </>}>
    <LabTabs label="微分方程演示" value={mode} options={modes} onChange={setMode}>
      {inField ? <SlopeFieldDiagram initialHeight={initialHeight} frame={field} /> : <SecondOrderDiagram kind={kind} frame={solution} />}
    </LabTabs>
  </LabShell>
}
