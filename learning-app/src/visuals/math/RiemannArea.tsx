import { useId, useState } from 'react'
import { useDemoPlayback } from '../useDemoPlayback'
import { LabAxes, LabRange, LabShell, LabSvg, createPlot, curvePath, useLabMode } from './LabShell'
import { fractionTex, fractionText, riemannSums, signedLineArea } from './math-core'
import type { MathLabContext } from './registry'

const rectanglePlot = createPlot(.7, 3.35, -.6, 7.8)
const signedPlot = createPlot(-.3, 3.35, -1.45, 2.55)
const linear = (x: number) => 2 * x + 1
const signed = (x: number) => x - 1
const refinements = [4, 8, 16, 32]

export function RiemannArea(context: MathLabContext) {
  const selection = useLabMode(context, 'math.l1.q16')
  const [n, setN] = useState(4)
  const [endpoint, setEndpoint] = useState<'left' | 'right'>('left')
  const [signedStep, setSignedStep] = useState(0)
  const patternId = useId()
  const isSigned = selection.mode === 'review' && selection.questionId === 'math.l1.q16'
  const sum = riemannSums(n)
  const area = signedLineArea()
  const nextRefinement = refinements.find(count => count > n)
  const demo = useDemoPlayback({
    intervalMs: 850,
    finished: isSigned ? signedStep === 3 : nextRefinement === undefined,
    onStep: () => {
      if (isSigned) setSignedStep(signedStep + 1)
      else if (nextRefinement !== undefined) setN(nextRefinement)
    },
    onRestart: () => {
      if (isSigned) setSignedStep(0)
      else setN(refinements[0])
    },
  })
  const reset = () => { setN(4); setEndpoint('left'); setSignedStep(0) }
  const summary = isSigned
    ? `横轴下积分 ${fractionText(area.negative)}，横轴上积分 ${fractionText(area.positive)}。有符号积分 ${fractionText(area.integral)}；几何面积 ${fractionText(area.geometric)}。`
    : `分成 ${n} 条，每条宽 ${fractionText(sum.width)}，当前用${endpoint === 'left' ? '左' : '右'}端点。左和 ${fractionText(sum.left)}，右和 ${fractionText(sum.right)}，精确积分 ${fractionText(sum.integral)}。`
  const { x, y } = signedPlot

  return <LabShell context={context} selection={selection} demo={demo} summary={summary} onReset={reset} onPresetChange={reset}
    prompt={isSigned ? '横轴下面的那块，在积分和几何面积里各算什么符号？' : '把长方形切得更窄，左右两种加法会靠近哪个数？'}
    formula={isSigned
      ? [
        `\\int_0^3(x-1)\\,dx=${fractionTex(area.negative)}+${fractionTex(area.positive)}=${fractionTex(area.integral)}`,
        `\\int_0^3|x-1|\\,dx=\\frac12+2=${fractionTex(area.geometric)}`,
      ]
      : [
        `L_n=10-\\frac4n=${fractionTex(sum.left)},\\quad R_n=10+\\frac4n=${fractionTex(sum.right)}`,
        `\\Delta x=\\frac2n=${fractionTex(sum.width)},\\quad \\int_1^3(2x+1)\\,dx=${fractionTex(sum.integral)}`,
      ]}
    controls={isSigned ? <p className="lab-summary">斜线阴影在横轴下，实色填充在横轴上。穿过横轴的位置是 x = 1。</p> : <>
      <LabRange label="分割条数 n" min={1} max={48} step={1} value={n} onChange={setN} />
      <div className="lab-actions" role="group" aria-label="长方形取样端点">
        <button type="button" aria-pressed={endpoint === 'left'} onClick={() => setEndpoint('left')}>左端点</button>
        <button type="button" aria-pressed={endpoint === 'right'} onClick={() => setEndpoint('right')}>右端点</button>
        {[4, 12, 48].map(value => <button type="button" key={value} aria-pressed={n === value} onClick={() => setN(value)}>{value} 条</button>)}
      </div>
    </>}>
    {isSigned
      ? <LabSvg title="横轴两侧有不同纹理的面积" description={summary}>
        <defs><pattern id={patternId} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(42)">
          <path d="M0 0v9" className="lab-accent" strokeWidth="1.3" />
        </pattern></defs>
        <path className="lab-region" d={`M${x(1)},${y(0)}H${x(3)}V${y(2)}Z`} opacity={signedStep === 1 ? .2 : 1} />
        <path d={`M${x(0)},${y(0)}V${y(-1)}L${x(1)},${y(0)}Z`} fill={`url(#${patternId})`} opacity={signedStep === 2 ? .2 : 1} />
        <LabAxes plot={signedPlot} xTicks={[1, 2, 3]} yTicks={[-1, 1, 2]} />
        <path className="lab-curve" d={curvePath(signedPlot, signed, 0, 3, 1)} />
        <text className="lab-label" x={x(.13)} y={y(-.32)}>−½</text>
        <text className="lab-label" x={x(2.37)} y={y(.56)}>+2</text>
      </LabSvg>
      : <LabSvg title="2x 加 1 的黎曼长方形" description={summary}>
        <LabAxes plot={rectanglePlot} xTicks={[1, 2, 3]} yTicks={[3, 5, 7]} />
        {Array.from({ length: n }, (_, i) => {
          const start = 1 + i * 2 / n
          const stop = 1 + (i + 1) * 2 / n
          const sample = endpoint === 'left' ? start : stop
          const { x: rx, y: ry } = rectanglePlot
          return <g key={start}>
            <rect className={`lab-riemann-strip ${endpoint === 'left' ? 'lab-region' : 'lab-alt-region'}`} x={rx(start)}
              y={ry(linear(sample))} width={rx(stop) - rx(start)} height={ry(0) - ry(linear(sample))} />
            {n <= 12 && <circle className="lab-point" cx={rx(sample)} cy={ry(linear(sample))} r="3.5" />}
          </g>
        })}
        <path className="lab-curve" d={curvePath(rectanglePlot, linear, 1, 3, 1)} />
        <text className="lab-label" x={rectanglePlot.x(1.13)} y={rectanglePlot.y(6.9)}>y = 2x + 1</text>
      </LabSvg>}
  </LabShell>
}
