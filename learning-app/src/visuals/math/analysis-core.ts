import { decimalFraction, fraction, fractionTex, fractionText } from './exact.ts';

type Fraction = ReturnType<typeof fraction>;

const numberOf = ({ n, d }: Fraction) => n / d;
const square = ({ n, d }: Fraction) => fraction(n * n, d * d);

export type LimitBreak = 0 | 1 | 2;
export type LimitPreset = 'lesson' | 'review';

export function lessonLimitValue(x: number, pointAtZero = 4): number {
  if (x === 0) return pointAtZero;
  if (x < 1) return x + 1;
  if (x < 2) return 3;
  if (x === 2) return 0;
  return 1 / (x - 2);
}

export function oneSidedLimits(at: LimitBreak, pointAtZero = 4) {
  const left = at === 2 ? 3 : at + 1;
  const right = at === 0 ? 1 : at === 1 ? 3 : Infinity;
  const pointValue = lessonLimitValue(at, pointAtZero);
  const kind = at === 0 ? (pointValue === 1 ? 'continuous' : 'removable') : at === 1 ? 'jump' : 'infinite';
  return { left, right, pointValue, kind } as const;
}

export function spliceLimits(a: number) {
  const parameter = decimalFraction(a);
  const left = fraction(2 * parameter.n + parameter.d, parameter.d);
  const right = fraction(2 ** 2 + 3);
  return { left, right, pointValue: right, continuous: left.n === right.n && left.d === right.d };
}

export function limitProbeInput(at: number, distance: number, side: 'left' | 'right'): Fraction {
  const { n, d } = decimalFraction(distance);
  return fraction(at * d + (side === 'left' ? -n : n), d);
}

export function limitProbeValue(x: Fraction, preset: LimitPreset, pointAtZero = 4, a = 1): Fraction {
  const { n, d } = x;
  if (preset === 'review') {
    if (n < 2 * d) {
      const parameter = decimalFraction(a);
      return fraction(parameter.n * n + parameter.d * d, parameter.d * d);
    }
    return fraction(n * n + 3 * d * d, d * d);
  }
  if (n === 0) return decimalFraction(pointAtZero);
  if (n < d) return fraction(n + d, d);
  if (n < 2 * d) return fraction(3);
  if (n === 2 * d) return fraction(0);
  return fraction(d, n - 2 * d);
}

export function secantTangent(x0: 2 | 3, shift: number) {
  const h = decimalFraction(shift);
  const x1 = fraction(x0 * h.d + h.n, h.d);
  const y0 = fraction(x0 * x0);
  const y1 = square(x1);
  const deltaY = fraction(y1.n - y0.n * y1.d, y1.d);
  const quotient = h.n === 0 ? null : fraction(2 * x0 * h.d + h.n, h.d);
  return { x0, y0, x1, y1, h, deltaY, quotient, tangent: fraction(2 * x0) };
}

export type SlicePreset = 'lesson' | 'review';
export type SliceDirection = 'vertical' | 'horizontal';

function exactRoot(value: Fraction) {
  // √(n / d) = √(nd) / d. Extract square factors before reducing the coefficient.
  let radicand = value.n * value.d;
  let outside = 1;
  for (let factor = 2; factor * factor <= radicand; factor += 1) {
    while (radicand % (factor * factor) === 0) {
      outside *= factor;
      radicand /= factor * factor;
    }
  }
  if (radicand < 2) {
    const result = fraction(outside * radicand, value.d);
    return { tex: fractionTex(result), text: fractionText(result) };
  }
  const { n, d } = fraction(outside, value.d);
  const numerator = `${n === 1 ? '' : n}\\sqrt{${radicand}}`;
  const plain = `${n === 1 ? '' : n}√${radicand}`;
  return { tex: d === 1 ? numerator : `\\frac{${numerator}}{${d}}`, text: d === 1 ? plain : `${plain}/${d}` };
}

function sliceEndpoint(variable: 'x' | 'y', power: 'square' | 'identity' | 'root', fixed: Fraction) {
  if (power === 'root') {
    return { expression: `\\sqrt{${variable}}`, value: Math.sqrt(numberOf(fixed)), ...exactRoot(fixed) };
  }
  const endpoint = power === 'square' ? square(fixed) : fixed;
  return {
    expression: power === 'square' ? `${variable}^2` : variable,
    value: numberOf(endpoint), tex: fractionTex(endpoint), text: fractionText(endpoint),
  };
}

export function doubleIntegralSlice(preset: SlicePreset, direction: SliceDirection, position: number) {
  const fixed = decimalFraction(position);
  const variable = direction === 'vertical' ? 'x' : 'y';
  const start = sliceEndpoint(variable, preset === 'lesson' && direction === 'horizontal' ? 'identity' : 'square', fixed);
  const end = sliceEndpoint(variable, preset === 'lesson' && direction === 'vertical' ? 'identity' : 'root', fixed);
  return { fixed, variable, start, end };
}

export function doubleIntegralValue(preset: SlicePreset): Fraction {
  // Lesson: ∫₀¹(√y − y)dy. Q20: symmetry doubles ∫₀¹x(√x − x²)dx.
  return preset === 'lesson' ? fraction(2 * 2 - 3, 3 * 2) : fraction(2 * (2 * 4 - 5), 5 * 4);
}

export const lagrangeExtremeValue = Math.SQRT1_2;

export function ellipsePoint(t: number): readonly [number, number] {
  return [Math.SQRT2 * Math.cos(t), Math.sin(t)];
}

export const lagrangeCandidates = ([
  [1, 1], [-1, 1], [-1, -1], [1, -1],
] as const).map(([x, ySign], index) => {
  const y = ySign * lagrangeExtremeValue;
  const sign = x * ySign;
  return {
    id: index + 1, x, y, ySign, sign, value: x * y,
    gradientF: [y, x] as const, gradientG: [2 * x, 4 * y] as const,
    lambda: sign / (2 * Math.SQRT2),
  };
});

export function lagrangeContour(relativeLevel: number) {
  const normalized = decimalFraction(relativeLevel);
  const c = relativeLevel * lagrangeExtremeValue;
  const tangencies = Math.abs(relativeLevel) === 1 ? lagrangeCandidates.filter(point => point.sign === relativeLevel) : [];
  return { c, normalized, tangencies };
}

export function lagrangeLecture(level: number) {
  const point = [1, 1] as const;
  const minimum = point[0] ** 2 + point[1] ** 2;
  return {
    point, minimum, radius: Math.sqrt(level), tangent: level === minimum,
    gradientF: [2 * point[0], 2 * point[1]] as const,
    gradientG: [1, 1] as const,
  };
}

export function jointDensitySlice(position: number) {
  const x = decimalFraction(position);
  if (position <= 0 || position >= 1) {
    return { x, interval: null, marginal: fraction(0), conditionalDensity: null, conditionalMean: null, eventUpper: null };
  }
  return {
    x, interval: [fraction(0), x] as const,
    marginal: fraction(2 * x.n, x.d), conditionalDensity: fraction(x.d, x.n), conditionalMean: fraction(x.n, 2 * x.d),
    eventUpper: fraction(Math.min(x.n, x.d - x.n), x.d),
  };
}

export function jointEventProbability() {
  // At x = 1/2, y = x and y = 1 − x meet. Integrate twice each triangle's area.
  const split = fraction(1, 2);
  const left = square(split);
  const right = square(fraction(split.d - split.n, split.d));
  const total = fraction(left.n * right.d + right.n * left.d, left.d * right.d);
  return { split, left, right, total };
}
