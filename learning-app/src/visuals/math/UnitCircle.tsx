import { LabAxes, LabRange, LabShell, LabSvg, createPlot, useLabMode, useLabSweep, useSvgDrag } from './LabShell'
import { piTex, piText, unitCircle } from './math-core'
import type { MathLabContext } from './registry'
import { useState } from 'react'

const plot = createPlot(-1.36, 1.36, -1.36, 1.36, 370, 370, 26)
const originX = plot.x(0)
const originY = plot.y(0)
const radius = plot.x(1) - originX
const initialAngle = (mode: MathLabContext['phase']) => mode === 'review' ? 150 : 30

export function UnitCircle(context: MathLabContext) {
  const selection = useLabMode(context)
  const [angle, setAngle] = useState(() => initialAngle(context.phase))
  const demo = useLabSweep({ value: angle, onChange: setAngle, start: 0, end: 360, step: 1, unitsPerSecond: 72 })
  const { sin, cos, tan, radians } = unitCircle(angle)
  const x = plot.x(cos.value)
  const y = plot.y(sin.value)
  const drag = useSvgDrag(point => {
    const p = plot.math(point)
    if (Math.hypot(p.x, p.y) < .06) return
    const next = Math.round((Math.atan2(p.y, p.x) * 180 / Math.PI + 360) % 360)
    setAngle(next === 0 && angle > 180 ? 360 : next)
  })
  const arcRadius = .27 * radius
  const arcX = originX + arcRadius * cos.value
  const arcY = originY - arcRadius * sin.value
  const arc = angle === 360
    ? `M${originX + arcRadius},${originY}a${arcRadius},${arcRadius} 0 1 0 ${-2 * arcRadius},0a${arcRadius},${arcRadius} 0 1 0 ${2 * arcRadius},0`
    : `M${originX + arcRadius},${originY}A${arcRadius},${arcRadius} 0 ${angle > 180 ? 1 : 0} 0 ${arcX},${arcY}`
  const tanText = tan?.text ?? '无定义（余弦为 0）'
  const summary = `${angle}° = ${piText(radians)}；正弦 = ${sin.text}；余弦 = ${cos.text}；正切 ${tanText}。`

  return <LabShell context={context} selection={selection} demo={demo}
    prompt="圆上的点转进第二象限后，横坐标和纵坐标的正负怎样变？"
    summary={summary}
    formula={[
      `${angle}^\\circ=${piTex(radians)},\\quad P=(\\cos\\theta,\\sin\\theta)`,
      `\\sin\\theta=${sin.tex},\\quad\\cos\\theta=${cos.tex}`,
      tan ? `\\tan\\theta=\\frac{\\sin\\theta}{\\cos\\theta}=${tan.tex}` : '\\tan\\theta\\ \\text{无定义}',
    ]}
    onReset={() => setAngle(initialAngle(selection.mode))} onPresetChange={mode => setAngle(initialAngle(mode))}
    controls={<>
      <LabRange label="角度 θ（度）" value={angle} min={0} max={360} step={1} onChange={setAngle} />
      <div className="lab-actions" aria-label="特殊角预设">
        {[30, 45, 60, 90, 150, 270].map(value => <button type="button" key={value}
          aria-pressed={angle === value} onClick={() => setAngle(value)}>{value}°</button>)}
      </div>
    </>}>
    <LabSvg title="单位圆上的点和两个投影" description={summary} width={plot.width} height={plot.height} {...drag.svg}>
      <LabAxes plot={plot} />
      <circle className="lab-curve" cx={originX} cy={originY} r={radius} />
      <path className="lab-accent" d={arc} />
      <path className="lab-curve" d={`M${originX},${originY}L${x},${y}`} />
      <path className="lab-guide" d={`M${x},${originY}V${y}H${originX}`} />
      <path className="lab-curve" d={`M${originX},${originY}H${x}`} />
      <path className="lab-curve-alt" d={`M${originX},${originY}V${y}`} />
      <rect className="lab-point" x={x - 4} y={originY - 4} width="8" height="8" rx="1" />
      <circle className="lab-open-point" cx={originX} cy={y} r="4.5" />
      <text className="lab-label" x={plot.x(.56)} y={originY + 24}>横坐标 cos θ</text>
      <text className="lab-label" x={originX + 10} y={plot.y(-1.08)}>纵坐标 sin θ</text>
      <text className="lab-note" x={originX + 40} y={originY - 12}>{angle}°</text>
      <circle className="lab-point" cx={x} cy={y} r="7" />
      <circle className="lab-handle lab-hit" data-lab-handle="unit-point" cx={x} cy={y} r="8" {...drag.handle('point')} />
    </LabSvg>
  </LabShell>
}
