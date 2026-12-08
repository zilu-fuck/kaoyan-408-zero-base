import test from 'node:test'
import assert from 'node:assert/strict'
import { arithmeticPairing, geometricHalves, geometricSteps, shiftedSubtraction } from '../src/visuals/math/sequence-frames.ts'
import { cubicFrame, exponentialReflection, hillDuration, hillPositionAt, hillTimeAt } from '../src/visuals/math/curve-frames.ts'
import { histogramFrames, normalDensity, normalInterval, normalStart, normalTour, sampleSizes } from '../src/visuals/math/probability-frames.ts'

test('等差阶梯互补，每行六格且一份共十五格', () => {
  const { rows, sum, slide } = arithmeticPairing(100)
  assert.deepEqual(rows.map(row => row.first), [1, 2, 3, 4, 5])
  assert.deepEqual(rows.map(row => row.first + row.reflected), [6, 6, 6, 6, 6])
  assert.equal(sum, rows.reduce((total, row) => total + row.first, 0))
  assert.equal(slide, 0)
  assert.equal(arithmeticPairing(0).slide, 1)
})

test('等比折半的几何面积与累计和相等', () => {
  for (let step = 0; step <= geometricSteps; step++) {
    const { pieces, remaining, sum } = geometricHalves(step)
    const colored = pieces.filter(piece => piece.filled)
    assert.equal(colored.length, step)
    assert.equal(colored.reduce((total, piece) => total + piece.width * piece.height, 0), sum)
    assert.equal(sum + remaining, 1)
    assert.equal(remaining, 2 ** -step)
  }
})

test('错位相减逐列消去相同份数，合并等比余项得到 98', () => {
  assert.equal(shiftedSubtraction(0).shift, 0)
  assert.equal(shiftedSubtraction(1).shift, 1)
  for (const step of [1, 2, 3, 4]) {
    const frame = shiftedSubtraction(step)
    assert.equal(frame.middle.filter(term => term.cancelled).length, step - 1)
    assert.equal(frame.reduced, false)
  }
  const final = shiftedSubtraction(5)
  assert.deepEqual(final.middle.map(term => term.power - term.cancelledCoefficient), [1, 1, 1])
  assert.equal(final.reduced, true)
  assert.equal(final.sum, [1, 2, 3, 4].reduce((sum, k) => sum + k * 2 ** k, 0))
})

test('两个指数底数的镜像都交换坐标并通过 y=x 的中点', () => {
  for (const base of [2, .5]) {
    for (const t of [-2, -1, 0, 1, 2]) {
      const { original, reflected, midpoint, moving } = exponentialReflection(base, t)
      assert.deepEqual(reflected, { x: original.y, y: t })
      assert.ok(Math.abs(Math.log(reflected.x) / Math.log(base) - t) < 1e-10)
      assert.equal(midpoint, (original.x + original.y) / 2)
      assert.ok(Math.abs(moving.x + moving.y - 2 * midpoint) < 1e-10)
    }
    assert.deepEqual(exponentialReflection(base, 0).reflected, { x: 1, y: 0 })
    assert.deepEqual(exponentialReflection(base, 0).moving, { x: .5, y: .5 })
  }
})

test('三次曲线在两处极值和一处拐点留出观察时间', () => {
  for (const x of [-1, 0, 1]) {
    assert.equal(hillPositionAt(hillTimeAt(x) + 280), x)
  }
  assert.deepEqual(cubicFrame(-1), { x: -1, value: 2, slope: 0, curvature: -6 })
  assert.deepEqual(cubicFrame(1), { x: 1, value: -2, slope: 0, curvature: 6 })
  assert.deepEqual(cubicFrame(0), { x: 0, value: 0, slope: -3, curvature: 0 })
  assert.equal(hillPositionAt(0), -2)
  assert.equal(hillPositionAt(hillDuration), 2)
  assert.ok(Math.abs(hillPositionAt(hillTimeAt(.35)) - .35) < 1e-10)
})

test('可复现的直方图保留所有样本，示例均值逐步靠近 0', () => {
  assert.deepEqual(histogramFrames.map(frame => frame.size), sampleSizes)
  assert.deepEqual(histogramFrames.map(frame => frame.mean.toFixed(3)), ['-0.490', '-0.178', '-0.047', '-0.022'])
  for (const { size, bins } of histogramFrames) {
    assert.equal(bins.reduce((sum, bin) => sum + bin.count, 0), size)
    assert.ok(Math.abs(bins.reduce((sum, bin) => sum + bin.density * (bin.high - bin.low), 0) - 1) < 1e-10)
  }
})

test('正态演示先平移均值，再改变标准差和对应面积', () => {
  assert.deepEqual(normalTour(0, normalStart), normalStart)
  assert.deepEqual(normalTour(.18, normalStart), { mean: -2, sigma: 1 })
  assert.deepEqual(normalTour(.55, normalStart), { mean: 2, sigma: 1 })
  assert.deepEqual(normalTour(.72, normalStart), { mean: 2, sigma: .5 })
  assert.deepEqual(normalTour(1, normalStart), { mean: 2, sigma: 2 })
  for (const parameters of [normalStart, { mean: -1.5, sigma: 1.7 }]) {
    for (const [multiples, expected] of [[1, .683], [2, .954]]) {
      const { left, right } = normalInterval(parameters, multiples)
      const dx = (right - left) / 1000
      const area = Array.from({ length: 1000 }, (_, index) => normalDensity(left + (index + .5) * dx, parameters) * dx)
        .reduce((sum, piece) => sum + piece, 0)
      assert.ok(Math.abs(area - expected) < .001)
    }
  }
})
