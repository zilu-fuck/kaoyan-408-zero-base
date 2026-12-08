import { clamp } from './exact.ts'

export const arcSegmentCounts = [1, 2, 4, 8, 16] as const
export type ArcSegmentCount = typeof arcSegmentCounts[number]
export type InverseTrigKind = 'arcsin' | 'arccos'

export function arcValue(x: number) {
  return x ** 2 / 2
}

export function arcLengthFrame(segments: ArcSegmentCount) {
  const points = Array.from({ length: segments + 1 }, (_, index) => {
    const x = 2 * index / segments
    return { x, y: arcValue(x) }
  })
  const polygonLength = points.slice(1).reduce((total, point, index) => {
    const previous = points[index]
    return total + Math.hypot(point.x - previous.x, point.y - previous.y)
  }, 0)
  const start = points[segments - 1]
  const end = points[segments]
  const dx = end.x - start.x
  const dy = end.y - start.y
  return {
    points,
    polygonLength,
    trueLength: Math.sqrt(5) + Math.log(2 + Math.sqrt(5)) / 2,
    wedge: { start, corner: { x: end.x, y: start.y }, end, dx, dy, length: Math.hypot(dx, dy) },
  }
}

export function sourceTrigValue(kind: InverseTrigKind, angle: number) {
  return kind === 'arcsin' ? Math.sin(angle) : Math.cos(angle)
}

export function inverseTrigFrame(kind: InverseTrigKind, fraction: number) {
  const interval = kind === 'arcsin' ? [-Math.PI / 2, Math.PI / 2] as const : [0, Math.PI] as const
  const [start, end] = interval
  const progress = clamp(fraction, 0, 1)
  const samples = 80
  const points = Array.from({ length: samples + 1 }, (_, index) => {
    const angle = start + (end - start) * index / samples
    const value = sourceTrigValue(kind, angle)
    return {
      original: { x: angle, y: value },
      reflected: { x: value, y: angle },
      moving: {
        x: (1 - progress) * angle + progress * value,
        y: (1 - progress) * value + progress * angle,
      },
    }
  })
  return { interval, progress, points, endpoints: [points[0], points[samples]] as const }
}
