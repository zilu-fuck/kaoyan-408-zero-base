import { useState } from 'react';
import { doubleIntegralSlice, doubleIntegralValue } from './analysis-core';
import type { SliceDirection } from './analysis-core';
import { fractionTex, fractionText } from './exact';
import { createPlot, curvePath, LabAxes, LabRange, LabShell, LabSvg, snapValue, useLabMode, useLabSweep, useSvgDrag } from './LabShell';
import type { MathLabContext } from './registry';

const plot = createPlot(-.1, 1.15, -.1, 1.15, 390, 390, 34);
const ticks = [0, .25, .5, .75, 1];
const lowerBoundary = curvePath(plot, x => x * x, 0, 1);
const lessonUpper = curvePath(plot, x => x, 0, 1, 1);
const reviewUpper = Array.from({ length: 81 }, (_, index) => {
  const y = index / 80;
  return `${index === 0 ? 'M' : 'L'}${plot.x(y * y)} ${plot.y(y)}`;
}).join(' ');

export function DoubleIntegralSlices(context: MathLabContext) {
  const selection = useLabMode(context, 'math.mock.302.q20');
  const [direction, setDirection] = useState<SliceDirection>('vertical');
  const [x, setX] = useState(.5);
  const [y, setY] = useState(.25);
  const review = selection.mode === 'review';
  const vertical = direction === 'vertical';
  const fixed = vertical ? x : y;
  const slice = doubleIntegralSlice(selection.mode, direction, fixed);
  const area = doubleIntegralValue(selection.mode);
  const upperBoundary = review ? reviewUpper : lessonUpper;
  const region = `${upperBoundary}${curvePath(plot, value => value * value, 1, 0).replace(/^M/u, 'L')}Z`;
  const axis = vertical ? 'x' : 'y';
  const inner = vertical ? 'y' : 'x';
  const point = (value: number) => ({ x: plot.x(vertical ? fixed : value), y: plot.y(vertical ? value : fixed) });
  const start = point(slice.start.value);
  const end = point(slice.end.value);
  const low = point(0);
  const high = point(1);
  const mid = point((slice.start.value + slice.end.value) / 2);
  const setPosition = vertical ? setX : setY;
  const demo = useLabSweep({ value: fixed, onChange: setPosition, start: 0, end: 1, step: .01, unitsPerSecond: .27 });
  const drag = useSvgDrag(position => {
    const value = plot.math(position)[axis];
    setPosition(snapValue(value, 0, 1, .01));
  });

  function reset() {
    setDirection('vertical');
    setX(.5);
    setY(.25);
  }

  const integrand = review ? '(x+y)' : '1';
  const result = fractionTex(area);
  const formula = [
    `${axis}=${fractionTex(slice.fixed)}:\\quad ${slice.start.expression}=${slice.start.tex}\\le ${inner}\\le ${slice.end.expression}=${slice.end.tex}`,
    `\\int_0^1\\!\\int_{x^2}^{${review ? '\\sqrt{x}' : 'x'}} ${integrand}\\,dy\\,dx=${result}`,
    `\\int_0^1\\!\\int_{${review ? 'y^2' : 'y'}}^{\\sqrt{y}} ${integrand}\\,dx\\,dy=${result}`,
  ];
  const summary = `${review ? '数二 Q20' : '讲义区域'}。${vertical ? '竖穿，先 y 后 x' : '横穿，先 x 后 y'}。固定 ${axis} = ${fractionText(slice.fixed)}，从 ${slice.start.text} 穿到 ${slice.end.text}。外层从 0 到 1，两种次序的积分都等于 ${fractionText(area)}。`;

  return <LabShell context={context} selection={selection} demo={demo} prompt="转一下穿线方向，进入和离开区域时各会碰到哪条边？"
    formula={formula} summary={summary} controls={<>
      <div className="lab-actions" role="group" aria-label="穿线方向">
        <button type="button" aria-pressed={vertical} onClick={() => setDirection('vertical')}>竖穿（先 y 后 x）</button>
        <button type="button" aria-pressed={!vertical} onClick={() => setDirection('horizontal')}>横穿（先 x 后 y）</button>
      </div>
      <LabRange label={`固定 ${axis}`} min={0} max={1} step={.01} value={fixed} onChange={setPosition} />
      <div className="lab-actions" role="group" aria-label="扫线位置预设">
        <button type="button" onClick={() => setPosition(0)}>{axis} = 0</button>
        <button type="button" onClick={() => setPosition(vertical ? .5 : .25)}>{axis} = {vertical ? '1/2' : '1/4'}</button>
        <button type="button" onClick={() => setPosition(1)}>{axis} = 1</button>
      </div>
    </>} onReset={reset} onPresetChange={reset}>
    <LabSvg title={vertical ? '从下边进、上边出的竖线' : '从左边进、右边出的横线'}
      description="阴影表示积分区域。两条边在 (0, 0) 和 (1, 1) 相交，空心圆是进边，实心圆是出边。可拖动穿线。"
      width={plot.width} height={plot.height} {...drag.svg}>
      <path className="lab-region" d={region} />
      <LabAxes plot={plot} xTicks={ticks} yTicks={ticks} />
      <path className="lab-curve" d={lowerBoundary} />
      <path className="lab-curve-alt" d={upperBoundary} />
      <text className="lab-label" x={plot.x(.59)} y={plot.y(.22)}>{'y = x²'}</text>
      <text className="lab-label" x={plot.x(review ? .16 : .27)} y={plot.y(review ? .66 : .47)}>{review ? 'x = y²' : 'y = x'}</text>
      <circle className="lab-open-point" cx={plot.x(0)} cy={plot.y(0)} r={4.5} />
      <circle className="lab-open-point" cx={plot.x(1)} cy={plot.y(1)} r={4.5} />
      <text className="lab-label" x={plot.x(1) - 11} y={plot.y(1) - 10} textAnchor="end">(1, 1)</text>
      <line className="lab-guide" x1={low.x} y1={low.y} x2={high.x} y2={high.y} />
      <line className="lab-accent" data-slice-direction={direction} x1={start.x} y1={start.y} x2={end.x} y2={end.y} />
      <circle className="lab-open-point" cx={start.x} cy={start.y} r={5.5} />
      <circle className="lab-point" cx={end.x} cy={end.y} r={4} />
      <circle className="lab-handle lab-hit" cx={mid.x} cy={mid.y} r={9} {...drag.handle('slice')} />
    </LabSvg>
  </LabShell>;
}
