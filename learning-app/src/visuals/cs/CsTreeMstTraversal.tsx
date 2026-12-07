import { useState } from 'react'
import { CsChoice, CsLabShell, CsSvg, CsTabs } from './CsLabShell'
import {
  mstEdges, mstVertices, traceMinimumSpanningTree, traceTreeTraversal, traversalTree,
} from './cs-core'
import type { MstAlgorithm, TraversalNode, TreeTraversalOrder } from './cs-core'
import type { CsLabContext } from './registry'

type LabMode = 'traversal' | 'mst'
const modes = [{ value: 'traversal', label: '二叉树遍历' }, { value: 'mst', label: '最小生成树' }] as const
const traversalOrders = [
  { value: 'pre', label: '前序' }, { value: 'in', label: '中序' },
  { value: 'post', label: '后序' }, { value: 'level', label: '层序' },
] as const
const mstAlgorithms = [{ value: 'prim', label: 'Prim' }, { value: 'kruskal', label: 'Kruskal' }] as const
const treePositions = { A: [210, 38], B: [109, 113], C: [311, 113], D: [169, 190], E: [251, 190] } as const
const graphPositions = { A: [87, 52], B: [322, 52], C: [87, 181], D: [322, 181] } as const
const edgeWeights = { AB: [204, 41], BC: [190, 104], AC: [67, 121], CD: [204, 168], BD: [344, 121] } as const
const traversalHints: Record<TreeTraversalOrder, string> = {
  pre: '根 → 左 → 右', in: '左 → 根 → 右', post: '左 → 右 → 根', level: '逐层从左到右',
}

export function CsTreeMstTraversal(context: CsLabContext) {
  const [mode, setMode] = useState<LabMode>(context.lessonId?.endsWith('.ds08') ? 'mst' : 'traversal')
  const [order, setOrder] = useState<TreeTraversalOrder>('pre')
  const [algorithm, setAlgorithm] = useState<MstAlgorithm>('prim')
  const [count, setCount] = useState(0)
  const visits = traceTreeTraversal(order)
  const chosen = traceMinimumSpanningTree(algorithm)
  const visit = visits[count - 1]
  const edgeStep = chosen[count - 1]
  const isTraversal = mode === 'traversal'
  const limit = isTraversal ? visits.length : chosen.length
  const finished = count === limit
  const output = visits.slice(0, count).map(({ node }) => node)
  const treeNodes = Object.keys(traversalTree) as TraversalNode[]
  const rejected = new Set(chosen.slice(0, count).filter(step => !step.accepted).map(step => step.edge.id))
  const total = edgeStep?.total ?? 0
  const edgeCount = edgeStep?.selected.length ?? 0
  const pending = order === 'level' ? visit?.queue ?? ['A'] : visit?.stack ?? []
  const pendingLabel = order === 'level' ? '队列（左为队首）' : '调用栈（右为栈顶）'
  const traversalLabel = traversalOrders.find(item => item.value === order)!.label
  const traversalSummary = visit
    ? `当前访问 ${visit.node}，已输出 ${output.join(' → ')}。${pendingLabel} ${pending.join(' → ') || '空'}。`
    : `${traversalHints[order]}。${pendingLabel} ${pending.join(' → ') || '空'}。`
  const mstAction = edgeStep
    ? edgeStep.accepted ? `选中 ${edgeStep.edge.id}，权值 ${edgeStep.edge.weight}` : `拒绝 ${edgeStep.edge.id}，加入会成环`
    : algorithm === 'prim' ? '从顶点 D 出发，每步挑一条最轻的跨边' : '按边权从小到大检查，成环的边跳过'

  return <CsLabShell context={context}
    prompt="同一棵树可以怎样遍历？同一张图又能按哪些次序选出最省的连线？"
    formula={isTraversal
      ? String.raw`\text{${traversalLabel}输出}\colon\quad ${output.join(String.raw`\to `) || String.raw`\varnothing`}`
      : [
        String.raw`\text{已选边数}=${edgeCount},\quad |V|-1=3`,
        String.raw`\text{总权值}=${edgeStep?.selected.map(({ weight }) => weight).join('+') || '0'}${edgeCount > 1 ? `=${total}` : ''}`,
      ]}
    summary={isTraversal ? traversalSummary : `${mstAction}。已选 ${edgeCount} 条边，总权值 ${total}。${finished ? '最小生成树完成。' : ''}`}
    onStep={() => setCount(value => Math.min(limit, value + 1))} stepDisabled={finished} onReset={() => setCount(0)}>
    <CsTabs label="树与图模式" value={mode} options={modes} onChange={next => { setMode(next); setCount(0) }}>
      {isTraversal ? <>
        <CsChoice label="遍历顺序" value={order} options={traversalOrders} onChange={next => { setOrder(next); setCount(0) }} />
        <CsSvg title="二叉树的访问顺序" description={traversalSummary} width={420} height={228}>
          {treeNodes.map(node => traversalTree[node].map((child, side) => {
            if (!child) return null
            const [x1, y1] = treePositions[node]
            const [x2, y2] = treePositions[child]
            return <g key={`${node}-${child}`}>
              <line className="cs-line" x1={x1} y1={y1} x2={x2} y2={y2} />
              <text className="cs-small" x={(x1 + x2) / 2 + (side ? 12 : -12)} y={(y1 + y2) / 2 - 8}
                textAnchor="middle">{side ? '右' : '左'}</text>
            </g>
          }))}
          {treeNodes.map(node => {
            const [x, y] = treePositions[node]
            const current = visit?.node === node
            const done = output.includes(node)
            return <g key={node} transform={`translate(${x} ${y})`}>
              {current && <circle className="cs-line is-active" r="23" fill="none" />}
              <circle className={`cs-box${current ? ' is-active' : done ? ' is-secondary' : ''}`} r="18" />
              <text className="cs-label cs-mono" y="5" textAnchor="middle">{node}</text>
              {done && <text className="cs-small cs-mono" x="25" y="-11">{output.indexOf(node) + 1}</text>}
            </g>
          })}
        </CsSvg>
        <div className="cs-legend">
          <span>{pendingLabel} <strong>{pending.join(' → ') || '空'}</strong></span>
          <span>已输出 <strong>{output.join(' → ') || '空'}</strong></span>
        </div>
      </> : <>
        <CsChoice label="最小生成树算法" value={algorithm} options={mstAlgorithms} onChange={next => { setAlgorithm(next); setCount(0) }} />
        <CsSvg title="带权无向图的最小生成树" description={mstAction} width={420} height={228}>
          {mstEdges.map(edge => {
            const [x1, y1] = graphPositions[edge.from]
            const [x2, y2] = graphPositions[edge.to]
            const [x, y] = edgeWeights[edge.id]
            const accepted = edgeStep?.selected.includes(edge)
            const denied = rejected.has(edge.id)
            return <g key={edge.id}>
              <line className={`cs-line${accepted ? ' is-active' : denied ? ' is-warn' : ''}`} x1={x1} x2={x2} y1={y1} y2={y2}
                style={accepted ? { strokeWidth: 4 } : undefined} strokeDasharray={denied ? '6 5' : undefined} />
              <text className="cs-label cs-mono" x={x} y={y} textAnchor="middle">{edge.weight}{denied ? ' ×' : accepted ? ' ✓' : ''}</text>
            </g>
          })}
          {mstVertices.map(vertex => {
            const [x, y] = graphPositions[vertex]
            const connected = algorithm === 'prim' && (edgeStep?.connected ?? ['D']).includes(vertex)
            return <g key={vertex} transform={`translate(${x} ${y})`}>
              <circle className={`cs-box${connected ? ' is-active' : ''}`} r="20" />
              <text className="cs-label cs-mono" y="5" textAnchor="middle">{vertex}</text>
            </g>
          })}
        </CsSvg>
        <div className="cs-legend"><span>✓ 已选边</span><span>× 成环拒绝</span>
          <span>选边次序 <strong>{edgeStep?.selected.map(({ id }) => id).join(' → ') || '空'}</strong></span></div>
      </>}
    </CsTabs>
  </CsLabShell>
}
