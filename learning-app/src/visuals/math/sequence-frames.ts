import { clamp } from './exact.ts'

const arithmeticRows = [1, 2, 3, 4, 5]

export function arithmeticPairing(percent: number) {
  const progress = clamp(percent / 100, 0, 1)
  return {
    rows: arithmeticRows.map(length => ({ first: length, reflected: 6 - length })),
    sum: 15,
    slide: 1 - progress,
  }
}

export const geometricSteps = 8

export function geometricHalves(step: number) {
  const count = clamp(Math.floor(step), 0, geometricSteps)
  let remainder = { x: 0, y: 0, width: 1, height: 1 }
  const pieces = Array.from({ length: geometricSteps }, (_, index) => {
    const { x, y, width, height } = remainder
    const vertical = index % 2 === 0
    const piece = { x, y, width: vertical ? width / 2 : width, height: vertical ? height : height / 2 }
    remainder = vertical
      ? { ...piece, x: x + piece.width }
      : { ...piece, y: y + piece.height }
    return { ...piece, denominator: 2 ** (index + 1), filled: index < count }
  })
  const remaining = 2 ** -count
  return { pieces, remaining, sum: 1 - remaining }
}

export const subtractionSteps = 5

export function shiftedSubtraction(step: number) {
  const index = clamp(Math.floor(step), 0, subtractionSteps)
  const middle = [2, 3, 4].map(power => ({
    power,
    cancelledCoefficient: power - 1,
    cancelled: index >= power,
  }))
  return {
    shift: index > 0 ? 1 : 0,
    middle,
    reduced: index === subtractionSteps,
    sum: 3 * 2 ** 5 + 2,
  }
}
