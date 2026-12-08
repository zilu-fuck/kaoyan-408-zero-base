import { useState } from 'react'
import { useDemoPlayback } from '../useDemoPlayback'
import { createPlot, LabAxes, LabRange, LabShell, LabSvg, LabTabs, useLabMode } from './LabShell'
import {
  gradientAngle, gradientAngleAt, gradientContours, gradientFrame, gradientMagnitude, gradientPoint,
  gradientSweepDuration, gradientTangentAngle, gradientTimeAt, gradientVector, greenFrame,
} from './gradient-green-frames'
import type { GreenGridSize, GreenStep } from './gradient-green-frames'
import type { MathLabContext } from './registry'
import './animated-demos.css'
import './gradient-green.css'

type Point = { x: number; y: number }
type GreenFrame = ReturnType<typeof greenFrame>

const tabs = [
  { value: 'gradient', label: '偏导与梯度' },
  { value: 'green', label: '格林公式' },
] as const
const stages = [
  { value: 0, label: '各走一圈', caption: '每格各走一个逆时针小圈' },
  { value: 1, label: '找共用边', caption: '同一条边，朝相反方向走' },
  { value: 2, label: '抵消内边', caption: '内部相反方向两两抵消' },
  { value: 3, label: '沿外圈走', caption: '逆时针外圈 ∂D 留了下来' },
] as const

const gradientPlot = createPlot(-2.6, 3.4, -2.6, 3, 306, 288, 18)
const { x, y } = gradientPlot
const origin = { x: x(gradientPoint.x), y: y(gradientPoint.y) }
const gradientTip = { x: x(gradientPoint.x + .42 * gradientVector.x), y: y(gradientPoint.y + .42 * gradientVector.y) }
const projectionCorner = { x: gradientTip.x, y: origin.y }
const tangent = gradientFrame(gradientTangentAngle).direction

function arrowPath(start: Point, end: Point, head = 7) {
  const length = Math.hypot(end.x - start.x, end.y - start.y)
  const dx = (end.x - start.x) / length
  const dy = (end.y - start.y) / length
  const wing = head * .58
  const back = { x: end.x - head * dx, y: end.y - head * dy }
  return `M${start.x} ${start.y}L${end.x} ${end.y}
    M${back.x - wing * dy} ${back.y + wing * dx}L${end.x} ${end.y}L${back.x + wing * dy} ${back.y - wing * dx}`
}

function slopeStatus(frame: ReturnType<typeof gradientFrame>) {
  if (frame.isPeak) return '最陡上坡'
  if (frame.derivative > 0) return '上坡'
  if (frame.derivative < 0) return '下坡'
  return '坡度为零'
}

function GradientDiagram({ frame }: { frame: ReturnType<typeof gradientFrame> }) {
  const tip = { x: origin.x + 62 * frame.direction.x, y: origin.y - 62 * frame.direction.y }
  const baseline = 140
  const gaugeY = baseline - 55 * frame.derivative / gradientMagnitude
  const tone = frame.derivative < 0 ? 'lab-slope-down' : 'lab-slope-up'
  const slopeNumber = (frame.derivative > 0 ? '+' : '') + frame.derivative.toFixed(3)
  return <LabSvg width={480} height={322} className="lab-demo-svg lab-gradient-svg" title="等高线地图与方向坡度"
    description="椭圆是等高线。红箭头垂直于经过 P 的等高线，右侧的尺子显示沿绿箭头刚迈步时的坡度。"
    data-demo-frame={frame.angle.toFixed(1)} data-gradient-peak={frame.isPeak}>
    <LabAxes plot={gradientPlot} xTicks={[-2, -1, 1, 2, 3]} yTicks={[-2, -1, 1, 2]} />
    {[...gradientContours].reverse().map(({ level, rx, ry }) => <ellipse key={level}
      cx={x(0)} cy={y(0)} rx={x(rx) - x(0)} ry={y(0) - y(ry)}
      className={level === 3 ? 'lab-gradient-anchor-contour' : 'lab-gradient-contour'} />)}
    <text x="24" y="30" className="lab-label">等高线</text>
    <text x={x(-1.28)} y={y(-.82) + 4} textAnchor="middle" className="lab-label lab-gradient-elevation">z = 3</text>
    <path d={`M${origin.x - tangent.x * 45} ${origin.y + tangent.y * 45}
      L${origin.x + tangent.x * 45} ${origin.y - tangent.y * 45}`} className="lab-guide" />
    <path d={`M${origin.x} ${origin.y}H${projectionCorner.x}V${gradientTip.y}`} className="lab-gradient-projection" />
    <path d={arrowPath(origin, gradientTip, 10)} className="lab-accent" />
    <text x="229" y="37" className="lab-label lab-slope-down">∇z</text>
    <path d={arrowPath(origin, tip, 9)} className="lab-gradient-direction-outline" />
    <path d={arrowPath(origin, tip, 9)} className="lab-curve" />
    <circle cx={origin.x} cy={origin.y} r="4.5" className="lab-gradient-anchor" />
    <text x="221" y="121" className="lab-slope-down lab-label lab-gradient-map-label">f<tspan baselineShift="sub" fontSize="12">x</tspan> = 2</text>
    <text x="226" y="76" className="lab-slope-down lab-label lab-gradient-map-label">f<tspan baselineShift="sub" fontSize="12">y</tspan> = 4</text>
    <text x="174" y="130" textAnchor="end" className="lab-label lab-gradient-map-label">P (1, 1)</text>

    <rect x="312" y="20" width="148" height="254" rx="16" className="lab-gradient-gauge" />
    <text x="386" y="49" textAnchor="middle" className="lab-label">起步有多陡</text>
    <rect x="338" y="83" width="18" height="114" rx="9" className="lab-demo-track" />
    <path d="M335 85H359 M333 140H362 M335 195H359" className="lab-gradient-gauge-ticks" />
    <text x="370" y="90" className="lab-note">+4.47</text>
    <text x="370" y="145" className="lab-note">0</text>
    <text x="370" y="200" className="lab-note">−4.47</text>
    <rect x="338" y={Math.min(baseline, gaugeY)} width="18" height={Math.abs(gaugeY - baseline)} rx="7" className={tone} />
    {frame.isPeak && <circle cx="347" cy={gaugeY} r="13" className="lab-gradient-peak-halo" />}
    <circle cx="347" cy={gaugeY} r="5" className={frame.derivative === 0 ? 'lab-gradient-anchor' : tone} />
    <text x="386" y="226" textAnchor="middle" className={`lab-label ${frame.derivative === 0 ? '' : tone}`}>
      {slopeStatus(frame)} {slopeNumber}
    </text>
    <text x="386" y="253" textAnchor="middle" className="lab-note">夹角 α = {frame.angleToGradient.toFixed(1)}°</text>

    <path d={arrowPath({ x: 78, y: 297 }, { x: 104, y: 297 })} className="lab-accent" />
    <text x="114" y="302" className="lab-label">最陡方向</text>
    <path d={arrowPath({ x: 222, y: 297 }, { x: 248, y: 297 })} className="lab-curve" />
    <text x="258" y="302" className="lab-label">你选的方向</text>
  </LabSvg>
}

const region = { left: 126, top: 40, side: 228 }

function GreenDiagram({ frame }: { frame: GreenFrame }) {
  const { size, step, cells, sharedEdges, boundaryEdges, outerLoop } = frame
  const cellSide = region.side / size
  const project = (point: Point) => ({ x: region.left + point.x * cellSide, y: region.top + (size - point.y) * cellSide })
  const segment = (edge: GreenFrame['boundaryEdges'][number], inset: number, length: number) => {
    const from = project(edge.from)
    const to = project(edge.to)
    const dx = Math.sign(to.x - from.x)
    const dy = Math.sign(to.y - from.y)
    const center = { x: (from.x + to.x) / 2 + dy * inset, y: (from.y + to.y) / 2 - dx * inset }
    return arrowPath({ x: center.x - dx * length / 2, y: center.y - dy * length / 2 },
      { x: center.x + dx * length / 2, y: center.y + dy * length / 2 }, inset ? 7 : 13)
  }
  return <LabSvg width={480} height={320} className="lab-demo-svg lab-green-svg" title="方格的共同边与外圈"
    description={`${size}乘${size}个小方格拼成区域 D。${stages[step].caption}。`}
    data-demo-frame={step} data-grid-size={size}>
    <rect x={region.left} y={region.top} width={region.side} height={region.side} rx="3" className="lab-green-region" />
    <text x="99" y="55" className="lab-label">D</text>
    <g className="lab-demo-fade" opacity={step === 3 ? 0 : 1}>
      {cells.map(cell => {
        const topLeft = project({ x: cell.x, y: cell.y + 1 })
        return <rect key={`${cell.x},${cell.y}`} x={topLeft.x} y={topLeft.y} width={cellSide} height={cellSide}
          className="lab-green-cell" />
      })}
      {boundaryEdges.map(edge => {
        const arrow = segment(edge, 11, 27)
        return <path key={arrow} d={arrow} className="lab-green-small-arrow" />
      })}
      <g className="lab-demo-fade" opacity={step === 2 ? .22 : 1}>
        {sharedEdges.map(([first, second]) => {
          const firstArrow = segment(first, 11, 27)
          const from = project(first.from)
          const to = project(first.to)
          return <g key={firstArrow} className={step ? 'lab-green-paired' : ''}>
            <path d={`M${from.x} ${from.y}L${to.x} ${to.y}`} className="lab-green-shared-edge lab-demo-fade" opacity={step ? 1 : 0} />
            <path d={firstArrow} className="lab-green-small-arrow" />
            <path d={segment(second, 11, 27)} className="lab-green-small-arrow" />
          </g>
        })}
      </g>
      <g className="lab-demo-fade" opacity={step === 2 ? 1 : 0}>
        {sharedEdges.map(([edge]) => {
          const from = project(edge.from)
          const to = project(edge.to)
          const cx = (from.x + to.x) / 2
          const cy = (from.y + to.y) / 2
          return <path key={`${cx},${cy}`} d={`M${cx - 8} ${cy - 8}l16 16m-16 0 16-16`} className="lab-green-cross" />
        })}
      </g>
    </g>
    <g className="lab-demo-fade" opacity={step === 3 ? 1 : 0}>
      <rect x={region.left} y={region.top} width={region.side} height={region.side} className="lab-green-loop-halo" />
      <rect x={region.left} y={region.top} width={region.side} height={region.side} className="lab-green-loop" />
      {outerLoop.map(edge => <path key={`${edge.from.x},${edge.from.y}`} d={segment(edge, 0, 40)} className="lab-green-loop" />)}
      <text x="373" y="55" className="lab-label lab-slope-up">∂D</text>
    </g>
    <text x="240" y="303" textAnchor="middle" className="lab-label">{stages[step].caption}</text>
  </LabSvg>
}

const gradientFormulas = [
  String.raw`z=x^2+2y^2,\quad P=(1,1)`,
  String.raw`\nabla z(P)=(2,4),\quad |\nabla z(P)|=2\sqrt{5}`,
  String.raw`\vec u=(\cos\theta,\sin\theta)`,
  String.raw`D_{\vec u}z=2\cos\theta+4\sin\theta`,
  String.raw`\phantom{D_{\vec u}z}=|\nabla z(P)|\cos\alpha`,
]
const greenFormulas = [
  String.raw`\oint_{\partial D}(P\,dx+Q\,dy)`,
  String.raw`\qquad=\iint_D(Q_x-P_y)\,dx\,dy`,
]

const gradientShortcuts = [
  { angle: 0, label: '沿 x 轴（0°）＝偏导 fₓ' },
  { angle: 90, label: '沿 y 轴（90°）＝偏导 fᵧ' },
  { angle: gradientAngle, label: '对准梯度（63°）' },
  { angle: gradientTangentAngle, label: '沿等高线' },
]

export function GradientAndGreen(context: MathLabContext) {
  const selection = useLabMode(context)
  const [mode, setMode] = useState<'gradient' | 'green'>(context.lessonId === 'math.calc-down.s10' ? 'green' : 'gradient')
  const [angleTime, setAngleTime] = useState(0)
  const [step, setStep] = useState<GreenStep>(0)
  const [size, setSize] = useState<GreenGridSize>(2)
  const gradient = mode === 'gradient'
  const reset = () => gradient ? setAngleTime(0) : setStep(0)
  const demo = useDemoPlayback({
    intervalMs: gradient ? 34 : 1450,
    reducedMotionIntervalMs: gradient ? 240 : 1450,
    finished: gradient ? angleTime === gradientSweepDuration : step === 3,
    onRestart: reset,
    onStep: elapsed => {
      if (gradient) setAngleTime(time => Math.min(gradientSweepDuration, time + elapsed))
      else setStep(stage => stages[Math.min(3, stage + 1)].value)
    },
  })
  const slope = gradientFrame(gradientAngleAt(angleTime))
  const whirl = greenFrame(size, step)
  const summaries = [
    `把区域切成 ${size * size} 个小方格。每格都沿四条边逆时针走一圈。`,
    `一共有 ${whirl.sharedEdges.length} 条共用边。每条边上，两格各走一次，方向刚好相反。`,
    '同一条边正着走和倒着走，加起来就是零。里面的边都抵消了。',
    '外边只走一次，连起来就是区域 D 的逆时针边界。格林公式把这一圈和整个区域里的旋转量连在一起。',
  ]
  const slopeSummary = slope.isPeak ? `两支箭头对齐了！往这个方向起步，上坡最陡，坡度约为 ${gradientMagnitude.toFixed(3)}。`
    : slope.derivative === 0 ? '绿箭头贴着等高线的切线，刚迈步时既不上升也不下降，坡度是 0。'
      : `沿绿箭头起步是${slopeStatus(slope)}，坡度约为 ${slope.derivative.toFixed(3)}。方向不同，坡度也不同。`

  function changeAngle(angle: number) {
    const exact = gradientShortcuts.find(option => Number(option.angle.toFixed(1)) === angle)
    setAngleTime(gradientTimeAt(exact?.angle ?? angle))
  }

  return <LabShell context={context} selection={selection}
    prompt={gradient ? '站在 P 点朝不同方向迈一小步。拖动方向滑杆，找找哪边上坡最陡。'
      : '把一个大方块切成小格。每格绕一圈，相邻两格共用的边会发生什么？'}
    formula={gradient ? gradientFormulas : greenFormulas} summary={gradient ? slopeSummary : summaries[step]}
    onReset={reset} demo={demo} controls={gradient ? <>
      <LabRange label="方向角 θ（度）" min={0} max={360} step={.1} value={Number(slope.angle.toFixed(1))} onChange={changeAngle} />
      <div className="lab-switch" role="group" aria-label="常见方向">
        {gradientShortcuts.map(option => <button key={option.angle} type="button"
          aria-pressed={Math.abs(slope.angle - option.angle) < 1e-9}
          onClick={() => setAngleTime(gradientTimeAt(option.angle))}>{option.label}</button>)}
      </div>
    </> : <>
      <div className="lab-switch lab-green-steps" role="group" aria-label="格林公式步骤">
        {stages.map(stage => <button key={stage.value} type="button" aria-pressed={step === stage.value}
          onClick={() => setStep(stage.value)}>{stage.label}</button>)}
      </div>
      <div className="lab-switch" role="group" aria-label="小方格排法">
        {([2, 3] as const).map(grid => <button key={grid} type="button" aria-pressed={size === grid}
          onClick={() => { setSize(grid); setStep(0) }}>{grid}×{grid}</button>)}
      </div>
    </>}>
    <LabTabs label="坡度和环流" value={mode} options={tabs} onChange={next => {
      if (next === mode) return
      demo.pause()
      setMode(next)
    }}>{gradient ? <GradientDiagram frame={slope} /> : <GreenDiagram frame={whirl} />}</LabTabs>
  </LabShell>
}
