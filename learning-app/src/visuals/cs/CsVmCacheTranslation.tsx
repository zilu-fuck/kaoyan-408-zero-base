import { useId, useState } from 'react'
import { CsChoice, CsLabShell, CsSvg } from './CsLabShell'
import { createVmHierarchy, csBits, csHex, parseVmAddress, simulateVmAccess, vmAddressLayout, vmQ44Addresses } from './cs-core'
import type { VmHierarchy } from './cs-core'
import type { CsLabContext } from './registry'

type VmAccess = ReturnType<typeof simulateVmAccess>
interface VmSession {
  address: string
  memory: VmHierarchy
  step: number
  access?: VmAccess
}

const modes = [
  { value: 'direct', label: '卷一 Q44 · 直接映射' },
  { value: 'two-way', label: '两路组相联' },
] as const

function newSession(ways: VmHierarchy['ways'] = 1): VmSession {
  return { address: csHex(vmQ44Addresses[0], 4), memory: createVmHierarchy(ways), step: 0 }
}

function AddressLanes({ access, step, ways }: { access: VmAccess | undefined; step: number; ways: VmHierarchy['ways'] }) {
  const showPhysical = step >= 3 && access?.resident
  const { virtual, physical, pageOffset, cacheSet, blockOffset } = vmAddressLayout
  const virtualBits = access ? csBits(access.virtualAddress, virtual) : '—'.repeat(virtual)
  const physicalBits = showPhysical ? csBits(access.physicalAddress, physical) : ''
  const tagEnd = physical - cacheSet - blockOffset
  const fields = [
    { x: 22, y: 16, w: 248, label: '虚页号 · 8 位', bits: virtualBits.slice(0, -pageOffset), className: 'is-active' },
    { x: 280, y: 16, w: 248, label: '页内偏移 · 8 位', bits: virtualBits.slice(-pageOffset), className: 'is-secondary' },
    { x: 22, y: 85, w: 196, label: '标记 Tag · 7 位', bits: physicalBits.slice(0, tagEnd), className: 'is-active' },
    { x: 228, y: 85, w: 134, label: ways === 1 ? '行号 · 3 位' : '组号 · 3 位', bits: physicalBits.slice(tagEnd, -blockOffset), className: 'is-active' },
    { x: 372, y: 85, w: 156, label: '块内偏移 · 4 位', bits: physicalBits.slice(-blockOffset), className: 'is-secondary' },
  ]
  return <CsSvg title="虚地址和物理地址的位切分" width={550} height={157}>
    {fields.map(field => <g key={field.label} transform={`translate(${field.x} ${field.y})`}>
      <rect width={field.w} height="56" rx="8" className={`cs-box ${field.bits ? field.className : 'is-muted'}`} />
      <text x={field.w / 2} y="20" textAnchor="middle" className="cs-small">{field.label}</text>
      <text x={field.w / 2} y="42" textAnchor="middle" className="cs-mono cs-vm-bits">{field.bits || '—'}</text>
    </g>)}
  </CsSvg>
}

function AccessFlow({ step, notes, fault }: { step: number; notes: string[]; fault: boolean }) {
  const marker = useId()
  const positions = [{ x: 22, y: 15 }, { x: 302, y: 15 }, { x: 302, y: 101 }, { x: 22, y: 101 }]
  const titles = ['1 · 查 TLB 快表', '2 · 查页表', '3 · 拼物理地址', '4 · 查数据 Cache']
  return <CsSvg title="一次访存的四个步骤" width={550} height={184}>
    <defs><marker id={marker} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto">
      <path d="M0 0L8 4L0 8Z" fill="context-stroke" />
    </marker></defs>
    <g markerEnd={`url(#${marker})`}>
      <path d="M249 49H295" className={`cs-line${step >= 2 ? ' is-active' : ' is-muted'}`} />
      <path d="M415 83V96" className={`cs-line${step >= 3 ? ' is-active' : ' is-muted'}`} />
      <path d="M301 135H254" className={`cs-line${step >= 4 ? ' is-active' : ' is-muted'}`} />
    </g>
    {positions.map(({ x, y }, index) => {
      const reached = index < step
      const state = fault && index === 1 ? 'is-warn' : index + 1 === step ? 'is-active' : reached ? '' : 'is-muted'
      return <g key={index} transform={`translate(${x} ${y})`}>
        <rect width="226" height="68" rx="8" className={`cs-box ${state}`} />
        <text x="113" y="27" textAnchor="middle" className="cs-label">{titles[index]}</text>
        <text x="113" y="50" textAnchor="middle" className={`cs-small ${fault && index === 1 ? 'is-warn' : ''}`}>{notes[index]}</text>
      </g>
    })}
  </CsSvg>
}

export function CsVmCacheTranslation(context: CsLabContext) {
  const [session, setSession] = useState<VmSession>(newSession)
  const { address, memory, step } = session
  const parsed = parseVmAddress(address)
  const access = session.access ?? (parsed === null ? undefined : simulateVmAccess(memory, parsed))
  const fault = step >= 2 && access?.resident === false
  const limit = access?.resident ? 4 : 2
  const complete = step === limit
  const position = vmQ44Addresses.findIndex(value => value === parsed)
  const ways = memory.ways
  const indexLabel = ways === 1 ? '行' : '组'
  const notes = ['等待访问', '等待转换', '等待页框号', '等待物理地址']
  const formulas = access ? [String.raw`\mathrm{VA}=\mathtt{${csHex(access.vpn, 2)}}\times256+\mathtt{${csHex(access.pageOffset, 2)}}`] : []
  let summary = parsed === null ? '输入 1 到 4 位十六进制数，可以带 0x。' : '虚地址已拆为虚页号和页内偏移。'

  if (access && step >= 1) {
    notes[0] = access.tlbHit ? '命中，取得页框号' : '未命中，转查页表'
    summary = access.tlbHit ? 'TLB 命中，从快表取得页框号。' : 'TLB 未命中，下一步查页表。'
    if (step >= 2) {
      if (access.resident) {
        notes[1] = access.tlbHit ? 'TLB 命中，跳过页表' : `页在内存，页框 ${csHex(access.pfn, 2)}`
        summary = access.tlbHit ? '已有页框号，直接跳过页表。' : `页表找到页框 ${csHex(access.pfn, 2)}，这对映射可回填 TLB。`
      } else {
        notes[1] = access.knownPage ? '缺页，目标页未驻留' : '实验页表没有登记该页'
        notes[2] = '地址转换停止'
        notes[3] = '未访问'
        summary = access.knownPage ? 'TLB 未命中，页表没有驻留页框，发生缺页。' : 'TLB 未命中，实验页表没有登记该虚页。'
        summary += '未取得物理地址，未访问数据 Cache。'
      }
    }
    if (access.resident && step >= 3) {
      notes[2] = `页框 + 偏移 → ${csHex(access.physicalAddress, 4)}`
      summary = `物理地址 ${csHex(access.physicalAddress, 4)}，Tag ${access.tag}，${indexLabel}号 ${access.cacheSet}，块内偏移 ${access.blockOffset}。`
      formulas.push(String.raw`\mathrm{PA}=${access.pfn}\times256+${access.pageOffset}=\mathtt{${csHex(access.physicalAddress, 4)}}`)
      if (step === 4) {
        notes[3] = `第 ${access.cacheSet} ${indexLabel} · ${access.cacheHit ? '命中' : '缺失'} Tag ${access.tag}`
        const replacement = access.evictedTag === undefined ? '' : `，换出标记 ${access.evictedTag}`
        summary += access.cacheHit ? '数据 Cache 命中。' : `数据 Cache 缺失，装入标记 ${access.tag}${replacement}。`
        formulas.push(String.raw`b=\left\lfloor\frac{${access.physicalAddress}}{16}\right\rfloor=${access.block}=${access.tag}\times8+${access.cacheSet}`)
      }
    }
  }

  function chooseAddress(text: string) {
    setSession(previous => ({ address: text, memory: previous.memory, step: 0 }))
  }

  function advance() {
    if (!access || complete) return
    const next = step + 1
    const nextMemory = next === limit ? access.nextState : memory
    setSession({ address, step: next, memory: nextMemory, access })
  }

  return <CsLabShell context={context} prompt="两次访存都能找到物理页框，为什么它们还是会争 Cache 的同一个位置？"
    formula={formulas} summary={summary} onReset={() => setSession(newSession(ways))}
    onStep={advance} stepDisabled={!access || complete} controls={<>
      <CsChoice label="Cache 映射方式" value={ways === 1 ? 'direct' : 'two-way'} options={modes}
        onChange={value => setSession(newSession(value === 'direct' ? 1 : 2))} />
      <div className="cs-input-row">
        <label>十六进制虚地址<input className="cs-text-input" value={address} autoComplete="off" spellCheck={false}
          aria-invalid={parsed === null} onChange={event => chooseAddress(event.currentTarget.value)} /></label>
        <button type="button" disabled={!complete || position < 0 || position >= vmQ44Addresses.length - 1}
          onClick={() => chooseAddress(csHex(vmQ44Addresses[position + 1], 4))}>下一地址</button>
      </div>
      <div className="cs-choices" role="group" aria-label="卷一 Q44 的访问顺序">
        {vmQ44Addresses.map(value => <button key={value} type="button" aria-pressed={value === parsed}
          onClick={() => chooseAddress(csHex(value, 4))}>{csHex(value, 4)}</button>)}
      </div>
    </>}>
    <AddressLanes access={access} step={step} ways={ways} />
    <AccessFlow step={step} notes={notes} fault={fault} />
    {step === 4 && access?.resident && <dl className="cs-facts">
      <div><dt>第 {access.cacheSet} {indexLabel}的标记 · 访问前</dt><dd>{access.previousTags.join('、') || '空'}</dd></div>
      <div><dt>访问后</dt><dd>{memory.cache[access.cacheSet].join('、')}</dd></div>
    </dl>}
  </CsLabShell>
}
