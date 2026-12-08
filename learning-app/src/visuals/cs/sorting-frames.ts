export const ds15SortInput = [5, 8, 2, 7, 3] as const
export const sortingPracticeInput = [5, 3, 8, 2, 7] as const

interface SortCard {
  readonly id: number
  readonly value: number
}

type Location = number | 'held'
type Action = 'ready' | 'lift' | 'compare' | 'move' | 'place' | 'pass'

interface SortMove {
  readonly from: Location
  readonly to: Location
  readonly value: number
}

export interface SortingFrame {
  readonly cells: readonly (SortCard | null)[]
  readonly held?: SortCard
  readonly pointers?: { low: number; high: number; scan: 'low' | 'high' }
  readonly pivotIndex?: number
  readonly ordered?: readonly [number, number]
  readonly compared?: readonly number[]
  readonly moves?: readonly SortMove[]
  readonly action: Action
  readonly summary: string
  readonly finished?: boolean
}

function recordSort(input: readonly number[]) {
  const cells: (SortCard | null)[] = input.map((value, id) => ({ id, value }))
  const frames: SortingFrame[] = []

  function record(action: Action, summary: string, details: Omit<SortingFrame, 'cells' | 'action' | 'summary'> = {}) {
    frames.push({ cells: [...cells], action, summary, ...details })
  }

  return { cells, frames, record }
}

export function quickPartitionFrames(input: readonly number[]): readonly SortingFrame[] {
  const { cells, frames, record } = recordSort(input)
  const pivot = cells[0]
  let low = 0
  let high = cells.length - 1
  let scan: 'low' | 'high' = 'high'
  const pointers = () => ({ low, high, scan })

  if (!pivot) {
    record('ready', '数组为空。', { finished: true })
    return frames
  }

  record('ready', `准备暂存首项 ${pivot.value}，从右边找小数。`, { pointers: pointers() })
  cells[low] = null
  record('lift', `暂存枢轴 ${pivot.value}，下标 ${low} 空出一格。`, {
    held: pivot, pointers: pointers(), moves: [{ from: low, to: 'held', value: pivot.value }],
  })

  while (low < high) {
    scan = 'high'
    while (low < high) {
      const value = cells[high]!.value
      const skip = value >= pivot.value
      record('compare', `右指针看下标 ${high}。${value} ${skip ? '≥' : '<'} ${pivot.value}，${skip ? '往左跳过' : '找到可以填左坑的数'}。`, {
        held: pivot, pointers: pointers(), compared: [high],
      })
      if (!skip) break
      high--
    }
    if (low === high) break

    let card = cells[high]!
    cells[low] = card
    cells[high] = null
    record('move', `把 ${card.value} 从下标 ${high} 搬到 ${low}。坑来到右边的下标 ${high}。`, {
      held: pivot, pointers: pointers(), moves: [{ from: high, to: low, value: card.value }],
    })

    scan = 'low'
    while (low < high) {
      const value = cells[low]!.value
      const skip = value <= pivot.value
      record('compare', `左指针看下标 ${low}。${value} ${skip ? '≤' : '>'} ${pivot.value}，${skip ? '往右跳过' : '找到可以填右坑的数'}。`, {
        held: pivot, pointers: pointers(), compared: [low],
      })
      if (!skip) break
      low++
    }
    if (low === high) break

    card = cells[low]!
    cells[high] = card
    cells[low] = null
    record('move', `把 ${card.value} 从下标 ${low} 搬到 ${high}。坑回到左边的下标 ${low}。`, {
      held: pivot, pointers: pointers(), moves: [{ from: low, to: high, value: card.value }],
    })
  }

  cells[low] = pivot
  record('place', `双指针在下标 ${low} 相遇，把枢轴 ${pivot.value} 填回。左边都不大于它，右边都不小于它。`, {
    pointers: pointers(), pivotIndex: low, moves: [{ from: 'held', to: low, value: pivot.value }], finished: true,
  })
  return frames
}

export function insertionSortFrames(input: readonly number[]): readonly SortingFrame[] {
  const { cells, frames, record } = recordSort(input)
  if (cells.length < 2) {
    record('ready', '这组数已经排好。', { finished: true })
    return frames
  }

  record('ready', '先把第一格当成已排区，接着每轮取一张新牌。', { ordered: [0, 0] })
  for (let end = 1; end < cells.length; end++) {
    const held = cells[end]!
    const ordered = [0, end] as const
    let hole = end
    cells[hole] = null
    record('lift', `取出下标 ${end} 的 ${held.value}，留出插入的位置。`, {
      held, ordered, moves: [{ from: hole, to: 'held', value: held.value }],
    })

    while (hole > 0) {
      const left = hole - 1
      const card = cells[left]!
      const move = card.value > held.value
      record('compare', `比较 ${card.value} 和手上的 ${held.value}。${move ? '左边更大，下一步右移一格' : '这里可以插入'}。`, {
        held, ordered, compared: [left],
      })
      if (!move) break

      cells[hole] = card
      cells[left] = null
      record('move', `把 ${card.value} 向右挪到下标 ${hole}，空位移到 ${left}。`, {
        held, ordered, moves: [{ from: left, to: hole, value: card.value }],
      })
      hole = left
    }

    cells[hole] = held
    const finished = end === cells.length - 1
    record('place', `把 ${held.value} 插进下标 ${hole}。${finished ? '全部排好。' : `下标 0 到 ${end} 已排好。`}`, {
      ordered, moves: [{ from: 'held', to: hole, value: held.value }], finished,
    })
  }
  return frames
}

export function bubbleSortFrames(input: readonly number[]): readonly SortingFrame[] {
  const { cells, frames, record } = recordSort(input)
  record('ready', '从左往右比较相邻两根柱，每轮把剩下最大的数送到右边。', { finished: cells.length < 2 })

  for (let end = cells.length - 1; end > 0; end--) {
    const ordered = end < cells.length - 1 ? [end + 1, cells.length - 1] as const : undefined
    let swapped = false
    for (let left = 0; left < end; left++) {
      const right = left + 1
      const a = cells[left]!
      const b = cells[right]!
      const swap = a.value > b.value
      record('compare', `比较相邻的 ${a.value} 和 ${b.value}。${swap ? '左边更大，下一步交换' : '顺序合适，向右继续比较'}。`, {
        ordered, compared: [left, right],
      })
      if (!swap) continue

      cells[left] = b
      cells[right] = a
      swapped = true
      record('move', `交换 ${a.value} 和 ${b.value}。${a.value} 向右走了一格。`, {
        ordered, moves: [{ from: left, to: right, value: a.value }, { from: right, to: left, value: b.value }],
      })
    }

    const finished = end === 1 || !swapped
    record('pass', finished ? '全部排好。' : `本轮把 ${cells[end]!.value} 送到了下标 ${end}。`, {
      ordered: [finished ? 0 : end, cells.length - 1], finished,
    })
    if (finished) break
  }
  return frames
}
