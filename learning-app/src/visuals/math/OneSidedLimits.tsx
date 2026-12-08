import { useId, useState } from 'react';
import { useDemoPlayback } from '../useDemoPlayback';
import { lessonLimitValue, limitProbeInput, limitProbeValue, oneSidedLimits, spliceLimits } from './analysis-core';
import type { LimitBreak } from './analysis-core';
import { decimalFraction, fractionTex, fractionText } from './exact';
import { advanceSweep, createPlot, curvePath, LabAxes, LabRange, LabShell, LabSvg, snapValue, useLabMode, useSvgDrag } from './LabShell';
import type { MathLabContext } from './registry';

const kinds = { continuous: '连续，两段接上了', removable: '可去间断', jump: '跳跃间断', infinite: '无穷间断（第二类）' };
const numberTex = (value: number) => Number.isFinite(value) ? fractionTex(decimalFraction(value)) : '+\\infty';

export function OneSidedLimits(context: MathLabContext) {
  const selection = useLabMode(context, 'math.l1.q4');
  const review = selection.mode === 'review';
  const [selected, setSelected] = useState<LimitBreak>(0);
  const [leftDistance, setLeftDistance] = useState(.6);
  const [rightDistance, setRightDistance] = useState(.65);
  const [pointAtZero, setPointAtZero] = useState(4);
  const [a, setA] = useState(1);
  const demo = useDemoPlayback({
    intervalMs: 130,
    reducedMotionIntervalMs: 390,
    finished: leftDistance === .05 && rightDistance === .05,
    onStep: elapsedMs => {
      setLeftDistance(advanceSweep(leftDistance, .05, .05, .38, elapsedMs));
      setRightDistance(advanceSweep(rightDistance, .05, .05, .38, elapsedMs));
    },
    onRestart: () => { setLeftDistance(.6); setRightDistance(.65); },
  });
  const clip = useId();
  const at = review ? 2 : selected;
  const plot = review ? createPlot(.75, 3.15, -.5, 13.4) : createPlot(-1.25, 3.15, -.45, 6);
  const exactLeft = limitProbeInput(at, leftDistance, 'left');
  const exactRight = limitProbeInput(at, rightDistance, 'right');
  const probe = (x: typeof exactLeft) => {
    const y = limitProbeValue(x, selection.mode, pointAtZero, a);
    return { x, y, px: plot.x(x.n / x.d), py: plot.y(Math.min(plot.yMax, y.n / y.d)) };
  };
  const left = probe(exactLeft);
  const right = probe(exactRight);
  const limits = oneSidedLimits(selected, pointAtZero);
  const splice = spliceLimits(a);
  const status = review
    ? splice.continuous ? kinds.continuous : '左右高度不同，还没接上'
    : kinds[limits.kind];
  const drag = useSvgDrag((position, handle) => {
    const { x, y } = plot.math(position);
    if (handle === 'point') {
      setPointAtZero(snapValue(y, 0, 5, .1));
      return;
    }
    const leftSide = handle === 'left';
    const distance = snapValue(leftSide ? at - x : x - at, .05, .9, .05);
    (leftSide ? setLeftDistance : setRightDistance)(distance);
  });

  function reset() {
    setSelected(0);
    setLeftDistance(.6);
    setRightDistance(.65);
    setPointAtZero(4);
    setA(1);
  }

  const controls = <>
    {review ? <>
      <LabRange label="拼接参数 a" min={0} max={5} step={.1} value={a} onChange={setA} />
      <div className="lab-actions"><button type="button" onClick={() => setA(3)}>a = 3</button></div>
    </> : <div className="lab-actions" role="group" aria-label="观测位置">
      {([0, 1, 2] as const).map(value => <button type="button" key={value} aria-pressed={selected === value} onClick={() => setSelected(value)}>x = {value}</button>)}
    </div>}
    <LabRange label="左探针距断点" min={.05} max={.9} step={.05} value={leftDistance} onChange={setLeftDistance} />
    <LabRange label="右探针距断点" min={.05} max={.9} step={.05} value={rightDistance} onChange={setRightDistance} />
    {!review && selected === 0 && <>
      <LabRange label="实点高度 f(0)" min={0} max={5} step={.1} value={pointAtZero} onChange={setPointAtZero} />
      <div className="lab-actions"><button type="button" onClick={() => setPointAtZero(1)}>实点移到 1</button></div>
    </>}
  </>;

  const formula = review ? [
    String.raw`f(x)=\begin{cases}ax+1,&x<2,\\x^2+3,&x\ge2.\end{cases}`,
    `\\lim_{x\\to2^-}f(x)=2a+1=${fractionTex(splice.left)},\\quad\\lim_{x\\to2^+}f(x)=f(2)=${fractionTex(splice.right)}`,
  ] : [
    `\\lim_{x\\to${at}^-}f(x)=${numberTex(limits.left)},\\quad\\lim_{x\\to${at}^+}f(x)=${numberTex(limits.right)},\\quad f(${at})=${numberTex(limits.pointValue)}`,
  ];
  formula.push(`f\\bigl(${fractionTex(left.x)}\\bigr)=${fractionTex(left.y)},\\quad f\\bigl(${fractionTex(right.x)}\\bigr)=${fractionTex(right.y)}`);
  const summary = review
    ? `第 1 关 Q4，a = ${fractionText(decimalFraction(a))}。左极限 ${fractionText(splice.left)}，右极限和实点都是 7。${status}。`
    : `x = ${selected}。左极限 ${limits.left}，右极限 ${limits.right === Infinity ? '正无穷' : limits.right}，实点高度 ${fractionText(decimalFraction(limits.pointValue))}。${status}。`;

  const openPoint = (x: number, y: number) => <circle className="lab-open-point" cx={plot.x(x)} cy={plot.y(y)} r={5} />;
  const actualPoint = (x: number, y: number) => <circle className="lab-point" cx={plot.x(x)} cy={plot.y(y)} r={5} />;
  return <LabShell context={context} selection={selection} demo={demo} prompt="左右探针越靠越近时，哪一个实点只要挪一下就能接上？"
    formula={formula} summary={`${summary} 左探针 ${fractionText(left.x)} 对应 ${fractionText(left.y)}，右探针 ${fractionText(right.x)} 对应 ${fractionText(right.y)}。`}
    controls={controls} onReset={reset} onPresetChange={reset}>
    <LabSvg title={review ? '第 1 关 Q4 的连续性拼接' : '讲义分段函数的左右极限'}
      description="圆形和方形探针分别从断点两侧靠近。空心点表示该处未取到的高度，实心点表示函数取值。"
      width={plot.width} height={plot.height} {...drag.svg}>
      <defs>
        <clipPath id={`${clip}-left`}><rect width={plot.x(at)} height={plot.height} /></clipPath>
        <clipPath id={`${clip}-right`}><rect x={plot.x(at)} width={plot.width - plot.x(at)} height={plot.height} /></clipPath>
      </defs>
      <LabAxes plot={plot} xTicks={review ? [1, 2, 3] : [-1, 0, 1, 2, 3]} yTicks={review ? [0, 3, 7, 10, 13] : [0, 1, 2, 3, 4, 5, 6]} />
      <line className="lab-guide" x1={plot.x(at)} x2={plot.x(at)} y1={plot.y(plot.yMin)} y2={plot.y(plot.yMax)} />
      {review ? <>
        <path className="lab-curve" d={curvePath(plot, x => a * x + 1, plot.xMin, 2)} />
        <path className="lab-curve-alt" d={curvePath(plot, x => x * x + 3, 2, plot.xMax)} />
        {!splice.continuous && openPoint(2, splice.left.n / splice.left.d)}
        {actualPoint(2, 7)}
      </> : <>
        <path className="lab-curve" d={curvePath(plot, x => x + 1, plot.xMin, 1)} />
        <path className="lab-curve-alt" d={curvePath(plot, () => 3, 1, 2)} />
        <path className="lab-curve" d={curvePath(plot, lessonLimitValue, 2 + 1 / plot.yMax, plot.xMax)} />
        {pointAtZero !== 1 && openPoint(0, 1)}
        {actualPoint(0, pointAtZero)}
        {openPoint(1, 2)}
        {actualPoint(1, 3)}
        {openPoint(2, 3)}
        {actualPoint(2, 0)}
        <text className="lab-label" x={plot.x(2.2)} y={plot.y(5.57)}>↑ +∞</text>
      </>}
      <line className="lab-guide" x1={left.px} y1={plot.y(0)} x2={left.px} y2={left.py} />
      <line className="lab-guide" x1={right.px} y1={plot.y(0)} x2={right.px} y2={right.py} />
      <g className="lab-limit-probe" transform={`translate(${left.px} ${left.py})`}><circle className="lab-point" r={6} /></g>
      <g className="lab-limit-probe" transform={`translate(${right.px} ${right.py})`}><rect className="lab-open-point" x={-5} y={-5} width={10} height={10} /></g>
      {!review && selected === 0 && <circle className="lab-handle lab-hit" data-probe="point" cx={plot.x(0)} cy={plot.y(pointAtZero)} r={8} {...drag.handle('point')} />}
      <circle className="lab-handle lab-hit" data-probe="left" cx={left.px} cy={left.py} r={9} clipPath={`url(#${clip}-left)`} {...drag.handle('left')} />
      <circle className="lab-handle lab-hit" data-probe="right" cx={right.px} cy={right.py} r={9} clipPath={`url(#${clip}-right)`} {...drag.handle('right')} />
    </LabSvg>
  </LabShell>;
}
