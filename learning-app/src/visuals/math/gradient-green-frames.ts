import { clamp } from './exact.ts'

interface Point { x: number; y: number }
interface GreenEdge { from: Point; to: Point }
export type GreenGridSize = 2 | 3
export type GreenStep = 0 | 1 | 2 | 3

export const gradientPoint = { x: 1, y: 1 }
export const gradientVector = { x: 2 * gradientPoint.x, y: 4 * gradientPoint.y }
export const gradientMagnitude = Math.hypot(gradientVector.x, gradientVector.y)
export const gradientAngle = Math.atan2(gradientVector.y, gradientVector.x) * 180 / Math.PI
export const gradientTangentAngle = gradientAngle + 90
export const gradientContours = [.6, 1.6, 3, 5.4].map(level => ({
  level, rx: Math.sqrt(level), ry: Math.sqrt(level / 2),
}))

function removeRoundoff(value: number) {
  return Math.abs(value) < 1e-12 ? 0 : value
}

export function gradientFrame(value: number) {
  const angle = clamp(value, 0, 360)
  const radians = angle * Math.PI / 180
  const direction = { x: removeRoundoff(Math.cos(radians)), y: removeRoundoff(Math.sin(radians)) }
  const isPeak = angle === gradientAngle
  const derivative = isPeak ? gradientMagnitude
    : removeRoundoff(gradientVector.x * direction.x + gradientVector.y * direction.y)
  const difference = Math.abs(angle - gradientAngle)
  return { angle, direction, derivative, angleToGradient: Math.min(difference, 360 - difference), isPeak }
}

const peakStart = 1120
const peakEnd = 2020
export const gradientSweepDuration = 6640

export function gradientAngleAt(elapsedMs: number) {
  const time = clamp(elapsedMs, 0, gradientSweepDuration)
  if (time <= peakStart) return gradientAngle * (time / peakStart)
  if (time <= peakEnd) return gradientAngle
  const progress = (time - peakEnd) / (gradientSweepDuration - peakEnd)
  return gradientAngle + (360 - gradientAngle) * progress
}

export function gradientTimeAt(value: number) {
  const angle = clamp(value, 0, 360)
  if (angle <= gradientAngle) return peakStart * (angle / gradientAngle)
  return peakEnd + (gradientSweepDuration - peakEnd) * ((angle - gradientAngle) / (360 - gradientAngle))
}

function squareEdges(x: number, y: number, side: number): GreenEdge[] {
  const bottomLeft = { x, y }
  const bottomRight = { x: x + side, y }
  const topRight = { x: x + side, y: y + side }
  const topLeft = { x, y: y + side }
  return [
    { from: bottomLeft, to: bottomRight }, { from: bottomRight, to: topRight },
    { from: topRight, to: topLeft }, { from: topLeft, to: bottomLeft },
  ]
}

function makeGreenGrid(size: GreenGridSize) {
  const cells = []
  const unpairedEdges = new Map<string, GreenEdge>()
  const sharedEdges: [GreenEdge, GreenEdge][] = []
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const edges = squareEdges(x, y, 1)
      cells.push({ x, y, edges })
      for (const edge of edges) {
        const { from, to } = edge
        const axis = from.x === to.x ? 'v' : 'h'
        const key = `${axis}:${Math.min(from.x, to.x)},${Math.min(from.y, to.y)}`
        const partner = unpairedEdges.get(key)
        if (partner) {
          sharedEdges.push([partner, edge])
          unpairedEdges.delete(key)
        } else {
          unpairedEdges.set(key, edge)
        }
      }
    }
  }
  return { cells, sharedEdges, boundaryEdges: [...unpairedEdges.values()], outerLoop: squareEdges(0, 0, size) }
}

const greenGrids = { 2: makeGreenGrid(2), 3: makeGreenGrid(3) }

export function greenFrame(size: GreenGridSize, step: GreenStep) {
  return { size, step, ...greenGrids[size] }
}
