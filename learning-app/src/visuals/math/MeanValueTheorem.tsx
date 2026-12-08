import { useState } from 'react'
import { useDemoPlayback } from '../useDemoPlayback'
import { createPlot, curvePath, LabAxes, LabRange, LabShell, LabSvg, LabTabs, useLabMode } from './LabShell'
import {
  ivtFrame, ivtRoot, ivtValue, lagrangeFrame, lagrangeValue, mvtPositionAt, mvtSweepDuration, mvtTimeAt,
  rolleFrame, rolleValue,
} from './mvt-frames'
import type { MvtMode } from './mvt-frames'
import type { MathLabContext } from './registry'
import './animated-demos.css'

const modes = [
  { value: 'lagrange', label: '平行尺找切点' },
  { value: 'rolle', label: '两端同高找平顶' },
  { value: 'ivt', label: '电梯穿过地面' },
] as const

const ranges = {
  lagrange: { label: '探针位置 x', min: 0, max: 3, step: .01, digits: 2 },
  rolle: { label: '横尺高度 y', min: .75, max: 3, step: .01, digits: 2 },
  ivt: { label: '电梯位置 x', min: 0, max: 1, step: .001, digits: 3 },
}
const lagrangePlot = createPlot(-.24, 3.24, -.1, 4.6, 480, 258, 34)
const rollePlot = createPlot(-.24, 3.24, 0, 3.55, 480, 258, 34)
const ivtPlot = createPlot(-.12, 1.16, -1.33, 1.33, 378, 268, 34)
const lagrangePath = curvePath(lagrangePlot, lagrangeValue, 0, 3)
const rollePath = curvePath(rollePlot, rolleValue, 0, 3)
const ivtPath = curvePath(ivtPlot, ivtValue, 0, 1)
const rootLabel = ivtRoot.toFixed(3)

function HighlightPoint({ cx, cy }: { cx: number; cy: number }) {
  return <>
    <circle cx={cx} cy={cy} r="13" className="lab-demo-rust-fill" />
    <circle cx={cx} cy={cy} r="6.5" className="lab-demo-moving-point" />
  </>
}

function LagrangeDiagram({ frame }: { frame: ReturnType<typeof lagrangeFrame> }) {
  const { x, y } = lagrangePlot
  const { position, value, secantSlope, tangentSlope, matched } = frame
  const left = Math.max(-.2, position - .6)
  const right = Math.min(3.2, position + .6)
  const tangentLeft = Math.max(-.2, position - .43)
  const tangentRight = Math.min(3.2, position + .43)
  return <LabSvg width={480} height={300} className="lab-demo-svg" title="拉格朗日中值定理的平行尺"
    description="两端的虚线斜率固定为 1。橙色平行尺沿曲线滑动，只有在横坐标 1.5 处与深色切线重合。"
    data-demo-frame={position.toFixed(3)} data-mvt-highlight={matched ? 'parallel' : undefined}>
    <LabAxes plot={lagrangePlot} xTicks={[1, 2, 3]} yTicks={[1, 2, 3, 4]} />
    <path d={lagrangePath} className="lab-curve" />
    <line x1={x(0)} y1={y(1)} x2={x(3)} y2={y(4)} className="lab-guide" />
    <circle cx={x(0)} cy={y(1)} r="5" className="lab-point" />
    <circle cx={x(3)} cy={y(4)} r="5" className="lab-point" />
    <text x={x(0) + 13} y={y(1) + 21} className="lab-label">A (0, 1)</text>
    <text x={x(3) - 10} y={y(4) - 12} className="lab-label" textAnchor="end">B (3, 4)</text>
    {position >= 1.5 && <>
      <line x1={x(1.5)} y1={y(0) - 4} x2={x(1.5)} y2={y(lagrangeValue(1.5))}
        className="lab-guide" />
      <text x={x(1.5)} y={y(0) + 19} className="lab-label" textAnchor="middle">ξ = 1.5</text>
      {!matched && <circle cx={x(1.5)} cy={y(lagrangeValue(1.5))} r="4.5" className="lab-open-point" />}
    </>}
    <line x1={x(left)} y1={y(value + secantSlope * (left - position))}
      x2={x(right)} y2={y(value + secantSlope * (right - position))} className="lab-accent" />
    {matched ? <HighlightPoint cx={x(position)} cy={y(value)} /> : <>
      <line x1={x(tangentLeft)} y1={y(value + tangentSlope * (tangentLeft - position))}
        x2={x(tangentRight)} y2={y(value + tangentSlope * (tangentRight - position))}
        stroke="var(--lab-ink)" strokeWidth="1.75" strokeLinecap="round" />
      <circle cx={x(position)} cy={y(value)} r="5.5" className="lab-demo-moving-point" />
    </>}
    <path d="M49 273h24" className="lab-curve" />
    <text x="81" y="278" className="lab-label">曲线</text>
    <path d="M133 273h25" className="lab-guide" />
    <text x="166" y="278" className="lab-label">两端连线</text>
    <path d="M251 273h24" className="lab-accent" />
    <text x="283" y="278" className="lab-label">平行尺</text>
    <path d="M352 273h24" stroke="var(--lab-ink)" strokeWidth="1.75" strokeLinecap="round" />
    <text x="384" y="278" className="lab-label">切线</text>
  </LabSvg>
}

function RolleDiagram({ frame }: { frame: ReturnType<typeof rolleFrame> }) {
  const { x, y } = rollePlot
  const { height, contacts, matched } = frame
  return <LabSvg width={480} height={300} className="lab-demo-svg" title="罗尔中值定理的水平尺"
    description="两端同高。水平尺上升时，两处交点向中间靠近，最后合成一处平顶。"
    data-demo-frame={height.toFixed(3)} data-mvt-highlight={matched ? 'summit' : undefined}>
    <LabAxes plot={rollePlot} xTicks={[1, 2, 3]} yTicks={[1, 2, 3]} />
    <path d={rollePath} className="lab-curve" />
    <line x1={x(0)} y1={y(.75)} x2={x(3)} y2={y(.75)} className="lab-guide" />
    <circle cx={x(0)} cy={y(.75)} r="5" className="lab-point" />
    <circle cx={x(3)} cy={y(.75)} r="5" className="lab-point" />
    <text x={x(0) + 9} y={y(.75) + 25} className="lab-label">A (0, 0.75)</text>
    <text x={x(3) - 9} y={y(.75) + 25} className="lab-label" textAnchor="end">B (3, 0.75)</text>
    <line x1={x(-.11)} y1={y(height)} x2={x(3.11)} y2={y(height)} className="lab-accent" />
    {matched ? <>
      <HighlightPoint cx={x(1.5)} cy={y(height)} />
      <text x={x(1.5)} y={y(height) - 19} className="lab-label" textAnchor="middle">ξ = 1.5</text>
    </> : contacts.map(point => <circle key={point.x} cx={x(point.x)} cy={y(point.y)}
      r="5.5" className="lab-demo-moving-point" />)}
    <path d="M63 273h25" className="lab-curve" />
    <text x="97" y="278" className="lab-label">曲线</text>
    <path d="M175 273h25" className="lab-guide" />
    <text x="209" y="278" className="lab-label">两端同高</text>
    <path d="M311 273h25" className="lab-accent" />
    <text x="345" y="278" className="lab-label">水平尺</text>
  </LabSvg>
}

function IvtDiagram({ frame }: { frame: ReturnType<typeof ivtFrame> }) {
  const { x, y } = ivtPlot
  const { position, height, atGround, side } = frame
  const top = y(1) - 17
  const bottom = y(-1) + 17
  const floor = y(0)
  const carY = y(height)
  return <LabSvg width={480} height={286} className="lab-demo-svg" title="介值定理的小电梯"
    description="电梯从地面下升到地面上，中间经过高度恰好为零的一层。"
    data-demo-frame={position.toFixed(3)} data-mvt-highlight={atGround ? 'ground' : undefined}>
    <LabAxes plot={ivtPlot} xTicks={[.25, .5, .75, 1]} yTicks={[-1, 1]} />
    <rect x="386" y={top} width="58" height={bottom - top} rx="9" className="lab-demo-accent-fill" />
    <line x1="397" y1={top + 7} x2="397" y2={bottom - 7} className="lab-guide" />
    <line x1="433" y1={top + 7} x2="433" y2={bottom - 7} className="lab-guide" />
    <path d={`M${x(0)} ${floor}H${x(1.12)} M378 ${floor}h73`} className="lab-accent" />
    <text x="368" y={floor + 27} className="lab-label" textAnchor="end">地面</text>
    <path d={ivtPath} className="lab-curve" />
    <circle cx={x(0)} cy={y(-1)} r="5" className="lab-point" />
    <circle cx={x(1)} cy={y(1)} r="5" className="lab-point" />
    <text x={x(0) + 15} y={y(-1) + 20} className="lab-label">F(0) = −1</text>
    <text x={x(1) - 12} y={y(1) - 10} className="lab-label" textAnchor="end">F(1) = 1</text>
    {side !== 'below' && <>
      <text x={x(ivtRoot)} y={floor - 16} className="lab-label" textAnchor="middle">c ≈ {rootLabel}</text>
      {!atGround && <circle cx={x(ivtRoot)} cy={floor} r="4.5" className="lab-open-point" />}
    </>}
    {!atGround && <line x1={x(position)} y1={carY} x2="392" y2={carY} className="lab-guide" />}
    <rect x="393" y={carY - 12} width="44" height="24" rx="4"
      className={atGround ? 'lab-demo-rust-solid' : 'lab-demo-cart'} />
    <line x1="415" y1={carY - 7} x2="415" y2={carY + 7}
      stroke={atGround ? 'var(--paper)' : 'var(--lab-secondary)'} strokeWidth="1.5" />
    <text x="415" y={bottom + 24} className="lab-label" textAnchor="middle">小电梯</text>
    {atGround ? <HighlightPoint cx={x(position)} cy={carY} />
      : <circle cx={x(position)} cy={carY} r="5.5" className="lab-demo-moving-point" />}
  </LabSvg>
}

export function MeanValueTheorem(context: MathLabContext) {
  const selection = useLabMode(context)
  const [mode, setMode] = useState<MvtMode>(context.lessonId === 'math.calc-up.s03' ? 'ivt' : 'lagrange')
  const [times, setTimes] = useState({ lagrange: 0, rolle: 0, ivt: 0 })
  const duration = mvtSweepDuration(mode)
  const position = mvtPositionAt(mode, times[mode])
  const setTime = (time: number) => setTimes(current => ({ ...current, [mode]: time }))
  const reset = () => setTime(0)
  const demo = useDemoPlayback({
    intervalMs: 32,
    reducedMotionIntervalMs: 240,
    finished: times[mode] === duration,
    onRestart: reset,
    onStep: elapsed => setTimes(current => ({ ...current, [mode]: Math.min(duration, current[mode] + elapsed) })),
  })
  const { label, min, max, step, digits } = ranges[mode]
  const changePosition = (value: number) => {
    const adjusted = mode === 'ivt' && value === Number(rootLabel) ? ivtRoot : value
    demo.pause()
    setTime(mvtTimeAt(mode, adjusted))
  }

  let prompt, formula, summary, diagram
  if (mode === 'lagrange') {
    const frame = lagrangeFrame(position)
    prompt = '两端连线有多斜？移动平行尺，找一处和它一样斜的切线。'
    formula = [
      String.raw`f(x)=\tfrac12x^2-\tfrac12x+1`,
      String.raw`k_{AB}=\frac{4-1}{3-0}=1`,
      frame.matched ? String.raw`f'(\xi)=f'(1.5)=1`
        : String.raw`f'(x)=x-0.5,\quad f'(${position.toFixed(2)})\approx${frame.tangentSlope.toFixed(2)}`,
    ]
    summary = frame.matched ? '贴上了！两端连线和平行尺的斜率都是 1，切线在这里也是 1。'
      : `两端连线的斜率是 1。探针在 x = ${position.toFixed(2)}，那里的切线斜率是 ${frame.tangentSlope.toFixed(2)}。`
    diagram = <LagrangeDiagram frame={frame} />
  } else if (mode === 'rolle') {
    const frame = rolleFrame(position)
    prompt = '两端同高。把横尺往上抬，看两个交点在哪里合成一点。'
    formula = [
      String.raw`f(x)=3-(x-1.5)^2`,
      String.raw`f(0)=f(3)=0.75`,
      frame.matched ? String.raw`\xi=1.5,\quad f'(\xi)=0` : `y=${frame.height.toFixed(2)}`,
    ]
    summary = frame.matched ? '横尺碰到山顶了！最高点在 x = 1.5，切线是水平的，斜率就是 0。'
      : `横尺高 ${frame.height.toFixed(2)}。横尺越高，左右两个交点越靠近。`
    diagram = <RolleDiagram frame={frame} />
  } else {
    const frame = ivtFrame(position)
    prompt = '电梯从地面下升到地面上。沿途高度连续，它什么时候经过地面？'
    formula = [
      'F(x)=x^3+x-1',
      String.raw`F(0)=-1<0,\quad F(1)=1>0`,
      frame.atGround ? String.raw`F(c)=0,\quad c\approx${rootLabel}`
        : String.raw`F(${position.toFixed(3)})\approx${frame.height.toFixed(3)}`,
    ]
    summary = frame.atGround ? `经过地面！高度刚好是 0。零点 c 约为 ${rootLabel}。`
      : frame.side === 'below' ? '电梯在地面下，高度是负数。' : `电梯在地面上，高度是正数。它经过的零点 c 约为 ${rootLabel}。`
    diagram = <IvtDiagram frame={frame} />
  }

  return <LabShell context={context} selection={selection} prompt={prompt} formula={formula} summary={summary}
    onReset={reset} demo={demo} controls={<>
      <LabRange label={label} min={min} max={max} step={step} value={Number(position.toFixed(digits))}
        onChange={changePosition} />
      {mode === 'lagrange' && <details>
        <summary>柯西中值定理</summary>
        <p>把横向距离换成另一条光滑曲线 g 的高度差。若 g 的斜率一路非零，总变化之比就等于某一点的两条切线斜率之比。取 g(x) = x，就回到上图。</p>
      </details>}
    </>}>
    <LabTabs label="中值定理与零点" value={mode} options={modes} onChange={next => {
      if (next === mode) return
      demo.pause()
      setMode(next)
    }}>{diagram}</LabTabs>
  </LabShell>
}
