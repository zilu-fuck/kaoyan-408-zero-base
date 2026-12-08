import { useState } from 'react'
import { useDemoPlayback } from '../useDemoPlayback'
import { LabRange, LabShell, LabSvg, LabTabs, useLabMode } from './LabShell'
import type { MathLabContext } from './registry'
import { arithmeticPairing, geometricHalves, geometricSteps, shiftedSubtraction, subtractionSteps } from './sequence-frames'
import './animated-demos.css'

type SequenceMode = 'arithmetic' | 'halves' | 'subtract'
const modes: readonly { value: SequenceMode; label: string }[] = [
  { value: 'arithmetic', label: '等差阶梯配对' },
  { value: 'halves', label: '等比折半面积' },
  { value: 'subtract', label: '错位相减消项' },
]

function ArithmeticDiagram({ progress }: { progress: number }) {
  const { rows, slide } = arithmeticPairing(progress)
  const width = 39
  const height = 25
  return <LabSvg className="lab-demo-svg" width={480} height={226} title="五级阶梯拼成长方形"
    description="把倒扣的第二份阶梯移进虚线框，每一行合起来有六格。" data-demo-frame={Math.round(progress)}>
    <rect x="84" y="49" width={6 * width} height={5 * height} rx="3" className="lab-guide lab-demo-unfilled" />
    <rect x="84" y="19" width="13" height="13" rx="3" className="lab-demo-accent-fill" />
    <text x="104" y="31" className="lab-label">原阶梯</text>
    <rect x="210" y="19" width="13" height="13" rx="3" className="lab-demo-rust-fill" />
    <text x="230" y="31" className="lab-label">倒扣一份</text>
    {rows.map(({ first }, row) => Array.from({ length: first }, (_, column) =>
      <rect key={`${row}-${column}`} x={85 + column * width} y={50 + row * height} width={width - 2} height={height - 2}
        rx="3" className="lab-demo-accent-fill" />))}
    <g transform={`translate(${slide * 104} ${slide * 25})`}>
      {rows.map(({ first, reflected }, row) => Array.from({ length: reflected }, (_, column) =>
        <rect key={`${row}-${column}`} x={85 + (first + column) * width} y={50 + row * height} width={width - 2}
          height={height - 2} rx="3" className="lab-demo-rust-fill" />))}
    </g>
    <path d="M84 182v5H318v-5" className="lab-guide" />
    <text x="201" y="207" textAnchor="middle" className="lab-note">每行 6 格，共 5 行</text>
  </LabSvg>
}

function HalvesDiagram({ step }: { step: number }) {
  const { pieces, sum, remaining } = geometricHalves(step)
  const size = 180
  return <LabSvg className="lab-demo-svg" width={480} height={230} title="单位正方形不断折半"
    description="每一次给剩余空白的一半上色，彩色总面积靠近一。" data-demo-frame={step}>
    <rect x="57" y="24" width={size} height={size} className="lab-demo-unfilled" />
    {pieces.map(({ x, y, width, height, denominator, filled }, index) =>
      <g key={denominator} transform={`translate(${57 + size * x} ${24 + size * y})`}
        className="lab-demo-fade" opacity={filled ? 1 : 0}>
        <rect width={size * width} height={size * height}
          className={index % 2 ? 'lab-demo-rust-fill' : 'lab-demo-accent-fill'} stroke="var(--paper)" />
        {denominator <= 16 && <text x={size * width / 2} y={size * height / 2} dy=".35em" textAnchor="middle" className="lab-label">
          1/{denominator}
        </text>}
      </g>)}
    <rect x="57" y="24" width={size} height={size} className="lab-axis lab-demo-unfilled" />
    <text x="275" y="66" className="lab-note">已填面积</text>
    <text x="275" y="92" className="lab-label">{sum.toFixed(4)}</text>
    <text x="275" y="142" className="lab-note">剩余空白</text>
    <text x="275" y="168" className="lab-label">{remaining.toFixed(4)}</text>
  </LabSvg>
}

const powers = ['2', '2²', '2³', '2⁴', '2⁵']
const column = (index: number) => 99 + 76 * index

function SubtractionDiagram({ step }: { step: number }) {
  const { shift, middle, reduced } = shiftedSubtraction(step)
  return <LabSvg className="lab-demo-svg" width={480} height={219} title="相同幂次上下对齐"
    description="下行乘二后向右移一列。划掉两个相同的部分，上行每个中间列还剩一份。" data-demo-frame={step}>
    {shift > 0 && middle.map(({ power, cancelled }) => <rect key={power} x={column(power - 1) - 34} y="30" width="68"
      height="99" rx="7" className={cancelled ? 'lab-demo-unfilled' : 'lab-demo-accent-fill'} />)}
    <text x="29" y="68" className="lab-label">S</text>
    <text x="25" y="117" className="lab-label">2S</text>
    <text x={column(0)} y="68" textAnchor="middle">2</text>
    <g className="lab-demo-slide" style={{ transform: `translateX(${76 * shift}px)` }}>
      {powers.slice(1).map((power, index) => <text key={power} x={column(index)} y="117" textAnchor="middle"
        className={middle[index]?.cancelled ? 'lab-demo-cancelled' : undefined}>
        {index + 1}·{power}
      </text>)}
    </g>
    {middle.map(({ power, cancelled, cancelledCoefficient }) => <g key={power} textAnchor="middle">
      {cancelled ? <>
        <text x={column(power - 1)} y="61" className="lab-demo-cancelled">{cancelledCoefficient}·{powers[power - 1]}</text>
        <text x={column(power - 1)} y="83" className="lab-label">+{powers[power - 1]}</text>
      </> : <text x={column(power - 1)} y="68">{power}·{powers[power - 1]}</text>}
    </g>)}
    <path d="M25 142H455" className="lab-axis" />
    <text x="240" y="178" className="lab-label" textAnchor="middle">
      {reduced ? 'S = 3·2⁵ + 2 = 98' : step === 4 ? 'S − 2S = 2 + 2² + 2³ + 2⁴ − 4·2⁵' : shift ? '对齐同一种幂次，再减对应的份数' : '乘以 2，下行每项的幂次都升一格'}
    </text>
  </LabSvg>
}

export function SequenceSeries(context: MathLabContext) {
  const selection = useLabMode(context)
  const [mode, setMode] = useState<SequenceMode>(context.lessonId === 'math.calc-down.s06' ? 'halves' : 'arithmetic')
  const [progress, setProgress] = useState(0)
  const reset = () => setProgress(0)
  const maximum = mode === 'arithmetic' ? 100 : mode === 'halves' ? geometricSteps : subtractionSteps
  const demo = useDemoPlayback({
    intervalMs: mode === 'arithmetic' ? 32 : 850,
    reducedMotionIntervalMs: mode === 'arithmetic' ? 220 : 850,
    finished: progress >= maximum,
    onRestart: reset,
    onStep: elapsed => setProgress(value => Math.min(maximum, value + (mode === 'arithmetic' ? elapsed / 30 : 1))),
  })
  const { remaining, sum } = geometricHalves(progress)
  const subtraction = shiftedSubtraction(progress)
  const prompt = {
    arithmetic: '把一份阶梯倒扣过来，两份为什么正好拼成一个长方形？',
    halves: '每次只填掉剩余空白的一半，彩色面积会越来越靠近多少？',
    subtract: '乘以 2 再错位相减，每个中间列还能留下一些什么？',
  }[mode]
  const formula = {
    arithmetic: [String.raw`2S_5=5\times6=30`, String.raw`S_n=\dfrac{n(a_1+a_n)}{2}`],
    halves: progress === 0 ? ['S_0=0'] : [String.raw`S_{${progress}}=1-\dfrac{1}{${1 / remaining}}`,
      String.raw`1-S_{${progress}}=\dfrac{1}{${1 / remaining}}`],
    subtract: subtraction.reduced
      ? [String.raw`2+2^2+2^3+2^4=2^5-2`, String.raw`S=4\cdot2^5-(2^5-2)=98`]
      : [String.raw`S=2+2\cdot2^2+3\cdot2^3+4\cdot2^4`],
  }[mode]
  const summary = {
    arithmetic: progress >= 100 ? '配对完成。5 行每行 6 格，两份共有 30 格，一份就是 15 格。' : `配对进度 ${Math.round(progress)}%。把第二份滑进虚线框。`,
    halves: `已填 ${progress} 块。累计面积 ${sum.toFixed(4)}，距 1 还差 ${remaining.toFixed(4)}。`,
    subtract: ['上行是 S，下行是 2S。', '下行右移一格，同幂次上下对齐。', ...subtraction.middle.map(({ power }) =>
      `划去这一列相同的部分后，上行还剩一份 ${powers[power - 1]}。`), '中间余下的是等比和，可以用头尾算出，得到 S = 98。'][Math.floor(progress)],
  }[mode]

  return <LabShell context={context} selection={selection} prompt={prompt} formula={formula} summary={summary} demo={demo}
    onReset={reset} controls={<LabRange label={mode === 'arithmetic' ? '配对进度（%）' : '演示步数'}
      min={0} max={maximum} step={1} value={Math.round(progress)} onChange={setProgress} />}>
    <LabTabs label="数列演示" options={modes} value={mode} onChange={next => { demo.pause(); setMode(next); reset() }}>
      {mode === 'arithmetic' ? <ArithmeticDiagram progress={progress} />
        : mode === 'halves' ? <HalvesDiagram step={progress} /> : <SubtractionDiagram step={progress} />}
    </LabTabs>
  </LabShell>
}
