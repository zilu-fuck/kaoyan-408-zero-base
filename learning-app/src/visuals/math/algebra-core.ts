import { decimalFraction, fraction } from './exact.ts'

export type Vector2 = readonly [number, number]
export type Matrix2 = readonly [Vector2, Vector2]
export type Index2 = 0 | 1

export const matrixOperands: Readonly<Record<'A' | 'B', Matrix2>> = {
  A: [[1, 2], [0, 1]],
  B: [[2, 0], [1, 3]],
}

export function matrixCell(left: Matrix2, right: Matrix2, row: Index2, col: Index2) {
  const pairs = [[left[row][0], right[0][col]], [left[row][1], right[1][col]]] as const
  const products = [pairs[0][0] * pairs[0][1], pairs[1][0] * pairs[1][1]] as const
  return { pairs, products, total: products[0] + products[1] }
}

export function multiplyMatrices(left: Matrix2, right: Matrix2): Matrix2 {
  return [
    [matrixCell(left, right, 0, 0).total, matrixCell(left, right, 0, 1).total],
    [matrixCell(left, right, 1, 0).total, matrixCell(left, right, 1, 1).total],
  ]
}

export function matrixPower(matrix: Matrix2, steps: number): Matrix2 {
  if (!Number.isInteger(steps) || steps < 0) throw new RangeError('矩阵幂需要非负整数')
  let result: Matrix2 = [[1, 0], [0, 1]]
  for (let i = 0; i < steps; i++) result = multiplyMatrices(result, matrix)
  return result
}

type EigenPreset = { matrix: Matrix2; directions: readonly [Vector2, Vector2] }
export const eigenPresets = {
  lesson: { matrix: [[2, 1], [0, 3]], directions: [[1, 0], [1, 1]] },
  q14: { matrix: [[3, 1], [0, 1]], directions: [[1, -2], [1, 0]] },
  q16: { matrix: [[2, 1], [1, 2]], directions: [[1, -1], [1, 1]] },
} as const satisfies Record<string, EigenPreset>

function applyMatrix(matrix: Matrix2, [x, y]: Vector2): Vector2 {
  return [matrix[0][0] * x + matrix[0][1] * y, matrix[1][0] * x + matrix[1][1] * y]
}

export function eigenAction(matrix: Matrix2, direction: Vector2, steps = 1) {
  const length = Math.hypot(...direction)
  if (!length || !Number.isFinite(length)) throw new RangeError('需要有限的非零方向')
  const [x, y] = direction
  const [x1, y1] = applyMatrix(matrix, direction)
  const eigenvalue = x * y1 === y * x1 ? (x === 0 ? y1 / y : x1 / x) : null
  const power = matrixPower(matrix, steps)
  const unit: Vector2 = [x / length, y / length]
  const [u, v] = applyMatrix(power, direction)
  const transformed: Vector2 = [u / length, v / length]
  const multiplier = eigenvalue === null ? Math.hypot(...transformed) : Math.abs(eigenvalue ** steps)
  const angle = multiplier === 0 ? null : Math.atan2(Math.abs(x * v - y * u), x * u + y * v)
  return { power, unit, transformed, eigenvalue, multiplier, angle }
}

export function flowLimit() {
  // After cancelling x−3 the remaining factor is x+3.
  const approach = 3
  return approach + 3
}

export function flowSubstitution() {
  // u = 1+x², so integrate u³ between 1 and 2.
  const lower = 1
  const upper = 2
  return fraction(upper ** 4 - lower ** 4, 4)
}

export function flowParts() {
  // The two occurrences of e cancel in e − (e − 1).
  return Math.E - (Math.E - 1)
}

export function linearSystemCase(a: number, b: number) {
  if (a !== 0) {
    const z = (b - 3) / a
    return { kind: 'unique', solution: [z, 1 - 2 * z, z] } as const
  }
  if (b !== 3) return { kind: 'none' } as const
  return { kind: 'infinite', offset: [0, 1, 0], direction: [1, -2, 1] } as const
}

export const triangleStationary: Vector2 = [1 / 2, 1]
export const triangleVertices = [[0, 0], [1, 0], [0, 1]] as const
export type TriangleEdge = 'bottom' | 'left' | 'diagonal'

export function triangleContains([x, y]: Vector2) {
  return x >= 0 && y >= 0 && x + y <= 1
}

export function triangleValue(x: number, y: number) {
  return x + 2 * y - x * x - y * y
}

const triangleEdges: Record<TriangleEdge, { point: (t: number) => Vector2; quadratic: number; linear: number }> = {
  bottom: { point: t => [t, 0], quadratic: -1, linear: 1 },
  left: { point: t => [0, t], quadratic: -1, linear: 2 },
  diagonal: { point: t => [t, 1 - t], quadratic: -2, linear: 1 },
}

function triangleCandidate([x, y]: Vector2) {
  return { point: [x, y] as Vector2, value: triangleValue(x, y) }
}

function extremaAt(candidates: readonly ReturnType<typeof triangleCandidate>[]) {
  const distinct = [...new Map(candidates.map(candidate => [candidate.point.join(','), candidate])).values()]
  const values = distinct.map(candidate => candidate.value)
  function at(value: number) {
    return { value: decimalFraction(value), points: distinct.filter(point => point.value === value).map(point => point.point) }
  }
  return { minimum: at(Math.min(...values)), maximum: at(Math.max(...values)) }
}

function edgeCandidates(edge: TriangleEdge) {
  const { point, quadratic, linear } = triangleEdges[edge]
  const critical = -linear / (2 * quadratic)
  const parameters = critical > 0 && critical < 1 ? [0, critical, 1] : [0, 1]
  return parameters.map(t => triangleCandidate(point(t)))
}

export function triangleEdgeExtrema(edge: TriangleEdge) {
  return extremaAt(edgeCandidates(edge))
}

export function triangleExtrema() {
  const edges: TriangleEdge[] = ['bottom', 'left', 'diagonal']
  return extremaAt(edges.flatMap(edgeCandidates))
}
