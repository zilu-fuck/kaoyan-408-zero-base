import { useState } from 'react'
import { CsChoice, CsLabShell, CsSvg, CsTabs } from './CsLabShell'
import { cpuDemoJobs, createPvDemo, scheduleCpu, stepPvDemo } from './cs-core'
import type { CpuPolicy, PvDemo, PvScenario, PvSemaphore } from './cs-core'
import type { CsLabContext } from './registry'

const modes = [
  { value: 'scheduling', label: 'CPU 调度' },
  { value: 'pv', label: 'PV 信号量' },
] as const

const policies = [
  { value: 'FCFS', label: 'FCFS' },
  { value: 'SJF', label: 'SJF' },
  { value: 'RR', label: 'RR（时间片 2）' },
] as const

const scenarios = [
  { value: 'buffer', label: '生产者－消费者' },
  { value: 'readers', label: '读者－写者' },
  { value: 'deadlock', label: '错误顺序（满缓冲）' },
] as const

const cpuTones: Record<string, string> = { 甲: 'is-active', 乙: 'is-secondary', 丙: 'is-warn' }

function CpuTimeline({ result, visibleSlices }: { result: ReturnType<typeof scheduleCpu>; visibleSlices: number }) {
  const end = result.timeline.at(-1)?.end ?? 1
  const x = (time: number) => 26 + time / end * 488
  return <>
    <CsSvg title="CPU 调度甘特图" description="从左往右是进程占用 CPU 的时间。演示时依次为已执行的时间段着色。"
      width={540} height={120}>
      <text x={26} y={23} className="cs-label">CPU 时间轴</text>
      {result.timeline.map((slice, index) => <g key={slice.start}>
        <rect x={x(slice.start)} y={36} width={x(slice.end) - x(slice.start)} height={42} rx={4}
          className={`cs-box ${index >= visibleSlices || slice.id === null ? 'is-muted' : cpuTones[slice.id]}`} />
        <text x={(x(slice.start) + x(slice.end)) / 2} y={62} textAnchor="middle" className="cs-label">{slice.id ?? '空闲'}</text>
      </g>)}
      <path d={`M${x(0)} 82H${x(end)}`} className="cs-axis" />
      {[...result.timeline.map(slice => slice.start), end].map(time => <g key={time}>
        <path d={`M${x(time)} 82v7`} className="cs-axis" />
        <text x={x(time)} y={106} textAnchor="middle" className="cs-label cs-mono">{time}</text>
      </g>)}
    </CsSvg>
    <table className="cs-table">
      <thead><tr><th scope="col">进程</th><th scope="col">到达</th><th scope="col">服务</th>
        <th scope="col">完成</th><th scope="col">周转</th><th scope="col">带权周转</th></tr></thead>
      <tbody>{result.metrics.map(row => <tr key={row.id}>
        <th scope="row">{row.id}</th><td>{row.arrival}</td><td>{row.service}</td><td>{row.finish}</td>
        <td>{row.turnaround}</td><td>{row.weightedTurnaround.toFixed(2)}</td>
      </tr>)}</tbody>
    </table>
  </>
}

function pvSummary(state: PvDemo) {
  const last = state.last
  if (!last) {
    if (state.scenario === 'deadlock') return '缓冲区已满。试试生产者先执行 P(mutex)，再申请空位。'
    if (state.scenario === 'readers') return '阅览室空着，读者人数为 0。先让读者甲进场。'
    return '初始 mutex = 1，empty = 3，full = 0。消费者先尝试领一张取货票。'
  }
  if (state.deadlocked) return '死锁！生产者持有 mutex 等空位，消费者持有取货票等 mutex，两边都无法继续。'
  const action = last.action
  if ('signal' in action) {
    const signal = state.signals[action.signal]
    const effect = last.blocked ? '，被阻塞' : last.woken ? `，唤醒${last.woken}` : ''
    return `${action.actor}执行 ${action.op}(${action.signal})，${action.signal} = ${signal.value}${effect}。`
  }
  const actionNames = {
    store: '把货物放入缓冲区',
    take: '取走缓冲区里最早装入的货物',
    enter: '加入读者组',
    leave: '退出读者组',
    write: '开始独占写入',
  }
  return `${action.actor}${actionNames[action.op]}。`
}

function PvDiagram({ state }: { state: PvDemo }) {
  const reading = state.scenario === 'readers'
  const names: readonly PvSemaphore[] = reading ? ['countLock', 'room'] : ['mutex', 'empty', 'full']
  const lastAction = state.last?.action
  const activeSignal = lastAction && 'signal' in lastAction ? lastAction.signal : ''
  return <>
    <CsSvg title={reading ? '读者写者的房间与信号量' : '缓冲槽、信号量与等待队列'}
      width={530} height={216}>
      {names.map((name, index) => {
        const signal = state.signals[name]
        const width = reading ? 234 : 154
        const x = 20 + index * (width + 16)
        const tone = signal.blocked.length ? 'is-warn' : activeSignal === name ? 'is-active' : ''
        return <g key={name}>
          <rect x={x} y={14} width={width} height={74} rx={7} className={`cs-box ${tone}`} />
          <text x={x + 12} y={38} className="cs-title cs-mono">{name} = {signal.value}</text>
          <text x={x + 12} y={68} className="cs-label">{signal.blocked.length ? '等待 · ' + signal.blocked.join('、') : '队列为空'}</text>
        </g>
      })}
      {reading ? <g>
        <rect x={20} y={111} width={484} height={85} rx={7} className={`cs-box ${state.roomOwner ? 'is-active' : ''}`} />
        <text x={34} y={143} className="cs-title">共享记录 · {state.roomOwner ?? '空闲'}</text>
        <text x={34} y={173} className="cs-label">
          {state.readers.length ? `在读 ${state.readers.join('、')} · count = ${state.readers.length}` : 'count = 0'}
        </text>
      </g> : <g>
        <text x={20} y={122} className="cs-label">缓冲槽 · {state.mutexOwner ? state.mutexOwner + '持有互斥锁' : '互斥锁空闲'}</text>
        {state.slots.map((slot, index) => <g key={index}>
          <rect x={20 + index * 170} y={134} width={154} height={62} rx={7}
            className={`cs-box ${slot ? 'is-secondary' : 'is-muted'}`} />
          <text x={97 + index * 170} y={158} textAnchor="middle" className="cs-small">槽 {index}</text>
          <text x={97 + index * 170} y={181} textAnchor="middle" className="cs-title">{slot ?? '空'}</text>
        </g>)}
      </g>}
    </CsSvg>
    {state.deadlocked && <p className="cs-warning">改用正确顺序，先领空位票 P(empty)，再拿互斥锁 P(mutex)。</p>}
  </>
}

export function CsCpuSchedulingPv(context: CsLabContext) {
  const startsWithPv = context.lessonId?.endsWith('.os06') ?? false
  const [mode, setMode] = useState<'scheduling' | 'pv'>(startsWithPv ? 'pv' : 'scheduling')
  const [policy, setPolicy] = useState<CpuPolicy>('FCFS')
  const [scheduleStep, setScheduleStep] = useState(0)
  const [pv, setPv] = useState(() => createPvDemo(startsWithPv ? 'readers' : 'buffer'))
  const result = scheduleCpu(cpuDemoJobs, policy)
  const scheduling = mode === 'scheduling'
  const currentSlice = result.timeline[scheduleStep - 1]
  const lastAction = pv.last?.action
  const signal = lastAction && 'signal' in lastAction ? lastAction.signal : undefined
  const formula = scheduling
    ? String.raw`\overline{W}=\dfrac{${result.metrics.map(row => String.raw`\frac{${row.turnaround}}{${row.service}}`).join('+')}}{${cpuDemoJobs.length}}\approx ${result.averageWeightedTurnaround.toFixed(2)}`
    : signal && lastAction && 'signal' in lastAction
      ? String.raw`\mathrm{${signal}}=${pv.signals[signal].value-(lastAction.op === 'P' ? -1 : 1)}${lastAction.op === 'P' ? '-' : '+'}1=${pv.signals[signal].value}`
      : pv.scenario === 'readers'
        ? String.raw`\mathrm{count}=${pv.readers.length}`
        : String.raw`\mathrm{mutex}=${pv.signals.mutex.value},\quad\mathrm{empty}=${pv.signals.empty.value},\quad\mathrm{full}=${pv.signals.full.value}`
  const scheduleSummary = `${policy} · 平均周转 ${result.averageTurnaround.toFixed(2)} · 平均带权周转 ${result.averageWeightedTurnaround.toFixed(2)}`
  const sliceSummary = currentSlice
    ? `。从 ${currentSlice.start} 到 ${currentSlice.end}，${currentSlice.id ? `进程${currentSlice.id}占用 CPU` : 'CPU 空闲'}。`
    : ''

  return <CsLabShell context={context}
    prompt={scheduling ? '同一批进程，换个排队办法，谁会先完成？' : '如果先拿互斥锁，再等空位，会把谁挡在锁外？'}
    formula={formula}
    summary={scheduling ? scheduleSummary + sliceSummary : pvSummary(pv)}
    onStep={scheduling ? () => setScheduleStep(value => Math.min(value + 1, result.timeline.length)) : () => setPv(stepPvDemo)}
    stepDisabled={scheduling ? scheduleStep === result.timeline.length : pv.done}
    onReset={scheduling ? () => { setScheduleStep(0); setPolicy('FCFS') } : () => setPv(createPvDemo(pv.scenario))}>
    <CsTabs label="操作系统实验" value={mode} options={modes} onChange={setMode}>
      {scheduling ? <>
        <div className="cs-controls">
          <CsChoice label="调度算法" value={policy} options={policies} onChange={value => { setPolicy(value); setScheduleStep(0) }} />
        </div>
        <CpuTimeline result={result} visibleSlices={scheduleStep} />
        <p>{policy === 'RR' ? '同一时刻先让新进程入队，再把用完时间片的进程放回队尾。' : policy === 'SJF'
          ? 'CPU 空出来时，从已到达的进程里挑服务时间最短的。选中后一次运行完成。'
          : 'CPU 空出来时，从已到达的进程里挑最早入队的。选中后一次运行完成。'}</p>
      </> : <>
        <div className="cs-controls">
          <CsChoice label="信号量场景" value={pv.scenario} options={scenarios}
            onChange={(scenario: PvScenario) => setPv(createPvDemo(scenario))} />
        </div>
        <PvDiagram state={pv} />
      </>}
    </CsTabs>
  </CsLabShell>
}
