import { DeskTop, Illustration, PanelRoom, Student } from './Illustration'

function Book({ x, y, color }: { x: number; y: number; color: string }) {
  return <g transform={`translate(${x} ${y})`}>
    <path d="M0 8 14-11h73L73 8Z" fill={color} />
    <path d="M2 10h71v22H2q-7-10 0-22Z" fill="#f8eedb" />
    <path d="M73 8 87-11v24L73 32Z" fill="#c6b89c" />
    <path d="M0 8h73m0 25H1q-8-12-1-25m5 9h65m-66 5h65m-66 5h65m8-13 9-12m-9 20 9-11" fill="none" strokeWidth="1.45" />
    <path d="M28-2h36m-31 4h24" stroke="#fffcf5" strokeWidth="1.35" opacity=".65" />
  </g>
}

function Coin({ x, y, turn = 0 }: { x: number; y: number; turn?: number }) {
  return <g transform={`translate(${x} ${y}) rotate(${turn})`} strokeWidth="1.35">
    <ellipse cy="2.4" rx="8.5" ry="4.7" fill="#907851" />
    <ellipse rx="8.5" ry="4.55" fill="#d4bd85" />
    <ellipse rx="5.3" ry="2.4" fill="none" stroke="#967c4d" strokeWidth="1" />
  </g>
}

function Ruler({ x, y, turn = 0 }: { x: number; y: number; turn?: number }) {
  return <g transform={`translate(${x} ${y}) rotate(${turn})`}>
    <rect width="100" height="15" rx="2" fill="#e3ca96" strokeWidth="1.65" />
    {Array.from({ length: 12 }, (_, i) => <path key={i} d={`M${7 + i * 7.8} 1v${i % 3 === 0 ? 8 : 5}`} strokeWidth="1" />)}
  </g>
}

export function PaperBridgeCartoonSvg() {
  return <Illustration
    title="纸桥试验，两格漫画"
    description="左格，两本厚书相距较远，纸桥塌下，几枚硬币散落。一人把桥太弱了写在本子上，两人转身。右格，同一张桌上，两本书移得更近。一人用尺量支点间距，另一人把硬币逐个放回纸桥，桌面还有硬币。"
    caption="再问一句，哪里不同？"
    viewBox="0 0 960 440">
    <PanelRoom x={24}>
      <path d="M34 321h376" stroke="#c8bfab" strokeWidth="1.45" />
      <Student x={94} y={104} turn={-1} expression="down" coat="#718676" bob lean={-8} />
      <Student x={347} y={103} turn={1} expression="frown" coat="#a48a6d" lean={10} />
      <DeskTop />
      <Book x={111} y={212} color="#6a8474" />
      <Book x={284} y={212} color="#978463" />
      <path d="M181 217l30 5 14 27 19 1 13-20 35-14-9 13-25 12-7 17-31 2-18-26-21-4z" fill="#fffcf5" />
      <path d="M208 225l19 30 18-2 12-20m-73-13 17 5m65 2 16-7" fill="none" stroke="#acaa9c" strokeWidth="1.35" />
      <Coin x={201} y={247} turn={-18} /><Coin x={238} y={258} turn={12} />
      <Coin x={267} y={248} turn={9} /><Coin x={280} y={256} turn={-8} />
      <Coin x={311} y={252} turn={13} /><Coin x={195} y={257} turn={-7} />
      <Ruler x={318} y={235} turn={5} />
      <path d="M88 185q-8 18 7 30l18 15-9 9-20-12q-20-13-16-33" fill="#718676" />
      <path d="m110 226 12 2 8 9q-1 5-5 3l-8-5-8 3-5-7Z" fill="#efdac3" strokeWidth="1.85" />
      <g transform="translate(42 237) rotate(-7)" strokeWidth="1.65">
        <path d="M5 0H105L113 35H9Z" fill="#fffaf0" />
        <path d="M10 33h103l-3 5H8l-6-27 3-11" fill="#b6a888" />
        <path d="M14 4l5 26m5-21h73m-71 17h73" stroke="#cec3aa" strokeWidth="1.1" />
        <text x="67" y="24" textAnchor="middle" fill="#343b35" stroke="none" fontSize="17" fontWeight="700">桥太弱了</text>
      </g>
      <path d="m128 233 8-24 4 1-8 22-5 6Z" fill="#b78a53" strokeWidth="1" />
      <path d="M348 180q12 16 30 12l12-4" fill="none" opacity=".64" />
      <path d="m370 114 13-4m-10 14 12 1" fill="none" stroke="#9b8b71" strokeWidth="1.4" />
    </PanelRoom>
    <PanelRoom x={490}>
      <path d="M34 321h376" stroke="#c8bfab" strokeWidth="1.45" />
      <Student x={94} y={104} turn={1} coat="#718676" bob lean={8} />
      <Student x={347} y={103} turn={-1} coat="#a48a6d" lean={-8} />
      <DeskTop />
      <Book x={130} y={212} color="#6a8474" />
      <Book x={255} y={212} color="#978463" />
      <path d="m186 212 77-3-3 15-78 1Z" fill="#fffcf5" />
      <path d="M187 221q39 2 71-3m-71-4h66" stroke="#c9c5b7" strokeWidth="1.35" fill="none" />
      <Coin x={213} y={216} /><Coin x={231} y={216} />
      <Coin x={281} y={258} turn={-7} /><Coin x={301} y={251} turn={10} /><Coin x={321} y={254} turn={-8} />
      <path d="M106 177q14 4 28 23l47 30-8 12-54-26q-13-6-20-20" fill="#718676" />
      <path d="m171 233 14 2 11-2 12 4 1 6-18-1-9 5-11-4Z" fill="#efdac3" strokeWidth="1.72" />
      <Ruler x={182} y={234} />
      <path d="M332 176q-13 3-25 12l-48 12 4 14 52-10q18-4 26-14" fill="#a48a6d" />
      <path d="m264 204-11-7-11 1-7 9q-1 4 3 4l7-7 5 1-6 6q0 4 5 2l8-4 6 5Z" fill="#efdac3" strokeWidth="1.72" />
      <Coin x={241} y={209} turn={30} />
      <path d="m240 192-1-7m11 8 5-5" fill="none" stroke="#99805e" strokeWidth="1.5" />
    </PanelRoom>
    <path d="M36 409h888" stroke="#cdc3af" strokeWidth="1" />
  </Illustration>
}
