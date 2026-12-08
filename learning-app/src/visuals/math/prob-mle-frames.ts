import { clamp } from './exact.ts'

export const discreteRanges = {
  binomial: { min: .1, max: .9, step: .001 },
  poisson: { min: 1, max: 6, step: .01 },
} as const

export type DiscreteDistribution = keyof typeof discreteRanges

const binomialChoices = [1, 10, 45, 120, 210, 252, 210, 120, 45, 10, 1]
const poissonPlotLimit = 16

export function binomialProbability(k: number, p: number) {
  const choices = binomialChoices[k]
  return choices === undefined ? 0 : choices * p ** k * (1 - p) ** (10 - k)
}

export function poissonProbability(k: number, lambda: number) {
  if (k < 0 || !Number.isInteger(k)) return 0
  let probability = Math.exp(-lambda)
  for (let i = 1; i <= k; i++) probability *= lambda / i
  return probability
}

export function discreteFrame(kind: DiscreteDistribution, value: number) {
  const range = discreteRanges[kind]
  const parameter = clamp(value, range.min, range.max)
  const binomial = kind === 'binomial'
  const finalBar = binomial ? 10 : poissonPlotLimit
  const probabilityAt = binomial ? binomialProbability : poissonProbability
  const bars = Array.from({ length: finalBar + 1 }, (_, k) => ({ k, probability: probabilityAt(k, parameter) }))
  const mean = binomial ? 10 * parameter : parameter
  const variance = binomial ? mean * (1 - parameter) : parameter

  // The ratio of adjacent probabilities crosses one at (n + 1)p or λ.
  const crossing = binomial ? 11 * parameter : parameter
  const nearest = Math.round(crossing)
  const modes = Math.abs(crossing - nearest) < 1e-12 ? [nearest - 1, nearest] : [Math.floor(crossing)]
  let tail = 0
  if (!binomial) {
    // Sum the omitted terms directly, even when their total is too small to subtract from 1.
    let term = poissonProbability(finalBar + 1, parameter)
    for (let k = finalBar + 2; term > Number.EPSILON * tail; k++) {
      tail += term
      term *= parameter / k
    }
  }
  return { parameter, bars, mean, variance, modes, tail }
}

type WeightTriple = readonly [number, number, number]

export const expectationPresets = {
  concentrated: { label: '集中在中间', positions: [2, 3, 4], probabilities: [.25, .5, .25] },
  spread: { label: '往两头散开', positions: [0, 3, 6], probabilities: [.25, .5, .25] },
  weighted: { label: '往右加重', positions: [0, 3, 6], probabilities: [.125, .375, .5] },
} as const

export type ExpectationPreset = keyof typeof expectationPresets

function weightMoments(positions: WeightTriple, probabilities: WeightTriple) {
  const mean = positions.reduce((total, position, index) => total + position * probabilities[index], 0)
  const variance = positions.reduce((total, position, index) =>
    total + (position - mean) ** 2 * probabilities[index], 0)
  return { positions, probabilities, mean, variance }
}

export function expectationFrame(preset: ExpectationPreset, x3: number = expectationPresets[preset].positions[2]) {
  const { positions, probabilities } = expectationPresets[preset]
  return weightMoments([positions[0], positions[1], clamp(x3, 3, 6)], probabilities)
}

export function moveExpectationWeight(frame: ReturnType<typeof expectationFrame>, x3: number) {
  return weightMoments([frame.positions[0], frame.positions[1], clamp(x3, 3, 6)], frame.probabilities)
}

const interpolate = (from: number, to: number, progress: number) => from + (to - from) * progress

export const expectationPresetTimes = { concentrated: 0, spread: 2900, weighted: 5650 } as const
export const expectationDuration = 6500

export function expectationTour(elapsedMs: number) {
  const spreadStart = 800
  const reweightStart = 3550
  const spread = clamp((elapsedMs - spreadStart) / (expectationPresetTimes.spread - spreadStart), 0, 1)
  const reweight = clamp((elapsedMs - reweightStart) / (expectationPresetTimes.weighted - reweightStart), 0, 1)
  const start = expectationPresets.concentrated
  const wide = expectationPresets.spread
  const heavy = expectationPresets.weighted
  return weightMoments([
    interpolate(start.positions[0], wide.positions[0], spread),
    start.positions[1],
    interpolate(start.positions[2], wide.positions[2], spread),
  ], [
    interpolate(wide.probabilities[0], heavy.probabilities[0], reweight),
    interpolate(wide.probabilities[1], heavy.probabilities[1], reweight),
    interpolate(wide.probabilities[2], heavy.probabilities[2], reweight),
  ])
}

export const likelihoodPeak = .7
export const likelihoodStart = .1
export const likelihoodEnd = .9
export const likelihoodDuration = 6000
const climbEnd = 3600
const summitEnd = 4500

export const likelihoodValue = (p: number) => p ** 7 * (1 - p) ** 3

export function likelihoodFrame(value: number) {
  const p = clamp(value, .05, .95)
  const likelihood = likelihoodValue(p)
  const logLikelihood = 7 * Math.log(p) + 3 * Math.log1p(-p)
  const derivative = (7 - 10 * p) / (p * (1 - p))
  const side = derivative === 0 ? 'summit' : derivative > 0 ? 'uphill' : 'downhill'
  return { p, likelihood, logLikelihood, derivative, side } as const
}

export function likelihoodPositionAt(elapsedMs: number) {
  if (elapsedMs <= 0) return likelihoodStart
  if (elapsedMs < climbEnd) return interpolate(likelihoodStart, likelihoodPeak, elapsedMs / climbEnd)
  if (elapsedMs <= summitEnd) return likelihoodPeak
  if (elapsedMs >= likelihoodDuration) return likelihoodEnd
  return interpolate(likelihoodPeak, likelihoodEnd, (elapsedMs - summitEnd) / (likelihoodDuration - summitEnd))
}

export function likelihoodTimeAt(p: number) {
  if (p <= likelihoodStart) return 0
  if (p <= likelihoodPeak) return climbEnd * (p - likelihoodStart) / (likelihoodPeak - likelihoodStart)
  if (p >= likelihoodEnd) return likelihoodDuration
  return summitEnd + (likelihoodDuration - summitEnd) * (p - likelihoodPeak) / (likelihoodEnd - likelihoodPeak)
}
