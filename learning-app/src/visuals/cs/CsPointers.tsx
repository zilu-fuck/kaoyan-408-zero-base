import { useId, useState } from 'react'
import { CsChoice, CsLabShell, CsSvg } from './CsLabShell'
import { csHex, listInsertionTrace, pointerNodes, pointerVariables, pointerVariableTrace } from './cs-core'
import type { ListOrder } from './cs-core'
import type { CsLabContext, PointerScene } from './registry'

const modes = [
  { value: 'list', label: '链表插入' },
  { value: 'variable', label: '变量与地址' },
] as const
const orders = [
  { value: 'connect-first', label: '正确顺序（先接后路）' },
  { value: 'overwrite-first', label: '错误顺序（先改 p->next）' },
] as const
const variables = pointerVariableTrace()
const addresses = (Object.keys(pointerNodes) as (keyof typeof pointerNodes)[])
const positions = { A: [92, 96], B: [280, 96], C: [468, 96], S: [280, 202] } as const

function ListDiagram({ frame }: { frame: ReturnType<typeof listInsertionTrace>[number] }) {
  const arrow = useId()
  const { links, reachable, orphans, loop } = frame
  return <CsSvg title="链表结点与 next 指针" width={560} height={265}>
    <defs><marker id={arrow} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto">
      <path d="M0 0L8 4L0 8Z" fill="context-stroke" />
    </marker></defs>
    <text x="92" y="27" textAnchor="middle" className="cs-label">p = {csHex(pointerNodes.A, 4)}</text>
    <g fill="none" markerEnd={`url(#${arrow})`}>
      <path d="M92 34V60" className="cs-line is-active" />
      <path d="M148 96H223" className="cs-line is-active" opacity={links.A === 'B' ? 1 : 0} />
      <path d="M148 101C180 101 169 202 223 202" className="cs-line is-active" opacity={links.A === 'S' ? 1 : 0} />
      <path d="M336 96H411" className={orphans.length ? 'cs-line is-warn' : 'cs-line'} />
      <path d="M280 169V130" className="cs-line is-active" opacity={links.S === 'B' ? 1 : 0} />
      <path d="M336 203C396 203 394 251 334 251H319V236" className="cs-line is-warn" opacity={loop ? 1 : 0} />
    </g>
    {addresses.map(node => {
      const [x, y] = positions[node]
      const orphan = orphans.some(id => id === node)
      const pending = !reachable.includes(node) && !orphan
      const note = orphan ? '孤儿结点' : pending ? '待插入' : loop === node ? 'next 指回自己' : links[node] === null ? 'next = NULL' : ''
      return <g key={node} transform={`translate(${x} ${y})`}>
        <rect x="-55" y="-32" width="110" height="64" rx="9"
          className={`cs-box ${orphan || loop === node ? 'is-warn' : pending ? 'is-secondary' : 'is-active'}`} />
        <text y="-6" textAnchor="middle" className="cs-label">{node}</text>
        <text y="17" textAnchor="middle" className="cs-mono">{csHex(pointerNodes[node], 4)}</text>
        {note && <text y="52" textAnchor="middle" className={`cs-small${orphan || loop === node ? ' is-warn' : ''}`}>{note}</text>}
      </g>
    })}
  </CsSvg>
}

function VariableDiagram({ frame }: { frame: typeof variables[number] }) {
  const arrow = useId()
  const xSelected = frame.target === 'x'
  return <CsSvg title="变量门牌、指针的值和解引用" width={480} height={215}>
    <defs><marker id={arrow} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto">
      <path d="M0 0L8 4L0 8Z" fill="context-stroke" />
    </marker></defs>
    <g markerEnd={`url(#${arrow})`}>
      <path d="M188 104Q235 104 271 61" opacity={xSelected ? 1 : 0} className="cs-line is-active" />
      <path d="M188 104Q235 104 271 153" opacity={xSelected ? 0 : 1} className="cs-line is-active" />
    </g>
    <rect x="24" y="64" width="164" height="80" rx="10" className="cs-box is-secondary" />
    <text x="106" y="87" textAnchor="middle" className="cs-label">指针变量 p</text>
    <text x="106" y="108" textAnchor="middle" className="cs-small">门牌 {csHex(pointerVariables.p, 4)}</text>
    <text x="106" y="129" textAnchor="middle" className="cs-mono">p = {csHex(frame.address, 4)}</text>
    {(['x', 'y'] as const).map((name, index) => <g key={name} transform={`translate(276 ${26 + index * 93})`}>
      <rect width="180" height="70" rx="9" className={`cs-box${frame.target === name ? ' is-active' : ''}`} />
      <text x="90" y="29" textAnchor="middle" className="cs-label">{name} = {frame.values[name]}</text>
      <text x="90" y="52" textAnchor="middle" className="cs-mono">&amp;{name} = {csHex(pointerVariables[name], 4)}</text>
    </g>)}
  </CsSvg>
}

export function CsPointers(context: CsLabContext) {
  const [localMode, setMode] = useState<PointerScene>('list')
  const mode = context.pointerScene ?? localMode
  const [order, setOrder] = useState<ListOrder>('connect-first')
  const [position, setPosition] = useState({ mode, step: 0 })
  const step = position.mode === mode ? position.step : 0
  const setStep = (value: number) => setPosition({ mode, step: value })
  const list = listInsertionTrace(order)[step]
  const variable = variables[step]
  const variableOperations = ['初始 p = &x', '执行 *p = 19', '执行 p = &y']
  const listOperations = { initial: '准备插入 S', 'link-new-node': '执行 s->next = p->next', overwrite: '执行 p->next = s' }
  const nextAddress = (node: keyof typeof pointerNodes | null) => node ? csHex(pointerNodes[node], 4) : 'NULL'
  const summary = mode === 'variable'
    ? `${variableOperations[step]}。&x 始终是 ${csHex(pointerVariables.x, 4)}，p 指向 ${variable.target}，*p = ${variable.dereference}。`
    : `${listOperations[list.operation]}。从 p 能访问 ${list.reachable.join(' → ')}。${list.orphans.length ? `孤儿结点 ${list.orphans.join('、')} 已经断链。` : ''}${list.loop ? `${list.loop} 指回自己，形成自环。` : ''}`
  const formula = mode === 'variable'
    ? String.raw`\mathtt{\&x}=${csHex(pointerVariables.x, 4)},\quad \mathtt{p}=${csHex(variable.address, 4)},\quad \mathtt{*p}=${variable.dereference}`
    : String.raw`\mathtt{p\to next}=${nextAddress(list.links.A)},\quad \mathtt{s\to next}=${nextAddress(list.links.S)}`

  return <CsLabShell context={context}
    prompt={mode === 'list' ? '把 S 插到 A 后面时，先动哪根指针才留得住 B 和 C？' : '通过 *p 改了 x 的值，&x 会跟着变吗？'}
    formula={formula} summary={summary} onStep={() => setStep(Math.min(2, step + 1))} stepDisabled={step === 2}
    onReset={() => setStep(0)} controls={<>
      <CsChoice label="指针场景" value={mode} options={modes} onChange={value => {
        if (context.onPointerSceneChange) context.onPointerSceneChange(value)
        else setMode(value)
        setPosition({ mode: value, step: 0 })
      }} />
      {mode === 'list' && <CsChoice label="链表插入顺序" value={order} options={orders}
        onChange={value => { setOrder(value); setStep(0) }} />}
    </>}>
    {mode === 'list' ? <ListDiagram frame={list} /> : <VariableDiagram frame={variable} />}
  </CsLabShell>
}
