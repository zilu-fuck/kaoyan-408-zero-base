import { useState } from 'react'
import { LabAxes, LabRange, LabShell, LabSvg, createPlot, curvePath, snapValue, useLabMode, useLabSweep, useSvgDrag } from './LabShell'
import { fractionTex, fractionText, piTex, piText, washerSection, washerTotals } from './math-core'
import type { MathLabContext } from './registry'

const plot = createPlot(-.18, 2.3, -.35, 4.65, 370, 320)
const upper = (x: number) => 2 * x
const lower = (x: number) => x * x
const region = curvePath(plot, upper, 0, 2, 1) + ' ' + curvePath(plot, lower, 2, 0).replace(/^M/u, 'L') + ' Z'
const totals = washerTotals()

function circlePath(cx: number, cy: number, r: number) {
  return `M${cx + r},${cy}a${r},${r} 0 1 0 ${-2 * r},0a${r},${r} 0 1 0 ${2 * r},0Z`
}

export function RotationWasher(context: MathLabContext) {
  const selection = useLabMode(context)
  const [value, setValue] = useState(1)
  const demo = useLabSweep({ value, onChange: setValue, start: 0, end: 2, step: .01, unitsPerSecond: .5 })
  const { x, y } = plot
  const drag = useSvgDrag(point => setValue(snapValue(plot.math(point).x, 0, 2, .01)))
  const section = washerSection(value)
  const cx = 185
  const cy = 158
  const outerRadius = (section.outer.n / section.outer.d) * 27
  const innerRadius = (section.inner.n / section.inner.d) * 27
  const summary = `x = ${value}：外半径 ${fractionText(section.outer)}，内半径 ${fractionText(section.inner)}，截面积 ${piText(section.areaPi)}。区域面积 ${fractionText(totals.area)}，体积 ${piText(totals.volumePi)}。`

  return <LabShell context={context} selection={selection} demo={demo} summary={summary}
    prompt="绕横轴转一圈，竖条的上端和下端各画出哪个圆？"
    formula={[
      `R=2x=${fractionTex(section.outer)},\\quad r=x^2=${fractionTex(section.inner)}`,
      `A(x)=\\pi(R^2-r^2)=${piTex(section.areaPi)}`,
      `S=\\int_0^2(2x-x^2)\\,dx=${fractionTex(totals.area)}`,
      `V=\\pi\\int_0^2(4x^2-x^4)\\,dx=${piTex(totals.volumePi)}`,
    ]}
    onReset={() => setValue(1)} onPresetChange={() => setValue(1)}
    controls={<>
      <LabRange label="竖条位置 x" min={0} max={2} step={.01} value={value} onChange={setValue} />
      <div className="lab-actions" role="group" aria-label="竖条位置预设">
        {[0, 1, 2].map(preset => <button key={preset} type="button" aria-pressed={value === preset}
          onClick={() => setValue(preset)}>x = {preset}</button>)}
      </div>
    </>}>
    <div className="lab-pair">
      <LabSvg title="平面上的竖条" description="实线是 y = 2x，虚线是 y = x²。拖动竖条改变截面。" width={370} height={320} {...drag.svg}>
        <path className="lab-region" d={region} />
        <LabAxes plot={plot} xTicks={[1, 2]} yTicks={[1, 2, 3, 4]} />
        <path className="lab-curve" d={curvePath(plot, upper, 0, 2, 1)} />
        <path className="lab-curve-alt" d={curvePath(plot, lower, 0, 2)} />
        <line className="lab-guide" x1={x(value)} x2={x(value)} y1={y(0)} y2={y(lower(value))} />
        <line className="lab-accent" x1={x(value)} x2={x(value)} y1={y(lower(value))} y2={y(upper(value))} />
        <circle className="lab-point" cx={x(value)} cy={y(upper(value))} r="5.5" />
        <circle className="lab-open-point" cx={x(value)} cy={y(lower(value))} r="5.5" />
        <text className="lab-label" x="60" y="32">平面条带</text>
        <text className="lab-label" x={x(.32)} y={y(2.25)}>y = 2x</text>
        <text className="lab-label" x={x(1.49)} y={y(1.1)}>y = x²</text>
        <line className="lab-handle lab-hit" data-lab-handle="washer-strip" x1={x(value)} x2={x(value)}
          y1={y(lower(value)) + 5} y2={y(upper(value)) - 5} {...drag.handle('strip')} />
      </LabSvg>
      <LabSvg title="竖条旋转后得到的圆环" description={summary} width={370} height={320}>
        <text className="lab-label" x="28" y="32">垂直于 x 轴的截面</text>
        {outerRadius > innerRadius && <path className="lab-region" fillRule="evenodd"
          d={circlePath(cx, cy, outerRadius) + (innerRadius ? circlePath(cx, cy, innerRadius) : '')} />}
        <line className="lab-guide" x1={cx - 119} x2={cx + 119} y1={cy} y2={cy} />
        <line className="lab-guide" x1={cx} x2={cx} y1={cy - 119} y2={cy + 119} />
        {outerRadius > 0 && <circle className="lab-curve" cx={cx} cy={cy} r={outerRadius} />}
        {innerRadius > 0 && <circle className="lab-curve-alt" cx={cx} cy={cy} r={innerRadius} />}
        <line className="lab-curve" x1={cx} y1={cy} x2={cx + .8 * outerRadius} y2={cy - .6 * outerRadius} />
        <line className="lab-curve-alt" x1={cx} y1={cy} x2={cx - .8 * innerRadius} y2={cy + .6 * innerRadius} />
        <circle className="lab-point" cx={cx} cy={cy} r="4" />
        <text className="lab-label" x="28" y="298">外半径 R = {fractionText(section.outer)}</text>
        <text className="lab-label" x="202" y="298">内半径 r = {fractionText(section.inner)}</text>
      </LabSvg>
    </div>
  </LabShell>
}
