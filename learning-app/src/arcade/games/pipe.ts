import { simulateVmAccess, vmAddressLayout } from '../../visuals/cs/cs-core.ts'
import type { VmHierarchy } from '../../visuals/cs/cs-core.ts'
import type { ArcadeGameDefinition, ArcadeLevel, ArcadeTurn } from '../types.ts'

export const pipeStages = ['IF', 'ID', 'EX', 'MEM', 'WB'] as const
export type PipeStage = typeof pipeStages[number]
type PipeLevel = 1 | 2 | 3 | 4
type Register = 'r1' | 'r2' | 'r3' | 'r4' | 'r5' | 'r6' | 'r7' | 'r8' | 'r9'
export type PipeInstructionId = 'A' | 'B' | 'C' | 'L' | 'I' | 'U' | 'J'
type PipeInstruction = { id: PipeInstructionId; target: Register } & (
  { operation: 'LD'; sources: readonly [Register] } |
  { operation: 'ADD' | 'SUB' | 'XOR'; sources: readonly [Register, Register] }
)

const programs: Record<PipeLevel, readonly PipeInstruction[]> = {
  1: [
    { id: 'A', operation: 'ADD', target: 'r1', sources: ['r2', 'r3'] },
    { id: 'B', operation: 'SUB', target: 'r4', sources: ['r5', 'r6'] },
    { id: 'C', operation: 'XOR', target: 'r7', sources: ['r8', 'r9'] },
  ],
  2: [
    { id: 'A', operation: 'ADD', target: 'r1', sources: ['r2', 'r3'] },
    { id: 'B', operation: 'SUB', target: 'r4', sources: ['r1', 'r5'] },
  ],
  3: [
    { id: 'L', operation: 'LD', target: 'r1', sources: ['r2'] },
    { id: 'U', operation: 'ADD', target: 'r4', sources: ['r1', 'r5'] },
  ],
  4: [
    { id: 'L', operation: 'LD', target: 'r1', sources: ['r2'] },
    { id: 'U', operation: 'ADD', target: 'r4', sources: ['r1', 'r5'] },
    { id: 'I', operation: 'XOR', target: 'r6', sources: ['r7', 'r8'] },
    { id: 'J', operation: 'SUB', target: 'r9', sources: ['r4', 'r6'] },
  ],
}

const initialRegisters: Readonly<Record<Register, number>> = {
  r1: 99, r2: 8, r3: 7, r4: 0, r5: 4, r6: 0, r7: 3, r8: 2, r9: 0,
}
const memoryValues: Readonly<Partial<Record<number, number>>> = { 8: 6 }
const reorderRegisters = { r1: 6, r4: 10, r6: 1, r9: 9 } as const
const reorderDependencies = [['L', 'U'], ['U', 'J'], ['I', 'J']] as const
const optimalCycles: Record<PipeLevel, number> = { 1: 7, 2: 6, 3: 7, 4: 8 }

const levels = [
  {
    title: '发车热身', goal: '让三条独立指令依次通过五个工位。每拍的取指位只容得下一条。',
    lectures: [{ id: 'cs.co.co11' }], questions: ['cs.l2.q17'],
    solution: '三条指令分别在第 1、2、3 拍取指。每条用 5 拍，最后一条在第 7 拍写回。',
  },
  {
    title: '转发救场', goal: '后车要用前车算出的 r1。选好转发方式，再安排两条指令发射。',
    lectures: [{ id: 'cs.co.co12' }], questions: ['cs.l2.q24'],
    solution: '开启转发，第 1、2 拍连续发射。ADD 在 EX3 末给值，SUB 在 EX4 初直接接走，6 拍完成。关闭转发时要到 WB5 写完才能让 SUB 在 ID5 读，最早第 4 拍发射，8 拍完成。',
  },
  {
    title: '加载后马上用', goal: 'ADD 需要刚从内存读到的 r1。安排发射，让执行工位拿到新值。',
    lectures: [{ id: 'cs.co.co12' }], questions: ['cs.l2.q18'],
    solution: 'LD 在 MEM4 末才取回 r1。开启转发并在第 2 拍空等，让 EX4 留空，ADD 在 EX5 初接到值，全程 7 拍。关闭转发则至少 8 拍。',
  },
  {
    title: '调换工位', goal: '重排四条指令，尽早写回并保持原本的计算结果。',
    lectures: [{ id: 'cs.co.co12' }], questions: ['cs.l2.q18', 'cs.l2.q24'],
    solution: '让 L 先取数，把独立的 I 插在 L 和 U 之间，最后执行 J。L、I、U、J 连续发射，8 拍写完。r1、r4、r6、r9 分别是 6、10、1、9。',
  },
  {
    title: 'Cache 防抖', goal: '用同样的 128 B、每块 16 B，判断六次加载的命中情况。',
    lectures: [{ id: 'cs.co.co07' }, { id: 'cs.co.co08' }], questions: ['cs.l2.q23'],
    solution: '两个块在直接映射中争抢第 4 组唯一的位置，六次均缺失。换成 4 组×2 路后，两块同在第 0 组但各占一路，只有头两次冷缺失。两路访存 14 拍、整段 18 拍。直接映射访存 30 拍、整段 34 拍。',
  },
] satisfies readonly ArcadeLevel[]

export function getPipeProgram(level: PipeLevel) {
  return programs[level]
}

export function pipeInstructionText(instruction: PipeInstruction) {
  const operands = instruction.operation === 'LD' ? `[${instruction.sources[0]}]` : instruction.sources.join(',')
  return `${instruction.operation} ${instruction.target},${operands}`
}

type IssueSlot = PipeInstructionId | null
type PipePlacement = { instruction: PipeInstruction; issue: number }
type ExecutedInstruction = PipePlacement & { value: number }
type DataHazard = {
  register: Register; from: PipeInstructionId; to: PipeInstructionId
  readyStage: 'EX' | 'MEM' | 'WB'; readyCycle: number; neededCycle: number; oldValue: number
}
type ForwardingPath = {
  register: Register; from: PipeInstructionId; to: PipeInstructionId
  fromStage: 'EX' | 'MEM'; fromCycle: number; toCycle: number
}

export interface PipeTrace {
  entries: readonly ExecutedInstruction[]
  registers: Readonly<Record<Register, number>>
  hazards: readonly DataHazard[]
  forwarding: readonly ForwardingPath[]
  bubbleCycles: readonly number[]
  cycles: number
}

function forwardingDelay(instruction: PipeInstruction) {
  return instruction.operation === 'LD' ? 3 : 2
}

function issueReadyCycle(entry: PipePlacement, forwarding: boolean) {
  return entry.issue + (forwarding ? forwardingDelay(entry.instruction) : 4)
}

function calculateValue(instruction: PipeInstruction, values: readonly number[]) {
  switch (instruction.operation) {
    case 'LD': return memoryValues[values[0]] ?? 0
    case 'ADD': return values[0] + values[1]
    case 'SUB': return values[0] - values[1]
    case 'XOR': return values[0] ^ values[1]
  }
}

function executePipePlan(plan: readonly PipePlacement[], hasForwarding: boolean): PipeTrace {
  const entries: ExecutedInstruction[] = []
  const hazards: DataHazard[] = []
  const forwarding: ForwardingPath[] = []
  const registers = { ...initialRegisters }
  for (const placement of plan) {
    const { instruction, issue } = placement
    // EX takes its operands at the start of the cycle. Without a bypass,
    // WB writes early enough for ID to read in that same cycle.
    const neededCycle = issue + (hasForwarding ? 2 : 1)
    const lastReadyCycle = neededCycle - (hasForwarding ? 1 : 0)
    const values = instruction.sources.map(register => {
      const writers = entries.filter(entry => entry.instruction.target === register)
      const latest = writers.at(-1)
      const available = writers.findLast(entry => issueReadyCycle(entry, hasForwarding) <= lastReadyCycle)
      const value = available?.value ?? initialRegisters[register]
      if (!latest) return value

      const stage = latest.instruction.operation === 'LD' ? 'MEM' : 'EX'
      const readyCycle = issueReadyCycle(latest, hasForwarding)
      if (latest !== available) {
        hazards.push({ register, from: latest.instruction.id, to: instruction.id,
          readyStage: hasForwarding ? stage : 'WB', readyCycle, neededCycle, oldValue: value })
      } else if (hasForwarding && latest.issue + 4 > issue + 1) {
        forwarding.push({ register, from: latest.instruction.id, to: instruction.id,
          fromStage: stage, fromCycle: readyCycle, toCycle: neededCycle })
      }
      return value
    })
    const value = calculateValue(instruction, values)
    entries.push({ ...placement, value })
    registers[instruction.target] = value
  }

  const busyExecute = new Set(entries.map(entry => entry.issue + 2))
  const lastIssue = entries.at(-1)?.issue ?? 0
  const bubbleCycles = Array.from({ length: lastIssue }, (_, index) => index + 3).filter(cycle => !busyExecute.has(cycle))
  return { entries, registers, hazards, forwarding, bubbleCycles, cycles: lastIssue ? lastIssue + 4 : 0 }
}

export function tracePipeSchedule(level: 1 | 2 | 3, slots: readonly IssueSlot[], hasForwarding: boolean) {
  const instructions = getPipeProgram(level)
  const plan = slots.flatMap((id, index) => {
    const instruction = instructions.find(item => item.id === id)
    return instruction ? [{ instruction, issue: index + 1 }] : []
  })
  return executePipePlan(plan, hasForwarding)
}

export function tracePipeReorder(order: readonly PipeInstructionId[]) {
  const program = getPipeProgram(4)
  const plan: PipePlacement[] = []
  for (const id of order) {
    const instruction = program.find(item => item.id === id)
    if (!instruction) continue
    let issue = (plan.at(-1)?.issue ?? 0) + 1
    for (const source of instruction.sources) {
      const producer = plan.findLast(entry => entry.instruction.target === source)
      // issue + 2 is consumer EX. It must start after the producer's result.
      if (producer) issue = Math.max(issue, issueReadyCycle(producer, true) - 1)
    }
    plan.push({ instruction, issue })
  }
  const trace = executePipePlan(plan, true)
  const violated = reorderDependencies.filter(([producer, consumer]) => order.indexOf(producer) > order.indexOf(consumer))
  const validOrder = order.length === program.length && new Set(order).size === program.length && plan.length === program.length
  const correctRegisters = Object.entries(reorderRegisters)
    .every(([register, value]) => trace.registers[register as Register] === value)
  return { ...trace, violated, correct: validOrder && violated.length === 0 && correctRegisters }
}

export const pipeCacheAddresses = [0x09c4, 0x0dc7, 0x09c8, 0x0dc9, 0x09ca, 0x0dcb] as const
export type PipeCacheWays = VmHierarchy['ways']
export const pipeCacheBlockBytes = 2 ** vmAddressLayout.blockOffset
export const pipeCacheBytes = 128

function coldCache(ways: PipeCacheWays): VmHierarchy {
  const pageBytes = 2 ** vmAddressLayout.pageOffset
  const frames = new Set(pipeCacheAddresses.map(address => Math.floor(address / pageBytes)))
  // Supply identity translations so the existing Cache kernel receives the
  // physical addresses directly. The exercise starts after address translation.
  const tlb = Object.fromEntries([...frames].map(frame => [frame, frame]))
  return { ways, tlb, cache: Array.from({ length: pipeCacheBytes / pipeCacheBlockBytes / ways }, () => []) }
}

export function tracePipeCache(ways: PipeCacheWays, accessCount: number = pipeCacheAddresses.length) {
  let memory = coldCache(ways)
  let services = 0
  const steps = pipeCacheAddresses.slice(0, accessCount).map(address => {
    const access = simulateVmAccess(memory, address)
    if (!access.resident) throw new Error('Cache exercise requires physical addresses')
    const memStart = 4 + services
    services += access.cacheHit ? 1 : 5
    memory = access.nextState
    return {
      address: access.physicalAddress, set: access.cacheSet, tag: access.tag, hit: access.cacheHit,
      evicted: access.evictedTag, offset: access.blockOffset, memStart, memEnd: 3 + services, wb: 4 + services,
    }
  })
  return {
    steps, ways, sets: memory.cache, capacity: memory.cache.length * ways * pipeCacheBlockBytes,
    misses: steps.filter(step => !step.hit).length, memoryCycles: services, programCycles: steps.at(-1)?.wb ?? 0,
  }
}

export type PipeBoard =
  { mode: 'schedule'; slots: readonly IssueSlot[]; forwarding: boolean } |
  { mode: 'reorder'; order: readonly PipeInstructionId[]; checked: boolean } |
  { mode: 'cache'; ways: PipeCacheWays | null; count: number }

export type PipeAction =
  { type: 'issue'; ids: readonly PipeInstructionId[] } |
  { type: 'wait' } |
  { type: 'forwarding'; enabled: boolean } |
  { type: 'move'; id: PipeInstructionId; to: number } |
  { type: 'run-order' } |
  { type: 'cache-config'; ways: PipeCacheWays } |
  { type: 'cache-answer'; hit: boolean }

function createPipeBoard(level: number): PipeBoard {
  if (level === 5) return { mode: 'cache', ways: null, count: 0 }
  if (level === 4) return { mode: 'reorder', order: getPipeProgram(4).map(instruction => instruction.id), checked: false }
  return { mode: 'schedule', slots: [], forwarding: false }
}

function ignorePipeAction(state: PipeBoard): ArcadeTurn<PipeBoard> {
  return { state, kind: 'ignore', message: '' }
}

function hazardMessage(hazard: DataHazard) {
  const { register, readyStage, readyCycle, neededCycle, oldValue } = hazard
  if (readyStage === 'WB') {
    return `ID${neededCycle} 会读到旧值 ${register}=${oldValue}。到 WB${readyCycle} 写回时，ID 才能读到新值。`
  }
  return `EX${neededCycle} 一开始就要 ${register}，新值在 ${readyStage}${readyCycle} 末才到。请给执行工位留出空拍。`
}

function stepSchedule(level: 1 | 2 | 3, state: Extract<PipeBoard, { mode: 'schedule' }>, action: PipeAction): ArcadeTurn<PipeBoard> {
  const issued = state.slots.filter(id => id !== null).length
  const instructions = getPipeProgram(level)
  if (issued === instructions.length) return ignorePipeAction(state)

  if (action.type === 'forwarding' && level !== 1 && state.forwarding !== action.enabled) {
    const message = action.enabled ? '转发线已接通，执行工位可直接接收前一条指令的结果。' : '转发线已关闭，译码工位等写回后再读寄存器。'
    return { state: { ...state, forwarding: action.enabled }, kind: 'advance', message }
  }
  if (action.type === 'wait') {
    return { state: { ...state, slots: [...state.slots, null] }, kind: 'advance', message: `第 ${state.slots.length + 1} 拍取指位留空。` }
  }
  if (action.type !== 'issue' || action.ids.length === 0) return ignorePipeAction(state)
  const cycle = state.slots.length + 1
  if (action.ids.length > 1) {
    return { state, kind: 'mistake', message: `第 ${cycle} 拍的取指位只装得下一条指令，两条同时发射会撞车。` }
  }
  const id = action.ids[0]
  if (id !== instructions[issued].id) {
    return { state, kind: 'mistake', message: `这关按程序顺序发射。下一条轮到 ${instructions[issued].id}。` }
  }

  const next = { ...state, slots: [...state.slots, id] }
  const trace = tracePipeSchedule(level, next.slots, next.forwarding)
  if (trace.hazards.length) {
    return { state, kind: 'mistake', preview: next, message: hazardMessage(trace.hazards[0]) }
  }
  if (issued + 1 === instructions.length) {
    return { state: next, kind: 'complete', optimal: trace.cycles === optimalCycles[level], message: `最后一条指令在第 ${trace.cycles} 拍写回。` }
  }
  return { state: next, kind: 'advance', message: `${id} 已在第 ${cycle} 拍进入取指工位。` }
}

function stepReorder(state: Extract<PipeBoard, { mode: 'reorder' }>, action: PipeAction): ArcadeTurn<PipeBoard> {
  if (state.checked) return ignorePipeAction(state)
  if (action.type === 'move') {
    const from = state.order.indexOf(action.id)
    if (from < 0 || !Number.isInteger(action.to) || action.to < 0 || action.to >= state.order.length || from === action.to) {
      return ignorePipeAction(state)
    }
    const order = [...state.order]
    order.splice(from, 1)
    order.splice(action.to, 0, action.id)
    return { state: { ...state, order }, kind: 'advance', message: `${action.id} 移到第 ${action.to + 1} 位。` }
  }
  if (action.type !== 'run-order') return ignorePipeAction(state)
  const trace = tracePipeReorder(state.order)
  const checked = { ...state, checked: true }
  if (!trace.correct) {
    const details = trace.violated[0]
    const message = details ? `${details[1]} 抢在 ${details[0]} 前面，提前读到了旧寄存器值。` : '执行结束后，寄存器的值与原程序对不上。'
    return { state, kind: 'mistake', preview: checked, message }
  }
  return { state: checked, kind: 'complete', optimal: trace.cycles === optimalCycles[4], message: `寄存器结果正确，第 ${trace.cycles} 拍写完。` }
}

function stepCache(state: Extract<PipeBoard, { mode: 'cache' }>, action: PipeAction): ArcadeTurn<PipeBoard> {
  if (state.count >= pipeCacheAddresses.length) return ignorePipeAction(state)
  if (action.type === 'cache-config' && state.count === 0 && action.ways !== state.ways) {
    const sets = pipeCacheBytes / pipeCacheBlockBytes / action.ways
    return { state: { ...state, ways: action.ways }, kind: 'advance', message: `以 ${sets} 组×${action.ways} 路冷启动。` }
  }
  if (action.type !== 'cache-answer' || state.ways === null) return ignorePipeAction(state)
  const nextCount = state.count + 1
  const trace = tracePipeCache(state.ways, nextCount)
  const access = trace.steps[state.count]
  const location = `第 ${access.set} 组的标签 ${access.tag}`
  if (action.hit !== access.hit) {
    const reason = access.hit ? `${location} 仍在组内，这次命中。` : `${location} 当前不在组内，这次缺失。`
    return { state, kind: 'mistake', message: reason }
  }
  const message = access.hit ? `${location} 命中，刷新最近使用顺序。` : `${location} 缺失，调入该块。`
  const next = { ...state, count: nextCount }
  const complete = nextCount === pipeCacheAddresses.length
  return complete
    ? { state: next, kind: 'complete', optimal: trace.programCycles === 18, message: `${message} 六次访问结束。` }
    : { state: next, kind: 'advance', message }
}

export const pipeGame: ArcadeGameDefinition<PipeBoard, PipeAction> = {
  levels,
  create: createPipeBoard,
  step(level, state, action) {
    if (state.mode === 'schedule' && (level === 1 || level === 2 || level === 3)) return stepSchedule(level, state, action)
    if (state.mode === 'reorder' && level === 4) return stepReorder(state, action)
    if (state.mode === 'cache' && level === 5) return stepCache(state, action)
    return ignorePipeAction(state)
  },
}
