import { useId, useState } from 'react'
import { CsChoice, CsLabShell, CsSvg } from './CsLabShell'
import { simulatePipelineHazard } from './cs-core'
import type { PipelineScenario } from './cs-core'
import type { CsLabContext } from './registry'

const scenarios = [{ value: 'alu', label: 'ADD → SUB' }, { value: 'load', label: 'LW → ADD' }] as const
const forwardingModes = [{ value: 'off', label: '无转发' }, { value: 'on', label: '旁路转发' }] as const
type ForwardingMode = typeof forwardingModes[number]['value']
const columnWidth = 49
const columnX = (cycle: number) => 67 + (cycle - 1) * columnWidth

export function CsPipelineHazards(context: CsLabContext) {
  const [scenario, setScenario] = useState<PipelineScenario>('alu')
  const [mode, setMode] = useState<ForwardingMode>('off')
  const [cycle, setCycle] = useState(0)
  const arrow = useId()
  const result = simulatePipelineHazard(scenario, mode === 'on')
  const { forwarding, cycles, bubbleCycles } = result
  const speedup = Number(result.speedup.toFixed(2))
  const speedupRelation = (result.serialCycles * 100) % cycles === 0 ? '=' : String.raw`\approx `
  const instructions = scenario === 'alu'
    ? { producer: 'ADD', consumer: 'SUB', example: 'ADD R1, R2, R3 → SUB R4, R1, R5', stage: 'EX' }
    : { producer: 'LW', consumer: 'ADD', example: 'LW R1, 0(R2) → ADD R4, R1, R5', stage: 'MEM' }
  const bypass = forwarding ? `${instructions.stage} ${forwarding.fromCycle} → EX ${forwarding.toCycle}` : ''
  const stateOf = (row: typeof result.consumer) => {
    const stage = row.find(cell => cell.cycle === cycle)?.stage
    return stage === 'STALL' ? 'STALL（停在 ID）' : stage ?? '—'
  }
  const progression = cycle
    ? `第 ${cycle} 拍，${instructions.producer} 在 ${stateOf(result.producer)}，${instructions.consumer} 在 ${stateOf(result.consumer)}。`
    : '点击下一步，逐拍查看。'
  const summary = `${progression} 总周期 ${cycles}，停顿 ${bubbleCycles.length} 拍，加速比 ${speedup}。${bypass ? `转发 ${bypass}。` : ''}`

  return <CsLabShell context={context} prompt="第二条指令要用 R1。第一条在哪一拍才算出或取到 R1？"
    formula={[
      String.raw`T=5+2-1+${bubbleCycles.length}=${cycles}`,
      String.raw`\text{加速比}=\dfrac{${result.serialCycles}}{${cycles}}${speedupRelation}${speedup}`,
    ]}
    summary={summary} onStep={() => setCycle(value => Math.min(cycles, value + 1))} stepDisabled={cycle === cycles} onReset={() => setCycle(0)}
    controls={<>
      <CsChoice label="数据相关场景" options={scenarios} value={scenario} onChange={next => { setScenario(next); setCycle(0) }} />
      <CsChoice label="流水线转发" options={forwardingModes} value={mode} onChange={next => { setMode(next); setCycle(0) }} />
    </>}>
    <p className="cs-legend"><code>{instructions.example}</code></p>
    <CsSvg title="五级流水线时空图" description={summary} width={470} height={203}>
      <defs><marker id={arrow} markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
        <path fill="var(--accent)" d="M0 0L7 3.5L0 7Z" />
      </marker></defs>
      <text className="cs-small" x="9" y="26">时钟拍</text>
      {Array.from({ length: cycles }, (_, index) => index + 1).map(number => {
        const x = columnX(number)
        return <g key={number}>
          <rect className={`cs-box${cycle === number ? ' is-active' : ' is-muted'}`} x={x - 1} y="9" width={columnWidth - 3} height="182" rx="6" />
          <text className="cs-small cs-mono" x={x + 22} y="27" textAnchor="middle">{number}</text>
        </g>
      })}
      {[{ name: instructions.producer, cells: result.producer, y: 45 },
        { name: instructions.consumer, cells: result.consumer, y: 110 }].map(({ name, cells, y }) => <g key={y}>
        <text className="cs-label cs-mono" x="11" y={y + 23}>{name}</text>
        {cells.map(({ cycle: time, stage }) => {
          const x = columnX(time) + 2
          const state = stage === 'STALL' ? ' is-warn' : time === cycle ? ' is-active' : time < cycle ? ' is-secondary' : ''
          return <g key={time}>
            <rect className={`cs-box${state}`} x={x} y={y} width="40" height="35" rx="5" strokeDasharray={stage === 'STALL' ? '4 3' : undefined} />
            <text className="cs-mono cs-small" x={x + 20} y={y + 22} textAnchor="middle"
              textLength={stage === 'STALL' ? 35 : undefined} lengthAdjust="spacingAndGlyphs">{stage}</text>
          </g>
        })}
      </g>)}
      {forwarding && <path className="cs-line is-active"
        d={`M${columnX(forwarding.fromCycle) + 22} 80 C${columnX(forwarding.fromCycle) + 22} 104 ${columnX(forwarding.toCycle) + 17} 88 ${columnX(forwarding.toCycle) + 22} 109`}
        markerEnd={`url(#${arrow})`} strokeDasharray={cycle < forwarding.toCycle ? '4 3' : undefined}
        style={{ strokeWidth: 2.5 }} />}
      <text className="cs-small" x="11" y="174">EX 气泡</text>
      {bubbleCycles.map(time => <g key={time}>
        <circle className="cs-box is-warn" cx={columnX(time) + 22} cy="169" r="11" />
        <text className="cs-small" x={columnX(time) + 22} y="173" textAnchor="middle">×</text>
      </g>)}
    </CsSvg>
    <div className="cs-legend">
      <span>IF 取指 · ID 译码 · EX 执行 · MEM 访存 · WB 写回</span>
      {bubbleCycles.length > 0 && <span>STALL 表示指令留在 ID，EX 插入气泡。</span>}
      {bypass ? <span>转发路径 <strong>{bypass}</strong></span> : <span>同一拍先 WB 写回，再由 ID 读取。</span>}
    </div>
  </CsLabShell>
}
