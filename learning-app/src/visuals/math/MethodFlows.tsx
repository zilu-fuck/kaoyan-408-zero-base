import { useState } from 'react'
import { useDemoPlayback } from '../useDemoPlayback'
import { LabShell, LabSvg, useLabMode } from './LabShell'
import { flowLimit, flowParts, flowSubstitution, linearSystemCase } from './algebra-core'
import { fractionTex, fractionText } from './exact'
import type { MathLabContext } from './registry'

type FlowId = 'limit' | 'integral' | 'linear'
type FlowNode = {
  title: string
  formula: string
  options?: { label: string; short: string; to: string }[]
  terminal?: { label: string; questionId: string; line: number; result: string }
}

const flows: { id: FlowId; label: string; questionId: string }[] = [
  { id: 'limit', label: '极限', questionId: 'math.l1.q1' },
  { id: 'integral', label: '积分', questionId: 'math.l1.q14' },
  { id: 'linear', label: '线代', questionId: 'math.mock.302.q22' },
]

const linearUnique = linearSystemCase(2, 7)
const sampleSolution = 'a=2,\\ b=7\\;\\Longrightarrow\\; (x,y,z)=\\left('
  + (linearUnique.kind === 'unique' ? linearUnique.solution.join(',') : '')
  + '\\right)'

const nodes: Record<string, FlowNode> = {
  limit: {
    title: '先代入',
    formula: '\\lim_{x\\to3}\\frac{x^2-9}{x-3}',
    options: [{ label: '代入得到 0/0', short: '代入得到 0/0', to: 'limitFactor' }],
  },
  limitFactor: {
    title: '分子和分母都趋零',
    formula: '\\frac{x^2-9}{x-3}=\\frac{(x-3)(x+3)}{x-3},\\quad x\\ne3',
    options: [{ label: '用平方差约分', short: '用平方差约分', to: 'limitEnd' }],
  },
  limitEnd: {
    title: '约分后再取极限',
    formula: '\\lim_{x\\to3}(x+3)=3+3=' + flowLimit(),
    terminal: { label: '第 1 关 Q1', questionId: 'math.l1.q1', line: 262, result: '极限为 ' + flowLimit() },
  },
  integral: {
    title: '观察被积函数',
    formula: '\\int_0^1 2x(1+x^2)^3\\,dx\\quad\\text{或}\\quad\\int_0^1 xe^x\\,dx',
    options: [
      { label: '外面有内层的导数', short: '内层导数在外', to: 'substitute' },
      { label: '一次因子乘指数', short: '一次因子乘指数', to: 'parts' },
    ],
  },
  substitute: {
    title: '里面的函数可换元',
    formula: 'u=1+x^2,\\quad du=2x\\,dx,\\quad (x:0\\to1)\\Longrightarrow(u:1\\to2)',
    options: [{ label: '换元并更换上下限', short: '换元与上下限', to: 'substituteEnd' }],
  },
  substituteEnd: {
    title: '换元积分',
    formula: '\\int_1^2 u^3\\,du=\\left[\\frac{u^4}4\\right]_1^2=' + fractionTex(flowSubstitution()),
    terminal: { label: '第 1 关 Q14', questionId: 'math.l1.q14', line: 534, result: '积分为 ' + fractionText(flowSubstitution()) },
  },
  parts: {
    title: '一次因子求导会简化',
    formula: 'u=x,\\quad du=dx,\\quad dv=e^x\\,dx,\\quad v=e^x',
    options: [{ label: '对 x 求导，分部积分', short: '对 x 求导做分部', to: 'partsEnd' }],
  },
  partsEnd: {
    title: '分部积分',
    formula: '[xe^x]_0^1-\\int_0^1e^x\\,dx=e-(e-1)=' + flowParts(),
    terminal: { label: '第 1 关 Q15', questionId: 'math.l1.q15', line: 555, result: '积分为 ' + flowParts() },
  },
  linear: {
    title: '三个方程都含 x',
    formula: '\\begin{cases}x+y+z=1\\\\x+2y+3z=2\\\\x+3y+(a+5)z=b\\end{cases}',
    options: [{ label: '第二、三式减第一式', short: '第二、三式减第一式', to: 'eliminateX' }],
  },
  eliminateX: {
    title: '两行只剩 y 与 z',
    formula: 'y+2z=1,\\quad 2y+(a+4)z=b-1',
    options: [{ label: '用第二行的两倍消去 y', short: '消去 y', to: 'eliminateY' }],
  },
  eliminateY: {
    title: '末行的系数是 a',
    formula: 'az=b-3',
    options: [{ label: 'a ≠ 0', short: 'a ≠ 0', to: 'linearUniqueEnd' }, { label: 'a = 0', short: 'a = 0', to: 'linearZero' }],
  },
  linearUniqueEnd: {
    title: '唯一解',
    formula: 'z=\\tfrac{b-3}{a},\\quad y=1-2z,\\quad x=z,\\quad ' + sampleSolution,
    terminal: { label: '数二 Q22', questionId: 'math.mock.302.q22', line: 420, result: '先定 z，再回代得 y 和 x' },
  },
  linearZero: {
    title: '再看右边是不是零',
    formula: '0=b-3',
    options: [{ label: 'b ≠ 3', short: 'b ≠ 3', to: 'linearNoneEnd' }, { label: 'b = 3', short: 'b = 3', to: 'linearInfiniteEnd' }],
  },
  linearNoneEnd: {
    title: '无解',
    formula: 'a=0,\\ b\\ne3\\;\\Longrightarrow\\;0=b-3\\ne0',
    terminal: { label: '数二 Q22', questionId: 'math.mock.302.q22', line: 422, result: '零等于非零，原方程组矛盾' },
  },
  linearInfiniteEnd: {
    title: '无穷多解',
    formula: 'a=0,\\ b=3\\;\\Longrightarrow\\;(x,y,z)=(t,1-2t,t),\\ t\\in\\mathbb R',
    terminal: { label: '数二 Q22', questionId: 'math.mock.302.q22', line: 423, result: '任取 z，再算 y 和 x' },
  },
}

function initialPath(context: MathLabContext, mode: 'lesson' | 'review', questionId?: string): string[] {
  if (mode === 'review') {
    switch (questionId) {
      case 'math.l1.q14': return ['integral', 'substitute']
      case 'math.l1.q15': return ['integral', 'parts']
      case 'math.mock.302.q22': return ['linear']
      default: return ['limit']
    }
  }
  if (context.lessonId?.startsWith('math.linear.')) return ['linear']
  return [context.lessonId === 'math.calc-up.s09' ? 'integral' : 'limit']
}

function FlowGraph({ path, choose }: { path: string[]; choose: (next: string) => void }) {
  const current = nodes[path[path.length - 1]]
  const options = current.options ?? []
  const width = 386
  const center = width / 2
  const height = (path.length + Number(Boolean(options.length))) * 58 + 8
  const centerOf = (index: number) => options.length === 1 ? center : 96 + index * 194
  const lastY = 8 + (path.length - 1) * 58 + 42
  return <LabSvg title="破题流程当前路径" description="实线连接已经选择的条件，虚线连接可供选择的下一步。"
    width={width} height={height}>
    {path.map((id, index) => {
      const y = 8 + index * 58
      return <g key={id}>
        {index > 0 && <path className="lab-curve" d={'M' + center + ' ' + (y - 16) + 'v16'} />}
        <rect x={center - 99} y={y} width="198" height="42" rx="7" fill="var(--lab-fill)"
          stroke="var(--lab-primary)" strokeWidth={index === path.length - 1 ? 2.6 : 1.3} />
        <text x={center} y={y + 27} className="lab-label" textAnchor="middle">{nodes[id].title}</text>
      </g>
    })}
    {options.map(({ short, to }, index) => {
      const x = centerOf(index)
      return <g key={to}>
        <path className="lab-guide lab-dashed" d={'M' + center + ' ' + lastY + 'v8H' + x + 'v8'} />
        <g className="lab-svg-action" onClick={() => choose(to)}>
          <rect x={x - 90} y={lastY + 16} width="180" height="42" rx="7" fill="var(--surface)"
            stroke="var(--lab-primary)" strokeDasharray="4 3" />
          <line x1={x - 60} x2={x + 60} y1={lastY + 37} y2={lastY + 37} className="lab-hit" />
          <text x={x} y={lastY + 43} className="lab-label" textAnchor="middle">{short}</text>
        </g>
      </g>
    })}
  </LabSvg>
}

export function MethodFlows(context: MathLabContext) {
  const fromLesson = initialPath(context, 'lesson')[0]
  const defaultQuestionId = flows.find(flow => flow.id === fromLesson)?.questionId
  const selection = useLabMode(context, defaultQuestionId)
  const [path, setPath] = useState(() => initialPath(context, selection.mode, selection.questionId))
  const current = nodes[path[path.length - 1]]
  const terminal = current.terminal
  const target = terminal && context.entry.questions.find(ref => ref.questionId === terminal.questionId)
  const returnTo = context.lessonId
    ? '?return=' + encodeURIComponent('#/lectures/lab/' + context.entry.id
      + (selection.mode === 'review' && terminal ? '/' + terminal.questionId : '')) : ''
  const choose = (next: string) => {
    if (selection.mode === 'review') {
      if (next === 'substitute') selection.setQuestionId('math.l1.q14')
      if (next === 'parts') selection.setQuestionId('math.l1.q15')
    }
    setPath(previous => [...previous, next])
  }
  const reset = (mode = selection.mode, questionId = selection.questionId) => setPath(initialPath(context, mode, questionId))
  const next = current.options?.[0]
  const demo = useDemoPlayback({
    intervalMs: 1050,
    finished: !next,
    onStep: () => { if (next) choose(next.to) },
    onRestart: () => setPath([path[0]]),
  })
  const controls = <>
    <div className="cluster" role="group" aria-label="选择流程图">
      {flows.map(({ id, label, questionId }) => <button type="button" key={id} aria-pressed={path[0] === id} onClick={() => {
        if (selection.mode === 'review') selection.setQuestionId(questionId)
        setPath([id])
      }}>{label}</button>)}
    </div>
    {current.options && <div className="cluster" role="group" aria-label="我看到了什么条件">
      {current.options.map(({ label, to }) => <button key={to} type="button" onClick={() => choose(to)}>{label}</button>)}
    </div>}
    {(path.length > 1 || terminal) && <div className="cluster">
      {path.length > 1 && <button type="button" onClick={() => setPath(previous => previous.slice(0, -1))}>回上一步</button>}
      {target && terminal && <>
        <a className="button button-primary" href={'#/practice/' + target.source.documentId + '/' + target.questionId + returnTo}>
          打开{terminal.label}原题
        </a>
        {target.review && <a className="button" href={'#/lectures/source/' + target.review.documentId + '/l' + terminal.line}>对照原解析</a>}
      </>}
    </div>}
  </>
  return <LabShell context={context} selection={selection} demo={demo} prompt="我看到了什么条件？顺着它选下一步。"
    formula={current.formula} summary={path.map(id => nodes[id].title).join(' → ') + (terminal ? '。' + terminal.result + '。' : '。请选择下一步。')}
    controls={controls} onReset={() => reset()} onPresetChange={reset}>
    <FlowGraph path={path} choose={choose} />
  </LabShell>
}
