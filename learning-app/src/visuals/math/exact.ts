export interface Fraction { n: number; d: number }

export function fraction(n: number, d = 1): Fraction {
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d) || d === 0) {
    throw new RangeError('分数需要可精确表示的整数与非零分母。')
  }
  if (n === 0) return { n: 0, d: 1 }
  let a = Math.abs(n)
  let b = Math.abs(d)
  while (b) [a, b] = [b, a % b]
  return { n: Math.sign(d) * n / a, d: Math.abs(d) / a }
}

export function decimalFraction(value: number): Fraction {
  const [decimal, exponent = '0'] = String(value).split('e')
  const digits = decimal.split('.')[1]?.length ?? 0
  const n = Number(decimal.replace('.', ''))
  const scale = digits - Number(exponent)
  return scale >= 0 ? fraction(n, 10 ** scale) : fraction(n * 10 ** -scale)
}

export function fractionText({ n, d }: Fraction) {
  return d === 1 ? String(n) : `${n}/${d}`
}

export function fractionTex({ n, d }: Fraction) {
  return d === 1 ? String(n) : `${n < 0 ? '-' : ''}\\frac{${Math.abs(n)}}{${d}}`
}

export function piText({ n, d }: Fraction) {
  if (n === 0) return '0'
  const numerator = `${n < 0 ? '-' : ''}${Math.abs(n) === 1 ? '' : Math.abs(n)}π`
  return d === 1 ? numerator : `${numerator}/${d}`
}

export function piTex({ n, d }: Fraction) {
  if (n === 0) return '0'
  const sign = n < 0 ? '-' : ''
  const numerator = `${Math.abs(n) === 1 ? '' : Math.abs(n)}\\pi`
  return d === 1 ? sign + numerator : `${sign}\\frac{${numerator}}{${d}}`
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}
