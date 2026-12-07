import type { Locator, Page } from '@playwright/test'
import { checkLayout, expect, openLab, test } from './fixtures'

const summary = (lab: Locator) => lab.locator('[data-lab-summary]')
const button = (lab: Locator, name: string | RegExp) => lab.getByRole('button', { name, exact: typeof name === 'string' })

async function review(lab: Locator, questionId?: string) {
  await button(lab, '原题演练').click()
  await expect(lab.locator('[data-lab-mode]')).toHaveAttribute('data-lab-mode', 'review')
  if (questionId) await lab.getByLabel('原题预设').selectOption(questionId)
}

async function svgDrag(page: Page, handle: Locator, target: { x: number; y: number }) {
  await handle.scrollIntoViewIfNeeded()
  const start = await handle.evaluate(el => {
    const circle = el as SVGCircleElement
    const point = new DOMPoint(circle.cx.baseVal.value, circle.cy.baseVal.value).matrixTransform(circle.getScreenCTM()!)
    return { x: point.x, y: point.y }
  })
  const end = await handle.evaluate((el, position) => {
    const svg = (el as SVGElement).ownerSVGElement!
    const point = new DOMPoint(position.x, position.y).matrixTransform(svg.getScreenCTM()!)
    return { x: point.x, y: point.y }
  }, target)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(end.x, end.y, { steps: 12 })
  await page.mouse.up()
}

export function registerMathCases() {
  test.describe('数学实验', () => {
    test.afterEach(async ({ page }) => {
      await checkLayout(page)
      await page.setViewportSize({ width: 360, height: 960 })
      await checkLayout(page)
      const interactiveTargets = await page.locator('.math-lab :is(button, select, input[type=range], input[type=number])')
        .evaluateAll(elements => elements.map(element => {
          const { width, height } = element.getBoundingClientRect()
          return { label: element.getAttribute('aria-label') || element.textContent, width, height }
        }).filter(target => target.width < 44 || target.height < 44))
      expect(interactiveTargets).toEqual([])
    })

    test('单位圆的精确值、键盘、SVG 拖动和重置', async ({ page }) => {
      const lab = await openLab(page, 'unit-circle')
      const slider = lab.getByRole('slider', { name: /角度/ })
      await slider.press('ArrowRight')
      await expect(summary(lab)).toContainText('31°')
      await review(lab)
      await expect(summary(lab)).toContainText('150° = 5π/6；正弦 = 1/2；余弦 = -√3/2')
      await button(lab, '90°').click()
      await expect(summary(lab)).toContainText('正切 无定义')
      const bottom = await lab.locator('svg circle.lab-curve').evaluate(el => {
        const circle = el as SVGCircleElement
        return { x: circle.cx.baseVal.value, y: circle.cy.baseVal.value + circle.r.baseVal.value }
      })
      await svgDrag(page, lab.locator('[data-lab-handle="unit-point"]'), bottom)
      await expect(slider).toHaveValue('270')
      await expect(summary(lab)).toContainText('正切 无定义')
      await button(lab, '重置实验').click()
      await expect(slider).toHaveValue('150')
    })

    test('左右极限独立探针、三类间断和 Q4 拼接', async ({ page }) => {
      const lab = await openLab(page, 'one-sided-limits')
      await expect(summary(lab)).toContainText('左极限 1，右极限 1，实点高度 4')
      const right = lab.getByRole('slider', { name: '右探针距断点' })
      await lab.getByRole('slider', { name: '左探针距断点' }).press('ArrowLeft')
      await expect(right).toHaveValue('0.65')
      await button(lab, '实点移到 1').click()
      await expect(summary(lab)).toContainText('连续，两段接上了')
      await button(lab, 'x = 1').click()
      await expect(summary(lab)).toContainText('左极限 2，右极限 3')
      await expect(summary(lab)).toContainText('跳跃间断')
      await button(lab, 'x = 2').click()
      await expect(summary(lab)).toContainText('左极限 3，右极限 正无穷')
      await expect(summary(lab)).toContainText('无穷间断')
      await review(lab)
      await button(lab, 'a = 3').press('Enter')
      await expect(summary(lab)).toContainText('左极限 7，右极限和实点都是 7')
      await expect(summary(lab)).toContainText('连续，两段接上了')
    })

    test('割线在 h=0 时保留差商未定义和极限切线', async ({ page }) => {
      const lab = await openLab(page, 'secant-tangent')
      await button(lab, 'h = 1').click()
      await expect(summary(lab)).toContainText('割线斜率 5，趋向 4')
      await button(lab, 'h = 0').click()
      await expect(summary(lab)).toContainText('差商分母为零，极限切线斜率 4')
      await review(lab)
      await button(lab, 'h = 1').click()
      await expect(summary(lab)).toContainText('割线斜率 7，趋向 6')
      await button(lab, 'h = 0').press('Space')
      await expect(summary(lab)).toContainText('差商分母为零，极限切线斜率 6')
    })

    test('黎曼左右和逼近 10，有符号积分和几何面积', async ({ page }) => {
      const lab = await openLab(page, 'riemann-area')
      await expect(summary(lab)).toContainText('左和 9，右和 11，精确积分 10')
      await button(lab, '右端点').click()
      await lab.getByRole('slider', { name: '分割条数 n' }).press('End')
      await expect(summary(lab)).toContainText('当前用右端点。左和 119/12，右和 121/12')
      await review(lab, 'math.l1.q16')
      await expect(summary(lab)).toContainText('有符号积分 3/2；几何面积 5/2')
      await expect(lab.locator('svg pattern')).toHaveCount(1)
      await lab.getByLabel('原题预设').selectOption('math.l1.q13')
      await expect(summary(lab)).toContainText('精确积分 10')
    })

    test('圆环的外内半径、零面积端点和累加总量', async ({ page }) => {
      const lab = await openLab(page, 'rotation-washer')
      await expect(lab.locator('svg[role="img"]')).toHaveCount(2)
      await button(lab, 'x = 0').press('Enter')
      await expect(summary(lab)).toContainText('截面积 0')
      const position = lab.getByRole('spinbutton', { name: /竖条位置/ })
      await position.fill('0.5')
      await position.press('Enter')
      await expect(summary(lab)).toContainText('外半径 1，内半径 1/4，截面积 15π/16')
      await review(lab)
      await button(lab, 'x = 1').click()
      await expect(summary(lab)).toContainText('外半径 2，内半径 1，截面积 3π。区域面积 4/3，体积 64π/15')
    })

    test('二重积分横竖扫线，Q20 原题预设与同值换序', async ({ page }) => {
      const lab = await openLab(page, 'double-integral-slices', 'math.mock.302.q20')
      await expect(lab.locator('[data-lab-mode]')).toHaveAttribute('data-lab-mode', 'review')
      await expect(lab.locator('[data-slice-direction]')).toHaveAttribute('data-slice-direction', 'vertical')
      await button(lab, '横穿（先 x 后 y）').press('Enter')
      await expect(lab.locator('[data-slice-direction]')).toHaveAttribute('data-slice-direction', 'horizontal')
      await button(lab, 'y = 1/4').click()
      await expect(summary(lab)).toContainText('固定 y = 1/4，从 1/16 穿到 1/2')
      await expect(summary(lab)).toContainText('两种次序的积分都等于 3/10')
      await expect(lab.locator('.lab-formula').filter({ hasText: /∫/ })).toHaveCount(2)
      await button(lab, '讲义例题').click()
      await expect(summary(lab)).toContainText('两种次序的积分都等于 1/6')
    })

    test('极坐标扫角拉半径并展示面积元', async ({ page }) => {
      const lab = await openLab(page, 'polar-area')
      await expect(summary(lab)).toContainText('单位圆盘的积分为 π/2')
      await review(lab)
      await button(lab, '扫到边界').click()
      await button(lab, '半径拉到边界').press('Enter')
      await expect(summary(lab)).toContainText('90° = π/2，半径 2')
      await expect(summary(lab)).toContainText('r² = 4')
      await expect(summary(lab)).toContainText('第一象限四分之一圆盘的积分为 2π')
      await expect(lab.getByRole('img', { name: '微小扇形面积元的放大图' })).toBeVisible()
    })

    test('拉格朗日两种相切位置且必须找齐四点', async ({ page }) => {
      const lab = await openLab(page, 'lagrange-tangency')
      await button(lab, '贴到相切处 c = 2').click()
      await expect(summary(lab)).toContainText('梯度同向共线，最小值是 2')
      await review(lab)
      const points = lab.getByRole('group', { name: '四个极值点' }).getByRole('button')
      await expect(points).toHaveCount(4)
      await points.nth(0).press('Enter')
      await expect(summary(lab)).toContainText('同向共线')
      await points.nth(1).click()
      await expect(summary(lab)).toContainText('反向共线')
      await expect(summary(lab)).toContainText('2 / 4')
      await points.nth(2).click()
      await points.nth(3).press('Space')
      await expect(summary(lab)).toContainText('已点全 4 个极值点')
      await expect(summary(lab)).toContainText('同号两点取最大 1/√2，异号两点取最小 −1/√2')
    })

    test('矩阵任意一格的行列运算与 AB、BA', async ({ page }) => {
      const lab = await openLab(page, 'matrix-row-column')
      await review(lab)
      await button(lab, '第 1 行第 2 列').press('Enter')
      await expect(summary(lab)).toContainText('1 × 0 = 0，2 × 3 = 6，相加得 6')
      await button(lab, 'BA').click()
      await button(lab, '第 2 行第 2 列').click()
      await expect(summary(lab)).toContainText('1 × 2 = 2，3 × 1 = 3，相加得 5')
      await expect(button(lab, '第 2 行第 2 列')).toHaveAttribute('aria-pressed', 'true')
    })

    test('特征向量的 1 倍与 3 倍，Q16 连续作用 5 次', async ({ page }) => {
      const lab = await openLab(page, 'eigenvector')
      await review(lab, 'math.l2.q14')
      await button(lab, '(1, -2)').click()
      await expect(summary(lab)).toContainText('倍率 1，这是特征方向')
      await button(lab, '(1, 0)').press('Enter')
      await expect(summary(lab)).toContainText('倍率 3，这是特征方向')
      await lab.getByRole('slider', { name: '方向角（度）' }).press('ArrowRight')
      await expect(summary(lab)).toContainText('倍率 约')
      await lab.getByLabel('原题预设').selectOption('math.l2.q16')
      await button(lab, '(1, 1)').click()
      await lab.getByRole('slider', { name: '连续作用次数 k' }).press('End')
      await expect(summary(lab)).toContainText('倍率 243，这是特征方向')
    })

    test('贝叶斯树从 5,000 件缩小到 286 件', async ({ page }) => {
      const lab = await openLab(page, 'bayes-tree')
      await review(lab)
      await expect(summary(lab)).toContainText('坏件 100，其中 90 标红。好件 4,900，其中 196 标红。分母 5,000')
      const condition = lab.getByRole('checkbox', { name: '只看标红（缩小样本空间）' })
      await condition.press('Space')
      await expect(condition).toBeChecked()
      await expect(summary(lab)).toContainText('分母 286：90/286 = 45/143')
      await expect(lab.locator('svg[role="img"]')).toHaveClass(/bayes-filtered/)
      await button(lab, '重置实验').click()
      await expect(condition).not.toBeChecked()
    })

    test('联合密度的端点、条件均值与事件两段概率', async ({ page }) => {
      const lab = await openLab(page, 'joint-density', 'math.mock.301.q22')
      await button(lab, 'x = 1/2').click()
      await expect(summary(lab)).toContainText('条件期望 1/4')
      await lab.getByRole('checkbox', { name: '叠加事件 X + Y < 1' }).check()
      await expect(lab.locator('[data-event-divider]')).toHaveCount(1)
      await expect(summary(lab)).toContainText('左段概率 1/4，右段概率 1/4，合计 1/2')
      for (const value of ['−1/4', '0', '1']) {
        await button(lab, 'x = ' + value).click()
        await expect(summary(lab)).toContainText(/边缘密度.{0,10}0/u)
      }
    })

    test('三棵破题树的 Q1、Q14、Q15 和 Q22 三类解', async ({ page }) => {
      const lab = await openLab(page, 'method-flows')
      const click = async (...names: string[]) => { for (const name of names) await button(lab, name).press('Enter') }
      await click('极限', '代入得到 0/0', '用平方差约分')
      await expect(summary(lab)).toContainText('极限为 6')
      await expect(lab.getByRole('link', { name: '打开第 1 关 Q1原题' })).toHaveAttribute('href', /^#\/practice\/math.l1\/math.l1.q1\b/)
      await click('积分', '外面有内层的导数', '换元并更换上下限')
      await expect(summary(lab)).toContainText('积分为 15/4')
      await expect(lab.getByRole('link', { name: '打开第 1 关 Q14原题' })).toBeVisible()
      await click('积分', '一次因子乘指数', '对 x 求导，分部积分')
      await expect(summary(lab)).toContainText('积分为 1')
      await expect(lab.getByRole('link', { name: '打开第 1 关 Q15原题' })).toBeVisible()
      for (const [branches, result] of [
        [['a ≠ 0'], '唯一解'],
        [['a = 0', 'b ≠ 3'], '无解'],
        [['a = 0', 'b = 3'], '无穷多解'],
      ] as const) {
        await click('线代', '第二、三式减第一式', '用第二行的两倍消去 y', ...branches)
        await expect(summary(lab)).toContainText(result)
        await expect(lab.getByRole('link', { name: '打开数二 Q22原题' })).toBeVisible()
      }
    })

    test('闭三角形先查驻点，再查三边和全部极值点', async ({ page }) => {
      const lab = await openLab(page, 'triangle-extrema', 'math.mock.302.q18')
      await expect(button(lab, '底边 y=0')).toBeDisabled()
      await button(lab, /检查驻点/).press('Enter')
      await expect(summary(lab)).toContainText('(1/2, 1) 落在三角形区域外')
      for (const edge of [/底边 y=0/, /左边 x=0/, /斜边 x\+y=1/]) await button(lab, edge).click()
      await expect(summary(lab)).toContainText('全区域最大值 9/8，仅在 (1/4, 3/4) 取得')
      await expect(summary(lab)).toContainText('最小值 0，在 (0, 0)、(1, 0) 取得')
    })
  })
}
