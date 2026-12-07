import { useState } from 'react'
import { CsLabShell, CsSvg } from './CsLabShell'
import { addSignedBytes, describeSignedByte, signedByteWeights } from './cs-core'
import type { CsLabContext } from './registry'

const additionExamples = [
  { label: '(+90) + (+60)', left: 90, right: 60 },
  { label: '(-90) + (-60)', left: -90, right: -60 },
] as const
type Addition = typeof additionExamples[number]

export function CsTwosComplement(context: CsLabContext) {
  const [word, setWord] = useState(0)
  const [addition, setAddition] = useState<Addition>()
  const result = addition ? addSignedBytes(addition.left, addition.right) : undefined
  const byte = describeSignedByte(result?.word ?? word)
  const signPair = result?.signPair ?? byte.signPair
  const weights = signedByteWeights.filter((_, index) => byte.bits[index] === '1')
  const formula = [String.raw`\text{补码值}=${weights.join('+') || 0}=${byte.signed}`]
  if (addition && result) formula.push(String.raw`(${addition.left})+(${addition.right})=${result.sum}\quad\xrightarrow{\text{保留低 8 位}}\quad${byte.signed}`)

  function select(value: number) {
    setAddition(undefined)
    setWord(value)
  }

  return <CsLabShell context={context} prompt="同一串 0 和 1，最高位从 0 拨到 1，为什么补码值一下少了 128？"
    formula={formula} onReset={() => select(0)}
    summary={`补码值 ${byte.signed}，无符号值 ${byte.unsigned}，十六进制 ${byte.hex}。双符号位 ${signPair}${result?.overflow ? `，${signPair === '01' ? '正' : '负'}溢出。` : '，无溢出。'}`}
    controls={<>
      <div className="cs-choices" role="group" aria-label="补码预设">
        <button type="button" onClick={() => select(255)}>-1</button>
        <button type="button" onClick={() => select(127)}>+127</button>
        <button type="button" onClick={() => select(128)}>-128</button>
        {additionExamples.map(example => <button type="button" key={example.label} onClick={() => setAddition(example)}>{example.label}</button>)}
      </div>
      <div className="cs-bit-buttons" role="group" aria-label="8 位拨码开关（高位在左）">
        {[...byte.bits].map((bit, index) => <button type="button" key={index} className="cs-bit-button"
          aria-label={`翻转第 ${7 - index} 位`} aria-pressed={bit === '1'}
          onClick={() => select(byte.unsigned ^ (1 << (7 - index)))}>{bit}</button>)}
      </div>
    </>}>
    <CsSvg title="补码位权与双符号位告警" width={480} height={139}>
      {signedByteWeights.map((weight, index) => <g key={weight} transform={`translate(${12 + 57 * index} 14)`}>
        <rect width="51" height="45" rx="7" className={`cs-box ${byte.bits[index] === '1' ? 'is-active' : index === 0 ? 'is-secondary' : ''}`} />
        <text x="25.5" y="30" textAnchor="middle" className="cs-title">{byte.bits[index]}</text>
        <text x="25.5" y="67" textAnchor="middle" className="cs-mono">{weight}</text>
      </g>)}
      <rect x="12" y="94" width="456" height="33" rx="7" className={`cs-box${result?.overflow ? ' is-warn' : ''}`} />
      <text x="240" y="116" textAnchor="middle" className={`cs-label${result?.overflow ? ' is-warn' : ''}`}>
        双符号位 {signPair} · {result?.overflow ? (signPair === '01' ? '▲ 正溢出' : '▼ 负溢出') : '无溢出'}
      </text>
    </CsSvg>
    <dl className="cs-facts">
      <div><dt>原码</dt><dd>{byte.signMagnitude ?? '8 位无法表示'}</dd></div>
      <div><dt>反码</dt><dd>{byte.onesComplement ?? '8 位无法表示'}</dd></div>
      <div><dt>补码</dt><dd>{byte.bits}</dd></div>
      <div><dt>十六进制</dt><dd>{byte.hex}</dd></div>
    </dl>
  </CsLabShell>
}
