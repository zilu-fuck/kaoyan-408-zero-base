import { useState } from 'react'
import { CsChoice, CsLabShell, CsSvg } from './CsLabShell'
import { decodeFloat32, flipFloat32Bit, float32Presets } from './cs-core'
import type { CsLabContext } from './registry'

const fields = [
  { label: '符号 S', start: 0, end: 1, tone: 'is-warn' },
  { label: '阶码 E', start: 1, end: 9, tone: 'is-active' },
  { label: '尾数 M', start: 9, end: 32, tone: 'is-secondary' },
] as const

const kinds = {
  normal: '规格化数',
  subnormal: '非规格化数',
  zero: '零',
  infinity: '无穷大',
  nan: '非数值',
}

function float32Formula(value: ReturnType<typeof decodeFloat32>) {
  const { sign, exponent, bits, fraction, exactDecimal, kind, unbiasedExponent } = value
  const signTerm = String.raw`(-1)^{${sign}}`
  if (kind === 'nan') return String.raw`E=255,\ M\ne 0 \ \Longrightarrow\ \mathrm{NaN}`
  if (kind === 'infinity') return String.raw`E=255,\ M=0 \ \Longrightarrow\ ${signTerm}\times\infty`
  if (kind === 'zero') return String.raw`E=0,\ M=0 \ \Longrightarrow\ ${signTerm}\times 0=${exactDecimal}`
  const leading = kind === 'normal' ? 1 : 0
  const power = kind === 'normal' ? `${exponent}-127` : '-126'
  // Trailing zeroes do not change the binary fraction.
  const mantissa = bits.slice(9).replace(/0+$/u, '') || '0'
  const exact = exactDecimal.length <= 27 ? `=${exactDecimal}` : ''
  return [
    String.raw`${signTerm}\times\bigl(${leading}.\mathtt{${mantissa}}\bigr)_2\times 2^{${power}}`,
    String.raw`${signTerm}\times\left(${leading}+\dfrac{${fraction}}{2^{23}}\right)\times 2^{${unbiasedExponent}}${exact}`,
  ]
}

export function CsIeee754Float(context: CsLabContext) {
  const [wordText, setWordText] = useState(String(float32Presets[0].word))
  const value = decodeFloat32(Number(wordText))
  const options = float32Presets.map(({ word, label }) => ({ value: String(word), label }))

  function flip(index: number) {
    setWordText(current => String(flipFloat32Bit(Number(current), index)))
  }

  const decimal = value.exactDecimal.length > 32
    ? value.value.toPrecision(9) + '（近似）'
    : value.exactDecimal
  return <CsLabShell context={context} prompt="只翻转一位，数的正负、大小或种类会怎么变？"
    formula={float32Formula(value)}
    summary={`${value.hex} · ${kinds[value.kind]} · 数值 ${decimal}`}
    onReset={() => setWordText(String(float32Presets[0].word))}
    controls={<CsChoice label="浮点数预设" value={wordText} options={options} onChange={setWordText} />}>
    <CsSvg title="IEEE 754 单精度位栏" description="第一行是符号和阶码，后三行是 23 位尾数。"
      width={440} height={203}>
      {fields.map(field => {
        const length = field.end - field.start
        return <g key={field.label}>
          <text x={field.start === 1 ? 73 : 16} y={field.start === 9 ? 84 : 24} className="cs-label">
            {field.start === 0 ? '符号 S' : field.start === 1 ? `阶码 E = ${value.exponent}` : '尾数 M · 23 位'}
          </text>
          {Array.from({ length }, (_, offset) => {
            const index = field.start + offset
            const x = 16 + (field.start === 9 ? offset % 8 : offset) * 45 + (field.start === 1 ? 57 : 0)
            const y = field.start === 9 ? 93 + Math.floor(offset / 8) * 35 : 32
            return <g key={index}>
              <rect x={x} y={y} width={39} height={28} rx={5} className={`cs-box ${field.tone}`} />
              <text x={x + 19.5} y={y + 19} className="cs-label cs-mono" textAnchor="middle">{value.bits[index]}</text>
            </g>
          })}
        </g>
      })}
    </CsSvg>
    {fields.map(field => <div key={field.label} className="cs-bit-buttons" role="group" aria-label={`拨动${field.label}`}>
      <strong>{field.label}</strong>
      {Array.from({ length: field.end - field.start }, (_, offset) => {
        const index = field.start + offset
        const label = index === 0 ? '翻转符号位 S' : `翻转${field.label}第 ${offset + 1} 位`
        return <button key={index} className="cs-bit-button" type="button" aria-label={label}
          aria-pressed={value.bits[index] === '1'} onClick={() => flip(index)} title={label}>{value.bits[index]}</button>
      })}
    </div>)}
    {decimal !== value.exactDecimal && <p>精确值见公式中的二进制尾数与指数。</p>}
  </CsLabShell>
}
