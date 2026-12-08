import { useState } from 'react'
import { useDemoPlayback } from '../useDemoPlayback'
import { LabShell, LabSvg, useLabMode } from './LabShell'
import { bayesTree, fractionTex, fractionText } from './math-core'
import type { MathLabContext } from './registry'

const grouped = (count: number) => count.toLocaleString('en-US')

function TreeNode({ x, y, label, count, variant }: { x: number; y: number; label: string; count: number; variant?: 'marked' | 'unmarked' }) {
  return <g className={variant === 'unmarked' ? 'bayes-unmarked' : undefined}>
    <rect x={x - 50} y={y - 24} width="100" height="48" rx="8" className={variant === 'marked' ? 'lab-alt-region' : 'lab-region'} />
    <text className="lab-label" x={x} y={y - 2} textAnchor="middle">{label}</text>
    <text className="lab-note" x={x} y={y + 15} textAnchor="middle">{grouped(count)}</text>
  </g>
}

export function BayesTree(context: MathLabContext) {
  const selection = useLabMode(context)
  const [onlyMarked, setOnlyMarked] = useState(false)
  const demo = useDemoPlayback({
    intervalMs: 1200,
    finished: onlyMarked,
    onStep: () => setOnlyMarked(true),
    onRestart: () => setOnlyMarked(false),
  })
  const review = selection.mode === 'review'
  const tree = bayesTree(review, onlyMarked)
  const first = review ? '坏件' : '来自甲盒'
  const second = review ? '好件' : '来自乙盒'
  const marked = review ? '标红' : '红球'
  const unmarked = review ? '未标红' : '白球'
  const summary = `${first} ${grouped(tree.first)}，其中 ${tree.firstMarked} ${marked}。${second} ${grouped(tree.second)}，其中 ${tree.secondMarked} ${marked}。分母 ${grouped(tree.denominator)}：${tree.firstMarked}/${tree.denominator} = ${fractionText(tree.chance)}。`

  return <LabShell context={context} selection={selection} demo={demo} summary={summary}
    prompt={review ? '已经知道零件被标红时，树上哪些枝还在计算范围里？' : '已经摸出红球时，树上哪些枝还能告诉我们它来自哪个盒子？'}
    formula={onlyMarked
      ? `P(\\text{${first}}\\mid\\text{${marked}})=\\frac{${tree.firstMarked}}{${tree.firstMarked}+${tree.secondMarked}}=\\frac{${tree.firstMarked}}{${tree.denominator}}=${fractionTex(tree.chance)}`
      : [
        `P(\\text{${marked}})=\\frac{${tree.firstMarked}+${tree.secondMarked}}{${tree.total}}=${fractionTex(tree.markedProbability)}`,
        `P(\\text{${first}且${marked}})=\\frac{${tree.firstMarked}}{${tree.denominator}}=${fractionTex(tree.chance)}`,
      ]}
    onReset={() => setOnlyMarked(false)} onPresetChange={() => setOnlyMarked(false)}
    controls={<label className="lab-radio-line">
      <input type="checkbox" checked={onlyMarked} onChange={event => setOnlyMarked(event.currentTarget.checked)} />
      只看{marked}（缩小样本空间）
    </label>}>
    <LabSvg title="从来源分到结果的概率树" description={summary} className={onlyMarked ? 'bayes-filtered' : undefined} width={460} height={320}>
      <path className="lab-curve" d="M116 160L178 86M116 160l62 74M278 86l57-48M278 234l57-48" />
      <path className="lab-curve-alt bayes-unmarked" d="M278 86l57 48M278 234l57 48" />
      <TreeNode x={66} y={160} label={onlyMarked ? '当前分母' : '全部'} count={tree.denominator} />
      <TreeNode x={228} y={86} label={first} count={onlyMarked ? tree.firstMarked : tree.first} />
      <TreeNode x={228} y={234} label={second} count={onlyMarked ? tree.secondMarked : tree.second} />
      <TreeNode x={385} y={38} label={marked} count={tree.firstMarked} variant="marked" />
      <TreeNode x={385} y={134} label={unmarked} count={tree.firstUnmarked} variant="unmarked" />
      <TreeNode x={385} y={186} label={marked} count={tree.secondMarked} variant="marked" />
      <TreeNode x={385} y={282} label={unmarked} count={tree.secondUnmarked} variant="unmarked" />
    </LabSvg>
  </LabShell>
}
