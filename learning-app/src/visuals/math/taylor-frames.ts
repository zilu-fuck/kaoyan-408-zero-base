export type TaylorFunction = 'sin' | 'exp'

const taylorTerms = {
  sin: [
    { power: 1, denominator: 1, sign: 1 },
    { power: 3, denominator: 6, sign: -1 },
    { power: 5, denominator: 120, sign: 1 },
    { power: 7, denominator: 5040, sign: -1 },
  ],
  exp: [
    { power: 0, denominator: 1, sign: 1 },
    { power: 1, denominator: 1, sign: 1 },
    { power: 2, denominator: 2, sign: 1 },
    { power: 3, denominator: 6, sign: 1 },
    { power: 4, denominator: 24, sign: 1 },
  ],
} as const

export const taylorOrders: Record<TaylorFunction, readonly number[]> = {
  sin: taylorTerms.sin.map(term => term.power),
  exp: taylorTerms.exp.map(term => term.power),
}
export const taylorDomain = 3.6
export const taylorFitTolerance = .1
export const powerSeriesOrders = [1, 2, 4, 8, 16] as const

function fitEndpoint(errorAt: (x: number) => number, side: -1 | 1) {
  if (errorAt(side * taylorDomain) <= taylorFitTolerance) return side * taylorDomain
  let near = 0
  let far = taylorDomain
  // For the displayed truncations the absolute error increases away from zero on each side.
  for (let iteration = 0; iteration < 36; iteration++) {
    const midpoint = (near + far) / 2
    if (errorAt(side * midpoint) <= taylorFitTolerance) near = midpoint
    else far = midpoint
  }
  return side * near
}

export function taylorFrame(kind: TaylorFunction, order: number, probeX = 1.5) {
  const target = kind === 'sin' ? Math.sin : Math.exp
  const terms = taylorTerms[kind].filter(term => term.power <= order)
  const polynomial = (x: number) => terms.reduce((sum, term) => sum + term.sign * x ** term.power / term.denominator, 0)
  const errorAt = (x: number) => Math.abs(target(x) - polynomial(x))
  return {
    order, terms, target, polynomial,
    fit: [fitEndpoint(errorAt, -1), fitEndpoint(errorAt, 1)] as const,
    probe: { x: probeX, target: target(probeX), polynomial: polynomial(probeX), error: errorAt(probeX) },
  }
}

export function geometricTarget(x: number) {
  return 1 / (1 - x)
}

export function powerSeriesFrame(order: number) {
  function partialSum(x: number) {
    let sum = 1
    for (let power = 0; power < order; power++) sum = 1 + x * sum
    return sum
  }
  const sampleX = .5
  return {
    order, partialSum, radius: 1,
    leftBoundary: partialSum(-1),
    rightBoundary: partialSum(1),
    insideError: Math.abs(geometricTarget(sampleX) - partialSum(sampleX)),
  }
}
