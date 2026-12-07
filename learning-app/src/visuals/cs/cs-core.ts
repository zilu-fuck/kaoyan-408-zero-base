export function csHex(value: number, digits: number) {
  return `0x${value.toString(16).toUpperCase().padStart(digits, '0')}`
}

export function csBits(value: number, digits: number) {
  return value.toString(2).padStart(digits, '0')
}

// PRE04 · changing a pointer variable and changing the memory it refers to.
export const pointerVariables = { x: 0x1000, y: 0x1004, p: 0x1010 } as const

export function pointerVariableTrace() {
  let values = { x: 7, y: 42 }
  let target: 'x' | 'y' = 'x'
  const snapshot = () => ({ values, target, address: pointerVariables[target], dereference: values[target] })
  const initial = snapshot()
  values = { ...values, [target]: 19 }
  const write = snapshot()
  target = 'y'
  return [initial, write, snapshot()]
}

export const pointerNodes = { A: 0x1000, B: 0x1040, C: 0x1080, S: 0x1100 } as const
type PointerNode = keyof typeof pointerNodes
type ListLinks = Record<PointerNode, PointerNode | null>
export type ListOrder = 'connect-first' | 'overwrite-first'

export function listInsertionTrace(order: ListOrder) {
  const initial: ListLinks = { A: 'B', B: 'C', C: null, S: null }
  const linkNewNode = (links: ListLinks): ListLinks => ({ ...links, S: links.A })
  const overwrite = (links: ListLinks): ListLinks => ({ ...links, A: 'S' })
  const operations = ['link-new-node', 'overwrite'] as const
  const first = order === 'connect-first' ? linkNewNode : overwrite
  const second = order === 'connect-first' ? overwrite : linkNewNode
  const afterFirst = first(initial)

  return [initial, afterFirst, second(afterFirst)].map((links, step) => {
    const reachable = new Set<PointerNode>()
    let cursor: PointerNode | null = 'A'
    while (cursor && !reachable.has(cursor)) {
      reachable.add(cursor)
      cursor = links[cursor]
    }
    const orphans = (['B', 'C'] as const).filter(node => !reachable.has(node))
    const operation = step === 0 ? 'initial' as const : operations[order === 'connect-first' ? step - 1 : 2 - step]
    return { links, reachable: [...reachable], orphans, loop: cursor, operation }
  })
}

// PRE08 · sign-magnitude and one's complement have no 8-bit encoding for −128.
export const signedByteWeights = [-128, 64, 32, 16, 8, 4, 2, 1] as const

export function describeSignedByte(word: number) {
  if (!Number.isInteger(word) || word < 0 || word > 255) throw new RangeError('Expected an unsigned byte')
  const signed = word >= 128 ? word - 256 : word
  const magnitude = Math.abs(signed)
  return {
    signed, unsigned: word, bits: csBits(word, 8), hex: csHex(word, 2),
    signMagnitude: signed === -128 ? null : csBits(signed < 0 ? 128 + magnitude : magnitude, 8),
    onesComplement: signed === -128 ? null : csBits(signed < 0 ? 255 - magnitude : magnitude, 8),
    signPair: signed < 0 ? '11' : '00',
  }
}

export function addSignedBytes(left: number, right: number) {
  for (const value of [left, right]) {
    if (!Number.isInteger(value) || value < -128 || value > 127) throw new RangeError('Expected a signed byte')
  }
  const sum = left + right
  const signPair = csBits(sum & 0x1ff, 9).slice(0, 2)
  return { sum, word: sum & 0xff, signPair, overflow: signPair[0] !== signPair[1] }
}

// DS02 · front is the next read position, rear the next write position.
export interface CircularQueue {
  readonly slots: readonly (number | null)[]
  readonly front: number
  readonly rear: number
  readonly nextValue: number
}

export function createCircularQueue(capacity = 6): CircularQueue {
  if (!Number.isInteger(capacity) || capacity < 2) throw new RangeError('A circular queue needs at least two slots')
  return { slots: Array.from({ length: capacity }, () => null), front: 0, rear: 0, nextValue: 1 }
}

export function circularQueueLength({ front, rear, slots }: CircularQueue) {
  return (rear - front + slots.length) % slots.length
}

export function circularQueueFull({ front, rear, slots }: CircularQueue) {
  return (rear + 1) % slots.length === front
}

export function enqueueCircular(queue: CircularQueue): CircularQueue {
  if (circularQueueFull(queue)) return queue
  const slots = [...queue.slots]
  slots[queue.rear] = queue.nextValue
  return { ...queue, slots, rear: (queue.rear + 1) % slots.length, nextValue: queue.nextValue + 1 }
}

export function dequeueCircular(queue: CircularQueue): CircularQueue {
  if (queue.front === queue.rear) return queue
  const slots = [...queue.slots]
  slots[queue.front] = null
  return { ...queue, slots, front: (queue.front + 1) % slots.length }
}

export function fillCircular(queue: CircularQueue): CircularQueue {
  while (!circularQueueFull(queue)) queue = enqueueCircular(queue)
  return queue
}

// 卷一 Q44 · target data accesses only. A page fault stops before Cache.
export const vmQ44Addresses = [0x12c4, 0x2ac7, 0x12c8, 0x3bc0] as const
export const vmAddressLayout = { virtual: 16, physical: 14, pageOffset: 8, cacheSet: 3, blockOffset: 4 } as const
const vmPageTable: Readonly<Partial<Record<number, number | null>>> = { 0x12: 0x09, 0x2a: 0x0d, 0x3b: null }

export interface VmHierarchy {
  readonly ways: 1 | 2
  readonly tlb: Readonly<Partial<Record<number, number>>>
  /** Tags in each set, oldest use first. */
  readonly cache: readonly (readonly number[])[]
}

export function createVmHierarchy(ways: VmHierarchy['ways'] = 1): VmHierarchy {
  return { ways, tlb: { 0x12: 0x09 }, cache: Array.from({ length: 2 ** vmAddressLayout.cacheSet }, () => []) }
}

export function parseVmAddress(text: string) {
  const match = /^(?:0x)?([0-9a-f]{1,4})$/i.exec(text.trim())
  return match ? parseInt(match[1], 16) : null
}

export function simulateVmAccess(memory: VmHierarchy, virtualAddress: number) {
  if (!Number.isInteger(virtualAddress) || virtualAddress < 0 || virtualAddress >= 2 ** vmAddressLayout.virtual) {
    throw new RangeError('Expected a 16-bit virtual byte address')
  }
  const pageSize = 2 ** vmAddressLayout.pageOffset
  const vpn = Math.floor(virtualAddress / pageSize)
  const pageOffset = virtualAddress % pageSize
  const tlbFrame = memory.tlb[vpn]
  const tlbHit = tlbFrame !== undefined
  const pageEntry = vmPageTable[vpn]
  const pfn = tlbFrame ?? pageEntry
  const virtual = { virtualAddress, vpn, pageOffset, tlbHit }
  if (pfn == null) return { ...virtual, resident: false as const, knownPage: pageEntry === null, nextState: memory }

  const physicalAddress = pfn * pageSize + pageOffset
  const blockSize = 2 ** vmAddressLayout.blockOffset
  const block = Math.floor(physicalAddress / blockSize)
  const cacheSet = block % memory.cache.length
  const tag = Math.floor(block / memory.cache.length)
  const blockOffset = physicalAddress % blockSize
  const previousTags = memory.cache[cacheSet]
  const cacheHit = previousTags.includes(tag)
  const evictedTag = !cacheHit && previousTags.length >= memory.ways ? previousTags[0] : undefined
  const updatedTags = [...previousTags.filter(value => value !== tag), tag].slice(-memory.ways)
  const cache = memory.cache.map((tags, index) => index === cacheSet ? updatedTags : tags)
  const tlb = tlbHit ? memory.tlb : { ...memory.tlb, [vpn]: pfn }
  return {
    ...virtual, resident: true as const, pfn, physicalAddress, block, cacheSet, tag, blockOffset,
    cacheHit, previousTags, evictedTag, nextState: { ways: memory.ways, tlb, cache },
  }
}

// DS04: B has a right child, and C has a left child, as in the lecture.
export const traversalTree = {
  A: ['B', 'C'], B: [null, 'D'], C: ['E', null], D: [null, null], E: [null, null],
} as const

export type TraversalNode = keyof typeof traversalTree
export type TreeTraversalOrder = 'pre' | 'in' | 'post' | 'level'

interface TreeVisit {
  node: TraversalNode
  stack: TraversalNode[]
  queue: TraversalNode[]
}

export function traceTreeTraversal(order: TreeTraversalOrder): TreeVisit[] {
  const visits: TreeVisit[] = []
  if (order === 'level') {
    const queue: TraversalNode[] = ['A']
    while (queue.length) {
      const node = queue.shift()!
      const [left, right] = traversalTree[node]
      if (left) queue.push(left)
      if (right) queue.push(right)
      visits.push({ node, stack: [], queue: [...queue] })
    }
    return visits
  }

  function visit(node: TraversalNode | null, path: TraversalNode[]) {
    if (node === null) return
    const stack = [...path, node]
    const [left, right] = traversalTree[node]
    const snapshot = { node, stack, queue: [] }
    if (order === 'pre') visits.push(snapshot)
    visit(left, stack)
    if (order === 'in') visits.push(snapshot)
    visit(right, stack)
    if (order === 'post') visits.push(snapshot)
  }

  visit('A', [])
  return visits
}

// DS08: Prim starts at D so the two algorithms select the same edges in different orders.
export const mstVertices = ['A', 'B', 'C', 'D'] as const
export type MstVertex = typeof mstVertices[number]
export type MstAlgorithm = 'prim' | 'kruskal'

export const mstEdges = [
  { id: 'AB', from: 'A', to: 'B', weight: 1 },
  { id: 'BC', from: 'B', to: 'C', weight: 2 },
  { id: 'AC', from: 'A', to: 'C', weight: 3 },
  { id: 'CD', from: 'C', to: 'D', weight: 5 },
  { id: 'BD', from: 'B', to: 'D', weight: 7 },
] as const

type MstEdge = typeof mstEdges[number]

interface MstStep {
  edge: MstEdge
  accepted: boolean
  selected: MstEdge[]
  total: number
  connected: MstVertex[]
}

export function traceMinimumSpanningTree(algorithm: MstAlgorithm): MstStep[] {
  const ordered = [...mstEdges].sort((a, b) => a.weight - b.weight)
  const selected: MstEdge[] = []
  const steps: MstStep[] = []
  const connected = new Set<MstVertex>(algorithm === 'prim' ? ['D'] : [])
  let total = 0

  function record(edge: MstEdge, accepted: boolean) {
    if (accepted) {
      selected.push(edge)
      total += edge.weight
    }
    steps.push({ edge, accepted, selected: [...selected], total, connected: [...connected] })
  }

  if (algorithm === 'prim') {
    while (connected.size < mstVertices.length) {
      const edge = ordered.find(({ from, to }) => connected.has(from) !== connected.has(to))
      if (!edge) break
      connected.add(edge.from)
      connected.add(edge.to)
      record(edge, true)
    }
    return steps
  }

  const parents = new Map(mstVertices.map(vertex => [vertex, vertex] as const))
  function find(vertex: MstVertex): MstVertex {
    while (parents.get(vertex) !== vertex) vertex = parents.get(vertex)!
    return vertex
  }

  for (const edge of ordered) {
    const from = find(edge.from)
    const to = find(edge.to)
    if (from !== to) parents.set(from, to)
    record(edge, from !== to)
    if (selected.length === mstVertices.length - 1) break
  }
  return steps
}

export type HashSlot = number | null | 'deleted'
export type HashOperation = 'find' | 'insert' | 'delete'
export const q1HashTable: readonly HashSlot[] = [null, 8, 'deleted', 15, null, null, null]

type HashProbeResult = 'occupied' | 'marked' | 'found' | 'inserted' | 'removed' | 'duplicate' | 'missing' | 'full'

interface HashProbeStep {
  index: number
  firstDeleted: number | null
  target: number | null
  result: HashProbeResult
  table: readonly HashSlot[]
}

export function traceHashProbing(table: readonly HashSlot[], operation: HashOperation, key: number): HashProbeStep[] {
  const size = table.length
  if (!size || !Number.isSafeInteger(key)) throw new RangeError('散列表必须非空，键必须是安全整数')
  const start = ((key % size) + size) % size
  const steps: HashProbeStep[] = []
  let firstDeleted: number | null = null

  for (let offset = 0; offset < size; offset += 1) {
    const index = (start + offset) % size
    const slot = table[index]
    if (slot === 'deleted' && firstDeleted === null) firstDeleted = index

    if (slot === key) {
      const nextTable = operation === 'delete'
        ? table.map<HashSlot>((value, slotIndex) => slotIndex === index ? 'deleted' : value)
        : table
      const results = { find: 'found', insert: 'duplicate', delete: 'removed' } as const
      steps.push({ index, firstDeleted, target: index, result: results[operation], table: nextTable })
      break
    }

    if (slot === null || offset === size - 1) {
      const target = firstDeleted ?? (slot === null ? index : null)
      if (operation === 'insert' && target !== null) {
        const nextTable = [...table]
        nextTable[target] = key
        steps.push({ index, firstDeleted, target, result: 'inserted', table: nextTable })
      } else {
        steps.push({ index, firstDeleted, target: null, result: operation === 'insert' ? 'full' : 'missing', table })
      }
      break
    }

    steps.push({ index, firstDeleted, target: null, result: slot === 'deleted' ? 'marked' : 'occupied', table })
  }
  return steps
}

export type PipelineScenario = 'alu' | 'load'
export type PipelineStage = 'IF' | 'ID' | 'EX' | 'MEM' | 'WB' | 'STALL'

interface PipelineCell {
  cycle: number
  stage: PipelineStage
}

const pipelineStages = ['IF', 'ID', 'EX', 'MEM', 'WB'] as const

export function simulatePipelineHazard(scenario: PipelineScenario, hasForwarding: boolean) {
  const producer = pipelineStages.map((stage, index) => ({ stage, cycle: index + 1 }))
  const producedAt = scenario === 'alu' ? 3 : 4
  // Both scenarios have adjacent instructions. With no bypass, WB writes before ID reads in cycle 5.
  const executeAt = hasForwarding ? producedAt + 1 : 6
  const consumer: PipelineCell[] = [{ cycle: 2, stage: 'IF' }, { cycle: 3, stage: 'ID' }]
  const bubbleCycles: number[] = []
  for (let cycle = 4; cycle < executeAt; cycle += 1) {
    consumer.push({ cycle, stage: 'STALL' })
    bubbleCycles.push(cycle)
  }
  consumer.push({ cycle: executeAt, stage: 'EX' }, { cycle: executeAt + 1, stage: 'MEM' }, { cycle: executeAt + 2, stage: 'WB' })
  const cycles = executeAt + 2
  const serialCycles = 2 * pipelineStages.length
  return {
    producer, consumer, bubbleCycles, cycles, serialCycles, speedup: serialCycles / cycles,
    forwarding: hasForwarding ? { fromCycle: producedAt, toCycle: executeAt } : null,
  }
}

export type PageReplacementAlgorithm = 'OPT' | 'FIFO' | 'LRU' | 'CLOCK'
export const os12PageReferences = [1, 2, 3, 1, 4, 2, 5] as const
export const beladyPageReferences = [1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5] as const

interface PageReplacementStep {
  page: number
  frames: (number | null)[]
  bits: number[] | null
  pointer: number | null
  cleared: number[]
  frame: number
  hit: boolean
  evicted: number | null
  misses: number
}

export function simulatePageReplacement(references: readonly number[], frameCount: number, algorithm: PageReplacementAlgorithm) {
  if (!Number.isSafeInteger(frameCount) || frameCount < 1) throw new RangeError('帧数必须为正整数')
  const frames: (number | null)[] = Array.from({ length: frameCount }, () => null)
  const bits = Array.from({ length: frameCount }, () => 0)
  const lastUsed = Array.from({ length: frameCount }, () => -1)
  let pointer = 0
  let misses = 0

  const steps = references.map((page, index): PageReplacementStep => {
    let frame = frames.indexOf(page)
    const hit = frame >= 0
    let evicted: number | null = null
    const cleared: number[] = []

    if (!hit) {
      misses += 1
      if (algorithm === 'FIFO' || algorithm === 'CLOCK') {
        if (algorithm === 'CLOCK') {
          while (bits[pointer]) {
            cleared.push(pointer)
            bits[pointer] = 0
            pointer = (pointer + 1) % frameCount
          }
        }
        frame = pointer
        pointer = (pointer + 1) % frameCount
      } else {
        frame = frames.indexOf(null)
        if (frame < 0 && algorithm === 'LRU') frame = lastUsed.indexOf(Math.min(...lastUsed))
        if (frame < 0 && algorithm === 'OPT') {
          const nextUses = frames.map(candidate => {
            const next = references.indexOf(candidate!, index + 1)
            return next < 0 ? Infinity : next
          })
          frame = nextUses.indexOf(Math.max(...nextUses))
        }
      }
      evicted = frames[frame]
      frames[frame] = page
    }

    if (algorithm === 'CLOCK') bits[frame] = 1
    lastUsed[frame] = index
    return {
      page, frames: [...frames], bits: algorithm === 'CLOCK' ? [...bits] : null,
      pointer: algorithm === 'FIFO' || algorithm === 'CLOCK' ? pointer : null,
      cleared, frame, hit, evicted, misses,
    }
  })

  return { steps, misses, hits: references.length - misses, rate: references.length ? misses / references.length : 0 }
}

export type Float32Kind = 'normal' | 'subnormal' | 'zero' | 'infinity' | 'nan'

export function float32Word(value: number): number {
  const view = new DataView(new ArrayBuffer(4))
  view.setFloat32(0, value)
  return view.getUint32(0)
}

export const float32Presets = [
  { word: float32Word(1), label: '+1.0' },
  { word: float32Word(-0.75), label: '-0.75' },
  { word: float32Word(6.5), label: '+6.5' },
  { word: float32Word(0.1), label: '0.1 舍入' },
  { word: 0x7f800000, label: '+∞' },
  { word: 0x7fc00000, label: 'NaN' },
] as const

function float32ExactDecimal(significand: number, power: number, sign: number): string {
  const prefix = sign ? '-' : ''
  if (power >= 0) return prefix + (BigInt(significand) << BigInt(power))
  const places = -power
  const digits = (BigInt(significand) * 5n ** BigInt(places)).toString().padStart(places + 1, '0')
  const point = digits.length - places
  const fraction = digits.slice(point).replace(/0+$/u, '')
  return prefix + digits.slice(0, point) + (fraction ? '.' + fraction : '')
}

export function decodeFloat32(word: number) {
  if (!Number.isInteger(word) || word < 0 || word > 0xffffffff) throw new RangeError('需要 32 位无符号位串')
  const sign = word >>> 31
  const exponent = (word >>> 23) & 0xff
  const fraction = word & 0x7fffff
  const kind: Float32Kind = exponent === 255
    ? fraction === 0 ? 'infinity' : 'nan'
    : exponent === 0 ? fraction === 0 ? 'zero' : 'subnormal' : 'normal'
  const unbiasedExponent = exponent === 0 ? -126 : exponent - 127
  const significand = (exponent === 0 ? 0 : 2 ** 23) + fraction
  const value = kind === 'nan' ? NaN
    : kind === 'infinity' ? sign ? -Infinity : Infinity
    : (sign ? -1 : 1) * significand * 2 ** (unbiasedExponent - 23)
  const exactDecimal = kind === 'nan' ? 'NaN'
    : kind === 'infinity' ? sign ? '−∞' : '+∞'
    : float32ExactDecimal(significand, unbiasedExponent - 23, sign)
  return {
    sign, exponent, fraction, kind, unbiasedExponent, significand, value, exactDecimal,
    bits: word.toString(2).padStart(32, '0'),
    hex: '0x' + word.toString(16).toUpperCase().padStart(8, '0'),
  }
}

export function flipFloat32Bit(word: number, index: number): number {
  if (!Number.isInteger(index) || index < 0 || index >= 32) throw new RangeError('位序需为 0–31')
  return (word ^ (1 << (31 - index))) >>> 0
}

export type CpuPolicy = 'FCFS' | 'SJF' | 'RR'
export interface CpuJob { id: string; arrival: number; service: number }
export interface CpuSlice { id: string | null; start: number; end: number }

export const cpuDemoJobs: readonly CpuJob[] = [
  { id: '甲', arrival: 0, service: 5 },
  { id: '乙', arrival: 1, service: 3 },
  { id: '丙', arrival: 2, service: 1 },
]

export function scheduleCpu(jobs: readonly CpuJob[], policy: CpuPolicy, quantum = 2) {
  const validJobs = jobs.every(job =>
    Number.isSafeInteger(job.arrival) && job.arrival >= 0 && Number.isSafeInteger(job.service) && job.service > 0)
  if (!validJobs || new Set(jobs.map(job => job.id)).size !== jobs.length) throw new RangeError('进程的到达时间、服务时间或编号无效')
  if (policy === 'RR' && (!Number.isSafeInteger(quantum) || quantum < 1)) throw new RangeError('时间片须为正整数')
  const arrivals = [...jobs].sort((a, b) => a.arrival - b.arrival)
  const durationBound = jobs.reduce((total, job) => total + job.service, arrivals.at(-1)?.arrival ?? 0)
  if (!Number.isSafeInteger(durationBound)) throw new RangeError('时间轴超出安全整数范围')

  const remaining = new Map(jobs.map(job => [job.id, job.service]))
  const completion = new Map<string, number>()
  const ready: CpuJob[] = []
  const timeline: CpuSlice[] = []
  let pending = 0
  let time = 0

  function enqueueArrivals() {
    while (pending < arrivals.length && arrivals[pending].arrival <= time) ready.push(arrivals[pending++])
  }

  enqueueArrivals()
  while (ready.length || pending < arrivals.length) {
    if (!ready.length) {
      const end = arrivals[pending].arrival
      timeline.push({ id: null, start: time, end })
      time = end
      enqueueArrivals()
    }
    if (policy === 'SJF') ready.sort((a, b) => a.service - b.service || a.arrival - b.arrival)
    const running = ready.shift()!
    const remainingTime = remaining.get(running.id)!
    const length = policy === 'RR' ? Math.min(quantum, remainingTime) : remainingTime
    timeline.push({ id: running.id, start: time, end: time + length })
    time += length
    remaining.set(running.id, remainingTime - length)
    enqueueArrivals()
    if (length === remainingTime) completion.set(running.id, time)
    else ready.push(running)
  }

  const metrics = jobs.map(job => {
    const finish = completion.get(job.id)!
    const turnaround = finish - job.arrival
    return { ...job, finish, turnaround, weightedTurnaround: turnaround / job.service }
  })
  return {
    timeline, metrics,
    averageTurnaround: metrics.reduce((total, row) => total + row.turnaround, 0) / (metrics.length || 1),
    averageWeightedTurnaround: metrics.reduce((total, row) => total + row.weightedTurnaround, 0) / (metrics.length || 1),
  }
}

export type PvScenario = 'buffer' | 'readers' | 'deadlock'
type PvActor = '生产者' | '消费者' | '读者甲' | '读者乙' | '写者'
export type PvSemaphore = 'mutex' | 'empty' | 'full' | 'countLock' | 'room'
interface PvSignal { value: number; blocked: readonly PvActor[] }
type PvAction =
  | { actor: PvActor; op: 'P' | 'V'; signal: PvSemaphore }
  | { actor: PvActor; op: 'store' | 'take' | 'enter' | 'leave' | 'write' }
interface PvEvent { action: PvAction; blocked?: boolean; woken?: PvActor }
export interface PvDemo {
  scenario: PvScenario
  step: number
  signals: Record<PvSemaphore, PvSignal>
  slots: readonly (string | null)[]
  bufferHead: number
  bufferTail: number
  readers: readonly PvActor[]
  mutexOwner: PvActor | null
  roomOwner: '读者组' | '写者' | null
  last?: PvEvent
  deadlocked: boolean
  done: boolean
}

const pvPrograms: Record<PvScenario, readonly PvAction[]> = {
  buffer: [
    { actor: '消费者', op: 'P', signal: 'full' },
    { actor: '生产者', op: 'P', signal: 'empty' },
    { actor: '生产者', op: 'P', signal: 'mutex' },
    { actor: '生产者', op: 'store' },
    { actor: '生产者', op: 'V', signal: 'mutex' },
    { actor: '生产者', op: 'V', signal: 'full' },
    { actor: '消费者', op: 'P', signal: 'mutex' },
    { actor: '消费者', op: 'take' },
    { actor: '消费者', op: 'V', signal: 'mutex' },
    { actor: '消费者', op: 'V', signal: 'empty' },
  ],
  readers: [
    { actor: '读者甲', op: 'P', signal: 'countLock' },
    { actor: '读者甲', op: 'P', signal: 'room' },
    { actor: '读者甲', op: 'enter' },
    { actor: '读者甲', op: 'V', signal: 'countLock' },
    { actor: '读者乙', op: 'P', signal: 'countLock' },
    { actor: '读者乙', op: 'enter' },
    { actor: '读者乙', op: 'V', signal: 'countLock' },
    { actor: '写者', op: 'P', signal: 'room' },
    { actor: '读者甲', op: 'P', signal: 'countLock' },
    { actor: '读者甲', op: 'leave' },
    { actor: '读者甲', op: 'V', signal: 'countLock' },
    { actor: '读者乙', op: 'P', signal: 'countLock' },
    { actor: '读者乙', op: 'leave' },
    { actor: '读者乙', op: 'V', signal: 'room' },
    { actor: '读者乙', op: 'V', signal: 'countLock' },
    { actor: '写者', op: 'write' },
    { actor: '写者', op: 'V', signal: 'room' },
  ],
  deadlock: [
    { actor: '生产者', op: 'P', signal: 'mutex' },
    { actor: '生产者', op: 'P', signal: 'empty' },
    { actor: '消费者', op: 'P', signal: 'full' },
    { actor: '消费者', op: 'P', signal: 'mutex' },
  ],
}

export function createPvDemo(scenario: PvScenario): PvDemo {
  const filled = scenario === 'deadlock'
  return {
    scenario, step: 0,
    signals: {
      mutex: { value: 1, blocked: [] },
      empty: { value: filled ? 0 : 3, blocked: [] },
      full: { value: filled ? 3 : 0, blocked: [] },
      countLock: { value: 1, blocked: [] },
      room: { value: 1, blocked: [] },
    },
    slots: filled ? ['货物 A', '货物 B', '货物 C'] : [null, null, null],
    bufferHead: 0, bufferTail: 0, readers: [], mutexOwner: null, roomOwner: null, deadlocked: false, done: false,
  }
}

export function stepPvDemo(state: PvDemo): PvDemo {
  if (state.done) return state
  const program = pvPrograms[state.scenario]
  const action = program[state.step]
  const next: PvDemo = { ...state, step: state.step + 1, last: { action }, done: state.step + 1 === program.length }

  if (action.op === 'P' || action.op === 'V') {
    const { actor, signal } = action
    const current = state.signals[signal]
    const changed = action.op === 'P' ? current.value - 1 : current.value + 1
    const blocked = action.op === 'P' && changed < 0
    const woken = action.op === 'V' ? current.blocked[0] : undefined
    const queue = blocked ? [...current.blocked, actor] : woken ? current.blocked.slice(1) : current.blocked
    next.signals = { ...state.signals, [signal]: { value: changed, blocked: queue } }
    next.last = { action, blocked, woken }
    const newOwner = action.op === 'P' ? actor : woken ?? null
    if (!blocked && signal === 'mutex') next.mutexOwner = newOwner
    if (!blocked && signal === 'room') next.roomOwner = newOwner && (newOwner === '写者' ? '写者' : '读者组')
  } else if (action.op === 'store' || action.op === 'take') {
    const slots = [...state.slots]
    if (action.op === 'store') {
      slots[state.bufferTail] = '货物 A'
      next.bufferTail = (state.bufferTail + 1) % slots.length
    } else {
      slots[state.bufferHead] = null
      next.bufferHead = (state.bufferHead + 1) % slots.length
    }
    next.slots = slots
  } else if (action.op === 'enter') {
    next.readers = [...state.readers, action.actor]
  } else if (action.op === 'leave') {
    next.readers = state.readers.filter(reader => reader !== action.actor)
  }

  // In this full-buffer scenario, a consumer must obtain mutex before it can release an empty ticket.
  next.deadlocked = next.mutexOwner === '生产者'
    && next.signals.empty.blocked.includes('生产者')
    && next.signals.mutex.blocked.includes('消费者')
  return next
}

export function parseIpv4(text: string): number | null {
  const bytes = text.trim().split('.')
  if (bytes.length !== 4 || bytes.some(byte => !/^(0|[1-9]\d{0,2})$/u.test(byte) || Number(byte) > 255)) return null
  return bytes.reduce((address, byte) => address * 256 + Number(byte), 0)
}

export function formatIpv4(address: number): string {
  return [24, 16, 8, 0].map(shift => (address >>> shift) & 0xff).join('.')
}

export function ipv4Bits(address: number): string {
  return address.toString(2).padStart(32, '0')
}

export function parseCidr(text: string) {
  const parts = text.trim().split('/')
  if (parts.length !== 2 || !/^(0|[1-9]\d?)$/u.test(parts[1])) return null
  const address = parseIpv4(parts[0])
  const prefix = Number(parts[1])
  if (address === null || prefix > 32) return null
  const hostBits = 32 - prefix
  const size = 2 ** hostBits
  const network = Math.floor(address / size) * size
  const last = network + size - 1
  const hasBroadcast = prefix < 31
  return {
    address, prefix, hostBits, network, size,
    mask: 0xffffffff - (size - 1),
    broadcast: hasBroadcast ? last : null,
    firstHost: hasBroadcast ? network + 1 : network,
    lastHost: hasBroadcast ? last - 1 : last,
    usableHosts: hasBroadcast ? size - 2 : size,
  }
}

export interface CidrRoute { subnet: string; interface: string }

export const cidrDemoRoutes: readonly CidrRoute[] = [
  { subnet: '192.168.10.0/24', interface: 'A' },
  { subnet: '192.168.10.128/26', interface: 'B' },
  { subnet: '192.168.10.160/27', interface: 'C' },
  { subnet: '0.0.0.0/0', interface: 'D' },
]

export function matchCidrRoutes(destination: number, routes: readonly CidrRoute[] = cidrDemoRoutes) {
  const bits = ipv4Bits(destination)
  const compared = routes.map(route => {
    const subnet = parseCidr(route.subnet)
    if (!subnet) throw new RangeError('路由表含有无效前缀 ' + route.subnet)
    const targetPrefix = bits.slice(0, subnet.prefix)
    const routePrefix = ipv4Bits(subnet.network).slice(0, subnet.prefix)
    const differentBit = [...targetPrefix].findIndex((bit, index) => bit !== routePrefix[index])
    return { ...route, prefix: subnet.prefix, targetPrefix, routePrefix, differentBit, matches: differentBit < 0 }
  })
  const winner = compared.filter(row => row.matches).reduce<(typeof compared)[number] | null>(
    (best, row) => !best || row.prefix > best.prefix ? row : best, null)
  return { compared, winner }
}

interface TcpByteRange { start: number; end: number }
interface TcpReceiver { next: number; buffered: readonly TcpByteRange[] }

export function receiveTcpBytes(state: TcpReceiver, sequence: number, length: number): TcpReceiver {
  if (!Number.isSafeInteger(sequence) || !Number.isSafeInteger(length)
      || sequence < 0 || length < 0 || !Number.isSafeInteger(sequence + length)) {
    throw new RangeError('TCP 字节范围无效')
  }
  if (length === 0 || sequence + length <= state.next) return state
  const segments = [...state.buffered, { start: sequence, end: sequence + length }].sort((a, b) => a.start - b.start)
  const buffered: TcpByteRange[] = []
  let next = state.next
  for (const segment of segments) {
    const previous = buffered.at(-1)
    if (segment.start <= next) next = Math.max(next, segment.end)
    else if (previous && segment.start <= previous.end) previous.end = Math.max(previous.end, segment.end)
    else buffered.push({ ...segment })
  }
  return { next, buffered }
}

export interface TcpMessage {
  from: 'client' | 'server'
  label: string
  seq: number
  ack?: number
  lost?: boolean
  detail: string
}

export function tcpHandshakeDemo(): TcpMessage[] {
  const clientIsn = 100
  const serverIsn = 500
  const firstClientByte = clientIsn + 1
  const firstServerByte = serverIsn + 1
  const segmentLength = 3
  const receivedFirst = receiveTcpBytes({ next: firstClientByte, buffered: [] }, firstClientByte, segmentLength)
  const lostStart = receivedFirst.next
  const laterStart = lostStart + segmentLength
  const receivedLater = receiveTcpBytes(receivedFirst, laterStart, segmentLength)
  const receivedGap = receiveTcpBytes(receivedLater, lostStart, segmentLength)
  return [
    { from: 'client', label: 'SYN', seq: clientIsn, detail: '客户端发起连接，SYN 占用一个序号。' },
    { from: 'server', label: 'SYN-ACK', seq: serverIsn, ack: firstClientByte, detail: '服务端确认客户的 SYN，同时交出自己的初始序号。' },
    { from: 'client', label: 'ACK', seq: firstClientByte, ack: firstServerByte, detail: '客户端确认服务端的 SYN。握手完成，纯 ACK 不占序号。' },
    { from: 'client', label: '数据 · 3 B', seq: firstClientByte, ack: firstServerByte, detail: '服务端连续收到字节 101、102、103。' },
    { from: 'server', label: 'ACK', seq: firstServerByte, ack: receivedFirst.next, detail: '下一个期待的字节是 104。' },
    { from: 'client', label: '数据 · 丢失', seq: lostStart, ack: firstServerByte, lost: true, detail: '从 104 到 106 的 3 个字节没有到达。' },
    { from: 'client', label: '数据 · 3 B', seq: laterStart, ack: firstServerByte, detail: '服务端先收到 107 到 109，把它们暂存在缓冲区。' },
    { from: 'server', label: '重复 ACK', seq: firstServerByte, ack: receivedLater.next, detail: '缺口仍从 104 开始，确认号不跳到 110。' },
    { from: 'client', label: '重传 · 3 B', seq: lostStart, ack: firstServerByte, detail: '缺失的 104 到 106 到达，接上已暂存的 107 到 109。' },
    { from: 'server', label: '累计 ACK', seq: firstServerByte, ack: receivedGap.next, detail: '累计确认到 109，下一个期待的字节是 110。' },
  ]
}

export type TcpCongestionEvent = 'ack' | 'triple-ack' | 'timeout'
export type TcpPhase = 'slow-start' | 'avoidance' | 'recovery'
export interface TcpWindow {
  round: number
  cwnd: number
  ssthresh: number
  phase: TcpPhase
  recoveringFlight?: number
}

export function initialTcpWindow(): TcpWindow {
  return { round: 0, cwnd: 1, ssthresh: 8, phase: 'slow-start' }
}

export function advanceTcpWindow(state: TcpWindow, event: TcpCongestionEvent): TcpWindow {
  const round = state.round + 1
  const flight = state.recoveringFlight ?? state.cwnd
  const halved = Math.max(2, Math.floor(flight / 2))
  if (event === 'timeout') return { round, cwnd: 1, ssthresh: halved, phase: 'slow-start' }
  if (event === 'triple-ack') {
    if (state.phase === 'recovery' || flight < 4) throw new RangeError('要连续收到 3 个冗余 ACK，需有缺段和至少 3 个后续段')
    return { round, cwnd: halved + 3, ssthresh: halved, phase: 'recovery', recoveringFlight: flight }
  }
  const { ssthresh } = state
  if (state.phase === 'recovery') return { round, cwnd: ssthresh, ssthresh, phase: 'avoidance' }
  const cwnd = state.phase === 'slow-start' ? Math.min(state.cwnd * 2, ssthresh) : state.cwnd + 1
  return { round, cwnd, ssthresh, phase: cwnd < ssthresh ? 'slow-start' : 'avoidance' }
}
