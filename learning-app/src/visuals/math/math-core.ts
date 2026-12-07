import { decimalFraction, fraction, piTex, piText } from './exact.ts'

export * from './exact.ts'
export * from './analysis-core.ts'
export * from './algebra-core.ts'

interface TrigValue { tex: string; text: string; value: number }
const half = { tex: '\\frac{1}{2}', text: '1/2', value: 1 / 2 }
const root2Half = { tex: '\\frac{\\sqrt{2}}{2}', text: '√2/2', value: Math.SQRT1_2 }
const root3Half = { tex: '\\frac{\\sqrt{3}}{2}', text: '√3/2', value: Math.sqrt(3) / 2 }
const root3Third = { tex: '\\frac{\\sqrt{3}}{3}', text: '√3/3', value: Math.sqrt(3) / 3 }
const root3 = { tex: '\\sqrt{3}', text: '√3', value: Math.sqrt(3) }
const zero = { tex: '0', text: '0', value: 0 }
const one = { tex: '1', text: '1', value: 1 }
const specialTrig: Partial<Record<number, readonly [TrigValue, TrigValue, TrigValue?]>> = {
  0: [zero, one, zero],
  30: [half, root3Half, root3Third],
  45: [root2Half, root2Half, one],
  60: [root3Half, half, root3],
  90: [one, zero],
}

function signedTrig(entry: TrigValue, negative: boolean): TrigValue {
  return negative && entry.value !== 0
    ? { tex: '-' + entry.tex, text: '-' + entry.text, value: -entry.value }
    : entry
}

export function unitCircle(angle: number) {
  const degrees = ((angle % 360) + 360) % 360
  const rationalAngle = decimalFraction(angle)
  const radians = fraction(rationalAngle.n, 180 * rationalAngle.d)
  const reference = degrees <= 90 ? degrees : degrees <= 180 ? 180 - degrees : degrees <= 270 ? degrees - 180 : 360 - degrees
  const sinNegative = degrees > 180
  const cosNegative = degrees > 90 && degrees < 270
  const special = specialTrig[reference]
  if (special) {
    const [sin, cos, tan] = special
    return {
      radians,
      sin: signedTrig(sin, sinNegative),
      cos: signedTrig(cos, cosNegative),
      tan: tan ? signedTrig(tan, sinNegative !== cosNegative) : null,
    }
  }
  const numericRadians = Math.PI * angle / 180
  const trig = (name: 'sin' | 'cos' | 'tan') => ({
    tex: `\\${name}\\left(${piTex(radians)}\\right)`,
    text: `${name}(${piText(radians)})`,
    value: Math[name](numericRadians),
  })
  return { radians, sin: trig('sin'), cos: trig('cos'), tan: trig('tan') }
}

export function riemannSums(n: number) {
  if (!Number.isSafeInteger(n) || n < 1) throw new RangeError('分割数需要是正整数。')
  return { width: fraction(2, n), left: fraction(10 * n - 4, n), right: fraction(10 * n + 4, n), integral: fraction(10) }
}

export function signedLineArea() {
  const negative = fraction(-1, 2)
  const positive = fraction(2)
  return {
    negative, positive,
    integral: fraction(positive.n * negative.d + negative.n, negative.d),
    geometric: fraction(positive.n * negative.d - negative.n, negative.d),
  }
}

export function washerSection(x: number) {
  const { n, d } = decimalFraction(x)
  return {
    outer: fraction(2 * n, d),
    inner: fraction(n ** 2, d ** 2),
    areaPi: fraction(4 * n ** 2 * d ** 2 - n ** 4, d ** 4),
  }
}

export function washerTotals() {
  return {
    area: fraction(2 ** 2 * 3 - 2 ** 3, 3),
    volumePi: fraction(4 * 2 ** 3 * 5 - 2 ** 5 * 3, 15),
  }
}

export function polarExample(review: boolean) {
  const radius = review ? 2 : 1
  const anglePi = review ? fraction(1, 2) : fraction(2)
  return {
    radius, anglePi,
    angleDegrees: 180 * anglePi.n / anglePi.d,
    integralPi: fraction(radius ** 4 * anglePi.n, 4 * anglePi.d),
  }
}

export function polarSample(angle: number, radius: number) {
  const theta = decimalFraction(angle)
  const r = decimalFraction(radius)
  return {
    anglePi: fraction(theta.n, 180 * theta.d),
    arcCoefficient: r,
    integrand: fraction(r.n ** 2, r.d ** 2),
    integratedRadially: fraction(r.n ** 4, 4 * r.d ** 4),
  }
}

export function bayesTree(review: boolean, onlyMarked: boolean) {
  const total = review ? 5000 : 8
  const first = review ? total * 2 / 100 : total / 2
  const second = total - first
  const firstMarked = review ? first * 90 / 100 : first * 3 / 4
  const secondMarked = review ? second * 4 / 100 : second / 4
  const marked = firstMarked + secondMarked
  return {
    total, first, second, firstMarked, secondMarked, marked,
    firstUnmarked: first - firstMarked,
    secondUnmarked: second - secondMarked,
    denominator: onlyMarked ? marked : total,
    markedProbability: fraction(marked, total),
    posterior: fraction(firstMarked, marked),
    chance: fraction(firstMarked, onlyMarked ? marked : total),
  }
}
