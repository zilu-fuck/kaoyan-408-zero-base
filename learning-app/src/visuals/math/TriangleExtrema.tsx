import { useState } from 'react'
import { useDemoPlayback } from '../useDemoPlayback'
import { LabAxes, LabShell, LabSvg, createPlot, useLabMode } from './LabShell'
import { triangleContains, triangleEdgeExtrema, triangleExtrema, triangleStationary, triangleVertices } from './algebra-core'
import type { TriangleEdge, Vector2 } from './algebra-core'
import { decimalFraction, fractionTex, fractionText } from './exact'
import type { MathLabContext } from './registry'

const plot = createPlot(-.27, 1.65, -.18, 1.22, 420, 320, 28)
const edges = {
  bottom: { label: '底边 y=0', endpoints: [triangleVertices[0], triangleVertices[1]], formula: 'f(x,0)=\\frac14-(x-\\frac12)^2' },
  left: { label: '左边 x=0', endpoints: [triangleVertices[0], triangleVertices[2]], formula: 'f(0,y)=1-(1-y)^2' },
  diagonal: { label: '斜边 x+y=1', endpoints: [triangleVertices[2], triangleVertices[1]], formula: 'f(x,1-x)=\\frac98-2(x-\\frac14)^2' },
} as const
const edgeIds: TriangleEdge[] = ['bottom', 'left', 'diagonal']
const global = triangleExtrema()
const stationaryX = plot.x(triangleStationary[0])
const stationaryY = plot.y(triangleStationary[1])
const stationaryEligible = triangleContains(triangleStationary)

function pointText(point: Vector2) {
  return '(' + point.map(x => fractionText(decimalFraction(x))).join(', ') + ')'
}

function pointTex(point: Vector2) {
  return '\\left(' + point.map(x => fractionTex(decimalFraction(x))).join(',') + '\\right)'
}

export function TriangleExtrema(context: MathLabContext) {
  const selection = useLabMode(context, 'math.mock.302.q18')
  const [stationary, setStationary] = useState(false)
  const [edge, setEdge] = useState<TriangleEdge>()
  const [checked, setChecked] = useState<readonly TriangleEdge[]>([])
  const done = checked.length === edgeIds.length
  const current = edge ? triangleEdgeExtrema(edge) : undefined
  const minimum = done ? global.minimum : current?.minimum
  const maximum = done ? global.maximum : current?.maximum

  function chooseEdge(edge: TriangleEdge) {
    if (!stationary) return
    setEdge(edge)
    setChecked(previous => previous.includes(edge) ? previous : [...previous, edge])
  }

  const reset = () => { setStationary(false); setChecked([]); setEdge(undefined) }
  const next = edgeIds.find(id => !checked.includes(id))
  const demo = useDemoPlayback({
    intervalMs: 950,
    finished: done,
    onStep: () => {
      if (!stationary) setStationary(true)
      else if (next) chooseEdge(next)
    },
    onRestart: reset,
  })
  const checkText = '驻点 ' + pointText(triangleStationary) + (stationaryEligible ? ' 在区域内' : ' 落在三角形区域外')
  const status = stationary ? checkText + '。已检查 ' + checked.length + ' 条边。' : '从图上找点，检验它是否满足 x+y≤1。'
  const values = maximum && minimum
    ? (done ? '全区域' : '本边') + '最大值 ' + fractionText(maximum.value)
    + (maximum.points.length === 1 ? '，仅在 ' : '，在 ') + maximum.points.map(pointText).join('、') + ' 取得。'
    + '最小值 ' + fractionText(minimum.value) + '，在 ' + minimum.points.map(pointText).join('、') + ' 取得。'
    : ''
  const formula = [stationary
    ? 'f_x=1-2x=0,\\quad f_y=2-2y=0\\;\\Longrightarrow\\;' + pointTex(triangleStationary) + ',\\quad x+y=\\frac32>1'
    : 'D=\\{(x,y):x,y\\ge0,\\ x+y\\le1\\},\\quad f(x,y)=x+2y-x^2-y^2']
  if (edge && current) {
    formula.push(edges[edge].formula,
      '\\min_{\\text{本边}} f=' + fractionTex(current.minimum.value) + ',\\quad \\max_{\\text{本边}} f=' + fractionTex(current.maximum.value))
  }
  if (done) {
    formula.push('\\max_{D}f=' + fractionTex(global.maximum.value) + '\\text{，在 }' + global.maximum.points.map(pointTex).join(',')
      + '\\text{ 取得}',
    '\\min_{D}f=' + fractionTex(global.minimum.value) + '\\text{，在 }' + global.minimum.points.map(pointTex).join(',')
      + '\\text{ 取得}')
  }

  const controls = <>
    <div className="cluster">
      <button type="button" aria-pressed={stationary} onClick={() => setStationary(true)}>
        检查驻点 {pointText(triangleStationary)}
      </button>
    </div>
    <div className="cluster" role="group" aria-label="检查三条边">
      {edgeIds.map(id => <button type="button" key={id} aria-pressed={edge === id} disabled={!stationary} onClick={() => chooseEdge(id)}>
        {edges[id].label}{checked.includes(id) && <span aria-label="已检查">✓</span>}
      </button>)}
    </div>
  </>

  return <LabShell context={context} selection={selection} demo={demo}
    prompt={selection.mode === 'review' ? '先检查驻点，再查三条边。全区域最大值只在一个点取得吗？' : '算出的驻点是一个候选。它落在允许活动的三角形里吗？'}
    formula={formula} summary={status + ' ' + values} controls={controls} onReset={reset} onPresetChange={reset}>
    <LabSvg title="三角形定义域与驻点、边界最值" description="浅填充处是三角形区域，区域外的空心点是内部驻点候选。粗虚线是当前检查边，菱形标出最大值点，方块标出最小值点。"
      width={plot.width} height={plot.height}>
      <LabAxes plot={plot} xTicks={[0, .5, 1]} yTicks={[.5, 1]} />
      <polygon className="lab-region" points={triangleVertices.map(([x, y]) => plot.x(x) + ',' + plot.y(y)).join(' ')} />
      <text x={plot.x(.27)} y={plot.y(.29)} className="lab-label">区域 D</text>
      <text x={plot.x(.66)} y={plot.y(.51)} className="lab-note">x + y = 1</text>
      {edgeIds.map(id => {
        const [[x1, y1], [x2, y2]] = edges[id].endpoints
        const positions = { x1: plot.x(x1), x2: plot.x(x2), y1: plot.y(y1), y2: plot.y(y2) }
        return <g key={id}>
          <line className={id === edge ? 'lab-curve-alt' : 'lab-curve'} {...positions} />
          {stationary && <line {...positions} className="lab-hit lab-svg-action" onClick={() => chooseEdge(id)} />}
        </g>
      })}
      <g className="lab-svg-action" onClick={() => setStationary(true)}>
        <circle cx={stationaryX} cy={stationaryY} r="5" className="lab-hit" />
        <circle className="lab-open-point" cx={stationaryX} cy={stationaryY} r="7" />
        {stationary && <path className="lab-curve-alt" d={
          'M' + (stationaryX - 4) + ' ' + (stationaryY - 4) + 'l8 8m0 -8l-8 8'
        } />}
        <text x={stationaryX + 13} y={stationaryY - 5} className="lab-label">(1/2, 1)</text>
        {stationary && <text x={stationaryX + 13} y={stationaryY + 14} className="lab-note">区域外</text>}
      </g>
      {minimum?.points.map(point => <rect key={pointText(point)} className="lab-open-point"
        x={plot.x(point[0]) - 4} y={plot.y(point[1]) - 4} width="8" height="8" />)}
      {maximum?.points.map(point => {
        const x = plot.x(point[0]), y = plot.y(point[1])
        return <g key={pointText(point)}>
          <path className="lab-point" d={'M' + x + ' ' + (y - 7) + 'l7 7-7 7-7-7Z'} />
          <text className="lab-label" x={x + 13} y={y - 8}>{pointText(point)}</text>
        </g>
      })}
    </LabSvg>
  </LabShell>
}
