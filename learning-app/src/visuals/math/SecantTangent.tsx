import { useId, useState } from 'react';
import { secantTangent } from './analysis-core';
import { fractionTex, fractionText } from './exact';
import { createPlot, curvePath, LabAxes, LabRange, LabShell, LabSvg, snapValue, useLabMode, useLabSweep, useSvgDrag } from './LabShell';
import type { MathLabContext } from './registry';

export function SecantTangent(context: MathLabContext) {
  const selection = useLabMode(context, 'math.diag.q15');
  const [h, setH] = useState(1);
  const demo = useLabSweep({ value: h, onChange: setH, start: 1, end: 0, step: .05, unitsPerSecond: .4 });
  const clip = useId();
  const review = selection.mode === 'review';
  const data = secantTangent(review ? 3 : 2, h);
  const y0 = data.y0.n;
  const x1 = data.x1.n / data.x1.d;
  const y1 = data.y1.n / data.y1.d;
  const slope = data.quotient ? data.quotient.n / data.quotient.d : data.tangent.n;
  const plot = createPlot(-.25, data.x0 + 1.57, -1, (data.x0 + 1.57) ** 2 + .6);
  const drag = useSvgDrag(position => {
    const shift = plot.math(position).x - data.x0;
    setH(snapValue(shift, -1.5, 1.5, .05));
  });
  const reset = () => setH(1);
  const ax = plot.x(data.x0);
  const ay = plot.y(y0);
  const bx = plot.x(x1);
  const by = plot.y(y1);
  const quotient = data.quotient
    ? `\\frac{(${data.x0}+h)^2-${y0}}{h}=${data.tangent.n}+h=${fractionTex(data.quotient)}`
    : String.raw`\frac{\Delta y}{h}=\frac{0}{0}\quad\text{分母为零}`;
  const summary = `在 x = ${data.x0} 处，横移 h = ${fractionText(data.h)}，纵移 Δy = ${fractionText(data.deltaY)}。${data.quotient
    ? `割线斜率 ${fractionText(data.quotient)}，趋向 ${data.tangent.n}。`
    : `差商分母为零，极限切线斜率 ${data.tangent.n}。`}`;

  return <LabShell context={context} selection={selection} demo={demo} prompt="两点越靠越近时，这条直线的斜率会趋向多少？"
    formula={[
      `h=${fractionTex(data.h)},\\quad\\Delta y=${fractionTex(data.deltaY)}`,
      quotient,
      `\\lim_{h\\to0}(${data.tangent.n}+h)=${data.tangent.n},\\quad y-${y0}=${data.tangent.n}(x-${data.x0})`,
    ]}
    summary={summary} controls={<>
      <LabRange label="横移 h" min={-1.5} max={1.5} step={.05} value={h} onChange={setH} />
      <div className="lab-actions" role="group" aria-label="横移预设">
        {[-1, 0, 1].map(value => <button type="button" key={value} aria-pressed={h === value} onClick={() => setH(value)}>h = {value}</button>)}
      </div>
    </>} onReset={reset} onPresetChange={reset}>
    <LabSvg title={data.quotient ? '经过 A、B 两点的割线' : '两点重合时的极限切线'}
      description="拖动 B。水平虚线是横移 h，竖直虚线是纵移 Δy，直线同时经过两个曲线点。"
      width={plot.width} height={plot.height} {...drag.svg}>
      <defs><clipPath id={clip}><rect x={plot.x(plot.xMin)} y={plot.y(plot.yMax)}
        width={plot.x(plot.xMax) - plot.x(plot.xMin)} height={plot.y(plot.yMin) - plot.y(plot.yMax)} /></clipPath></defs>
      <LabAxes plot={plot} xTicks={review ? [0, 1, 2, 3, 4] : [0, 1, 2, 3]} yTicks={review ? [0, 5, 10, 15, 20] : [0, 4, 8, 12]} />
      <g clipPath={`url(#${clip})`}>
        <path className="lab-curve" d={curvePath(plot, x => x * x, plot.xMin, plot.xMax)} />
        <path className={data.quotient ? 'lab-curve-alt lab-dashed' : 'lab-accent'}
          d={curvePath(plot, x => y0 + slope * (x - data.x0), plot.xMin, plot.xMax, 1)} />
      </g>
      {data.quotient && <>
        <path className="lab-guide" d={`M${ax} ${ay}H${bx}V${by}`} />
        {Math.abs(bx - ax) > 28 && <text className="lab-label" textAnchor="middle" x={(ax + bx) / 2} y={ay + (h > 0 ? 19 : -9)}>h</text>}
        {Math.abs(by - ay) > 26 && <text className="lab-label" x={bx + 9} y={(ay + by) / 2}>Δy</text>}
      </>}
      <circle className="lab-point" cx={ax} cy={ay} r={5} />
      <text className="lab-label" textAnchor="end" x={ax - 9} y={ay + (h < 0 ? -6 : 14)}>{data.quotient ? 'A' : 'A=B'}</text>
      {data.quotient && <>
        <circle className="lab-open-point" cx={bx} cy={by} r={5} />
        <text className="lab-label" x={bx + 9} y={by - 6}>B</text>
      </>}
      <circle className="lab-handle lab-hit" data-secant-point="B" cx={bx} cy={by} r={9} {...drag.handle('point')} />
    </LabSvg>
  </LabShell>;
}
