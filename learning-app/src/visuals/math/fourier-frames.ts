export const fourierCounts = [1, 2, 3, 5, 8, 15] as const
export type FourierCount = typeof fourierCounts[number]

export const fourierJumpPoints = [-Math.PI, 0, Math.PI, 2 * Math.PI] as const

function isJump(x: number) {
  return x === Math.round(x / Math.PI) * Math.PI
}

export function squareWave(x: number) {
  return isJump(x) ? 0 : Math.sign(Math.sin(x))
}

const harmonics = Array.from({ length: 15 }, (_, index) => {
  const frequency = 2 * index + 1
  return { frequency, amplitude: 4 / (Math.PI * frequency) }
})

export function fourierFrame(count: FourierCount) {
  const bars = harmonics.map((harmonic, index) => ({ ...harmonic, active: index < count }))
  const terms = harmonics.slice(0, count)
  const latest = terms[terms.length - 1]
  return {
    bars,
    latest,
    sum: (x: number) => isJump(x) ? 0 : terms.reduce((total, { amplitude, frequency }) =>
      total + amplitude * Math.sin(frequency * x), 0),
    latestWave: (x: number) => isJump(x) ? 0 : latest.amplitude * Math.sin(latest.frequency * x),
  }
}
