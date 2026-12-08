import { useState } from 'react'
import { useDemoPlayback } from '../useDemoPlayback'
import { createPlot, curvePath, LabShell, LabSvg, useLabMode } from './LabShell'
import { fourierCounts, fourierFrame, fourierJumpPoints, squareWave } from './fourier-frames'
import type { FourierCount } from './fourier-frames'
import type { MathLabContext } from './registry'
import './animated-demos.css'

const domainStart = fourierJumpPoints[0]
const domainEnd = fourierJumpPoints[3]
const plot = createPlot(domainStart, domainEnd, -1.45, 1.45, 432, 238, 34)
const tickLabels = ['−π', '0', 'π', '2π']
const plateaus = fourierJumpPoints.slice(1).map((end, index) => {
  const start = fourierJumpPoints[index]
  return { start, end, height: squareWave((start + end) / 2) }
})

function FourierDiagram({ count, showLatest }: { count: FourierCount; showLatest: boolean }) {
  const { x, y } = plot
  const { bars, latest, sum, latestWave } = fourierFrame(count)
  const showContribution = showLatest && count > 1
  return <LabSvg width={432} height={350} className="lab-demo-svg"
    title={`${count} 项正弦叠加与方波对照`}
    description="虚线是目标方波，绿线是正弦叠加的结果。下面的柱子越高，这一次正弦波的振幅越大。绿色柱子表示已经加进去的项。"
    data-demo-frame={count}>
    <path d="M24 22h23" className="lab-guide" />
    <text x="54" y="27" className="lab-label">目标方波</text>
    <path d="M149 22h23" className="lab-curve" />
    <text x="179" y="27" className="lab-label">叠加结果</text>
    {showContribution && <>
      <path d="M274 22h23" className="lab-fourier-contribution" />
      <text x="304" y="27" className="lab-label">最后一项</text>
    </>}

    {fourierJumpPoints.map((point, index) => <g key={point}>
      <path d={`M${x(point)} 44V198`} className="lab-grid" />
      <text x={x(point)} y="218" textAnchor="middle" className="lab-tick">{tickLabels[index]}</text>
    </g>)}
    {[-1, 1].map(value => <g key={value}>
      <path d={`M${x(domainStart)} ${y(value)}H${x(domainEnd)}`} className="lab-grid" />
      <text x="25" y={y(value) + 5} textAnchor="end" className="lab-tick">{value > 0 ? '+1' : '−1'}</text>
    </g>)}
    <path d={`M${x(domainStart)} ${y(0)}H408m-5 -4 5 4-5 4`} className="lab-axis" />
    <text x="413" y={y(0) + 5} className="lab-label">x</text>
    {plateaus.map(({ start, end, height }) => <g key={start}>
      <path d={`M${x(start)} ${y(height)}H${x(end)}`} className="lab-guide" />
      {[start, end].map(point => <circle key={point} cx={x(point)} cy={y(height)} r="3.7"
        fill="var(--paper)" stroke="var(--muted)" strokeWidth="1.4" />)}
    </g>)}
    {showContribution && <path d={curvePath(plot, latestWave, domainStart, domainEnd, 480)}
      className="lab-fourier-contribution" />}
    <path d={curvePath(plot, sum, domainStart, domainEnd, 480)} className="lab-curve lab-fourier-sum" />
    {fourierJumpPoints.map(point => <circle key={point} cx={x(point)} cy={y(0)} r="3.8" className="lab-point" />)}

    <path d="M24 232H408" stroke="var(--lab-grid)" />
    <text x="24" y="254" className="lab-label">各次谐波振幅</text>
    <text x="408" y="254" textAnchor="end" className="lab-note">第 {latest.frequency} 次 ≈ {latest.amplitude.toFixed(3)}</text>
    <path d="M24 318H408" className="lab-axis" />
    {bars.map(({ frequency, amplitude, active }, index) => {
      const center = 36 + index * (360 / 14)
      const height = 53 * amplitude / bars[0].amplitude
      return <g key={frequency}>
        <rect x={center - 7} y={318 - height} width="14" height={height} rx="1.6"
          className={active ? 'lab-demo-accent-solid' : 'lab-demo-track'}>
          <title>第 {frequency} 次，振幅 {amplitude.toFixed(5)}{active ? '，已加入' : ''}</title>
        </rect>
        {showContribution && frequency === latest.frequency && <circle cx={center} cy={314 - height}
          r="2.5" className="lab-demo-rust-solid" />}
        <text x={center} y="337" textAnchor="middle" className="lab-tick">{frequency}</text>
      </g>
    })}
  </LabSvg>
}

export function FourierWaves(context: MathLabContext) {
  const selection = useLabMode(context)
  const [count, setCount] = useState<FourierCount>(1)
  const [showLatest, setShowLatest] = useState(true)
  const demo = useDemoPlayback({
    intervalMs: 940,
    finished: count === 15,
    onRestart: () => setCount(1),
    onStep: () => setCount(current => fourierCounts[Math.min(fourierCounts.indexOf(current) + 1, fourierCounts.length - 1)]),
  })
  const lastFrequency = 2 * count - 1

  return <LabShell context={context} selection={selection} demo={demo}
    prompt="从一条圆滑的正弦波开始。加上越来越细的小波，看看台阶是怎样拼出来的。"
    formula={[
      String.raw`S_M(x)=\dfrac{4}{\pi}\sum_{k=1}^{M}\dfrac{\sin((2k-1)x)}{2k-1}`,
      String.raw`M=${count},\quad n_{\text{最后}}=${lastFrequency}`,
      String.raw`S_M(k\pi)=\dfrac{-1+1}{2}=0\quad (k\in\mathbb Z)`,
    ]}
    summary={count === 1
      ? '第一项只有一个圆滑的大波。每加一项，都是加上一个振幅更小、摆动更快的波。'
      : `现在叠了 ${count} 项。每到跳点（0、±π、2π 等），绿线仍经过 0，正好是两边高度的平均值。`}
    onReset={() => { setCount(1); setShowLatest(true) }}
    controls={<>
      <div className="lab-switch" role="group" aria-label="谐波项数">
        {fourierCounts.map(option => <button key={option} type="button" aria-pressed={count === option}
          onClick={() => setCount(option)}>{option} 项</button>)}
      </div>
      <label className="lab-radio-line">
        <input type="checkbox" checked={showLatest} onChange={event => setShowLatest(event.currentTarget.checked)} />
        显示最后一项波形
      </label>
    </>}>
    <FourierDiagram count={count} showLatest={showLatest} />
  </LabShell>
}
