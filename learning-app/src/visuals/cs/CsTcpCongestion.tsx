import { useId, useState } from 'react'
import { CsLabShell, CsSvg, CsTabs } from './CsLabShell'
import { advanceTcpWindow, initialTcpWindow, tcpHandshakeDemo } from './cs-core'
import type { TcpCongestionEvent, TcpMessage, TcpWindow } from './cs-core'
import type { CsLabContext } from './registry'

const modes = [
  { value: 'acknowledgment', label: '累计确认' },
  { value: 'congestion', label: '拥塞控制' },
] as const

const phaseNames = {
  'slow-start': '慢开始',
  avoidance: '拥塞避免',
  recovery: '快恢复（临时窗口）',
}

const handshake = tcpHandshakeDemo()
const congestionDemo: readonly TcpCongestionEvent[] = [
  'ack', 'ack', 'ack', 'ack', 'triple-ack', 'ack', 'ack', 'timeout', 'ack',
]

function HandshakeDiagram({ step }: { step: number }) {
  const markerId = useId()
  const height = Math.max(153, 79 + step * 31)
  return <CsSvg title="TCP 握手与累计确认时序图" description="左侧是客户端，右侧是服务端，从上到下读发送顺序。"
    width={490} height={height}>
    <defs><marker id={markerId} viewBox="0 0 8 8" refX={7} refY={4} markerWidth={6} markerHeight={6} orient="auto">
      <path d="M0 0 8 4 0 8Z" fill="context-stroke" />
    </marker></defs>
    <rect x={20} y={14} width={120} height={35} rx={5} className="cs-box" />
    <rect x={350} y={14} width={120} height={35} rx={5} className="cs-box is-secondary" />
    <text x={80} y={37} textAnchor="middle" className="cs-title">客户端</text>
    <text x={410} y={37} textAnchor="middle" className="cs-title">服务端</text>
    <path d={`M80 49V${height-17}M410 49V${height-17}`} className="cs-grid" />
    {step === 0 && <text x={245} y={99} textAnchor="middle" className="cs-label">点击「下一步」开始握手</text>}
    {handshake.map((message, index) => {
      const client = message.from === 'client'
      const y = 83 + 31 * index
      const tone = message.lost ? 'is-warn' : index === step - 1 ? 'is-active' : ''
      const ack = message.ack === undefined ? '' : ` · ack=${message.ack}`
      return <g key={index} opacity={index < step ? 1 : 0} aria-hidden={index >= step || undefined}>
        <path d={`M${client ? 80 : 410} ${y}H${message.lost ? 370 : client ? 409 : 81}`}
          className={`cs-line ${tone}`} markerEnd={message.lost ? undefined : `url(#${markerId})`}
          strokeDasharray={message.lost ? '6 4' : undefined} />
        {message.lost && <text x={382} y={y + 5} className="cs-label">×</text>}
        <text x={245} y={y - 8} className="cs-label" textAnchor="middle">{message.label} · seq={message.seq}{ack}</text>
      </g>
    })}
  </CsSvg>
}

function TcpWindowChart({ trace }: { trace: readonly TcpWindow[] }) {
  const points = trace.slice(-10)
  const first = points[0].round
  const columns = Math.max(5, points.length - 1)
  const highest = Math.max(10, ...points.map(point => Math.max(point.cwnd, point.ssthresh))) + 2
  const tickSize = Math.ceil(highest / 5)
  const upper = 5 * tickSize
  const x = (round: number) => 45 + (round - first) / columns * 460
  const y = (size: number) => 196 - size / upper * 150
  const windowPath = points.map((point, index) => `${index === 0 ? 'M' : 'L'}${x(point.round)} ${y(point.cwnd)}`).join(' ')
  const thresholdPath = points.map((point, index) => index === 0
    ? `M${x(point.round)} ${y(point.ssthresh)}`
    : `H${x(point.round)}V${y(point.ssthresh)}`).join(' ')
  const current = points[points.length - 1]

  return <>
    <CsSvg title="拥塞窗口与慢开始门限折线图" width={538} height={240}
      description={`横轴是 RTT 轮次，纵轴以 MSS 为单位。实线圆点为拥塞窗口，虚线为门限。第 ${current.round} 轮窗口 ${current.cwnd}，门限 ${current.ssthresh}。`}>
      <text x={45} y={26} className="cs-label">窗口大小（MSS）</text>
      {Array.from({ length: 6 }, (_, index) => index * tickSize).map(size => <g key={size}>
        <path d={`M45 ${y(size)}H505`} className="cs-grid" />
        <text x={33} y={y(size) + 5} textAnchor="end" className="cs-small cs-mono">{size}</text>
      </g>)}
      <path d="M45 42V196H505" className="cs-axis" />
      <path d={windowPath} className="cs-line is-active" />
      <path d={thresholdPath + `H505`} className="cs-line is-secondary" strokeDasharray="7 5" />
      {points.map((point, index) => {
        if (index > 0 && point.ssthresh === points[index - 1].ssthresh) return null
        const position = x(point.round)
        const alignRight = position > 430
        return <text key={point.round} x={position + (alignRight ? -11 : 10)} y={y(point.ssthresh) + 15}
          textAnchor={alignRight ? 'end' : 'start'} className="cs-small is-secondary">门限 {point.ssthresh}</text>
      })}
      {points.map(point => <g key={point.round}>
        <path d={`M${x(point.round)} 196v5`} className="cs-axis" />
        <text x={x(point.round)} y={218} textAnchor="middle" className="cs-small cs-mono">{point.round}</text>
        <circle cx={x(point.round)} cy={y(point.cwnd)} r="4" className="cs-box is-active">
          <title>第 {point.round} 轮，cwnd = {point.cwnd}，ssthresh = {point.ssthresh}</title>
        </circle>
        <text x={x(point.round)} y={y(point.cwnd) - 11} textAnchor="middle" className="cs-label cs-mono">{point.cwnd}</text>
      </g>)}
      <circle className="cs-box is-active" r="6" aria-hidden="true"
        style={{ transform: `translate(${x(current.round)}px, ${y(current.cwnd)}px)` }} />
      <text x={505} y={234} textAnchor="end" className="cs-label">RTT 轮次</text>
    </CsSvg>
    <div className="cs-legend"><span>● 实线 · 拥塞窗口 cwnd</span><span>┄ 虚线 · 门限 ssthresh</span></div>
  </>
}

interface TcpChartFrame { window: TcpWindow; event?: TcpCongestionEvent }

function tcpWindowFormula(history: readonly TcpChartFrame[]) {
  const newest = history[history.length - 1]
  const current = newest.window
  const previous = history.at(-2)?.window
  if (!previous) return String.raw`\mathrm{cwnd}=1,\qquad\mathrm{ssthresh}=8`
  if (newest.event === 'triple-ack' || newest.event === 'timeout') {
    const flight = previous.recoveringFlight ?? previous.cwnd
    return [
      String.raw`\mathrm{ssthresh}=\max\!\left(2,\left\lfloor\dfrac{${flight}}{2}\right\rfloor\right)=${current.ssthresh}`,
      newest.event === 'triple-ack'
        ? String.raw`\mathrm{cwnd}=\mathrm{ssthresh}+3=${current.cwnd}`
        : String.raw`\mathrm{cwnd}=1`,
    ]
  }
  if (previous.phase === 'recovery') return String.raw`\mathrm{cwnd}=\mathrm{ssthresh}=${current.cwnd}`
  if (previous.phase === 'avoidance') return String.raw`\mathrm{cwnd}=${previous.cwnd}+1=${current.cwnd}`
  return String.raw`\mathrm{cwnd}=\min(2\times ${previous.cwnd},${current.ssthresh})=${current.cwnd}`
}

function tcpMessageFormula(message: TcpMessage | undefined) {
  if (!message) return String.raw`\mathrm{ISN}_{C}=100,\quad\mathrm{ISN}_{S}=500`
  const ack = message.ack === undefined ? '' : String.raw`,\quad\mathrm{ack}=${message.ack}`
  return String.raw`\mathrm{seq}=${message.seq}${ack}`
}

export function CsTcpCongestion(context: CsLabContext) {
  const [mode, setMode] = useState<'acknowledgment' | 'congestion'>(context.lessonId?.endsWith('.net10') ? 'congestion' : 'acknowledgment')
  const [step, setStep] = useState(0)
  const [frames, setFrames] = useState<readonly TcpChartFrame[]>(() => [{ window: initialTcpWindow() }])
  const message = handshake[step - 1]
  const { window: current, event } = frames[frames.length - 1]
  const canFastRetransmit = current.cwnd >= 4 && current.phase !== 'recovery'
  const congestion = mode === 'congestion'
  const nextEvent = congestionDemo[current.round]

  function advance(event: TcpCongestionEvent) {
    setFrames(history => {
      const window = advanceTcpWindow(history[history.length - 1].window, event)
      return [...history.slice(-9), { window, event }]
    })
  }

  function stepDemo() {
    if (!congestion) {
      setStep(value => Math.min(value + 1, handshake.length))
    } else if (nextEvent) {
      advance(nextEvent === 'triple-ack' && !canFastRetransmit ? 'ack' : nextEvent)
    }
  }

  const congestionEffect = event === 'triple-ack' ? '。立即重传缺段，覆盖缺口的新 ACK 到达后窗口回到门限。'
    : event === 'timeout' ? '。超时后窗口回到 1，重新慢开始。' : '。'
  const congestionSummary = `第 ${current.round} 轮 · cwnd = ${current.cwnd} MSS · ssthresh = ${current.ssthresh} MSS · ${phaseNames[current.phase]}${congestionEffect}`
  const handshakeSummary = message
    ? `${message.label} · seq=${message.seq}${message.ack === undefined ? '' : ' · ack=' + message.ack}。${message.detail}`
    : '客户端初始序号 100，服务端初始序号 500。'
  return <CsLabShell context={context}
    prompt={congestion ? '同样是丢包，三次重复 ACK 和超时会怎样改变发送窗口？' : '中间缺了一段，后到的字节能把确认号往前推吗？'}
    formula={congestion ? tcpWindowFormula(frames) : tcpMessageFormula(message)}
    summary={congestion ? congestionSummary : handshakeSummary}
    onStep={stepDemo}
    stepDisabled={congestion ? nextEvent === undefined : step === handshake.length}
    onReset={congestion ? () => setFrames([{ window: initialTcpWindow() }]) : () => setStep(0)}>
    <CsTabs label="TCP 实验" value={mode} options={modes} onChange={setMode}>
      {congestion ? <>
        <div className="cs-toolbar" role="group" aria-label="推进一轮">
          <button type="button" className="cs-primary" onClick={() => advance('ack')}>正常 ACK</button>
          <button type="button" onClick={() => advance('triple-ack')} disabled={!canFastRetransmit}>3 个冗余 ACK</button>
          <button type="button" onClick={() => advance('timeout')}>触发超时</button>
        </div>
        <TcpWindowChart trace={frames.map(frame => frame.window)} />
        <p>按讲义的 Reno 整轮模型，每轮发满当前窗口。RTT 是一次往返的时间，MSS 是一个满载数据段的大小。</p>
        {current.cwnd < 4 && <p>先让窗口达到 4 MSS，才可能丢一段、随后收到三个重复确认。</p>}
      </> : <HandshakeDiagram step={step} />}
    </CsTabs>
  </CsLabShell>
}
