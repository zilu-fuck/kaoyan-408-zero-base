import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import { useDemoPlayback } from '../useDemoPlayback'
import { LabAxes, LabRange, LabShell, LabSvg, LabTabs, createPlot, curvePath, useLabMode } from './LabShell'
import type { LabPlot } from './LabShell'
import { clamp } from './exact'
import { geometricTarget, powerSeriesFrame, powerSeriesOrders, taylorDomain, taylorFitTolerance, taylorFrame, taylorOrders } from './taylor-frames'
import type { TaylorFunction } from './taylor-frames'
import type { MathLabContext } from './registry'
import './animated-demos.css'

type Mode = 'taylor' | 'power-series'
const modes: readonly { value: Mode; label: string }[] = [
  { value: 'taylor', label: '泰勒多项式贴近曲线' },
  { value: 'power-series', label: '幂级数收敛半径' },
]
const functions = {
  sin: { label: 'sin x', tex: String.raw`\sin x` },
  exp: { label: 'eˣ', tex: 'e^x' },
}
const functionOptions = ['sin', 'exp'] as const

const taylorPlots = {
  sin: createPlot(-taylorDomain, taylorDomain, -1.8, 1.8, 480, 286, 34),
  exp: createPlot(-taylorDomain, taylorDomain, -2, 39, 480, 286, 34),
}
const seriesPlot = createPlot(-1.5, 1.5, -5, 7, 480, 286, 34)
const taylorXTicks = [-3, -2, -1, 1, 2, 3]
const taylorYTicks = { sin: [-1, 1], exp: [5, 15, 25, 35] }
const seriesXTicks = [-1.5, -1, -.5, .5, 1, 1.5]
const seriesYTicks = [-4, -2, 2, 4, 6]

interface ApproximationPlotProps {
  plot: LabPlot
  title: string
  description: string
  order: number
  xTicks: number[]
  yTicks: number[]
  original: string
  approximate: string
  interval: readonly [number, number]
  curveLabel: string
  bandLabel: string
  walls?: boolean
  children?: ReactNode
}

function ApproximationPlot({ plot, title, description, order, xTicks, yTicks, original, approximate,
  interval, curveLabel, bandLabel, walls = false, children }: ApproximationPlotProps) {
  const clip = useId()
  const { x, y, xMin, xMax, yMin, yMax } = plot
  const [left, right] = interval
  return <LabSvg title={title} description={description} height={326} className="lab-demo-svg" data-demo-frame={order}>
    <defs><clipPath id={clip}>
      <rect x={x(xMin)} y={y(yMax)} width={x(xMax) - x(xMin)} height={y(yMin) - y(yMax)} />
    </clipPath></defs>
    <rect className="lab-taylor-fit" x={x(left)} y={y(yMax)} width={x(right) - x(left)}
      height={y(yMin) - y(yMax)} fill="var(--lab-fill)" opacity=".8" />
    <LabAxes plot={plot} xTicks={xTicks} yTicks={yTicks} />
    {walls && interval.map(wall =>
      <path key={wall} d={`M${x(wall)} ${y(yMax)}V${y(yMin)}`} className="lab-guide" />)}
    <g clipPath={`url(#${clip})`}>
      <path d={approximate} style={{ d: `path("${approximate}")` }} className="lab-curve lab-taylor-polynomial" />
      <path d={original} className="lab-curve-alt" style={{ strokeWidth: 1.8 }} />
    </g>
    {children}
    <g aria-hidden="true">
      <path d="M43 306h27" className="lab-curve-alt" />
      <text x="79" y="311" className="lab-note">原曲线</text>
      <path d="M173 306h27" className="lab-curve" />
      <text x="209" y="311" className="lab-note">{curveLabel}</text>
      <rect x="322" y="297" width="24" height="17" rx="3" fill="var(--lab-fill)" />
      <text x="355" y="311" className="lab-note">{bandLabel}</text>
    </g>
  </LabSvg>
}

function TaylorDiagram({ kind, frame }: { kind: TaylorFunction; frame: ReturnType<typeof taylorFrame> }) {
  const plot = taylorPlots[kind]
  const { x, y, xMin, xMax, yMin, yMax } = plot
  const probe = frame.probe
  const probeX = x(probe.x)
  const trueY = y(probe.target)
  const polynomialY = y(clamp(probe.polynomial, yMin, yMax))
  const outside = probe.polynomial < yMin || probe.polynomial > yMax
  return <ApproximationPlot plot={plot} title="不同阶数的泰勒多项式与原曲线"
    description="浅绿带标记误差不超过 0.1 的范围。探针上两个点的竖直间距就是误差。"
    order={frame.order} xTicks={taylorXTicks} yTicks={taylorYTicks[kind]} interval={frame.fit}
    original={curvePath(plot, frame.target, xMin, xMax)}
    approximate={curvePath(plot, frame.polynomial, xMin, xMax)}
    curveLabel="泰勒多项式" bandLabel={`误差 ≤ ${taylorFitTolerance}`}>
    <path d={`M${probeX} ${y(yMax)}V${y(yMin)}`} className="lab-guide" />
    <path d={`M${probeX} ${trueY}V${polynomialY}`} className="lab-accent" />
    {outside
      ? <path d={`M${probeX - 5} ${polynomialY + (probe.polynomial > yMax ? 6 : -6)}L${probeX} ${polynomialY}
          L${probeX + 5} ${polynomialY + (probe.polynomial > yMax ? 6 : -6)}`} className="lab-curve" />
      : <circle cx={probeX} cy={polynomialY} r="4.2" className="lab-point" />}
    <circle cx={probeX} cy={trueY} r="6.4" className="lab-open-point" style={{ fill: 'none' }} />
    <text x={probeX} y="278" className="lab-label" textAnchor="middle">x = {probe.x}</text>
  </ApproximationPlot>
}

function PowerSeriesDiagram({ frame }: { frame: ReturnType<typeof powerSeriesFrame> }) {
  const { xMin, xMax } = seriesPlot
  const { radius, order, partialSum } = frame
  // Draw the rational function on two separate branches so its pole has no connecting line.
  const leftBranch = curvePath(seriesPlot, geometricTarget, xMin, radius - .03)
  const rightBranch = curvePath(seriesPlot, geometricTarget, radius + .03, xMax)
  return <ApproximationPlot plot={seriesPlot} title="几何幂级数的部分和与收敛范围"
    description="两道虚线标出负一和正一。加的项越多，绿线在浅绿带里面越贴近原曲线，到了两边就会偏离。"
    order={order} xTicks={seriesXTicks} yTicks={seriesYTicks} interval={[-radius, radius]} walls
    original={`${leftBranch} ${rightBranch}`}
    approximate={curvePath(seriesPlot, partialSum, xMin, xMax)}
    curveLabel="部分和" bandLabel="收敛区间" />
}

function polynomialTex({ order, terms }: ReturnType<typeof taylorFrame>) {
  const expansion = terms.map(({ sign, power, denominator }, index) => {
    const numerator = power === 0 ? '1' : power === 1 ? 'x' : `x^{${power}}`
    const term = denominator === 1 ? numerator : String.raw`\frac{${numerator}}{${denominator}}`
    return (index === 0 ? '' : sign > 0 ? '+' : '-') + term
  }).join('')
  return `P_{${order}}(x)=${expansion}`
}

function errorTex(value: number) {
  if (value === 0) return '=0'
  if (value < .000001) return '<0.000001'
  return String.raw`\approx ${Number(value.toFixed(6))}`
}

function seriesTex(order: number) {
  const sum = order === 1 ? '1+x' : order === 2 ? '1+x+x^2' : String.raw`1+x+x^2+\dots+x^{${order}}`
  return `S_{${order}}(x)=${sum}`
}

export function TaylorApprox(context: MathLabContext) {
  const selection = useLabMode(context)
  const [mode, setMode] = useState<Mode>(context.lessonId === 'math.calc-down.s07' ? 'power-series' : 'taylor')
  const [kind, setKind] = useState<TaylorFunction>('sin')
  const [probeX, setProbeX] = useState(1.5)
  const [taylorStep, setTaylorStep] = useState(0)
  const [seriesStep, setSeriesStep] = useState(0)
  const isTaylor = mode === 'taylor'
  const orders = isTaylor ? taylorOrders[kind] : powerSeriesOrders
  const step = isTaylor ? taylorStep : seriesStep
  const setStep = isTaylor ? setTaylorStep : setSeriesStep
  const taylor = taylorFrame(kind, taylorOrders[kind][taylorStep], probeX)
  const series = powerSeriesFrame(powerSeriesOrders[seriesStep])
  const demo = useDemoPlayback({
    intervalMs: 850,
    reducedMotionIntervalMs: 950,
    finished: step === orders.length - 1,
    onStep: () => setStep(current => Math.min(orders.length - 1, current + 1)),
    onRestart: () => setStep(0),
  })

  function reset() {
    setStep(0)
    if (isTaylor) {
      setKind('sin')
      setProbeX(1.5)
    }
  }

  const formulas = isTaylor ? [
    `f(x)=${functions[kind].tex}`,
    polynomialTex(taylor),
    String.raw`\lvert f(${probeX})-P_{${taylor.order}}(${probeX})\rvert ${errorTex(taylor.probe.error)}`,
  ] : [
    String.raw`f(x)=\frac{1}{1-x}`,
    String.raw`-1<x<1,\quad R=1`,
    seriesTex(series.order),
    String.raw`\lvert f(0.5)-S_{${series.order}}(0.5)\rvert ${errorTex(series.insideError)}`,
    String.raw`S_{${series.order}}(-1)=${series.leftBoundary},\quad S_{${series.order}}(1)=${series.rightBoundary}`,
  ]
  const controls = <>
    {isTaylor && <div className="lab-switch" role="group" aria-label="原函数">
      {functionOptions.map(value => <button key={value} type="button" aria-pressed={kind === value} onClick={() => {
        if (value !== kind) { setKind(value); setTaylorStep(0) }
      }}>{functions[value].label}</button>)}
    </div>}
    <div className="lab-switch" role="group" aria-label={isTaylor ? '多项式阶数' : '部分和最高次幂'}>
      {orders.map((order, index) => <button key={order} type="button" aria-pressed={index === step}
        onClick={() => setStep(index)}>{isTaylor ? `${order} 阶` : `N = ${order}`}</button>)}
    </div>
    {isTaylor && <LabRange label="探针位置 x" min={-taylorDomain} max={taylorDomain} step={.1} value={probeX} onChange={setProbeX} />}
  </>

  return <LabShell context={context} selection={selection} demo={demo} onReset={reset}
    prompt={isTaylor ? '从 x = 0 出发，加上更高次的项，绿线能贴多远？' : '一直加下去，哪些地方的绿线会贴上虚线？'}
    formula={formulas} controls={controls}
    summary={isTaylor
      ? '拖动探针，看两条线在同一个 x 上差多高。换高一阶，再看浅绿带能铺多宽。'
      : '两道墙之间会越贴越近。左墙的和在 0 和 1 之间来回跳，右墙每多加一项就长 1。'}>
    <LabTabs label="逼近演示" value={mode} options={modes} onChange={setMode}>
      {isTaylor ? <TaylorDiagram kind={kind} frame={taylor} /> : <PowerSeriesDiagram frame={series} />}
    </LabTabs>
  </LabShell>
}
