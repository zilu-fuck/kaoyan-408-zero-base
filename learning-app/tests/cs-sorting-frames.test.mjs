import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bubbleSortFrames, ds15SortInput, insertionSortFrames, quickPartitionFrames, sortingPracticeInput } from '../src/visuals/cs/sorting-frames.ts'

const values = frame => frame.cells.map(card => card?.value ?? null)
const byLocation = (frame, location) => location === 'held' ? frame.held : frame.cells[location]

function checkMoves(frames, input) {
  for (const [index, frame] of frames.entries()) {
    const cards = [...frame.cells.filter(Boolean), ...(frame.held ? [frame.held] : [])]
    assert.deepEqual(cards.sort((a, b) => a.id - b.id).map(card => card.value), input)
    assert.equal(frame.cells.filter(cell => cell === null).length, frame.held ? 1 : 0)
    if (frame.action === 'compare') assert.deepEqual(frame.cells, frames[index - 1].cells)
    for (const { from, to, value } of frame.moves ?? []) {
      const card = byLocation(frames[index - 1], from)
      assert.equal(card.value, value)
      assert.equal(byLocation(frame, to), card)
    }
  }
}

test('408 DS15 快排挖坑 · 跟随讲义完成每次填坑，枢轴在下标 2', () => {
  const frames = quickPartitionFrames(ds15SortInput)
  assert.deepEqual(values(frames[0]), [5, 8, 2, 7, 3])
  assert.deepEqual(frames.filter(frame => frame.action === 'move').map(values), [
    [3, 8, 2, 7, null],
    [3, null, 2, 7, 8],
    [3, 2, null, 7, 8],
  ])
  const end = frames.at(-1)
  assert.deepEqual(values(end), [3, 2, 5, 7, 8])
  assert.equal(end.pivotIndex, 2)
  assert.deepEqual([end.pointers.low, end.pointers.high], [2, 2])
  assert.equal(end.finished, true)
  checkMoves(frames, ds15SortInput)
})

test('408 快排挖坑 · 另一组数组独立计算，等于枢轴的项不会卡住扫描', () => {
  const frames = quickPartitionFrames(sortingPracticeInput)
  assert.deepEqual(values(frames.at(-1)), [2, 3, 5, 8, 7])
  assert.equal(frames.at(-1).pivotIndex, 2)
  checkMoves(frames, sortingPracticeInput)

  for (const input of [[5, 3, 5, 7, 5], [2], [1, 2, 3], [3, 2, 1]]) {
    const trace = quickPartitionFrames(input)
    const end = trace.at(-1)
    const final = values(end)
    const pivot = final[end.pivotIndex]
    assert.equal(pivot, input[0])
    assert(final.slice(0, end.pivotIndex).every(value => value <= pivot))
    assert(final.slice(end.pivotIndex + 1).every(value => value >= pivot))
    checkMoves(trace, input)
  }
})

test('408 直接插入 · 比较时牌不动，右移逐格，重复值保持先后', () => {
  const frames = insertionSortFrames(sortingPracticeInput)
  assert.deepEqual(frames.filter(frame => frame.action === 'place').map(values), [
    [3, 5, 8, 2, 7],
    [3, 5, 8, 2, 7],
    [2, 3, 5, 8, 7],
    [2, 3, 5, 7, 8],
  ])
  assert(frames.filter(frame => frame.action === 'move').every(({ moves: [move] }) => move.to === move.from + 1))
  assert.deepEqual(frames.at(-1).ordered, [0, 4])
  assert.equal(frames.at(-1).finished, true)
  checkMoves(frames, sortingPracticeInput)

  const equal = insertionSortFrames([4, 2, 4, 2]).at(-1)
  assert.deepEqual(equal.cells.map(card => card.id), [1, 3, 0, 2])
})

test('408 冒泡对照 · 只交换相邻两格，右端逐轮固定并可提前结束', () => {
  const frames = bubbleSortFrames(sortingPracticeInput)
  assert.deepEqual(values(frames.at(-1)), [2, 3, 5, 7, 8])
  assert.equal(frames.at(-1).finished, true)
  assert(frames.filter(frame => frame.action === 'move').every(({ moves }) =>
    moves.length === 2 && moves.every(({ from, to }) => Math.abs(from - to) === 1)))
  assert.deepEqual(frames.filter(frame => frame.action === 'pass').map(({ ordered }) => ordered), [[4, 4], [3, 4], [2, 4], [0, 4]])
  checkMoves(frames, sortingPracticeInput)

  const sorted = bubbleSortFrames([2, 2, 4, 8])
  assert.equal(sorted.filter(frame => frame.action === 'compare').length, 3)
  assert.equal(sorted.some(frame => frame.action === 'move'), false)
  assert.deepEqual(sorted.at(-1).cells.map(card => card.id), [0, 1, 2, 3])
})
