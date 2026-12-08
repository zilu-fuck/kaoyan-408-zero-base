import test from 'node:test'
import assert from 'node:assert/strict'
import { geometricTarget, powerSeriesFrame, powerSeriesOrders, taylorDomain, taylorFitTolerance, taylorFrame, taylorOrders } from '../src/visuals/math/taylor-frames.ts'
import { ivtFrame, ivtRoot, ivtValue, lagrangeFrame, lagrangeValue, mvtPositionAt, mvtSweepDuration, mvtTimeAt, rolleFrame, rolleValue } from '../src/visuals/math/mvt-frames.ts'
import { arcLengthFrame, arcSegmentCounts, inverseTrigFrame } from '../src/visuals/math/arc-trig-frames.ts'
import { secondOrderCases, secondOrderFrame, secondOrderValue, slopeFieldFrame, slopeFieldTicks } from '../src/visuals/math/ode-frames.ts'

function near(actual, expected, tolerance = 1e-12) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≈ ${expected}`)
}

test('泰勒多项式逐项加高，探针误差递减且贴近带拓宽', () => {
  assert.deepEqual(taylorOrders, { sin: [1, 3, 5, 7], exp: [0, 1, 2, 3, 4] })
  const atOne = { sin: [1, 5 / 6, 101 / 120, 4241 / 5040], exp: [1, 2, 5 / 2, 8 / 3, 65 / 24] }
  for (const kind of ['sin', 'exp']) {
    let error = Infinity
    let width = 0
    taylorOrders[kind].forEach((order, index) => {
      const frame = taylorFrame(kind, order)
      near(frame.polynomial(1), atOne[kind][index])
      assert.equal(frame.polynomial(0), frame.target(0))
      assert.equal(frame.terms.at(-1).power, order)
      assert.equal(frame.probe.x, 1.5)
      assert.equal(frame.probe.error, Math.abs(frame.probe.target - frame.probe.polynomial))
      assert.ok(frame.probe.error < error)
      error = frame.probe.error
      const [left, right] = frame.fit
      assert.ok(-taylorDomain <= left && left < 0 && 0 < right && right <= taylorDomain)
      assert.ok(right - left > width)
      width = right - left
      for (const edge of [left, right]) {
        if (Math.abs(edge) < taylorDomain) {
          near(Math.abs(frame.target(edge) - frame.polynomial(edge)), taylorFitTolerance, 1e-9)
        }
      }
    })
  }
})

test('几何幂级数在内部收敛，两个边界各有不同的行为', () => {
  assert.deepEqual(powerSeriesOrders, [1, 2, 4, 8, 16])
  for (const n of powerSeriesOrders) {
    const frame = powerSeriesFrame(n)
    assert.equal(frame.radius, 1)
    assert.equal(frame.insideError, 2 ** -n)
    assert.equal(frame.leftBoundary, n % 2 === 0 ? 1 : 0)
    assert.equal(frame.rightBoundary, n + 1)
    for (const x of [-1.5, -.8, 0, .5, .9999, 1.5]) {
      near(frame.partialSum(x), Array.from({ length: n + 1 }, (_, power) => x ** power)
        .reduce((total, value) => total + value, 0), 1e-10)
    }
  }
  for (const x of [-1.5, 1.5]) {
    const initialError = Math.abs(powerSeriesFrame(1).partialSum(x) - geometricTarget(x))
    const finalError = Math.abs(powerSeriesFrame(16).partialSum(x) - geometricTarget(x))
    assert.ok(finalError > 10 * initialError)
  }
  assert.equal(geometricTarget(1), Infinity)
})

test('拉格朗日的割线与切线斜率在 ξ=1.5 相等，扫过时停留', () => {
  assert.equal(lagrangeValue(0), 1)
  assert.equal(lagrangeValue(3), 4)
  assert.deepEqual(lagrangeFrame(1.5), { position: 1.5, value: 1.375, secantSlope: 1, tangentSlope: 1, matched: true })
  assert.ok(lagrangeFrame(0).tangentSlope < 1)
  assert.ok(lagrangeFrame(3).tangentSlope > 1)
  assert.equal(mvtPositionAt('lagrange', 0), 0)
  assert.equal(mvtPositionAt('lagrange', mvtSweepDuration('lagrange')), 3)
  const match = mvtTimeAt('lagrange', 1.5)
  assert.equal(mvtPositionAt('lagrange', match + 400), 1.5)
  near(mvtPositionAt('lagrange', mvtTimeAt('lagrange', 2.1)), 2.1)
})

test('罗尔横尺从两端同高抬起，两交点在水平切点合并', () => {
  assert.equal(rolleValue(0), .75)
  assert.equal(rolleValue(3), .75)
  assert.deepEqual(rolleFrame(.75).contacts, [{ x: 0, y: .75 }, { x: 3, y: .75 }])
  for (const { x, y } of rolleFrame(2).contacts) assert.equal(rolleValue(x), y)
  const end = mvtPositionAt('rolle', mvtSweepDuration('rolle'))
  assert.deepEqual(rolleFrame(end), { height: 3, contacts: [{ x: 1.5, y: 3 }, { x: 1.5, y: 3 }], matched: true })
})

test('介值电梯在精确零点停留，之后继续升到地上', () => {
  near(ivtRoot, .6823278038280193)
  near(ivtValue(ivtRoot), 0)
  assert.equal(ivtFrame(0).height, -1)
  assert.equal(ivtFrame(0).side, 'below')
  const crossing = mvtTimeAt('ivt', ivtRoot)
  assert.deepEqual(ivtFrame(mvtPositionAt('ivt', crossing + 400)), {
    position: ivtRoot, height: 0, side: 'ground', atGround: true,
  })
  assert.equal(ivtFrame(mvtPositionAt('ivt', mvtSweepDuration('ivt'))).height, 1)
  assert.equal(ivtFrame(1).side, 'above')
})

test('折线段数加倍让弧长估计递增，放大三角形遵守勾股定理', () => {
  assert.deepEqual(arcSegmentCounts, [1, 2, 4, 8, 16])
  let length = 0
  for (const n of arcSegmentCounts) {
    const { points, polygonLength, trueLength, wedge } = arcLengthFrame(n)
    near(trueLength, 2.957885715089195)
    assert.equal(points.length, n + 1)
    assert.deepEqual(points[0], { x: 0, y: 0 })
    assert.deepEqual(points.at(-1), { x: 2, y: 2 })
    assert.ok(length < polygonLength && polygonLength < trueLength)
    length = polygonLength
    assert.equal(wedge.dx, 2 / n)
    assert.equal(wedge.dy, wedge.end.y - wedge.start.y)
    assert.deepEqual(wedge.corner, { x: wedge.end.x, y: wedge.start.y })
    near(wedge.length ** 2, wedge.dx ** 2 + wedge.dy ** 2)
  }
  near(arcLengthFrame(1).polygonLength, Math.sqrt(8))
  assert.ok(arcLengthFrame(16).trueLength - length < .001)
})

test('正弦与余弦各保留一段，翻折经过对角线并交换全部坐标', () => {
  for (const kind of ['arcsin', 'arccos']) {
    const start = inverseTrigFrame(kind, 0)
    const halfway = inverseTrigFrame(kind, .5)
    const end = inverseTrigFrame(kind, 1)
    const isSine = kind === 'arcsin'
    assert.deepEqual(start.interval, isSine ? [-Math.PI / 2, Math.PI / 2] : [0, Math.PI])
    assert.deepEqual(end.endpoints.map(({ moving }) => moving.x), isSine ? [-1, 1] : [1, -1])
    end.points.forEach(({ original, reflected, moving }, index) => {
      assert.deepEqual(start.points[index].moving, original)
      assert.deepEqual(reflected, { x: original.y, y: original.x })
      assert.deepEqual(moving, reflected)
      near(halfway.points[index].moving.x, halfway.points[index].moving.y)
      near(moving.y, isSine ? Math.asin(moving.x) : Math.acos(moving.x))
    })
  }
})

test('一阶斜率场每支箭头都对，五个起点逐渐贴近平衡高度', () => {
  assert.equal(slopeFieldTicks.length, 63)
  assert.equal(new Set(slopeFieldTicks.map(tick => tick.x)).size, 9)
  assert.equal(new Set(slopeFieldTicks.map(tick => tick.y)).size, 7)
  assert.equal(slopeFieldTicks.filter(tick => tick.slope === 0).length, 9)
  for (const { y, slope } of slopeFieldTicks) assert.equal(slope, 1 - y)
  for (const height of [-1, 0, 1, 2, 3]) {
    assert.equal(slopeFieldFrame(height, 0).y, height)
    assert.equal(slopeFieldFrame(height, 0).c, height - 1)
    const { x, y, slope } = slopeFieldFrame(height, 4)
    near(y, 1 + (height - 1) * Math.exp(-x))
    assert.equal(slope, 1 - y)
    assert.ok(Math.abs(y - 1) < .04)
  }
})

test('三种二阶特征根代回都为零，解满足方程和两个初值', () => {
  assert.deepEqual(Object.values(secondOrderCases).map(item => item.discriminant), [1, 0, -16])
  const h = 1e-4
  for (const [kind, { p, q, discriminant, roots }] of Object.entries(secondOrderCases)) {
    near(discriminant, p * p - 4 * q)
    for (const { real, imaginary } of roots) {
      near(real * real - imaginary * imaginary + p * real + q, 0)
      near(2 * real * imaginary + p * imaginary, 0)
    }
    const y = x => secondOrderValue(kind, x)
    assert.equal(secondOrderFrame(kind, 0).y, 1)
    near((y(h) - y(-h)) / (2 * h), 0, 2e-8)
    for (const x of [1, 3, 6]) {
      const first = (y(x + h) - y(x - h)) / (2 * h)
      const second = (y(x + h) - 2 * y(x) + y(x - h)) / h ** 2
      near(second + p * first + q * y(x), 0, 2e-7)
    }
  }
  assert.ok(secondOrderValue('complex', Math.PI / 2) < 0)
  assert.ok(secondOrderValue('complex', Math.PI) > 0)
})
