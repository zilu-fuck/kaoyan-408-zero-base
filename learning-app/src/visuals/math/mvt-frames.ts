import { clamp } from './exact.ts'

export type MvtMode = 'lagrange' | 'rolle' | 'ivt'

export const lagrangeValue = (x: number) => (x * x - x) / 2 + 1
export const rolleValue = (x: number) => 3 - (x - 1.5) ** 2
export const ivtValue = (x: number) => x ** 3 + x - 1

const secantSlope = (lagrangeValue(3) - lagrangeValue(0)) / 3
const matchPosition = secantSlope + .5
const summitHeight = rolleValue(1.5)
const endpointHeight = rolleValue(0)
const discriminant = Math.sqrt(1 / 4 + 1 / 27)
export const ivtRoot = Math.cbrt(.5 + discriminant) + Math.cbrt(.5 - discriminant)

export function lagrangeFrame(x: number) {
  const position = clamp(x, 0, 3)
  const tangentSlope = position - .5
  return { position, value: lagrangeValue(position), secantSlope, tangentSlope, matched: position === matchPosition }
}

export function rolleFrame(y: number) {
  const height = clamp(y, endpointHeight, summitHeight)
  const distance = Math.sqrt(summitHeight - height)
  return {
    height,
    contacts: [{ x: 1.5 - distance, y: height }, { x: 1.5 + distance, y: height }] as const,
    matched: height === summitHeight,
  }
}

export function ivtFrame(x: number) {
  const position = clamp(x, 0, 1)
  const atGround = position === ivtRoot
  const height = atGround ? 0 : ivtValue(position)
  const side = atGround ? 'ground' : position < ivtRoot ? 'below' : 'above'
  return { position, height, atGround, side } as const
}

const sweeps = {
  lagrange: [
    { time: 0, position: 0 }, { time: 2000, position: matchPosition },
    { time: 2800, position: matchPosition }, { time: 4800, position: 3 },
  ],
  rolle: [{ time: 0, position: endpointHeight }, { time: 3600, position: summitHeight }],
  ivt: [
    { time: 0, position: 0 }, { time: 2600, position: ivtRoot },
    { time: 3400, position: ivtRoot }, { time: 4600, position: 1 },
  ],
}

export function mvtSweepDuration(mode: MvtMode) {
  const stops = sweeps[mode]
  return stops[stops.length - 1].time
}

export function mvtPositionAt(mode: MvtMode, elapsedMs: number) {
  const stops = sweeps[mode]
  const time = clamp(elapsedMs, 0, mvtSweepDuration(mode))
  const end = stops.findIndex(stop => stop.time >= time)
  if (end === 0) return stops[0].position
  const before = stops[end - 1]
  const after = stops[end]
  const fraction = (time - before.time) / (after.time - before.time)
  return before.position + (after.position - before.position) * fraction
}

export function mvtTimeAt(mode: MvtMode, value: number) {
  const stops = sweeps[mode]
  const position = clamp(value, stops[0].position, stops[stops.length - 1].position)
  const end = stops.findIndex(stop => stop.position >= position)
  if (end === 0) return 0
  const before = stops[end - 1]
  const after = stops[end]
  const fraction = (position - before.position) / (after.position - before.position)
  return before.time + (after.time - before.time) * fraction
}
