import { useState } from 'react'
import { useDemoPlayback } from '../useDemoPlayback'
import { createPlot, curvePath, LabRange, LabShell, LabSvg, LabTabs, useLabMode } from './LabShell'
import type { LabPlot } from './LabShell'
import { histogramFrames, normalAreas, normalDensity, normalInterval, normalStart, normalTour } from './probability-frames'
import type { NormalParameters } from './probability-frames'
import type { MathLabContext } from './registry'
import './animated-demos.css'

type ChartMode = 'bell' | 'histogram'
const modes: readonly { value: ChartMode; label: string }[] = [
  { value: 'bell', label: '正态钟形变形' },
  { value: 'histogram', label: '抽样柱图长出钟形曲线' },
]
const maxDensity = Math.max(.5, ...histogramFrames.flatMap(frame => frame.bins.map(bin => bin.density)))
const histogramPlot = createPlot(-4, 4, 0, maxDensity * 1.12, 480, 268, 35)
const densityPlot = createPlot(-7.5, 7.5, 0, .85, 480, 268, 35)

function ChartAxes({ plot, ticks, xLabel }: { plot: LabPlot; ticks: number[]; xLabel: string }) {
  const { x, y, xMin, xMax, yMax } = plot
  return <g aria-hidden="true">
    {[.2, .4, .6, .8].filter(value => value < yMax).map(value =>
      <path key={value} className="lab-grid" d={`M${x(xMin)} ${y(value)}H${x(xMax)}`} />)}
    <path className="lab-axis" d={`M${x(xMin)} ${y(yMax)}V${y(0)}H${x(xMax) + 5}`} />
    <text x={x(xMin)} y="23" className="lab-note">概率密度</text>
    {ticks.map(value => <g key={value}>
      <path d={`M${x(value)} ${y(0)}v5`} className="lab-axis" />
      <text x={x(value)} y={y(0) + 19} className="lab-tick" textAnchor="middle">{value}</text>
    </g>)}
    <text x={x(xMax)} y={y(0) + 30} className="lab-note" textAnchor="end">{xLabel}</text>
  </g>
}

function HistogramDiagram({ stage }: { stage: number }) {
  const plot = histogramPlot
  const { x, y } = plot
  const { size, bins } = histogramFrames[stage]
  return <LabSvg className="lab-demo-svg" width={480} height={268} title={`${size} 组标准化均值的直方图`}
    description="同一批样本逐步增加。柱子随各区间频率长短变化，虚线是标准正态曲线。" data-demo-frame={size}>
    <ChartAxes plot={plot} ticks={[-4, -2, 0, 2, 4]} xLabel="标准化的组均值" />
    {bins.map(({ low, high, density }, index) => <rect key={low} x={x(low) + 1} y={y(plot.yMax)}
      width={x(high) - x(low) - 2} height={y(0) - y(plot.yMax)} rx="2" className="lab-demo-hist-bar lab-demo-accent-fill"
      style={{ transform: `scaleY(${density / plot.yMax})`, transitionDelay: `${index * 14}ms` }} />)}
    <path d={curvePath(plot, value => normalDensity(value, normalStart), -4, 4)} className="lab-curve-alt lab-demo-fade"
      opacity={.32 + .68 * stage / (histogramFrames.length - 1)} />
    <path d="M276 19h25" className="lab-curve-alt" />
    <text x="311" y="24" className="lab-note">标准正态曲线</text>
  </LabSvg>
}

function BellDiagram({ mean, sigma, areas }: NormalParameters & { areas: { 1: boolean; 2: boolean } }) {
  const plot = densityPlot
  const { x, y } = plot
  const density = (value: number) => normalDensity(value, { mean, sigma })
  return <LabSvg className="lab-demo-svg" width={480} height={268} title="均值和标准差怎样改变钟形曲线"
    description="虚线标记钟形中心。向两边各量一个或两个标准差，阴影就是落在对应区间内的概率。"
    data-demo-frame={`${mean.toFixed(2)}/${sigma.toFixed(2)}`}>
    <ChartAxes plot={plot} ticks={[-6, -4, -2, 0, 2, 4, 6]} xLabel="取值" />
    {[...normalAreas].reverse().map(({ multiples, percent }) => {
      const { left, right } = normalInterval({ mean, sigma }, multiples)
      const region = curvePath(plot, density, left, right, 64) + ` L${x(right)},${y(0)} L${x(left)},${y(0)}Z`
      return <g key={multiples} opacity={areas[multiples] ? 1 : 0} className="lab-demo-fade"
        data-area-sigma={multiples}>
        <path d={region} className={multiples === 1 ? 'lab-demo-accent-fill' : 'lab-demo-rust-fill'} />
        <text x={multiples === 1 ? 282 : 375} y="24" className="lab-note">{multiples}σ · {percent}%</text>
      </g>
    })}
    <path d={curvePath(plot, density, plot.xMin, plot.xMax, 180)} className="lab-curve" />
    <line x1={x(mean)} y1={y(0)} x2={x(mean)} y2={y(density(mean))} className="lab-guide" />
    <text x={x(mean)} y={y(density(mean)) - 10} textAnchor="middle" className="lab-label">μ</text>
  </LabSvg>
}

export function ProbChartAnim(context: MathLabContext) {
  const selection = useLabMode(context)
  const [mode, setMode] = useState<ChartMode>(context.lessonId === 'math.prob.s06' ? 'histogram' : 'bell')
  const [stage, setStage] = useState(0)
  const [normal, setNormal] = useState({ origin: normalStart, progress: 0 })
  const [areas, setAreas] = useState({ 1: true, 2: false })
  const parameters = normalTour(normal.progress, normal.origin)
  const frame = histogramFrames[stage]
  const lastStage = histogramFrames.length - 1
  const reset = () => {
    if (mode === 'histogram') setStage(0)
    else setNormal({ origin: normalStart, progress: 0 })
  }
  const demo = useDemoPlayback({
    intervalMs: mode === 'histogram' ? 960 : 42,
    reducedMotionIntervalMs: mode === 'histogram' ? 960 : 225,
    finished: mode === 'histogram' ? stage === lastStage : normal.progress >= 1,
    onRestart: reset,
    onStep: elapsed => {
      if (mode === 'histogram') setStage(current => Math.min(current + 1, lastStage))
      else setNormal(current => ({ ...current, progress: Math.min(1, current.progress + elapsed / 6500) }))
    },
  })
  const prompt = mode === 'histogram' ? '每组取 12 个均匀随机数，算出标准化的组均值。组数增加后，柱图会长成什么样？'
    : '改变均值，钟形左右平移。改变标准差，看它怎样变瘦变高，或变胖变矮。'
  const formula = mode === 'histogram' ? [String.raw`n=${frame.size},\quad \overline z=${frame.mean.toFixed(3)}`,
    String.raw`\text{理论均值}=0`] : [String.raw`\mu=${parameters.mean.toFixed(2)},\quad\sigma=${parameters.sigma.toFixed(2)}`,
    ...normalAreas.filter(({ multiples }) => areas[multiples]).map(({ multiples, percent }) =>
      String.raw`P(|X-\mu|\le ${multiples === 1 ? '' : multiples}\sigma)\approx ${percent}\%`)]
  const summary = mode === 'histogram' ? `已统计 ${frame.size} 组。样本均值 ${frame.mean.toFixed(3)}，理论均值 0。`
    : `钟形中心 μ = ${parameters.mean.toFixed(2)}，标准差 σ = ${parameters.sigma.toFixed(2)}。${areas[1] ? '内层面积约 68.3%。' : ''}${areas[2] ? '两倍标准差内的总面积约 95.4%。' : ''}`

  return <LabShell context={context} selection={selection} prompt={prompt} formula={formula} summary={summary} onReset={reset} demo={demo}
    controls={mode === 'histogram' ? <div className="lab-switch" role="group" aria-label="样本量">
      {histogramFrames.map(({ size }, index) => <button key={size} type="button" aria-pressed={stage === index}
        onClick={() => setStage(index)}>{size} 组</button>)}
    </div> : <>
      <LabRange label="均值 μ" min={-2} max={2} step={.01} value={Number(parameters.mean.toFixed(2))}
        onChange={mean => setNormal({ progress: 0, origin: { ...parameters, mean } })} />
      <LabRange label="标准差 σ" min={.5} max={2} step={.01} value={Number(parameters.sigma.toFixed(2))}
        onChange={sigma => setNormal({ progress: 0, origin: { ...parameters, sigma } })} />
      <div className="lab-actions" role="group" aria-label="高亮区间">
        {normalAreas.map(({ multiples, percent }) => <label key={multiples} className="lab-radio-line">
          <input type="checkbox" checked={areas[multiples]} onChange={event => setAreas({ ...areas, [multiples]: event.currentTarget.checked })} />
          {multiples}σ（{percent}%）
        </label>)}
      </div>
    </>}>
    <LabTabs label="概率图表" options={modes} value={mode} onChange={next => { demo.pause(); setMode(next) }}>
      {mode === 'histogram' ? <HistogramDiagram stage={stage} /> : <BellDiagram {...parameters} areas={areas} />}
    </LabTabs>
  </LabShell>
}
