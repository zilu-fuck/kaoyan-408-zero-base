import test from 'node:test'
import assert from 'node:assert/strict'
import {
  gradientAngle, gradientAngleAt, gradientContours, gradientFrame, gradientMagnitude, gradientPoint,
  gradientSweepDuration, gradientTangentAngle, gradientTimeAt, gradientVector, greenFrame,
} from '../src/visuals/math/gradient-green-frames.ts'
import { fourierCounts, fourierFrame, fourierJumpPoints, squareWave } from '../src/visuals/math/fourier-frames.ts'
import {
  dependenceFrame, determinantFrame, determinantPresets, quadraticFrame, quadraticPresets,
  quadraticSweepAt, quadraticSweepDuration, quadraticValue,
} from '../src/visuals/math/linear-geometry-frames.ts'
import {
  binomialProbability, discreteFrame, expectationDuration, expectationFrame, expectationPresetTimes,
  expectationTour, likelihoodDuration, likelihoodFrame, likelihoodPositionAt, likelihoodValue, poissonProbability,
} from '../src/visuals/math/prob-mle-frames.ts'

function near(actual, expected, tolerance = 1e-12) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≈ ${expected}`)
}

test('梯度给出最陡方向，沿两条轴读偏导，沿等高线切向坡度为零', () => {
  assert.deepEqual(gradientPoint, { x: 1, y: 1 })
  assert.deepEqual(gradientVector, { x: 2, y: 4 })
  near(gradientAngle, Math.atan(2) * 180 / Math.PI)
  near(gradientMagnitude, 2 * Math.sqrt(5))
  const contour = gradientContours.find(({ level }) => level === 3)
  near((1 / contour.rx) ** 2 + (1 / contour.ry) ** 2, 1)
  assert.deepEqual([0, 90, 180, 270, 360].map(angle => gradientFrame(angle).derivative), [2, 4, -2, -4, 2])
  assert.equal(gradientFrame(gradientTangentAngle).derivative, 0)
  assert.equal(gradientFrame(gradientAngle).derivative, gradientMagnitude)
  near(gradientFrame(gradientAngle + 180).derivative, -gradientMagnitude)
  for (let angle = 0; angle <= 360; angle += 5) {
    const { direction, derivative, angleToGradient } = gradientFrame(angle)
    near(Math.hypot(direction.x, direction.y), 1)
    near(derivative, 2 * direction.x + 4 * direction.y)
    near(derivative, gradientMagnitude * Math.cos(angleToGradient * Math.PI / 180))
  }
  const peakTime = gradientTimeAt(gradientAngle)
  assert.equal(gradientAngleAt(0), 0)
  assert.equal(gradientAngleAt(peakTime + 400), gradientAngle)
  assert.equal(gradientAngleAt(gradientSweepDuration), 360)
})

test('格林方格的内边方向成对反转，抵消后留下逆时针外圈', () => {
  const signedArea = edges => edges.reduce((area, { from, to }) => area + from.x * to.y - from.y * to.x, 0) / 2
  const circulation = edges => edges.reduce((sum, { from, to }) => sum + (from.x + to.x) * (to.y - from.y) / 2, 0)
  for (const size of [2, 3]) {
    const { cells, sharedEdges, boundaryEdges, outerLoop } = greenFrame(size, 0)
    assert.equal(cells.length, size ** 2)
    assert.deepEqual(cells.map(({ edges }) => signedArea(edges)), Array(size ** 2).fill(1))
    assert.equal(sharedEdges.length, 2 * size * (size - 1))
    for (const [a, b] of sharedEdges) {
      assert.deepEqual(a.from, b.to)
      assert.deepEqual(a.to, b.from)
      assert.equal(circulation([a, b]), 0)
    }
    assert.equal(boundaryEdges.length, 4 * size)
    assert.equal(signedArea(boundaryEdges), size ** 2)
    assert.equal(circulation(cells.flatMap(({ edges }) => edges)), circulation(outerLoop))
    outerLoop.forEach((edge, index) => assert.deepEqual(edge.to, outerLoop[(index + 1) % outerLoop.length].from))
    assert.equal(signedArea(outerLoop), size ** 2)
    assert.deepEqual([0, 1, 2, 3].map(step => greenFrame(size, step).step), [0, 1, 2, 3])
  }
})

test('傅里叶叠加只用奇数波，振幅按倒数缩小，每个跳点的和为零', () => {
  assert.deepEqual(fourierCounts, [1, 2, 3, 5, 8, 15])
  for (const x of [.37, Math.PI / 2, 2.75]) {
    assert.equal(squareWave(x), 1)
    assert.equal(squareWave(-x), -1)
    assert.equal(squareWave(x + 2 * Math.PI), 1)
  }
  for (const count of fourierCounts) {
    const { bars, latest, sum, latestWave } = fourierFrame(count)
    assert.equal(bars.length, 15)
    bars.forEach(({ frequency, amplitude, active }, index) => {
      assert.equal(frequency, 2 * index + 1)
      near(amplitude, 4 / (Math.PI * frequency))
      assert.equal(active, index < count)
      if (index > 0) assert.ok(amplitude < bars[index - 1].amplitude)
    })
    assert.equal(latest.frequency, 2 * count - 1)
    for (const x of fourierJumpPoints) {
      assert.equal(squareWave(x), 0)
      assert.equal(sum(x), 0)
      assert.equal(latestWave(x), 0)
    }
    for (const x of [-2.1, .37, Math.PI / 2, 4.83]) {
      let expected = 0
      for (let n = 1; n <= 2 * count - 1; n += 2) expected += Math.sin(n * x) / n
      near(sum(x), 4 / Math.PI * expected)
      near(latestWave(x), latest.amplitude * Math.sin(latest.frequency * x))
      near(sum(x + 2 * Math.PI), sum(x))
    }
  }
  assert.ok(Math.abs(fourierFrame(15).sum(Math.PI / 2) - 1) < .025)
})

test('矩阵变形的有向面积等于行列式，镜像变号必经零面积', () => {
  const original = [[0, 0], [1, 0], [1, 1], [0, 1]]
  const endpoints = { shear: [3, 'preserved'], mirror: [-2, 'reversed'], collapse: [0, 'collapsed'] }
  for (const [preset, [determinant, orientation]] of Object.entries(endpoints)) {
    assert.deepEqual(determinantFrame(preset, 0).vertices, original)
    const end = determinantFrame(preset, 1)
    assert.deepEqual(end.matrix, determinantPresets[preset].matrix)
    assert.equal(end.determinant, determinant)
    assert.equal(end.area, Math.abs(determinant))
    assert.equal(end.orientation, orientation)
    for (const t of [.1, .5, .77]) {
      const frame = determinantFrame(preset, t)
      const crossSum = frame.vertices.reduce((total, [x, y], i, vertices) => {
        const [nx, ny] = vertices[(i + 1) % vertices.length]
        return total + x * ny - y * nx
      }, 0)
      near(crossSum / 2, frame.determinant)
    }
  }
  assert.equal(determinantFrame('mirror', .5).area, 0)
  assert.equal(determinantFrame('mirror', .25).orientation, 'preserved')
  assert.equal(determinantFrame('mirror', .75).orientation, 'reversed')
})

test('第二根向量等长旋转，平行与反平行时都只能张出一条线', () => {
  for (const [angle, sign] of [[0, 1], [180, -1]]) {
    const frame = dependenceFrame(angle)
    assert.deepEqual(frame.vectors, [[2, 1], [sign * 1.5, sign * .75]])
    assert.equal(frame.area, 0)
    assert.equal(frame.rank, 1)
  }
  for (const angle of [1, 30, 60, 90, 179]) {
    const frame = dependenceFrame(angle)
    near(Math.hypot(...frame.vectors[1]), .75 * Math.sqrt(5))
    near(frame.area, 3.75 * Math.sin(angle * Math.PI / 180))
    assert.equal(frame.rank, 2)
  }
})

test('二次型各条等高线代回原式，零线经过谷底或马鞍分界', () => {
  const cases = [
    [quadraticPresets.bowl.coefficients, 'positive-definite'],
    [quadraticPresets.saddle.coefficients, 'indefinite'],
    [quadraticPresets.trough.coefficients, 'positive-semidefinite'],
    [[0, 3], 'positive-semidefinite'], [[-2, -1], 'negative-definite'],
    [[-1, 0], 'negative-semidefinite'], [[0, -1], 'negative-semidefinite'], [[0, 0], 'zero'],
  ]
  for (const [[lambda1, lambda2], kind] of cases) {
    const frame = quadraticFrame(lambda1, lambda2)
    assert.equal(frame.kind, kind)
    assert.equal(frame.contours.length > 0, kind !== 'zero')
    for (const { level, paths } of frame.contours) {
      for (const path of paths) for (const [x, y] of path) near(quadraticValue(lambda1, lambda2, x, y), level)
    }
    for (const line of frame.zeroLines) for (const [x, y] of line) near(quadraticValue(lambda1, lambda2, x, y), 0)
  }
  assert.ok(quadraticFrame(2, 1).contours.every(({ paths }) => paths.length === 1))
  assert.ok(quadraticFrame(2, 0).zeroLines.flat().every(([x]) => x === 0))
  assert.deepEqual([...new Set(quadraticFrame(2, -1).regions.map(({ sign }) => sign))], [1, -1])
  assert.deepEqual(quadraticSweepAt(0), [2, 2])
  assert.deepEqual(quadraticSweepAt(2800), [2, 0])
  assert.deepEqual(quadraticSweepAt(quadraticSweepDuration), [2, -1.5])
})

test('二项和泊松的柱高、期望、方差和并列最高柱都对应概率公式', () => {
  assert.equal(binomialProbability(5, .5), 252 / 1024)
  near(poissonProbability(3, 2), Math.exp(-2) * 8 / 6)
  for (const p of [.1, 2 / 11, .36, .5, .9]) {
    const frame = discreteFrame('binomial', p)
    near(frame.bars.reduce((sum, { probability }) => sum + probability, 0), 1)
    near(frame.bars.reduce((sum, { k, probability }) => sum + k * probability, 0), 10 * p)
    near(frame.mean, 10 * p)
    near(frame.variance, 10 * p * (1 - p))
    assert.equal(frame.tail, 0)
  }
  for (const lambda of [1, 2.4, 3, 6]) {
    const frame = discreteFrame('poisson', lambda)
    for (let k = 1; k < frame.bars.length; k++) {
      near(frame.bars[k].probability / frame.bars[k - 1].probability, lambda / k)
    }
    assert.equal(frame.mean, lambda)
    assert.equal(frame.variance, lambda)
    assert.ok(frame.tail > 0)
    near(frame.bars.reduce((sum, { probability }) => sum + probability, frame.tail), 1)
  }
  assert.deepEqual(discreteFrame('binomial', 2 / 11).modes, [1, 2])
  assert.deepEqual(discreteFrame('poisson', 3).modes, [2, 3])
  assert.deepEqual(discreteFrame('poisson', 4.8).modes, [4])
})

test('跷跷板在期望处的左右力矩相抵，同一个支点能有不同方差', () => {
  const middle = expectationFrame('concentrated')
  const wide = expectationFrame('spread')
  const heavy = expectationFrame('weighted')
  assert.deepEqual([middle.mean, middle.variance], [3, .5])
  assert.deepEqual([wide.mean, wide.variance], [3, 4.5])
  assert.deepEqual([heavy.mean, heavy.variance], [4.125, 4.359375])
  const moved = expectationFrame('concentrated', 6)
  assert.equal(moved.mean - middle.mean, (6 - 4) * .25)
  for (const { positions, probabilities, mean } of [middle, wide, heavy, moved, expectationTour(4200)]) {
    near(probabilities.reduce((sum, weight) => sum + weight, 0), 1)
    near(positions.reduce((torque, position, i) => torque + (position - mean) * probabilities[i], 0), 0)
  }
  assert.deepEqual(expectationTour(0), middle)
  assert.deepEqual(expectationTour(expectationPresetTimes.spread), wide)
  assert.deepEqual(expectationTour(expectationDuration), heavy)
})

test('7 正 3 反的似然曲线在 0.7 唯一到顶，播放在峰顶停留', () => {
  assert.equal(likelihoodValue(0), 0)
  assert.equal(likelihoodValue(1), 0)
  const summit = likelihoodFrame(.7)
  assert.equal(summit.side, 'summit')
  assert.equal(summit.derivative, 0)
  near(summit.likelihood, .7 ** 7 * .3 ** 3)
  for (const p of [.05, .1, .69, .7, .71, .9, .95]) {
    const frame = likelihoodFrame(p)
    near(frame.logLikelihood, Math.log(frame.likelihood))
    near(frame.derivative, 7 / p - 3 / (1 - p))
    assert.equal(frame.side, p < .7 ? 'uphill' : p > .7 ? 'downhill' : 'summit')
    if (p !== .7) assert.ok(frame.likelihood < summit.likelihood)
  }
  assert.equal(likelihoodPositionAt(0), .1)
  assert.equal(likelihoodPositionAt(4000), .7)
  assert.equal(likelihoodPositionAt(likelihoodDuration), .9)
})
