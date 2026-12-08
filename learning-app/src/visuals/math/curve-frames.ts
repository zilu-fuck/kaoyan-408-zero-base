import { clamp } from './exact.ts'

export function exponentialReflection(base: number, t: number) {
  const value = base ** t
  const fold = clamp((t + .65) / 1.3, 0, 1)
  return {
    original: { x: t, y: value },
    reflected: { x: value, y: t },
    midpoint: (t + value) / 2,
    moving: { x: t + (value - t) * fold, y: value + (t - value) * fold },
  }
}

export function cubicFrame(x: number) {
  return { x, value: x ** 3 - 3 * x, slope: 3 * x ** 2 - 3, curvature: 6 * x }
}

const hillStops = [
  { time: 0, x: -2 }, { time: 1100, x: -1 }, { time: 1640, x: -1 },
  { time: 2740, x: 0 }, { time: 3280, x: 0 },
  { time: 4380, x: 1 }, { time: 4920, x: 1 },
  { time: 6020, x: 2 },
]

export const hillDuration = hillStops[hillStops.length - 1].time

export function hillPositionAt(elapsed: number) {
  const time = clamp(elapsed, 0, hillDuration)
  const end = hillStops.findIndex(stop => stop.time >= time)
  if (end === 0) return hillStops[0].x
  const first = hillStops[end - 1]
  const last = hillStops[end]
  return first.x + (last.x - first.x) * (time - first.time) / (last.time - first.time)
}

export function hillTimeAt(position: number) {
  const x = clamp(position, -2, 2)
  const end = hillStops.findIndex(stop => stop.x >= x)
  if (end === 0) return 0
  const first = hillStops[end - 1]
  const last = hillStops[end]
  return first.time + (last.time - first.time) * (x - first.x) / (last.x - first.x)
}
