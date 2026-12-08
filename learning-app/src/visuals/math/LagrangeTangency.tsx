import { useId, useState } from 'react';
import { useDemoPlayback } from '../useDemoPlayback';
import { ellipsePoint, lagrangeCandidates, lagrangeContour, lagrangeLecture } from './analysis-core';
import { decimalFraction, fractionTex, fractionText } from './exact';
import { advanceSweep, createPlot, curvePath, LabAxes, LabRange, LabShell, LabSvg, useLabMode } from './LabShell';
import type { MathLabContext } from './registry';

const width = 480;
const height = 328;
const padding = 34;
const aspect = (height - 2 * padding) / (width - 2 * padding);
const examPlot = createPlot(-2.75, 2.75, -2.75 * aspect, 2.75 * aspect, width, height, padding);
const lessonPlot = createPlot(-4.6, 4.6, -4.6 * aspect, 4.6 * aspect, width, height, padding);
const ellipse = Array.from({ length: 129 }, (_, index) => {
  const [x, y] = ellipsePoint(index / 128 * Math.PI * 2);
  return `${index === 0 ? 'M' : 'L'}${examPlot.x(x)} ${examPlot.y(y)}`;
}).join(' ');

type Candidate = (typeof lagrangeCandidates)[number];
type Plot = ReturnType<typeof createPlot>;

function coordinate(point: Candidate) {
  return `(${point.x}, ${point.ySign < 0 ? '−' : ''}1/√2)`;
}

function levelLabel({ n, d }: ReturnType<typeof lagrangeContour>['normalized']) {
  if (n === 0) return { tex: '0', text: '0' };
  const magnitude = Math.abs(n);
  return {
    tex: `${n < 0 ? '-' : ''}\\frac{${magnitude}}{${d === 1 ? '' : d}\\sqrt{2}}`,
    text: `${n < 0 ? '−' : ''}${magnitude}/${d === 1 ? '√2' : `(${d}√2)`}`,
  };
}

function GradientArrows({ plot, marker, x, y, gradientF, gradientG, scaleF, scaleG }:
  { plot: Plot; marker: string; x: number; y: number; gradientF: readonly [number, number]; gradientG: readonly [number, number]; scaleF: number; scaleG: number }) {
  const dxF = gradientF[0] * scaleF;
  const dyF = gradientF[1] * scaleF;
  const dxG = gradientG[0] * scaleG;
  const dyG = gradientG[1] * scaleG;
  const direction = dxF < 0 ? -1 : 1;
  return <g>
    <line x1={plot.x(x)} y1={plot.y(y)} x2={plot.x(x + dxG)} y2={plot.y(y + dyG)}
      stroke="var(--lab-secondary)" strokeWidth={2} strokeDasharray="4 3" markerEnd={`url(#${marker}-g)`} />
    <line x1={plot.x(x)} y1={plot.y(y)} x2={plot.x(x + dxF)} y2={plot.y(y + dyF)}
      stroke="var(--lab-primary)" strokeWidth={2.35} markerEnd={`url(#${marker}-f)`} />
    <text className="lab-label" x={plot.x(x + dxF) - direction * 12} y={plot.y(y + dyF) + (dyF > 0 ? 2 : 6)} textAnchor={direction > 0 ? 'end' : 'start'}>∇f</text>
    <text className="lab-label" x={plot.x(x + dxG) + (dxG > 0 ? 9 : -9)} y={plot.y(y + dyG) + 4} textAnchor={dxG > 0 ? 'start' : 'end'}>∇g</text>
  </g>;
}

export function LagrangeTangency(context: MathLabContext) {
  const selection = useLabMode(context, 'math.mock.301.q18');
  const [level, setLevel] = useState(.5);
  const [lessonLevel, setLessonLevel] = useState(1);
  const [found, setFound] = useState<number[]>([]);
  const marker = useId();
  const review = selection.mode === 'review';
  const plot = review ? examPlot : lessonPlot;
  const { c, normalized, tangencies } = lagrangeContour(level);
  const currentLevel = levelLabel(normalized);
  const lesson = lagrangeLecture(lessonLevel);
  const demo = useDemoPlayback({
    intervalMs: review ? 48 : 110,
    reducedMotionIntervalMs: 300,
    finished: review ? Math.abs(level) === 1 : lesson.tangent,
    onStep: elapsedMs => {
      if (review) setLevel(advanceSweep(level, level < 0 ? -1 : 1, .01, .24, elapsedMs));
      else setLessonLevel(advanceSweep(lessonLevel, lesson.minimum, .1, .9, elapsedMs));
    },
    onRestart: () => {
      if (review) setLevel(0);
      else setLessonLevel(0);
    },
  });

  function reset() {
    setLevel(.5);
    setLessonLevel(1);
    setFound([]);
  }

  function find(point: Candidate) {
    setLevel(point.sign);
    setFound(previous => previous.includes(point.id) ? previous : [...previous, point.id]);
  }

  const controls = review ? <>
    <LabRange label="等高线 c（以 1/√2 为单位）" min={-1} max={1} step={.01} value={level} onChange={setLevel} />
    <div className="lab-actions" role="group" aria-label="等高线预设">
      <button type="button" onClick={() => setLevel(-1)}>贴到最小值</button>
      <button type="button" onClick={() => setLevel(0)}>c = 0</button>
      <button type="button" onClick={() => setLevel(1)}>贴到最大值</button>
    </div>
    <div className="lab-actions" role="group" aria-label="四个极值点">
      {lagrangeCandidates.map(point => <button type="button" key={point.id} aria-pressed={found.includes(point.id)} onClick={() => find(point)}>点 {coordinate(point)}</button>)}
    </div>
  </> : <>
    <LabRange label="等高线 c" min={0} max={8} step={.1} value={lessonLevel} onChange={setLessonLevel} />
    <div className="lab-actions"><button type="button" onClick={() => setLessonLevel(lesson.minimum)}>贴到相切处 c = 2</button></div>
  </>;
  const status = tangencies.length ? `两条梯度箭头${level > 0 ? '同向' : '反向'}共线。` : '继续移动等高线，找到只碰到椭圆的高度。';
  const count = found.length === 4 ? '已点全 4 个极值点。' : `已找出 ${found.length} / 4 个极值点。点全 4 个才完整。`;
  const formula = review ? [
    String.raw`(x,y)=(\sqrt{2}\cos t,\sin t),\qquad x^2+2y^2=2`,
    `xy=c=${currentLevel.tex},\\qquad \\nabla f=(y,x),\\quad \\nabla g=(2x,4y)`,
    ...(tangencies.length ? [`\\nabla f=${level < 0 ? '-' : ''}\\frac{1}{2\\sqrt{2}}\\nabla g`] : []),
    String.raw`\max f=\frac{1}{\sqrt{2}},\qquad\min f=-\frac{1}{\sqrt{2}}`,
  ] : [
    `x+y=2,\\qquad x^2+y^2=c=${fractionTex(decimalFraction(lessonLevel))}`,
    String.raw`x^2+(2-x)^2=2(x-1)^2+2\ge2`,
    ...(lesson.tangent ? [String.raw`(x,y)=(1,1),\qquad\nabla f=(2,2)=2\nabla g`] : []),
  ];
  const summary = review
    ? `数一 Q18，c = ${currentLevel.text}。${status}${count} 同号两点取最大 1/√2，异号两点取最小 −1/√2。`
    : `直线 x+y=2。圆形等高线的 c = ${fractionText(decimalFraction(lessonLevel))}。${lesson.tangent ? '在 (1, 1) 相切，梯度同向共线，最小值是 2。' : '改变圆形等高线的大小，观察它何时贴到直线。'}`;

  const contourStart = Math.abs(c) / plot.yMax;
  return <LabShell context={context} selection={selection} demo={demo} prompt={review ? '哪两条等高线恰好贴住椭圆？一共能找出几个接触点？' : '以原点为圆心逐渐扩张，圆第一次碰到直线时会在哪里？'}
    formula={formula} summary={summary} controls={controls} onReset={reset} onPresetChange={reset}>
    <LabSvg title={review ? '椭圆和 xy 的等高线' : '直线和平方和的等高线'}
      description={review ? '实线表示椭圆，虚线是等高线。调整高度或点选带圈的极值点，查看相切时的梯度箭头。' : '实线是约束直线，虚线是圆形等高线。半径达到根号 2 时两者相切。'}
      width={plot.width} height={plot.height}>
      <defs>
        <marker id={`${marker}-f`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5 0 10Z" fill="var(--lab-primary)" /></marker>
        <marker id={`${marker}-g`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5 0 10Z" fill="var(--lab-secondary)" /></marker>
      </defs>
      <LabAxes plot={plot} xTicks={review ? [-2, -1, 0, 1, 2] : [-4, -2, 0, 2, 4]} yTicks={[-1, 0, 1]} />
      {review ? <>
        <path className="lab-curve" d={`${ellipse}Z`} />
        {c === 0 ? <path className="lab-curve-alt lab-dashed" d={`M${plot.x(plot.xMin)} ${plot.y(0)}H${plot.x(plot.xMax)}M${plot.x(0)} ${plot.y(plot.yMin)}V${plot.y(plot.yMax)}`} /> : <>
          <path className="lab-curve-alt lab-dashed" d={curvePath(plot, x => c / x, plot.xMin, -contourStart)} />
          <path className="lab-curve-alt lab-dashed" d={curvePath(plot, x => c / x, contourStart, plot.xMax)} />
        </>}
        {tangencies.map(point => <GradientArrows key={point.id} plot={plot} marker={marker} {...point} scaleF={.29} scaleG={.20} />)}
        {lagrangeCandidates.map(point => {
          const px = plot.x(point.x);
          const py = plot.y(point.y);
          const selected = found.includes(point.id);
          return <g key={point.id}>
            {point.sign === level && <circle className="lab-open-point" cx={px} cy={py} r={8} />}
            <circle className={selected ? 'lab-point' : 'lab-open-point'} cx={px} cy={py} r={4.5} />
            {selected && <text className="lab-label" x={px - Math.sign(point.x) * 10} y={py + point.ySign * 16} textAnchor={point.x > 0 ? 'end' : 'start'}>✓</text>}
            <circle className="lab-hit lab-svg-action" data-extremum={point.id} cx={px} cy={py} r={9} onClick={() => find(point)} />
          </g>;
        })}
      </> : <>
        <path className="lab-curve" d={curvePath(plot, x => 2 - x, 2 - plot.yMax, 2 - plot.yMin, 1)} />
        <circle className="lab-curve-alt lab-dashed" cx={plot.x(0)} cy={plot.y(0)} r={plot.x(lesson.radius) - plot.x(0)} />
        <text className="lab-label" x={plot.x(2.1)} y={plot.y(-.1) - 12}>x + y = 2</text>
        {lesson.tangent && <>
          <GradientArrows plot={plot} marker={marker} x={1} y={1} gradientF={lesson.gradientF} gradientG={lesson.gradientG} scaleF={.28} scaleG={.98} />
          <circle className="lab-point" cx={plot.x(1)} cy={plot.y(1)} r={5} />
        </>}
      </>}
    </LabSvg>
  </LabShell>;
}
