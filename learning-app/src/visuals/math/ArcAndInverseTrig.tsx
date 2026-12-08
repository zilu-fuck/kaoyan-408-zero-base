import { useState } from 'react'
import { useDemoPlayback } from '../useDemoPlayback'
import { createPlot, curvePath, LabAxes, LabRange, LabShell, LabSvg, LabTabs, useLabMode } from './LabShell'
import { arcLengthFrame, arcSegmentCounts, arcValue, inverseTrigFrame, sourceTrigValue } from './arc-trig-frames'
import type { InverseTrigKind } from './arc-trig-frames'
import type { MathLabContext } from './registry'
import './animated-demos.css'

type Mode = 'arc-length' | 'inverse-trig'

const modes: readonly { value: Mode; label: string }[] = [
  { value: 'arc-length', label: '勾股折线逼近弧长' },
  { value: 'inverse-trig', label: '反三角只留一段照镜子' },
]

const arcPlot = createPlot(-.15, 2.2, -.14, 2.21, 264, 264, 30)
// Both mirror axes use 50 SVG units per unit of math so y = x is a genuine diagonal.
const mirrorPlot = createPlot(-4.2, 4.2, -3.2, 3.2, 480, 380, 30)

function ArcDiagram({ frame }: { frame: ReturnType<typeof arcLengthFrame> }) {
  const { x, y } = arcPlot
  const { points, wedge } = frame
  const { start, corner, end, dx, dy } = wedge
  const baseX = 294
  const baseY = 190
  const zoom = Math.min(108 / dx, 100 / dy)
  const right = baseX + dx * zoom
  const top = baseY - dy * zoom
  const middleX = (baseX + right) / 2
  const middleY = (baseY + top) / 2

  return <LabSvg height={280} className="lab-demo-svg" title="用折线和直角三角形量弧长"
    description="折线的端点都落在曲线上。右边放大最后一段，把这段斜边和横、竖两条直角边放在一起。"
    data-demo-frame={points.length - 1}>
    <LabAxes plot={arcPlot} xTicks={[1, 2]} yTicks={[1, 2]} />
    <path d={`M${x(start.x)},${y(start.y)}H${x(corner.x)}V${y(end.y)}Z`} className="lab-alt-region" />
    <polyline points={points.map(point => `${x(point.x)},${y(point.y)}`).join(' ')} className="lab-curve" />
    <path d={curvePath(arcPlot, arcValue, 0, 2)} className="lab-guide" />
    {points.map(point => <circle key={point.x} cx={x(point.x)} cy={y(point.y)} r="3" className="lab-point" />)}
    <path d={`M${x(start.x)},${y(start.y)}L${x(end.x)},${y(end.y)}`} className="lab-accent" />
    {[start, end].map(point => <circle key={point.x} cx={x(point.x)} cy={y(point.y)} r="4.5" className="lab-open-point" />)}

    <rect x="274" y="35" width="178" height="196" rx="10" fill="var(--surface)" stroke="var(--line)" />
    <text x="363" y="61" textAnchor="middle" className="lab-label">放大最后一段</text>
    <path d={`M${baseX} ${baseY}H${right}V${top}Z`} className="lab-alt-region" />
    <path d={`M${baseX} ${baseY}L${right} ${top}`} className="lab-accent" />
    <path d={`M${right - 11} ${baseY}v-11h11`} className="lab-axis" />
    <text x={middleX} y="213" textAnchor="middle" className="lab-label">Δx</text>
    <text x={right + 9} y={middleY + 5} className="lab-label">Δy</text>
    <text x={middleX - 13} y={middleY - 12} textAnchor="end" className="lab-label">Δs</text>

    <path d="M38 258h28" className="lab-guide" />
    <text x="77" y="263" className="lab-note">光滑曲线</text>
    <path d="M182 258h28" className="lab-curve" />
    <text x="221" y="263" className="lab-note">折线</text>
    <path d="M305 258h28" className="lab-accent" />
    <text x="344" y="263" className="lab-note">放大的一段</text>
  </LabSvg>
}

function InverseDiagram({ kind, fold }: { kind: InverseTrigKind; fold: number }) {
  const { x, y } = mirrorPlot
  const { points, endpoints, progress } = inverseTrigFrame(kind, fold / 100)
  const waveStyle = { stroke: 'var(--muted)', strokeWidth: 1.8, opacity: .72 }

  return <LabSvg height={406} className="lab-demo-svg" title={`${kind} 的保留段沿对角线翻折`}
    description="灰线是完整波形，绿线是保留下来的一段。翻折时，这段曲线的每个点交换横纵坐标。"
    data-demo-frame={Math.floor(fold)}>
    <LabAxes plot={mirrorPlot} xTicks={[-4, -2, 2, 4]} yTicks={[-2, 2]} />
    <path d={curvePath(mirrorPlot, t => t, -3.2, 3.2, 1)} className="lab-guide" />
    <text x={x(2.8) + 9} y={y(2.8) + 3} className="lab-label">y = x</text>
    <path d={curvePath(mirrorPlot, t => sourceTrigValue(kind, t), -4.2, 4.2, 120)} className="lab-curve" style={waveStyle} />
    {endpoints.map(({ original, reflected }, index) => <line key={index} x1={x(original.x)} y1={y(original.y)}
      x2={x(reflected.x)} y2={y(reflected.y)} className="lab-guide" opacity=".65" />)}
    <polyline points={points.map(({ original }) => `${x(original.x)},${y(original.y)}`).join(' ')} className="lab-curve" />
    {progress > 0 && <polyline points={points.map(({ moving }) => `${x(moving.x)},${y(moving.y)}`).join(' ')} className="lab-accent" />}
    {endpoints.map(({ original, reflected, moving }, index) => {
      const first = index === 0
      const label = first ? 'A' : 'B'
      return <g key={label}>
        <circle cx={x(original.x)} cy={y(original.y)} r="5" className="lab-point" />
        <circle cx={x(reflected.x)} cy={y(reflected.y)} r="5" className="lab-open-point" />
        {progress > 0 && <circle cx={x(moving.x)} cy={y(moving.y)} r="4.75" className="lab-demo-moving-point" />}
        <text x={x(original.x) + (first ? -8 : 8)} y={y(original.y) + (first ? -10 : 16)}
          textAnchor={first ? 'end' : 'start'} className="lab-label">{label}</text>
        <text x={x(reflected.x) + (first ? 8 : -8)} y={y(reflected.y) + (first ? 17 : -9)}
          textAnchor={first ? 'start' : 'end'} className="lab-label">{label}′</text>
      </g>
    })}
    <path d="M39 384h28" className="lab-curve" style={waveStyle} />
    <text x="78" y="389" className="lab-note">完整波形</text>
    <path d="M177 384h28" className="lab-curve" />
    <text x="216" y="389" className="lab-note">保留的一段</text>
    <path d="M320 384h28" className="lab-accent" />
    <text x="359" y="389" className="lab-note">翻折曲线</text>
  </LabSvg>
}

const inverseFormulas = {
  arcsin: [String.raw`y=\sin t,\quad -\tfrac{\pi}{2}\le t\le\tfrac{\pi}{2}`,
    String.raw`y=\arcsin x,\quad -1\le x\le 1`,
    String.raw`(-\tfrac{\pi}{2},-1)\longleftrightarrow(-1,-\tfrac{\pi}{2})`,
    String.raw`(\tfrac{\pi}{2},1)\longleftrightarrow(1,\tfrac{\pi}{2})`],
  arccos: [String.raw`y=\cos t,\quad 0\le t\le\pi`,
    String.raw`y=\arccos x,\quad -1\le x\le 1`,
    String.raw`(0,1)\longleftrightarrow(1,0)`,
    String.raw`(\pi,-1)\longleftrightarrow(-1,\pi)`],
}

export function ArcAndInverseTrig(context: MathLabContext) {
  const selection = useLabMode(context)
  const [mode, setMode] = useState<Mode>(context.lessonId === 'math.hs.s05' ? 'inverse-trig' : 'arc-length')
  const [segmentIndex, setSegmentIndex] = useState(0)
  const [kind, setKind] = useState<InverseTrigKind>('arcsin')
  const [fold, setFold] = useState(0)
  const arcMode = mode === 'arc-length'
  const lastSegmentIndex = arcSegmentCounts.length - 1
  const reset = () => {
    if (arcMode) setSegmentIndex(0)
    else setFold(0)
  }
  const demo = useDemoPlayback({
    intervalMs: arcMode ? 650 : 40,
    reducedMotionIntervalMs: arcMode ? 700 : 250,
    finished: arcMode ? segmentIndex === lastSegmentIndex : fold === 100,
    onStep: elapsed => {
      if (arcMode) setSegmentIndex(index => Math.min(lastSegmentIndex, index + 1))
      else setFold(progress => Math.min(100, progress + elapsed / 40))
    },
    onRestart: reset,
  })
  const segments = arcSegmentCounts[segmentIndex]
  const arc = arcLengthFrame(segments)
  const prompt = arcMode ? '用几段直线连出这条曲线。分得更细时，量出来的长度会变成多少？'
    : '先留下一段波形，再沿虚线照镜子。曲线上每个点的坐标会怎么变？'
  const formula = arcMode ? [
    String.raw`\Delta s=\sqrt{(\Delta x)^2+(\Delta y)^2}`,
    String.raw`L_{${segments}}=\sum\Delta s\approx ${arc.polygonLength.toFixed(4)}`,
    String.raw`L=\int_0^2\sqrt{1+x^2}\,dx`,
    String.raw`=\sqrt{5}+\tfrac12\ln(2+\sqrt{5})\approx ${arc.trueLength.toFixed(4)}`,
  ] : inverseFormulas[kind]
  const summary = arcMode
    ? `${segments} 段折线长约 ${arc.polygonLength.toFixed(4)}，比曲线短 ${(arc.trueLength - arc.polygonLength).toFixed(4)}。切得越细，长度越接近。`
    : `沿绿色那一段${kind === 'arcsin' ? '一路往上' : '一路往下'}，每个高度只出现一次。照镜子时横坐标和纵坐标交换，就能用原来的高度反查角度。`

  return <LabShell context={context} selection={selection} prompt={prompt} formula={formula} summary={summary} onReset={reset} demo={demo}
    controls={arcMode ? <div className="lab-switch" role="group" aria-label="折线段数 n">
      {arcSegmentCounts.map((count, index) => <button key={count} type="button" aria-pressed={segmentIndex === index}
        onClick={() => setSegmentIndex(index)}>{count} 段</button>)}
    </div> : <>
      <div className="lab-switch" role="group" aria-label="反三角函数">
        {(['arcsin', 'arccos'] as const).map(choice => <button key={choice} type="button" aria-pressed={kind === choice}
          onClick={() => { if (choice !== kind) { setKind(choice); setFold(0) } }}>{choice}</button>)}
      </div>
      <LabRange label="翻折进度（%）" min={0} max={100} step={1} value={Math.round(fold)} onChange={setFold} />
    </>}>
    <LabTabs label="弧长与反三角演示" value={mode} options={modes} onChange={next => { demo.pause(); setMode(next) }}>
      {arcMode ? <ArcDiagram frame={arc} /> : <InverseDiagram kind={kind} fold={fold} />}
    </LabTabs>
  </LabShell>
}
