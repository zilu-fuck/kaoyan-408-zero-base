import { useId, useState } from 'react'
import { CsChoice, CsLabShell, CsSvg } from './CsLabShell'
import { formatIpv4, ipv4Bits, matchCidrRoutes, parseCidr, parseIpv4 } from './cs-core'
import type { CsLabContext } from './registry'

const presets = [
  { value: '192.168.10.130/26', label: '192.168.10.130/26' },
  { value: '192.0.2.77/24', label: '192.0.2.77/24' },
  { value: '192.0.2.10/31', label: '点对点 /31' },
  { value: '192.0.2.10/32', label: '单主机 /32' },
] as const

const defaultSubnet = presets[0].value
const defaultDestination = '192.168.10.130'

function CidrBits({ address, prefix }: { address: number; prefix: number }) {
  return <CsSvg title="IPv4 的 32 位划分" description={`左侧网络前缀 ${prefix} 位用实线框，右侧主机位 ${32 - prefix} 位用虚线框。`}
    width={456} height={147}>
    <text x={16} y={24} className="cs-label">网络前缀（实线） · {prefix} 位</text>
    <text x={438} y={24} textAnchor="end" className="cs-label">主机（虚线） · {32 - prefix} 位</text>
    {[...ipv4Bits(address)].map((bit, index) => {
      const column = index % 16
      const x = 16 + column * 26 + (column >= 8 ? 10 : 0)
      const y = index < 16 ? 41 : 92
      const host = index >= prefix
      return <g key={index}>
        <rect x={x} y={y} width={22} height={31} rx={3}
          className={`cs-box ${host ? 'is-secondary' : 'is-active'}`} strokeDasharray={host ? '3 2' : undefined} />
        <text x={x + 11} y={y + 21} textAnchor="middle" className="cs-label cs-mono">{bit}</text>
        {index % 8 === 0 && <text x={x} y={y + 45} className="cs-small">第 {index / 8 + 1} 字节</text>}
      </g>
    })}
  </CsSvg>
}

function SubnetReadout({ subnet }: { subnet: NonNullable<ReturnType<typeof parseCidr>> }) {
  const hostRange = subnet.firstHost === subnet.lastHost ? formatIpv4(subnet.firstHost)
    : `${formatIpv4(subnet.firstHost)} – ${formatIpv4(subnet.lastHost)}`
  return <dl className="cs-facts">
    <div><dt>子网掩码</dt><dd><code>{formatIpv4(subnet.mask)}</code></dd></div>
    <div><dt>网络地址</dt><dd><code>{formatIpv4(subnet.network)}</code></dd></div>
    <div><dt>广播地址</dt><dd>{subnet.broadcast !== null ? <code>{formatIpv4(subnet.broadcast)}</code>
      : subnet.prefix === 31 ? '无（点对点）' : '无（单主机）'}</dd></div>
    <div><dt>可用主机</dt><dd>{subnet.usableHosts.toLocaleString('zh-CN')} 个 · <code>{hostRange}</code></dd></div>
  </dl>
}

function PrefixText({ bits, difference }: { bits: string; difference: number }) {
  if (!bits) return <span>任意</span>
  return <code>{[...bits].map((bit, index) => <span key={index}>
    {index === difference ? <mark>{bit}</mark> : bit}
    {(index + 1) % 8 === 0 && index + 1 < bits.length && <> <wbr /></>}
  </span>)}</code>
}

function RouteComparison({ routes, cursor }: { routes: ReturnType<typeof matchCidrRoutes>; cursor: number }) {
  const selected = routes.compared[cursor]
  return <>
    <table className="cs-table">
      <thead><tr><th scope="col">路由前缀</th><th scope="col">接口</th><th scope="col">匹配结果</th></tr></thead>
      <tbody>{routes.compared.map((route, index) => <tr key={route.subnet}
        className={route === routes.winner ? 'is-active' : undefined} aria-current={index === cursor ? 'step' : undefined}>
        <th scope="row"><code>{route.subnet}</code></th>
        <td>{route.interface}</td>
        <td>{route === routes.winner ? <strong>最长前缀 ✓</strong> : route.matches ? '匹配' : '不匹配'}</td>
      </tr>)}</tbody>
    </table>
    {selected && <div>
      <p>正在比对接口 {selected.interface} 的 /{selected.prefix}。{selected.differentBit < 0
        ? selected.prefix === 0 ? '默认路由不限制任何位。' : '前缀相同。'
        : `从左起第 ${selected.differentBit + 1} 位不同。`}</p>
      <dl className="cs-facts">
        <div><dt>目的前缀</dt><dd><PrefixText bits={selected.targetPrefix} difference={selected.differentBit} /></dd></div>
        <div><dt>表项前缀</dt><dd><PrefixText bits={selected.routePrefix} difference={selected.differentBit} /></dd></div>
      </dl>
    </div>}
  </>
}

export function CsCidrRouting(context: CsLabContext) {
  const subnetInput = useId()
  const destinationInput = useId()
  const [subnetText, setSubnetText] = useState<string>(defaultSubnet)
  const [destinationText, setDestinationText] = useState(defaultDestination)
  const [cursor, setCursor] = useState(0)
  const subnet = parseCidr(subnetText)
  const destination = parseIpv4(destinationText)
  const routes = destination === null ? null : matchCidrRoutes(destination)
  const match = routes?.winner
  const formula = subnet
    ? [
      String.raw`\mathrm{IP}\ \land\ \mathrm{mask}=\mathtt{${formatIpv4(subnet.network)}}`,
      subnet.broadcast !== null
        ? String.raw`2^{32-${subnet.prefix}}-2=${subnet.usableHosts}`
        : String.raw`2^{32-${subnet.prefix}}=${subnet.usableHosts}`,
    ]
    : String.raw`\mathrm{IP}\ \land\ \mathrm{mask}=\mathrm{network}`

  function reset() {
    setSubnetText(defaultSubnet)
    setDestinationText(defaultDestination)
    setCursor(0)
  }

  const subnetSummary = subnet
    ? `网络地址 ${formatIpv4(subnet.network)}，可用主机 ${subnet.usableHosts.toLocaleString('zh-CN')} 个。`
    : '请输入有效的 IPv4 地址和 0–32 位前缀。'
  const routingSummary = match
    ? `转发到接口 ${match.interface}，最长匹配是 ${match.subnet}。`
    : '请填写四段 IPv4 目的地址。'
  return <CsLabShell context={context} prompt="目标地址同时符合两条路由时，哪条把范围划得更细？"
    formula={formula} summary={subnetSummary + routingSummary} onReset={reset}
    controls={<>
      <div className="cs-input-row">
        <label htmlFor={subnetInput}>IPv4 / 前缀
          <input id={subnetInput} className="cs-text-input" value={subnetText} aria-invalid={!subnet} type="text"
            spellCheck={false} maxLength={21} onChange={event => setSubnetText(event.currentTarget.value)} />
        </label>
      </div>
      <CsChoice label="子网预设" value={subnetText} options={presets} onChange={setSubnetText} />
    </>}>
    {subnet && <>
      <CidrBits address={subnet.address} prefix={subnet.prefix} />
      <SubnetReadout subnet={subnet} />
    </>}
    <div className="cs-input-row">
      <label htmlFor={destinationInput}>目的 IP
        <input id={destinationInput} className="cs-text-input" value={destinationText} aria-invalid={destination === null}
          type="text" maxLength={18} spellCheck={false}
          onChange={event => { setDestinationText(event.currentTarget.value); setCursor(0) }} />
      </label>
      <button type="button" disabled={!routes}
        onClick={() => { if (routes) setCursor(current => (current + 1) % routes.compared.length) }}>比对下一条</button>
    </div>
    {routes && <RouteComparison routes={routes} cursor={cursor} />}
  </CsLabShell>
}
