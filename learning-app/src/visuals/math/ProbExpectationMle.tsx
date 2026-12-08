import { useState } from 'react'
import { useDemoPlayback } from '../useDemoPlayback'
import { createPlot, curvePath, LabRange, LabShell, LabSvg, LabTabs, useLabMode } from './LabShell'
import {
  discreteFrame, discreteRanges, expectationDuration, expectationPresets, expectationPresetTimes,
  expectationTour, likelihoodDuration, likelihoodEnd, likelihoodFrame, likelihoodPeak, likelihoodPositionAt,
  likelihoodStart, likelihoodTimeAt, likelihoodValue, moveExpectationWeight,
} from './prob-mle-frames'
import type { DiscreteDistribution, ExpectationPreset } from './prob-mle-frames'
import type { MathLabContext } from './registry'
import './animated-demos.css'

const modes = [
  { value: 'discrete', label: '离散分布' },
  { value: 'expectation', label: '期望与方差' },
  { value: 'mle', label: '最大似然找峰' },
] as const
type ProbabilityMode = typeof modes[number]['value']

const lessonModes: Record<string, ProbabilityMode> = { 'math.prob.s05': 'expectation', 'math.prob.s08': 'mle' }
const distributionLabels = { binomial: '二项分布', poisson: '泊松分布' }
const distributions = Object.keys(distributionLabels) as DiscreteDistribution[]
const weightPresets = Object.keys(expectationPresets) as ExpectationPreset[]
const parameterLabels = { binomial: '单次成功率 p', poisson: '平均次数 λ' }
const binomialPlot = createPlot(-.75, 10.75, 0, .46, 420, 250, 36)
const poissonPlot = createPlot(-.75, 16.75, 0, .46, 420, 250, 36)

const probabilityText = (value: number) => Number(value.toPrecision(6)).toString()

function DiscreteDiagram({ kind, frame }: { kind: DiscreteDistribution; frame: ReturnType<typeof discreteFrame> }) {
  const plot = kind === 'binomial' ? binomialPlot : poissonPlot
  const { x, y, xMin, xMax, yMax } = plot
  const axisY = y(0)
  const barWidth = (x(1) - x(0)) * .72
  const meanLabel = frame.mean.toFixed(2)
  return <LabSvg width={420} height={250} className="lab-demo-svg" title={`${distributionLabels[kind]}柱状图`}
    description={`柱高是恰好取到 k 的概率。最高柱是 ${frame.modes.join(' 和 ')}，虚线画在平均值 ${meanLabel}。`}
    data-demo-frame={frame.parameter.toFixed(3)} data-prob-mean={frame.mean.toFixed(3)} data-prob-modes={frame.modes.join(',')}>
    {[.1, .2, .3, .4].map(value => <g key={value}>
      <path className="lab-grid" d={`M${x(xMin)} ${y(value)}H${x(xMax)}`} />
      <text x={x(xMin) - 7} y={y(value) + 5} textAnchor="end" className="lab-tick">{value}</text>
    </g>)}
    {frame.bars.map(({ k, probability }) => <rect key={k} x={x(k) - barWidth / 2} y={y(probability)} width={barWidth}
      height={axisY - y(probability)} rx="2" data-prob-k={k} stroke="var(--lab-primary)" strokeWidth=".7"
      className={frame.modes.includes(k) ? 'lab-demo-accent-solid' : 'lab-demo-accent-fill'}>
      <title>P(X = {k}) ≈ {probabilityText(probability)}</title>
    </rect>)}
    <path className="lab-axis" d={`M${x(xMin)} ${y(yMax)}V${axisY}H${x(xMax) + 5}`} />
    {frame.bars.filter(({ k }) => kind === 'binomial' || k % 2 === 0).map(({ k }) => <g key={k}>
      <path className="lab-axis" d={`M${x(k)} ${axisY}v4`} />
      <text x={x(k)} y={axisY + 21} textAnchor="middle" className="lab-tick">{k}</text>
    </g>)}
    <line x1={x(frame.mean)} y1={y(yMax)} x2={x(frame.mean)} y2={axisY - 2}
      stroke="var(--lab-secondary)" strokeWidth="2.1" strokeDasharray="5 5" />
    <text x="36" y="24" className="lab-label">P(X = k)</text>
    <rect x="173" y="12" width="12" height="12" rx="2" className="lab-demo-accent-solid" />
    <text x="191" y="23" className="lab-note">众数</text>
    <path d="M257 18h20" stroke="var(--lab-secondary)" strokeWidth="2" strokeDasharray="5 4" />
    <text x="286" y="23" className="lab-note">E(X) = {meanLabel}</text>
    <text x="397" y={axisY + 5} className="lab-label">k</text>
  </LabSvg>
}

function ExpectationDiagram({ frame }: { frame: ReturnType<typeof expectationTour> }) {
  const { positions, probabilities, mean, variance } = frame
  const x = (position: number) => 40 + 340 * position / 6
  const beamY = 178
  const scaleY = beamY + 84
  const standX = x(mean)
  const varianceWidth = 190 * variance / 5
  // Lift the right block as it approaches the middle block so both remain visible at x = 3.
  const rightLift = 80 * Math.sqrt(Math.max(0, 1 - ((positions[2] - 3) / .9) ** 2))
  return <LabSvg width={420} height={289} className="lab-demo-svg" title="期望与方差的跷跷板"
    description={`砝码的大小代表各自的概率，支点在它们的加权平均值 ${mean.toFixed(3)}，方差为 ${variance.toFixed(3)}。`}
    data-demo-frame={`${positions[0].toFixed(3)}/${positions[2].toFixed(3)}/${probabilities[2].toFixed(3)}`}
    data-expectation-mean={mean.toFixed(3)} data-expectation-variance={variance.toFixed(3)}>
    <text x="40" y="31" className="lab-label">方差</text>
    <rect x="101" y="19" width="190" height="12" rx="6" className="lab-demo-track" />
    <rect x="101" y="19" width={varianceWidth} height="12" rx="6" className="lab-demo-accent-solid" />
    <text x="307" y="31" className="lab-label">{variance.toFixed(3)}</text>
    {positions.map((position, index) => {
      const center = x(position)
      const lift = index === 2 ? rightLift : 0
      const floor = beamY - lift
      const height = 92 * probabilities[index]
      const tint = index === 2 ? 'lab-demo-rust-fill' : 'lab-demo-accent-fill'
      return <g key={index}>
        {lift > 0 && <path d={`M${center} ${floor}V${beamY}`} className="lab-guide" />}
        <rect x={center - 16} y={floor - height} width="32" height={height} rx="3" className={tint}
          stroke={index === 2 ? 'var(--lab-secondary)' : 'var(--lab-primary)'} strokeWidth="1.3" />
        <text x={center} y={floor - height - 8} className="lab-label" textAnchor="middle">
          {Number((100 * probabilities[index]).toFixed(1))}%
        </text>
      </g>
    })}
    <rect x="22" y={beamY} width="376" height="8" rx="4" fill="var(--lab-ink)" />
    <path d={`M${standX} ${beamY + 8}l-19 32h38Z`} className="lab-region" strokeLinejoin="round" />
    <text x={standX} y={scaleY - 20} textAnchor="middle" className="lab-label">支点 {mean.toFixed(3)}</text>
    <path d={`M${standX} ${scaleY - 16}v16`} className="lab-guide" />
    <path className="lab-axis" d={`M${x(0)} ${scaleY}H${x(6)}`} />
    {Array.from({ length: 7 }, (_, value) => <g key={value}>
      <path className="lab-axis" d={`M${x(value)} ${scaleY - 3}v5`} />
      <text x={x(value)} y={scaleY + 17} textAnchor="middle" className="lab-tick">{value}</text>
    </g>)}
  </LabSvg>
}

const likelihoodPlot = createPlot(0, 1, 0, .00265, 420, 250, 47)
const likelihoodCurve = curvePath(likelihoodPlot, likelihoodValue, 0, 1, 120)
const likelihoodFill = `${likelihoodCurve} L${likelihoodPlot.x(0)},${likelihoodPlot.y(0)} Z`
const likelihoodClimb = curvePath(likelihoodPlot, likelihoodValue, 0, likelihoodPeak, 84)
const likelihoodHeight = likelihoodValue(likelihoodPeak)

function LikelihoodDiagram({ frame }: { frame: ReturnType<typeof likelihoodFrame> }) {
  const { p, likelihood, side } = frame
  const { x, y, yMax } = likelihoodPlot
  const baseline = y(0)
  const summit = side === 'summit'
  return <LabSvg width={420} height={250} className="lab-demo-svg" title="硬币 7 正 3 反的似然山峰"
    description={`探针在正面概率 p = ${p.toFixed(3)}。${summit ? '正在似然最高点。' : side === 'uphill' ? '往右走会经过更高的地方。' : '已经过了最高点，往右走会下降。'}`}
    data-demo-frame={p.toFixed(3)} data-mle-side={side}>
    {[.001, .002].map(value => <g key={value}>
      <path className="lab-grid" d={`M${x(0)} ${y(value)}H${x(1)}`} />
      <text x={x(0) - 6} y={y(value) + 4} textAnchor="end" className="lab-tick">{value}</text>
    </g>)}
    <path d={likelihoodFill} className="lab-demo-accent-fill" />
    <path d={likelihoodCurve} className="lab-curve" opacity=".52" />
    <path d={p < likelihoodPeak ? curvePath(likelihoodPlot, likelihoodValue, 0, p) : likelihoodClimb} className="lab-curve" />
    {side === 'downhill' && <path d={curvePath(likelihoodPlot, likelihoodValue, likelihoodPeak, p)} className="lab-accent" />}
    <path className="lab-axis" d={`M${x(0)} ${y(yMax)}V${baseline}H${x(1) + 6}`} />
    {[0, .2, .4, .6, .8, 1].map(tick => <g key={tick}>
      <path className="lab-axis" d={`M${x(tick)} ${baseline}v4`} />
      <text x={x(tick)} y={baseline + 21} textAnchor="middle" className="lab-tick">{tick}</text>
    </g>)}
    <line x1={x(p)} y1={y(likelihood)} x2={x(p)} y2={baseline} className="lab-guide" />
    {side !== 'uphill' && <>
      <rect x="244" y="12" width="131" height="28" rx="14" className="lab-demo-accent-fill" opacity={summit ? 1 : .6} />
      <text x="309.5" y="31" textAnchor="middle" className="lab-label">峰顶 p̂ = 0.70</text>
      {summit ? <circle cx={x(p)} cy={y(likelihood)} r="13" className="lab-demo-accent-fill" />
        : <circle cx={x(likelihoodPeak)} cy={y(likelihoodHeight)} r="4.5" className="lab-point" />}
    </>}
    <circle cx={x(p)} cy={y(likelihood)} r={summit ? 6.5 : 5.5} className={summit ? 'lab-point' : 'lab-demo-moving-point'} />
    <text x="47" y="31" className="lab-label">似然 L(p)</text>
    <text x="376" y="239" textAnchor="end" className="lab-note">正面概率 p</text>
  </LabSvg>
}

function likelihoodTex(value: number) {
  if (value >= .0001) return value.toFixed(7)
  const [mantissa, exponent] = value.toExponential(4).split('e')
  return `${mantissa}\\times10^{${Number(exponent)}}`
}

const distributionDuration = 5200

export function ProbExpectationMle(context: MathLabContext) {
  const selection = useLabMode(context)
  const [mode, setMode] = useState<ProbabilityMode>(lessonModes[context.lessonId ?? ''] ?? 'discrete')
  const [kind, setKind] = useState<DiscreteDistribution>('binomial')
  const [parameters, setParameters] = useState<Record<DiscreteDistribution, number>>({
    binomial: discreteRanges.binomial.min, poisson: discreteRanges.poisson.min,
  })
  const [weight, setWeight] = useState<{ elapsed: number; x3?: number }>({ elapsed: 0 })
  const [coin, setCoin] = useState<{ elapsed: number; outside?: number }>({ elapsed: 0 })
  const range = discreteRanges[kind]
  const setParameter = (value: number) => setParameters(current => ({ ...current, [kind]: value }))
  const discrete = discreteFrame(kind, Number(parameters[kind].toFixed(kind === 'binomial' ? 3 : 2)))
  const tour = expectationTour(weight.elapsed)
  const balance = weight.x3 === undefined ? tour : moveExpectationWeight(tour, weight.x3)
  const likelihood = likelihoodFrame(coin.outside ?? Number(likelihoodPositionAt(coin.elapsed).toFixed(3)))

  function reset() {
    if (mode === 'discrete') setParameter(range.min)
    else if (mode === 'expectation') setWeight({ elapsed: 0 })
    else setCoin({ elapsed: 0 })
  }

  const playback = useDemoPlayback({
    intervalMs: 32,
    reducedMotionIntervalMs: 240,
    finished: mode === 'discrete' ? parameters[kind] === range.max
      : mode === 'expectation' ? weight.elapsed === expectationDuration
      : coin.elapsed === likelihoodDuration,
    onRestart: reset,
    onStep: elapsed => {
      if (mode === 'discrete') {
        setParameters(current => ({ ...current, [kind]: Math.min(range.max,
          current[kind] + (range.max - range.min) * elapsed / distributionDuration) }))
      } else if (mode === 'expectation') {
        setWeight(current => ({ elapsed: Math.min(expectationDuration, current.elapsed + elapsed) }))
      } else {
        setCoin(current => ({ elapsed: Math.min(likelihoodDuration, current.elapsed + elapsed) }))
      }
    },
  })

  let prompt, formula, summary, diagram, controls
  if (mode === 'discrete') {
    const modeLabel = discrete.modes.join(' 和 ')
    const highest = probabilityText(discrete.bars[discrete.modes[0]].probability)
    prompt = '移一移滑块，看看哪根柱子变成最高。虚线标的是平均会发生几次。'
    formula = kind === 'binomial' ? [
      String.raw`P(X=k)=\binom{10}{k}p^k(1-p)^{10-k}`,
      String.raw`E(X)=10p=${discrete.mean.toFixed(2)}`,
    ] : [
      String.raw`P(X=k)=\frac{e^{-\lambda}\lambda^k}{k!}`,
      String.raw`E(X)=\lambda=${discrete.mean.toFixed(2)}`,
    ]
    summary = `最高的柱子在 ${modeLabel}，各自的概率约为 ${highest}。虚线在平均值 ${discrete.mean.toFixed(2)}。${kind === 'poisson' ? '图中画到 16 次，更多次也有很小的概率。' : ''}`
    diagram = <DiscreteDiagram frame={discrete} kind={kind} />
    controls = <>
      <div className="lab-switch" role="group" aria-label="分布类型">
        {distributions.map(value => <button key={value} type="button" aria-pressed={value === kind} onClick={() => setKind(value)}>
          {distributionLabels[value]}
        </button>)}
      </div>
      <LabRange label={parameterLabels[kind]} {...range} value={discrete.parameter} onChange={setParameter} />
      <details>
        <summary>查看各柱概率</summary>
        <div className="table-scroll"><table>
          <thead><tr><th scope="col">次数 k</th><th scope="col">概率 P(X = k)（约）</th></tr></thead>
          <tbody>
            {discrete.bars.map(({ k, probability }) => <tr key={k}><td>{k}</td><td>{probabilityText(probability)}</td></tr>)}
            {kind === 'poisson' && <tr><td>超过 16</td><td>{probabilityText(discrete.tail)}</td></tr>}
          </tbody>
        </table></div>
      </details>
    </>
  } else if (mode === 'expectation') {
    const activePreset = weightPresets.find(value => {
      const { positions, probabilities } = expectationPresets[value]
      return positions.every((position, index) => position === balance.positions[index] && probabilities[index] === balance.probabilities[index])
    })
    prompt = '把概率当成砝码的重量。把砝码往两边挪，找找支点和方差各自会怎么变。'
    formula = [String.raw`E(X)=\sum_i p_ix_i`, String.raw`D(X)=\sum_i p_i(x_i-E(X))^2`]
    summary = Math.abs(balance.mean - 3) < 1e-12
      ? '支点在 3。点一点「集中在中间」和「往两头散开」，支点都在原处，砝码越散开，方差越大。'
      : `支点移到 ${balance.mean.toFixed(3)}。右边的砝码越重或越远，支点就越往右。`
    diagram = <ExpectationDiagram frame={balance} />
    controls = <>
      <div className="lab-switch" role="group" aria-label="砝码摆法">
        {weightPresets.map(value => <button key={value} type="button"
          aria-pressed={activePreset === value}
          onClick={() => setWeight({ elapsed: expectationPresetTimes[value] })}>
          {expectationPresets[value].label}
        </button>)}
      </div>
      <LabRange label="右侧砝码位置 x₃" min={3} max={6} step={.01} value={Number(balance.positions[2].toFixed(2))}
        onChange={x3 => setWeight(current => ({ ...current, x3 }))} />
    </>
  } else {
    const { p, side } = likelihood
    prompt = '硬币抛出 7 正 3 反。拖动探针，找出最容易让这串结果出现的正面概率。'
    formula = [
      'L(p)=p^7(1-p)^3',
      String.raw`L(${p.toFixed(3)})\approx ${likelihoodTex(likelihood.likelihood)}`,
      String.raw`\ln L(${p.toFixed(3)})\approx${likelihood.logLikelihood.toFixed(3)}`,
      String.raw`(\ln L)'=\frac7p-\frac3{1-p}`,
      String.raw`(\ln L)'${side === 'summit' ? '=' : side === 'uphill' ? '>' : '<'}0`,
    ]
    summary = side === 'summit' ? '到山顶了！正面概率取 0.70 时，这串 7 正 3 反的结果最容易出现。'
      : side === 'uphill' ? '探针在上坡。把正面概率往右一点，看到这串结果的可能性会变大。'
        : '探针已过山顶。继续往右，看到这串结果的可能性会变小。'
    diagram = <LikelihoodDiagram frame={likelihood} />
    controls = <LabRange label="正面概率 p" min={.05} max={.95} step={.001} value={p} onChange={value => {
      setCoin({ elapsed: likelihoodTimeAt(value), outside: value < likelihoodStart || value > likelihoodEnd ? value : undefined })
    }} />
  }

  return <LabShell context={context} selection={selection} prompt={prompt} formula={formula} summary={summary}
    onReset={reset} controls={controls} demo={{ ...playback, onToggle: () => {
      if (mode === 'expectation' && weight.x3 !== undefined) setWeight({ elapsed: 0 })
      playback.onToggle()
    } }}>
    <LabTabs label="概率统计三个图解" value={mode} options={modes} onChange={next => {
      playback.pause()
      setMode(next)
    }}>{diagram}</LabTabs>
  </LabShell>
}
