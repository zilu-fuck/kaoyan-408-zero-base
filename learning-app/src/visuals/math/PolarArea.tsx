import { useState } from 'react'
import { LabAxes, LabRange, LabShell, LabSvg, createPlot, snapValue, useLabMode, useLabSweep, useSvgDrag } from './LabShell'
import type { LabPlot } from './LabShell'
import { fractionTex, fractionText, piTex, piText, polarExample, polarSample } from './math-core'
import type { MathLabContext } from './registry'

function at(plot: LabPlot, radius: number, angle: number) {
  const radians = angle * Math.PI / 180
  return { x: plot.x(radius * Math.cos(radians)), y: plot.y(radius * Math.sin(radians)) }
}

function arc(plot: LabPlot, radius: number, from: number, to: number, reverse = false) {
  const end = at(plot, radius, to)
  const rx = plot.x(radius) - plot.x(0)
  const ry = plot.y(0) - plot.y(radius)
  const large = Math.abs(to - from) > 180 ? 1 : 0
  return `A${rx},${ry} 0 ${large} ${reverse ? 1 : 0} ${end.x},${end.y}`
}

function sector(plot: LabPlot, radius: number, angle: number) {
  const center = at(plot, 0, 0)
  const start = at(plot, radius, 0)
  return `M${center.x},${center.y}L${start.x},${start.y}${arc(plot, radius, 0, angle)}Z`
}

function smallSector(plot: LabPlot, angle: number, radius: number, maxAngle: number, maxRadius: number) {
  const lower = Math.max(0, Math.min(angle, maxAngle - 12))
  const upper = lower + 12
  const inner = Math.max(0, Math.min(radius, maxRadius - .15))
  const outer = inner + .15
  const start = at(plot, outer, lower)
  const connect = at(plot, inner, upper)
  return `M${start.x},${start.y}${arc(plot, outer, lower, upper)}L${connect.x},${connect.y}${arc(plot, inner, upper, lower, true)}Z`
}

export function PolarArea(context: MathLabContext) {
  const selection = useLabMode(context)
  const [angle, setAngle] = useState(45)
  const [radius, setRadius] = useState(context.phase === 'review' ? 1 : .6)
  const review = selection.mode === 'review'
  const example = polarExample(review)
  const demo = useLabSweep({
    value: angle, onChange: setAngle, start: 0, end: example.angleDegrees, step: 1, unitsPerSecond: example.angleDegrees / 5,
  })
  const sample = polarSample(angle, radius)
  const plot = review
    ? createPlot(-.22, 2.45, -.22, 2.45, 360, 360, 24)
    : createPlot(-1.32, 1.32, -1.32, 1.32, 360, 360, 24)
  const center = at(plot, 0, 0)
  const edge = at(plot, example.radius, angle)
  const radialPoint = at(plot, radius, angle)
  const anglePoint = at(plot, example.radius + .12, angle)
  const ringRadius = plot.x(example.radius) - plot.x(0)
  const reset = (mode = selection.mode) => { setAngle(45); setRadius(mode === 'review' ? 1 : .6) }
  const drag = useSvgDrag((point, handle) => {
    const p = plot.math(point)
    if (handle === 'angle') {
      if (Math.hypot(p.x, p.y) < .05) return
      const degrees = Math.atan2(p.y, p.x) * 180 / Math.PI
      const normalized = review ? degrees : (degrees + 360) % 360
      setAngle(snapValue(normalized, 0, example.angleDegrees, 1))
    } else {
      const radians = angle * Math.PI / 180
      setRadius(snapValue(p.x * Math.cos(radians) + p.y * Math.sin(radians), 0, example.radius, .01))
    }
  })
  const summary = `角度 ${angle}° = ${piText(sample.anglePi)}，半径 ${fractionText(sample.arcCoefficient)}。径向部分 r² = ${fractionText(sample.integrand)}，弧长 r dθ，面积元 r dr dθ。${review ? '第一象限四分之一圆盘' : '单位圆盘'}的积分为 ${piText(example.integralPi)}。`

  return <LabShell context={context} selection={selection} demo={demo} summary={summary}
    prompt="先转射线看角度范围，再沿射线拉半径。离圆心更远时，小扇面的哪条边变长？"
    formula={[
      `\\theta=${piTex(sample.anglePi)},\\quad r=${fractionTex(sample.arcCoefficient)}`,
      `r\\,d\\theta=${fractionTex(sample.arcCoefficient)}\\,d\\theta,\\quad dA=r\\,dr\\,d\\theta`,
      review ? `x^2+y^2=r^2=${fractionTex(sample.integrand)}` : 'x+x^2+y^2=r\\cos\\theta+r^2',
      ...(review ? [] : ['\\iint_D x\\,dA=0\\quad\\text{关于纵轴对称}']),
      `\\int_0^{${piTex(example.anglePi)}}\\int_0^{${example.radius}}\\underbrace{r^2}_{\\text{被积式径向部分}}\\cdot\\underbrace{r}_{\\text{面积元因子}}\\,dr\\,d\\theta=${piTex(example.integralPi)}`,
    ]}
    onReset={() => reset()} onPresetChange={reset}
    controls={<>
      <LabRange label="扫过的角度 θ（度）" min={0} max={example.angleDegrees} step={1} value={angle} onChange={setAngle} />
      <LabRange label="射线上的半径 r" min={0} max={example.radius} step={.01} value={radius} onChange={setRadius} />
      <div className="lab-actions" role="group" aria-label="扫角预设">
        <button type="button" onClick={() => setAngle(0)}>起始角</button>
        <button type="button" onClick={() => setAngle(example.angleDegrees)}>扫到边界</button>
        <button type="button" onClick={() => setRadius(example.radius)}>半径拉到边界</button>
      </div>
    </>}>
    <div className="lab-pair">
      <LabSvg title="角度扫掠与半径位置" description={summary} width={360} height={360} {...drag.svg}>
        {review
          ? <path className="lab-region" d={sector(plot, example.radius, 90)} />
          : <circle className="lab-region" cx={center.x} cy={center.y} r={ringRadius} />}
        {angle > 0 && (angle === 360
          ? <circle className="lab-alt-region" cx={center.x} cy={center.y} r={ringRadius} />
          : <path className="lab-alt-region" d={sector(plot, example.radius, angle)} />)}
        <LabAxes plot={plot} xTicks={review ? [1, 2] : [-1, 1]} yTicks={review ? [1, 2] : [-1, 1]} />
        <path className="lab-curve" d={`M${center.x},${center.y}L${edge.x},${edge.y}`} />
        <path className="lab-accent" d={smallSector(plot, angle, radius, example.angleDegrees, example.radius)} />
        <circle className="lab-open-point" cx={anglePoint.x} cy={anglePoint.y} r="6" />
        <circle className="lab-point" cx={radialPoint.x} cy={radialPoint.y} r="6" />
        <circle className="lab-handle lab-hit" data-lab-handle="polar-angle" cx={anglePoint.x} cy={anglePoint.y} r="7" {...drag.handle('angle')} />
        <circle className="lab-handle lab-hit" data-lab-handle="polar-radius" cx={radialPoint.x} cy={radialPoint.y} r="7" {...drag.handle('radius')} />
        <text className="lab-label" x="19" y="21">{review ? '四分之一圆盘' : '单位圆盘'}</text>
      </LabSvg>
      <LabSvg title="微小扇形面积元的放大图" description="细扇环的径向厚度为 dr，内弧长为 r dθ。两者相乘得到面积元 r dr dθ。" width={360} height={360}>
        <circle className="lab-guide" cx="180" cy="181" r="113" />
        <path className="lab-guide" d="M260 262l32 32" />
        <path className="lab-alt-region" d="M97 216Q154 110 254 135L249 163Q170 144 122 231Z" />
        <path className="lab-curve" d="M122 231Q170 144 249 163" />
        <path className="lab-accent" d="M254 135L249 163" />
        <path className="lab-guide" d="M183 111v54M252 150h34" />
        <text className="lab-label" x="114" y="102">内弧长 r dθ</text>
        <text className="lab-label" x="273" y="141">dr</text>
        <text className="lab-label" x="118" y="268">面积 r dr dθ</text>
        <text className="lab-label" x="19" y="30">放大当前面积元</text>
      </LabSvg>
    </div>
  </LabShell>
}
