import { useId, useState } from 'react';
import { jointDensitySlice, jointEventProbability } from './analysis-core';
import { fractionTex, fractionText } from './exact';
import { createPlot, LabAxes, LabRange, LabShell, LabSvg, snapValue, useLabMode, useLabSweep, useSvgDrag } from './LabShell';
import type { MathLabContext } from './registry';

const plot = createPlot(-.32, 1.31, -.14, 1.28, 420, 376, 34);
const event = jointEventProbability();
const split = event.split.n / event.split.d;
const coordinates = (x: number, y: number) => `${plot.x(x)} ${plot.y(y)}`;
const support = `M${coordinates(0, 0)}L${coordinates(1, 1)}L${coordinates(1, 0)}Z`;
const eventArea = `M${coordinates(0, 0)}L${coordinates(split, split)}L${coordinates(1, 0)}Z`;

export function JointDensity(context: MathLabContext) {
  const selection = useLabMode(context, 'math.mock.301.q22');
  const [x, setX] = useState(selection.mode === 'review' ? .65 : .5);
  const [overlay, setOverlay] = useState(false);
  const demo = useLabSweep({ value: x, onChange: setX, start: -.25, end: 1.25, step: .01, unitsPerSecond: .37 });
  const pattern = useId();
  const readout = jointDensitySlice(x);
  const input = fractionText(readout.x);
  const scanX = plot.x(x);
  const topY = readout.interval ? plot.y(x) : plot.y(0);
  const drag = useSvgDrag(position => setX(snapValue(plot.math(position).x, -.25, 1.25, .01)));

  function reset(mode = selection.mode) {
    setX(mode === 'review' ? .65 : .5);
    setOverlay(false);
  }

  const formula = [String.raw`f_X(x)=\begin{cases}2x,&0<x<1,\\0,&x\notin(0,1).\end{cases}`];
  if (readout.conditionalMean && readout.conditionalDensity) {
    formula.push(`x=${fractionTex(readout.x)}:\\quad f_X(x)=${fractionTex(readout.marginal)},\\quad 0<y<${fractionTex(readout.x)}`);
    formula.push(String.raw`E[Y\mid X=x]=\int_0^x\!\frac{y}{x}\,dy=\frac{x}{2}=` + fractionTex(readout.conditionalMean));
  } else {
    formula.push(`f_X\\bigl(${fractionTex(readout.x)}\\bigr)=0`);
  }
  if (overlay) {
    formula.push(`\\int_0^{${fractionTex(event.split)}}2x\\,dx=${fractionTex(event.left)},\\quad \\int_{${fractionTex(event.split)}}^1 2(1-x)\\,dx=${fractionTex(event.right)}`);
    formula.push(`P(X+Y<1)=${fractionTex(event.left)}+${fractionTex(event.right)}=${fractionTex(event.total)}`);
  }

  const sliceSummary = readout.conditionalMean
    ? `x = ${input}，竖条上 0 < y < ${input}，边缘密度 ${fractionText(readout.marginal)}，条件期望 ${fractionText(readout.conditionalMean)}。`
    : `x = ${input}，这里没有支持区竖条，边缘密度为 0，题中的条件期望只在 0 < x < 1 时计算。`;
  const eventSummary = `在 x = ${fractionText(event.split)} 分段，左段概率 ${fractionText(event.left)}，右段概率 ${fractionText(event.right)}，合计 ${fractionText(event.total)}。`;
  const meanY = readout.conditionalMean ? plot.y(readout.conditionalMean.n / readout.conditionalMean.d) : null;
  return <LabShell context={context} selection={selection} demo={demo} prompt="同一根竖条上，平均位置在哪？叠上事件后，竖条的上边会在哪里换线？"
    formula={formula} summary={sliceSummary + (overlay ? eventSummary : '')} controls={<>
      <LabRange label="固定 x" min={-.25} max={1.25} step={.01} value={x} onChange={setX} />
      <div className="lab-actions" role="group" aria-label="竖条位置预设">
        <button type="button" onClick={() => setX(-.25)}>x = −1/4</button>
        <button type="button" onClick={() => setX(0)}>x = 0</button>
        <button type="button" onClick={() => setX(.5)}>x = 1/2</button>
        <button type="button" onClick={() => setX(1)}>x = 1</button>
      </div>
      <label className="lab-radio-line"><input type="checkbox" checked={overlay} onChange={change => setOverlay(change.target.checked)} /> 叠加事件 X + Y &lt; 1</label>
    </>} onReset={() => reset()} onPresetChange={reset}>
    <LabSvg title="三角支持区和给定 x 的竖条" description="底色表示密度为 2 的三角形内部。空心圆是竖条边界，菱形是条件平均，斜纹表示事件区域。"
      width={plot.width} height={plot.height} {...drag.svg}>
      <defs><pattern id={pattern} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
        <line x1="0" y1="0" x2="0" y2="8" stroke="var(--lab-secondary)" strokeWidth="2" />
      </pattern></defs>
      <path className="lab-region" d={support} />
      {overlay && <path data-joint-event d={eventArea} fill={`url(#${pattern})`} />}
      <LabAxes plot={plot} xTicks={[-.25, 0, .5, 1, 1.25]} yTicks={[0, .5, 1]} />
      <path className="lab-curve lab-dashed" d={`M${coordinates(0, 0)}L${coordinates(1, 1)}L${coordinates(1, 0)}`} />
      <text className="lab-label" x={plot.x(.32)} y={plot.y(.56)}>y = x</text>
      <text className="lab-label" x={plot.x(.73)} y={plot.y(.56)}>密度 2</text>
      {overlay && <>
        <line className="lab-curve-alt lab-dashed" x1={plot.x(0)} y1={plot.y(1)} x2={plot.x(1)} y2={plot.y(0)} />
        <line className="lab-guide" data-event-divider x1={plot.x(split)} y1={plot.y(0)} x2={plot.x(split)} y2={plot.y(1)} />
        <circle className="lab-open-point" cx={plot.x(split)} cy={plot.y(split)} r={5} />
        <text className="lab-label" x={plot.x(split) + 8} y={plot.y(.875)}>x = 1/2</text>
        <text className="lab-label" x={plot.x(.02)} y={plot.y(.94)}>y = 1 − x</text>
      </>}
      <line className="lab-guide" x1={scanX} y1={plot.y(0)} x2={scanX} y2={plot.y(1.1)} />
      {readout.interval && <>
        <line className="lab-curve" x1={scanX} y1={plot.y(0)} x2={scanX} y2={topY} />
        <circle className="lab-open-point" cx={scanX} cy={topY} r={5} />
        {overlay && readout.eventUpper && <line className="lab-accent" x1={scanX} y1={plot.y(0)} x2={scanX} y2={plot.y(readout.eventUpper.n / readout.eventUpper.d)} />}
        {meanY !== null && <path d={`M${scanX} ${meanY - 6}L${scanX + 6} ${meanY} ${scanX} ${meanY + 6} ${scanX - 6} ${meanY}Z`} className="lab-point" />}
      </>}
      <circle className={readout.interval ? 'lab-point' : 'lab-open-point'} cx={scanX} cy={plot.y(0)} r={5.5} />
      <circle className="lab-handle lab-hit" data-density-strip cx={scanX} cy={(plot.y(0) + topY) / 2} r={9} {...drag.handle('strip')} />
    </LabSvg>
  </LabShell>;
}
