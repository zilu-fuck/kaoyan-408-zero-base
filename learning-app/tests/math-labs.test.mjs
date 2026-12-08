import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  bayesTree, doubleIntegralSlice, doubleIntegralValue, eigenAction, eigenPresets, ellipsePoint,
  flowLimit, flowParts, flowSubstitution, fraction, jointDensitySlice, jointEventProbability,
  lagrangeCandidates, lagrangeContour, lagrangeLecture, lessonLimitValue, limitProbeInput,
  limitProbeValue, linearSystemCase, matrixCell, matrixOperands, matrixPower, multiplyMatrices,
  oneSidedLimits, piText, polarExample, polarSample, riemannSums, secantTangent, signedLineArea,
  spliceLimits, triangleContains, triangleEdgeExtrema, triangleExtrema, triangleStationary,
  triangleValue, unitCircle, washerSection, washerTotals,
} from '../src/visuals/math/math-core.ts'

test('单位圆 · 150°、象限符号与正切的无定义点', () => {
  const point = unitCircle(150)
  assert.equal(piText(point.radians), '5π/6')
  assert.equal(point.sin.text, '1/2')
  assert.equal(point.cos.text, '-√3/2')
  assert.equal(point.tan.text, '-√3/3')
  for (const angle of [90, 270]) {
    assert.equal(unitCircle(angle).cos.value, 0)
    assert.equal(unitCircle(angle).tan, null)
  }
  assert.equal(piText(unitCircle(360).radians), '2π')
  assert.equal(unitCircle(225).sin.text, '-√2/2')
  assert.equal(unitCircle(225).tan.text, '1')
  assert.equal(unitCircle(29).sin.text, 'sin(29π/180)')
})

test('左右极限 · 讲义的三类间断与第 1 关 Q4 接点', () => {
  assert.deepEqual(oneSidedLimits(0), { left: 1, right: 1, pointValue: 4, kind: 'removable' })
  assert.equal(oneSidedLimits(0, 1).kind, 'continuous')
  assert.deepEqual(oneSidedLimits(1), { left: 2, right: 3, pointValue: 3, kind: 'jump' })
  assert.deepEqual(oneSidedLimits(2), { left: 3, right: Infinity, pointValue: 0, kind: 'infinite' })
  assert.equal(lessonLimitValue(2.125), 8)
  assert.deepEqual(limitProbeValue(limitProbeInput(2, .01, 'right'), 'lesson'), fraction(100))
  assert.deepEqual(limitProbeValue(limitProbeInput(2, .08, 'left'), 'lesson'), fraction(3))
  assert.equal(spliceLimits(2.99).continuous, false)
  assert.deepEqual(spliceLimits(3), { left: fraction(7), right: fraction(7), pointValue: fraction(7), continuous: true })
})

test('割线与切线 · 两个基点、正负 h 和分母为零', () => {
  const secant = secantTangent(2, .25)
  assert.deepEqual(secant.deltaY, fraction(17, 16))
  assert.deepEqual(secant.quotient, fraction(17, 4))
  assert.deepEqual(secantTangent(2, -.25).quotient, fraction(15, 4))
  assert.equal(secantTangent(2, 0).quotient, null)
  assert.deepEqual(secantTangent(2, 0).tangent, fraction(4))
  assert.deepEqual(secantTangent(3, .5).quotient, fraction(13, 2))
  assert.deepEqual(secantTangent(3, 0).tangent, fraction(6))
})

test('黎曼和 · 左右端点逼近 10，横轴下积分带符号', () => {
  assert.deepEqual(riemannSums(4), { width: fraction(1, 2), left: fraction(9), right: fraction(11), integral: fraction(10) })
  assert.deepEqual(riemannSums(48).left, fraction(119, 12))
  assert.deepEqual(riemannSums(48).right, fraction(121, 12))
  assert.throws(() => riemannSums(0), RangeError)
  assert.deepEqual(signedLineArea(), { negative: fraction(-1, 2), positive: fraction(2), integral: fraction(3, 2), geometric: fraction(5, 2) })
})

test('旋转圆环 · 端点退化，x=1 截面 3π，面积与体积', () => {
  assert.deepEqual(washerSection(1), { outer: fraction(2), inner: fraction(1), areaPi: fraction(3) })
  assert.deepEqual(washerSection(.5).areaPi, fraction(15, 16))
  for (const x of [0, 2]) assert.deepEqual(washerSection(x).areaPi, fraction(0))
  assert.deepEqual(washerTotals(), { area: fraction(4, 3), volumePi: fraction(64, 15) })
})

test('二重积分 · 讲义与数二 Q20 的横竖穿线', () => {
  const vertical = doubleIntegralSlice('lesson', 'vertical', .25)
  const horizontal = doubleIntegralSlice('lesson', 'horizontal', .25)
  assert.deepEqual([vertical.start.value, vertical.end.value], [1 / 16, 1 / 4])
  assert.deepEqual([horizontal.start.value, horizontal.end.value], [1 / 4, 1 / 2])
  for (const direction of ['vertical', 'horizontal']) {
    const { start, end } = doubleIntegralSlice('review', direction, .5)
    assert.deepEqual([start.text, end.text], ['1/4', '√2/2'])
    for (const endpoint of [0, 1]) {
      const slice = doubleIntegralSlice('review', direction, endpoint)
      assert.deepEqual([slice.start.value, slice.end.value], [endpoint, endpoint])
    }
  }
  assert.deepEqual(doubleIntegralValue('lesson'), fraction(1, 6))
  assert.deepEqual(doubleIntegralValue('review'), fraction(3, 10))
})

test('极坐标 · 单位圆盘和第一象限半径 2 圆盘', () => {
  assert.deepEqual(polarExample(false).integralPi, fraction(1, 2))
  assert.deepEqual(polarExample(true), { radius: 2, anglePi: fraction(1, 2), angleDegrees: 90, integralPi: fraction(2) })
  assert.deepEqual(polarSample(45, 1.5), {
    anglePi: fraction(1, 4), arcCoefficient: fraction(3, 2),
    integrand: fraction(9, 4), integratedRadially: fraction(81, 64),
  })
})

test('拉格朗日 · 四个极值点满足约束与梯度共线', () => {
  assert.deepEqual(lagrangeContour(.5).tangencies, [])
  assert.deepEqual(lagrangeContour(1).tangencies.map(point => point.id), [1, 3])
  assert.deepEqual(lagrangeContour(-1).tangencies.map(point => point.id), [2, 4])
  assert.equal(lagrangeLecture(2).tangent, true)
  assert.equal(lagrangeLecture(4).tangent, false)
  for (const point of lagrangeCandidates) {
    assert.equal(Math.abs(point.x), 1)
    assert.equal(Math.abs(point.y), Math.SQRT1_2)
    assert.equal(point.value, point.sign * Math.SQRT1_2)
    assert.ok(Math.abs(point.x ** 2 + 2 * point.y ** 2 - 2) < 1e-12)
    const [fx, fy] = point.gradientF
    const [gx, gy] = point.gradientG
    assert.ok(Math.abs(fx * gy - fy * gx) < 1e-12)
  }
  const [x, y] = ellipsePoint(Math.PI / 4)
  assert.ok(Math.abs(x - 1) < 1e-12 && Math.abs(y - Math.SQRT1_2) < 1e-12)
})

test('行乘列 · 第 2 关 Q3 的两个积与逐项计算', () => {
  const { A, B } = matrixOperands
  assert.deepEqual(A, [[1, 2], [0, 1]])
  assert.deepEqual(B, [[2, 0], [1, 3]])
  assert.deepEqual(multiplyMatrices(A, B), [[4, 6], [1, 3]])
  assert.deepEqual(multiplyMatrices(B, A), [[2, 4], [1, 5]])
  assert.deepEqual(matrixCell(A, B, 0, 1), { pairs: [[1, 0], [2, 3]], products: [0, 6], total: 6 })
})

test('特征向量 · Q14 倍率 1、3 与 Q16 五次作用', () => {
  const q14 = eigenPresets.q14.matrix
  assert.equal(eigenAction(q14, [1, -2]).eigenvalue, 1)
  assert.equal(eigenAction(q14, [1, -2]).angle, 0)
  assert.equal(eigenAction(q14, [1, 0]).multiplier, 3)
  assert.equal(eigenAction(q14, [1, 1]).eigenvalue, null)
  assert.throws(() => eigenAction(q14, [0, 0]), RangeError)
  const q16 = eigenPresets.q16.matrix
  assert.deepEqual(matrixPower(q16, 5), [[122, 121], [121, 122]])
  assert.equal(eigenAction(q16, [1, 1], 5).multiplier, 243)
  assert.equal(eigenAction(q16, [1, -1], 5).multiplier, 1)
})

test('贝叶斯 · 还原 5,000 件模型并更新分母', () => {
  const all = bayesTree(true, false)
  assert.deepEqual([all.total, all.first, all.second], [5000, 100, 4900])
  assert.deepEqual([all.firstMarked, all.secondMarked, all.marked], [90, 196, 286])
  assert.deepEqual([all.firstUnmarked, all.secondUnmarked], [10, 4704])
  assert.equal(all.denominator, 5000)
  assert.deepEqual(all.markedProbability, fraction(143, 2500))
  const marked = bayesTree(true, true)
  assert.equal(marked.denominator, 286)
  assert.deepEqual(marked.chance, fraction(45, 143))
  assert.deepEqual(bayesTree(false, true).chance, fraction(3, 4))
})

test('联合密度 · 支持集端点、条件均值与事件概率分界', () => {
  const middle = jointDensitySlice(.5)
  assert.deepEqual(middle.interval, [fraction(0), fraction(1, 2)])
  assert.deepEqual(middle.marginal, fraction(1))
  assert.deepEqual(middle.conditionalMean, fraction(1, 4))
  assert.deepEqual(jointDensitySlice(.75).eventUpper, fraction(1, 4))
  for (const outside of [-.1, 0, 1, 1.1]) {
    assert.deepEqual(jointDensitySlice(outside).marginal, fraction(0))
    assert.equal(jointDensitySlice(outside).conditionalMean, null)
  }
  assert.deepEqual(jointEventProbability(), { split: fraction(1, 2), left: fraction(1, 4), right: fraction(1, 4), total: fraction(1, 2) })
})

test('破题流程 · 三张图的原题终点与方程组解的种类', () => {
  assert.equal(flowLimit(), 6)
  assert.deepEqual(flowSubstitution(), fraction(15, 4))
  assert.equal(flowParts(), 1)
  assert.deepEqual(linearSystemCase(2, 5), { kind: 'unique', solution: [1, -1, 1] })
  assert.deepEqual(linearSystemCase(0, 5), { kind: 'none' })
  assert.deepEqual(linearSystemCase(0, 3), { kind: 'infinite', offset: [0, 1, 0], direction: [1, -2, 1] })
})

test('闭三角形 · 驻点在外，三个边界和所有最值点', () => {
  assert.deepEqual(triangleStationary, [.5, 1])
  assert.equal(triangleContains(triangleStationary), false)
  assert.equal(triangleContains([.25, .75]), true)
  assert.equal(triangleValue(.25, .75), 9 / 8)
  assert.deepEqual(triangleEdgeExtrema('bottom').maximum, { points: [[.5, 0]], value: fraction(1, 4) })
  assert.deepEqual(triangleEdgeExtrema('left').maximum, { points: [[0, 1]], value: fraction(1) })
  assert.deepEqual(triangleEdgeExtrema('diagonal').maximum, { points: [[.25, .75]], value: fraction(9, 8) })
  assert.deepEqual(triangleExtrema(), {
    minimum: { points: [[0, 0], [1, 0]], value: fraction(0) },
    maximum: { points: [[.25, .75]], value: fraction(9, 8) },
  })
})

test('注册表 · 17 个实验各绑定独立交互组件', async () => {
  const directory = new URL('../src/visuals/math/', import.meta.url)
  const registry = await readFile(new URL('registry.ts', directory), 'utf8')
  const annotations = JSON.parse(await readFile(new URL('../content/annotations/visuals.json', import.meta.url), 'utf8'))
  const matches = [...registry.matchAll(/^  '([a-z-]+)': ([A-Z]\w+),$/gm)]
  assert.equal(matches.length, 17)
  assert.deepEqual(matches.map(([, id]) => id), annotations.math.map(({ id }) => id))
  assert.equal(new Set(matches.map(([, , name]) => name)).size, 17)
  assert.doesNotMatch(registry, /MathVisualPreview|Partial<Record/)
  for (const [, , name] of matches) {
    assert.ok(registry.includes(`import { ${name} } from './${name}'`))
    const component = await readFile(new URL(name + '.tsx', directory), 'utf8')
    assert.match(component, /<LabShell\b/)
    assert.match(component, /<LabSvg\b/)
    assert.match(component, /\bon(?:Change|Click|PointerDown)\b/)
  }
})
