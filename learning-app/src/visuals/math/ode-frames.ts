import { clamp } from './exact.ts'

export const slopeFieldMaxX = 4
export const secondOrderMaxX = 6

export const slopeFieldTicks = Array.from({ length: 7 }, (_, row) => {
  const y = -1.5 + 5 * row / 6
  return Array.from({ length: 9 }, (_, column) => ({ x: column / 2, y, slope: 1 - y }))
}).flat()

export function slopeFieldValue(initialHeight: number, x: number) {
  return 1 + (initialHeight - 1) * Math.exp(-x)
}

export function slopeFieldFrame(initialHeight: number, position: number) {
  const x = clamp(position, 0, slopeFieldMaxX)
  const y = slopeFieldValue(initialHeight, x)
  return { x, y, slope: 1 - y, c: initialHeight - 1 }
}

export const secondOrderCases = {
  real: {
    p: 3,
    q: 2,
    discriminant: 1,
    roots: [{ real: -1, imaginary: 0 }, { real: -2, imaginary: 0 }],
    solutionTex: String.raw`y=2e^{-x}-e^{-2x}`,
    value: (x: number) => 2 * Math.exp(-x) - Math.exp(-2 * x),
  },
  repeated: {
    p: 2,
    q: 1,
    discriminant: 0,
    roots: [{ real: -1, imaginary: 0 }, { real: -1, imaginary: 0 }],
    solutionTex: String.raw`y=(1+x)e^{-x}`,
    value: (x: number) => (1 + x) * Math.exp(-x),
  },
  complex: {
    p: 0.6,
    q: 4.09,
    discriminant: -16,
    roots: [{ real: -0.3, imaginary: 2 }, { real: -0.3, imaginary: -2 }],
    solutionTex: String.raw`y=e^{-0.3x}(\cos 2x+0.15\sin 2x)`,
    value: (x: number) => Math.exp(-0.3 * x) * (Math.cos(2 * x) + 0.15 * Math.sin(2 * x)),
  },
} as const

export type SecondOrderKind = keyof typeof secondOrderCases

export function secondOrderValue(kind: SecondOrderKind, x: number) {
  return secondOrderCases[kind].value(x)
}

export function secondOrderFrame(kind: SecondOrderKind, position: number) {
  const x = clamp(position, 0, secondOrderMaxX)
  const { p, q, discriminant, roots } = secondOrderCases[kind]
  return { x, y: secondOrderValue(kind, x), p, q, discriminant, roots }
}
