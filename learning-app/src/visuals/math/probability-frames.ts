import { clamp } from './exact.ts'

export const sampleSizes = [10, 30, 100, 500] as const
const binMin = -4
const binWidth = .5
const binCount = 16
const uniformGroupSize = 12

function reproducibleMeans() {
  let seed = 78
  return Array.from({ length: sampleSizes[sampleSizes.length - 1] }, () => {
    let sum = 0
    for (let draw = 0; draw < uniformGroupSize; draw++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      sum += seed / 2 ** 32
    }
    // A sum of twelve U(0, 1) draws has mean 6 and variance 1.
    return sum - uniformGroupSize / 2
  })
}

const groupMeans = reproducibleMeans()

export const histogramFrames = sampleSizes.map(size => {
  const samples = groupMeans.slice(0, size)
  const counts = Array<number>(binCount).fill(0)
  for (const sample of samples) {
    const bin = Math.floor((sample - binMin) / binWidth)
    if (bin >= 0 && bin < binCount) counts[bin]++
  }
  return {
    size,
    mean: samples.reduce((sum, value) => sum + value, 0) / size,
    bins: counts.map((count, index) => ({
      low: binMin + binWidth * index,
      high: binMin + binWidth * (index + 1),
      count,
      density: count / (size * binWidth),
    })),
  }
})

export interface NormalParameters { mean: number; sigma: number }
export const normalStart: NormalParameters = { mean: 0, sigma: 1 }

export function normalDensity(x: number, { mean, sigma }: NormalParameters) {
  const z = (x - mean) / sigma
  return Math.exp(-z * z / 2) / (sigma * Math.sqrt(2 * Math.PI))
}

export const normalAreas = [
  { multiples: 1, percent: '68.3' },
  { multiples: 2, percent: '95.4' },
] as const

export function normalInterval({ mean, sigma }: NormalParameters, multiples: number) {
  return { left: mean - multiples * sigma, right: mean + multiples * sigma }
}

const interpolate = (first: number, last: number, fraction: number) => first + (last - first) * fraction

export function normalTour(progress: number, origin: NormalParameters) {
  const p = clamp(progress, 0, 1)
  if (p < .18) return { mean: interpolate(origin.mean, -2, p / .18), sigma: origin.sigma }
  if (p < .55) return { mean: interpolate(-2, 2, (p - .18) / .37), sigma: origin.sigma }
  if (p < .72) return { mean: 2, sigma: interpolate(origin.sigma, .5, (p - .55) / .17) }
  return { mean: 2, sigma: interpolate(.5, 2, (p - .72) / .28) }
}
