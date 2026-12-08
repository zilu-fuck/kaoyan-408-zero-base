import type { Matrix2, Vector2 } from './algebra-core.ts'
import { clamp } from './exact.ts'

export const determinantPresets = {
  shear: { label: '放大斜切', matrix: [[2, 1], [0, 1.5]] },
  mirror: { label: '镜像翻转', matrix: [[-1, 0], [0, 2]] },
  collapse: { label: '压成一条线', matrix: [[2, 1], [2, 1]] },
} as const satisfies Record<string, { label: string; matrix: Matrix2 }>

export type DeterminantPreset = keyof typeof determinantPresets

function parallelogram(first: Vector2, second: Vector2) {
  const determinant = first[0] * second[1] - first[1] * second[0]
  const farCorner = [first[0] + second[0], first[1] + second[1]] as const
  return {
    vectors: [first, second],
    vertices: [[0, 0], first, farCorner, second],
    determinant,
    area: Math.abs(determinant),
  } as const
}

export function determinantFrame(preset: DeterminantPreset, progress: number) {
  const t = clamp(progress, 0, 1)
  const [[a, b], [c, d]] = determinantPresets[preset].matrix
  const matrix: Matrix2 = [[1 + t * (a - 1), t * b], [t * c, 1 + t * (d - 1)]]
  const shape = parallelogram([matrix[0][0], matrix[1][0]], [matrix[0][1], matrix[1][1]])
  const orientation = shape.determinant === 0 ? 'collapsed' : shape.determinant < 0 ? 'reversed' : 'preserved'
  return { t, matrix, ...shape, orientation } as const
}

export const dependenceVector = [2, 1] as const
export const dependenceStartAngle = 75
const secondLengthRatio = .75

export function dependenceFrame(degrees: number) {
  const angle = clamp(degrees, 0, 180)
  const radians = angle * Math.PI / 180
  const collinear = angle === 0 || angle === 180
  const sin = collinear ? 0 : Math.sin(radians)
  const cos = angle === 90 ? 0 : Math.cos(radians)
  const [x, y] = dependenceVector
  const second = [(x * cos - y * sin) * secondLengthRatio, (y * cos + x * sin) * secondLengthRatio] as const
  return { angle, ...parallelogram(dependenceVector, second), rank: collinear ? 1 : 2 } as const
}

export const quadraticPresets = {
  bowl: { label: '正定（碗底）', coefficients: [2, 1] },
  saddle: { label: '不定（马鞍）', coefficients: [2, -1] },
  trough: { label: '半正定（水槽）', coefficients: [2, 0] },
} as const satisfies Record<string, { label: string; coefficients: Vector2 }>

export const quadraticExtent = 2.4
const quadraticLevels = [-5, -2, -.6, .6, 2, 5]

export function quadraticValue(lambda1: number, lambda2: number, x: number, y: number) {
  return lambda1 * x * x + lambda2 * y * y
}

function quadraticKind(lambda1: number, lambda2: number) {
  if (lambda1 * lambda2 < 0) return 'indefinite'
  if (lambda1 > 0 && lambda2 > 0) return 'positive-definite'
  if (lambda1 < 0 && lambda2 < 0) return 'negative-definite'
  if (lambda1 > 0 || lambda2 > 0) return 'positive-semidefinite'
  if (lambda1 < 0 || lambda2 < 0) return 'negative-semidefinite'
  return 'zero'
}

function quadraticLevelPaths(level: number, coefficients: Vector2): Vector2[][] {
  const [lambda1, lambda2] = coefficients
  if (lambda1 * level <= 0 && lambda2 * level <= 0) return []

  // Solve for the coordinate with the larger coefficient of the required sign.
  const solveX = lambda1 * level > 0 && (lambda2 * level <= 0 || Math.abs(lambda1) >= Math.abs(lambda2))
  const [solved, free] = solveX ? [lambda1, lambda2] : [lambda2, lambda1]
  const solvedRadius = Math.sqrt(level / solved)
  const elliptic = free * level > 0
  const freeRadius = elliptic ? Math.sqrt(level / free) : 0
  const angleLimit = elliptic ? Math.asin(Math.min(1, quadraticExtent / freeRadius)) : 0

  function branch(sign: number): Vector2[] {
    return Array.from({ length: 65 }, (_, index) => {
      const fraction = index / 32 - 1
      const angle = fraction * angleLimit
      const freeCoordinate = elliptic ? freeRadius * Math.sin(angle) : quadraticExtent * fraction
      const solvedCoordinate = elliptic
        ? solvedRadius * Math.cos(angle)
        : Math.sqrt((level - free * freeCoordinate ** 2) / solved)
      return solveX ? [sign * solvedCoordinate, freeCoordinate] : [freeCoordinate, sign * solvedCoordinate]
    })
  }

  const positive = branch(1)
  const negative = branch(-1)
  if (elliptic && freeRadius <= quadraticExtent) {
    return [[...positive, ...negative.reverse().slice(1, -1), positive[0]]]
  }
  return [positive, negative]
}

function axisRegions(main: number, side: number, yAxis: boolean, sign: number) {
  const edge = quadraticExtent
  const wedge: Vector2[] = [[0, 0], [main, side]]
  if (main < edge) wedge.push([edge, edge], [edge, -edge])
  wedge.push([main, -side])
  return [1, -1].map(direction => ({
    sign,
    points: wedge.map(([along, across]): Vector2 => yAxis ? [across, direction * along] : [direction * along, across]),
  }))
}

export function quadraticFrame(lambda1: number, lambda2: number) {
  const coefficients = [lambda1, lambda2] as const
  const kind = quadraticKind(lambda1, lambda2)
  const contours = quadraticLevels.flatMap(level => {
    const paths = quadraticLevelPaths(level, coefficients)
    return paths.length ? [{ level, paths }] : []
  })
  const edge = quadraticExtent
  const square: Vector2[] = [[-edge, -edge], [edge, -edge], [edge, edge], [-edge, edge]]
  const regions: { sign: number; points: Vector2[] }[] = []
  const zeroLines: [Vector2, Vector2][] = []

  if (kind === 'indefinite') {
    const xDirection = Math.sqrt(Math.abs(lambda2))
    const yDirection = Math.sqrt(Math.abs(lambda1))
    const longest = Math.max(xDirection, yDirection)
    const x = xDirection / longest * edge
    const y = yDirection / longest * edge
    zeroLines.push([[-x, -y], [x, y]], [[-x, y], [x, -y]])
    regions.push(...axisRegions(x, y, false, Math.sign(lambda1)), ...axisRegions(y, x, true, Math.sign(lambda2)))
  } else if (kind !== 'zero') {
    regions.push({ sign: Math.sign(lambda1 || lambda2), points: square })
    if (lambda1 === 0) zeroLines.push([[-edge, 0], [edge, 0]])
    if (lambda2 === 0) zeroLines.push([[0, -edge], [0, edge]])
  }

  return { coefficients, kind, contours, zeroLines, regions } as const
}

export const quadraticSweepDuration = 5100
const reachValley = 2400
const leaveValley = 3200

export function quadraticSweepAt(elapsedMs: number): Vector2 {
  const time = clamp(elapsedMs, 0, quadraticSweepDuration)
  if (time <= reachValley) return [2, 2 * (1 - time / reachValley)]
  if (time <= leaveValley) return [2, 0]
  return [2, -1.5 * (time - leaveValley) / (quadraticSweepDuration - leaveValley)]
}
