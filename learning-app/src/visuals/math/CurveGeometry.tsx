import { useId, useState } from 'react'
import { useDemoPlayback } from '../useDemoPlayback'
import { createPlot, curvePath, LabAxes, LabRange, LabShell, LabSvg, LabTabs, snapValue, useLabMode, useSvgDrag } from './LabShell'
import { cubicFrame, exponentialReflection, hillDuration, hillPositionAt, hillTimeAt } from './curve-frames'
import type { MathLabContext } from './registry'
import './animated-demos.css'

type CurveMode = 'mirror' | 'hill'
const modes: readonly { value: CurveMode; label: string }[] = [
  { value: 'mirror', label: '指对数照镜子' },
  { value: 'hill', label: '切线小车爬山' },
]

const mirrorPlot = createPlot(-2.35, 4.35, -2.35, 4.35, 346, 346, 28)
const mirrorOffset = 67
const hillPlot = createPlot(-2.2, 2.2, -3.25, 3.25, 480, 260, 30)
const mirrorTicks = [-2, -1, 1, 2, 3, 4]
const hillTicks = [-2, -1, 1, 2]
const cubic = (x: number) => cubicFrame(x).value

function MirrorDiagram({ base, t, onDrag }: { base: number; t: number; onDrag: (value: number) => void }) {
  const plot = mirrorPlot
  const { x, y } = plot
  const { original, reflected, midpoint, moving } = exponentialReflection(base, t)
  const drag = useSvgDrag(point => onDrag(snapValue(plot.math({ x: point.x - mirrorOffset, y: point.y }).x, -2, 2, .01)))
  return <LabSvg {...drag.svg} width={480} height={368} className="lab-demo-svg" title="指数曲线与对数曲线互为镜像"
    description="沿虚线 y 等于 x 翻折，横纵坐标交换。拖动指数点也能沿曲线取点。" data-demo-frame={t.toFixed(2)}>
    <g transform={`translate(${mirrorOffset} 0)`}>
      <LabAxes plot={plot} xTicks={mirrorTicks} yTicks={mirrorTicks} />
      <path d={curvePath(plot, k => k, plot.xMin, plot.xMax, 1)} className="lab-guide" />
      <text x={x(3)} y={y(3) + 22} className="lab-note">y = x</text>
      <path d={curvePath(plot, k => base ** k, -2, 2)} className="lab-curve" />
      <path d={curvePath(plot, k => Math.log(k) / Math.log(base), .25, 4)} className="lab-curve-alt" />
      <circle cx={x(0)} cy={y(1)} r="4.5" className="lab-point" />
      <circle cx={x(1)} cy={y(0)} r="4.5" className="lab-open-point" />
      <line x1={x(original.x)} y1={y(original.y)} x2={x(reflected.x)} y2={y(reflected.y)} className="lab-guide" />
      <circle cx={x(midpoint)} cy={y(midpoint)} r="3" className="lab-demo-midpoint" />
      <circle cx={x(reflected.x)} cy={y(reflected.y)} r="6" className="lab-open-point" />
      <circle cx={x(original.x)} cy={y(original.y)} r="6" className="lab-point" />
      <circle cx={x(moving.x)} cy={y(moving.y)} r="5.5" className="lab-demo-moving-point" />
      <circle cx={x(original.x)} cy={y(original.y)} r="5" {...drag.handle('exponential-point')} className="lab-handle lab-hit" />
    </g>
    <path d="M87 344h26" className="lab-curve" />
    <text x="124" y="349" className="lab-note">指数曲线</text>
    <path d="M228 344h26" className="lab-curve-alt" />
    <text x="265" y="349" className="lab-note">对数曲线</text>
  </LabSvg>
}

function DerivativeBar({ label, value, scale, row }: { label: string; value: number; scale: number; row: number }) {
  const center = 238
  const length = 85 * value / scale
  return <g transform={`translate(0 ${row})`}>
    <text x="61" y="14" className="lab-label">{label}</text>
    <rect x={center - 85} y="1" width="170" height="14" rx="7" className="lab-demo-track" />
    <rect x={center + Math.min(0, length)} y="1" width={Math.abs(length)} height="14" rx="7"
      className={value < 0 ? 'lab-demo-rust-solid' : 'lab-demo-accent-solid'} />
    <path d={`M${center} -2v20`} className="lab-axis" />
    <text x="344" y="14" className="lab-label">{value.toFixed(2)}</text>
  </g>
}

function HillDiagram({ position, onDrag }: { position: number; onDrag: (value: number) => void }) {
  const plot = hillPlot
  const { x, y } = plot
  const { value, slope, curvature } = cubicFrame(position)
  const drag = useSvgDrag(point => onDrag(snapValue(plot.math(point).x, -2, 2, .01)))
  const clip = useId()
  const tangentAngle = Math.atan2((y(1) - y(0)) * slope, x(1) - x(0)) * 180 / Math.PI
  return <LabSvg {...drag.svg} width={480} height={336} className="lab-demo-svg" title="三次曲线上行走的切线小车"
    description="切线跟着小车转动。小车在山顶和山谷暂停时切线水平，穿过原点时曲线改变弯曲方向。"
    data-demo-frame={position.toFixed(2)}>
    <defs><clipPath id={clip}><rect x={plot.padding} y={plot.padding} width={plot.width - 2 * plot.padding}
      height={plot.height - 2 * plot.padding} /></clipPath></defs>
    <LabAxes plot={plot} xTicks={hillTicks} yTicks={hillTicks} />
    <path d={curvePath(plot, cubic, -2.12, 2.12)} className="lab-curve" />
    {[-1, 0, 1].map(k => <circle key={k} cx={x(k)} cy={y(cubic(k))} r="4.5" className="lab-open-point" />)}
    <text x={x(-1)} y={y(2) - 13} className="lab-note" textAnchor="middle">山顶</text>
    <text x={x(1)} y={y(-2) + 21} className="lab-note" textAnchor="middle">山谷</text>
    <text x={x(0) + 20} y={y(0) - 15} className="lab-note">拐点</text>
    <path d={curvePath(plot, k => value + slope * (k - position), position - .46, position + .46, 1)}
      className={`lab-demo-tangent ${slope < 0 ? 'is-down' : slope > 0 ? 'is-up' : ''}`} clipPath={`url(#${clip})`} />
    <g transform={`translate(${x(position)} ${y(value)}) rotate(${tangentAngle})`}>
      <path d="M-16 -5v-9h10l5-7h13l5 7v9Z" className="lab-demo-cart" />
      <circle cx="-9" cy="-4" r="4" className="lab-demo-wheel" />
      <circle cx="10" cy="-4" r="4" className="lab-demo-wheel" />
    </g>
    <circle cx={x(position)} cy={y(value)} r="4" className="lab-point" />
    <circle cx={x(position)} cy={y(value) - 7} r="9" {...drag.handle('cart')} className="lab-handle lab-hit" />
    <DerivativeBar label="f′(x)" value={slope} scale={9} row={264} />
    <DerivativeBar label="f″(x)" value={curvature} scale={12} row={300} />
  </LabSvg>
}

export function CurveGeometry(context: MathLabContext) {
  const selection = useLabMode(context)
  const [mode, setMode] = useState<CurveMode>(context.lessonId === 'math.calc-up.s07' ? 'hill' : 'mirror')
  const [base, setBase] = useState(2)
  const [t, setT] = useState(-2)
  const [hillTime, setHillTime] = useState(0)
  const reset = () => {
    if (mode === 'mirror') setT(-2)
    else setHillTime(0)
  }
  const demo = useDemoPlayback({
    intervalMs: 40, reducedMotionIntervalMs: 230,
    finished: mode === 'mirror' ? t >= 2 : hillTime >= hillDuration,
    onRestart: reset,
    onStep: elapsed => {
      if (mode === 'mirror') setT(current => Math.min(2, current + elapsed / 1375))
      else setHillTime(current => Math.min(hillDuration, current + elapsed))
    },
  })
  const position = hillPositionAt(hillTime)
  const { slope, curvature } = cubicFrame(position)
  const switchTab = (next: CurveMode) => {
    if (next === mode) return
    demo.pause()
    setMode(next)
  }

  const a = base === 2 ? '2' : String.raw`\frac{1}{2}`
  const slopeLabel = slope > 0 ? '上坡' : slope < 0 ? '下坡' : position < 0 ? '山顶（极大值）' : '山谷（极小值）'
  const curveLabel = curvature < 0 ? '向下弯（凸）' : curvature > 0 ? '向上弯（凹）' : '拐点，弯曲方向在这里改变'
  const prompt = mode === 'mirror' ? '指数曲线上的点照一次镜子，坐标会怎样互换？' : '看切线的方向和曲线的弯曲程度，分辨山顶、山谷和拐点。'
  const formula = mode === 'mirror' ? [String.raw`y=\left(${a}\right)^x,\quad y=\log_{${a}}x`,
    String.raw`(t,a^t)\longleftrightarrow(a^t,t)`, String.raw`(0,1)\longleftrightarrow(1,0)`]
    : [String.raw`f(x)=x^3-3x`, String.raw`f'(x)=3x^2-3,\quad f''(x)=6x`]
  const summary = mode === 'mirror'
    ? `t = ${t.toFixed(2)}。指数点 (${t.toFixed(2)}, ${(base ** t).toFixed(2)}) 沿垂直于镜面的线翻折，横纵坐标互换。`
    : `x = ${position.toFixed(2)}。斜率 ${slope.toFixed(2)}，${slopeLabel}。二阶导数 ${curvature.toFixed(2)}，${curveLabel}。`
  return <LabShell context={context} selection={selection} prompt={prompt} formula={formula} summary={summary} onReset={reset} demo={demo}
    controls={mode === 'mirror' ? <>
      <div className="lab-switch" role="group" aria-label="指数与对数底数">
        <button type="button" aria-pressed={base === 2} onClick={() => setBase(2)}>底数 2</button>
        <button type="button" aria-pressed={base === .5} onClick={() => setBase(.5)}>底数 1/2</button>
      </div>
      <LabRange label="指数点 t" min={-2} max={2} step={.01} value={Number(t.toFixed(2))} onChange={setT} />
    </> : <LabRange label="小车位置 x" min={-2} max={2} step={.01} value={Number(position.toFixed(2))}
      onChange={value => setHillTime(hillTimeAt(value))} />}>
    <LabTabs label="曲线演示" value={mode} options={modes} onChange={switchTab}>
      {mode === 'mirror' ? <MirrorDiagram base={base} t={t} onDrag={value => { demo.pause(); setT(value) }} />
        : <HillDiagram position={position} onDrag={value => { demo.pause(); setHillTime(hillTimeAt(value)) }} />}
    </LabTabs>
  </LabShell>
}
