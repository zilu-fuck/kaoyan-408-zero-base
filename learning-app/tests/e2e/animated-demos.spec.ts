import type { Locator, Page } from '@playwright/test';
import { checkLayout, expect, navigate, openLab, screenshot, test } from './fixtures';

const mathPlay = '▶ 播放演示';
const csPlay = '▶ 自动演示';
const pause = '⏸ 暂停';

async function openDemo(page: Page, lesson: string, id: string) {
  await navigate(page, '#/lectures/' + lesson);
  const lab = page.locator(`[data-math-lab="${id}"], [data-cs-lab="${id}"]`);
  await expect(lab).toBeVisible();
  await expect(lab.getByRole('img').first()).toBeVisible();
  return lab;
}

function button(lab: Locator, name: string) {
  return lab.getByRole('button', { name, exact: true });
}

async function checkDemoLayout(lab: Locator) {
  await checkLayout(lab.page());
  const formulas = lab.locator('.lab-formula, .cs-formula');
  await expect(formulas.first()).toBeVisible();
  const overflowing = await formulas.evaluateAll(elements => elements.flatMap(element =>
    element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1
      ? [element.querySelector('annotation')?.textContent] : [],
  ));
  expect(overflowing).toEqual([]);
}

async function checkPlayback(lab: Locator, playLabel = mathPlay, frameAttribute = 'data-demo-frame') {
  const page = lab.page();
  const frame = lab.locator('svg[' + frameAttribute + ']');
  const initial = await frame.getAttribute(frameAttribute);
  expect(initial).not.toBeNull();
  const play = button(lab, playLabel);
  await expect(play).toHaveAttribute('aria-pressed', 'false');
  expect(await play.evaluate(element => element.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  await page.clock.runFor(1000);
  await expect(frame).toHaveAttribute(frameAttribute, initial!);

  await play.click();
  const pauseButton = button(lab, pause);
  await expect(pauseButton).toHaveAttribute('aria-pressed', 'true');
  await page.clock.runFor(1020);
  await expect(frame).not.toHaveAttribute(frameAttribute, initial!);
  await pauseButton.click();
  const stopped = await frame.getAttribute(frameAttribute);
  await page.clock.runFor(1100);
  await expect(frame).toHaveAttribute(frameAttribute, stopped!);
  await expect(play).toHaveAttribute('aria-pressed', 'false');
}

for (const width of [360, 768, 1440]) {
  for (const theme of ['light', 'dark']) {
    test(`新动画在 ${width}px · ${theme} 下可播放、可切换且公式无滚动条`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1020 });
      await page.clock.install();
      const sequence = await openDemo(page, 'math.hs.s06', 'sequence-series');
      if (theme === 'dark') await page.getByRole('button', { name: '切换深色主题' }).click();
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

      await test.step('数列、折半与错位相减', async () => {
        await expect(button(sequence, '讲义例题')).toHaveAttribute('aria-pressed', 'true');
        await expect(button(sequence, '原题演练')).toHaveCount(0);
        await checkPlayback(sequence);
        await checkDemoLayout(sequence);
        await sequence.getByRole('tab', { name: '等差阶梯配对' }).press('End');
        await expect(sequence.getByRole('tab', { name: '错位相减消项' })).toHaveAttribute('aria-selected', 'true');
        await sequence.getByLabel('演示步数（数值）').fill('5');
        await expect(sequence.locator('[data-lab-summary]')).toContainText('98');
        await checkDemoLayout(sequence);
        await sequence.getByRole('tab', { name: '错位相减消项' }).press('ArrowLeft');
        await expect(sequence.getByRole('tab', { name: '等比折半面积' })).toBeFocused();
        await sequence.getByLabel('演示步数（数值）').fill('8');
        await expect(sequence.locator('[data-lab-summary]')).toContainText('0.0039');
        await checkDemoLayout(sequence);
      });

      await test.step('指数对数镜像与曲线切线', async () => {
        const curve = await openDemo(page, 'math.hs.s03', 'curve-geometry');
        await checkPlayback(curve);
        await button(curve, '底数 1/2').click();
        await expect(button(curve, '底数 1/2')).toHaveAttribute('aria-pressed', 'true');
        await checkDemoLayout(curve);
        await curve.getByRole('tab', { name: '指对数照镜子' }).press('ArrowRight');
        await expect(curve.getByRole('tab', { name: '切线小车爬山' })).toHaveAttribute('aria-selected', 'true');
        await curve.getByLabel('小车位置 x（数值）').fill('0');
        await expect(curve.locator('[data-lab-summary]')).toContainText('拐点');
        await checkDemoLayout(curve);
      });

      await test.step('正态面积与抽样柱图', async () => {
        const prob = await openDemo(page, 'math.prob.s03', 'prob-chart-anim');
        await checkPlayback(prob);
        await prob.getByRole('checkbox', { name: '2σ（95.4%）' }).check();
        await prob.getByLabel('标准差 σ（数值）').fill('0.5');
        await expect(prob.locator('[data-area-sigma="1"]')).toHaveAttribute('opacity', '1');
        await expect(prob.locator('[data-area-sigma="2"]')).toHaveAttribute('opacity', '1');
        await checkDemoLayout(prob);
        await prob.getByRole('tab', { name: '正态钟形变形' }).press('End');
        await expect(prob.getByRole('tab', { name: '抽样柱图长出钟形曲线' })).toHaveAttribute('aria-selected', 'true');
        await button(prob, '500 组').click();
        await expect(prob.locator('[data-demo-frame]')).toHaveAttribute('data-demo-frame', '500');
        await checkDemoLayout(prob);
      });

      await test.step('快排、插入与冒泡对照', async () => {
        const sorting = await openDemo(page, 'cs.ds.ds15', 'cs-sorting-bars');
        await checkPlayback(sorting, csPlay, 'data-sorting-step');
        await checkDemoLayout(sorting);
        await sorting.getByRole('tab', { name: '快排一趟挖坑' }).press('ArrowRight');
        await expect(sorting.getByRole('tab', { name: '插入排序逐格挪位' })).toHaveAttribute('aria-selected', 'true');
        await button(sorting, '下一步').click();
        await checkDemoLayout(sorting);
        await button(sorting, '冒泡对照').click();
        await expect(button(sorting, '冒泡对照')).toHaveAttribute('aria-pressed', 'true');
        await checkDemoLayout(sorting);
      });
    });
  }
}

test('同一个图解从不同讲义入口打开对应演示', async ({ page }) => {
  const alternates = [
    ['math.calc-down.s06', 'sequence-series', '等比折半面积'],
    ['math.calc-up.s07', 'curve-geometry', '切线小车爬山'],
    ['math.prob.s06', 'prob-chart-anim', '抽样柱图长出钟形曲线'],
    ['cs.ds.ds14', 'cs-sorting-bars', '插入排序逐格挪位'],
  ] as const;
  for (const [lesson, id, tab] of alternates) {
    const lab = await openDemo(page, lesson, id);
    await expect(lab.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true');
  }
});

test('图表和柱状条遵循系统减少动态效果的偏好', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const prob = await openDemo(page, 'math.prob.s06', 'prob-chart-anim');
  const bar = prob.locator('.lab-demo-hist-bar').first();
  await expect(bar).toHaveCSS('transition-duration', '0.36s');
  const sorting = await openDemo(page, 'cs.ds.ds15', 'cs-sorting-bars');
  const sortingBar = sorting.locator('.cs-sort-bar').first();
  await expect(sortingBar).toHaveCSS('transition-property', 'transform, fill, opacity, stroke');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(sortingBar).toHaveCSS('transition-duration', '0s');
  await expect(sortingBar).toHaveCSS('transition-property', 'none');
  const reduced = await openDemo(page, 'math.prob.s06', 'prob-chart-anim');
  await expect(reduced.locator('.lab-demo-hist-bar').first()).toHaveCSS('transition-duration', '0s');
});

test('原有单位圆和指针实验手动操作暂停，播完可以重来', async ({ page }) => {
  await page.clock.install();
  const unit = await openLab(page, 'unit-circle');
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  const angle = unit.getByLabel('角度 θ（度）（数值）');
  await expect(angle).toHaveValue('30');
  await button(unit, mathPlay).click();
  await expect(button(unit, pause)).toBeVisible();
  await page.clock.runFor(520);
  await expect(angle).not.toHaveValue('30');
  await angle.fill('120');
  await expect(button(unit, mathPlay)).toBeVisible();
  await page.clock.runFor(500);
  await expect(angle).toHaveValue('120');
  await angle.fill('359');
  await button(unit, mathPlay).click();
  await page.clock.runFor(260);
  await expect(angle).toHaveValue('360');
  await expect(button(unit, mathPlay)).toBeVisible();
  await button(unit, mathPlay).click();
  await expect(angle).toHaveValue('0');
  await expect(button(unit, pause)).toBeVisible();

  const pointer = await openDemo(page, 'cs.pre.pre04', 'cs-pointers');
  const summary = pointer.locator('[data-cs-summary]');
  await expect(summary).toContainText('准备插入 S');
  const start = await summary.textContent();
  await button(pointer, csPlay).click();
  await expect(button(pointer, pause)).toBeVisible();
  await page.clock.runFor(910);
  await expect(summary).not.toHaveText(start!);
  await button(pointer, pause).click();
  const stopped = await summary.textContent();
  await page.clock.runFor(1000);
  await expect(summary).toHaveText(stopped!);
  await button(pointer, csPlay).click();
  await page.clock.runFor(910);
  await expect(button(pointer, '下一步')).toBeDisabled();
  await expect(button(pointer, csPlay)).toBeVisible();
  await button(pointer, csPlay).click();
  await expect(summary).toHaveText(start!);
  await expect(button(pointer, pause)).toBeVisible();
  await page.clock.runFor(910);
  await expect(summary).toHaveText(stopped!);
  await button(pointer, '重置实验').click();
  await expect(summary).toHaveText(start!);
  await page.clock.runFor(1000);
  await expect(summary).toHaveText(start!);

  const remounted = await openLab(page, 'unit-circle');
  await expect(remounted.getByLabel('角度 θ（度）（数值）')).toHaveValue('30');
  await expect(button(remounted, mathPlay)).toBeVisible();
});

test('快排两组数组分别落在实算结果，结束后重播', async ({ page }) => {
  await page.clock.install();
  const lab = await openDemo(page, 'cs.ds.ds15', 'cs-sorting-bars');
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  const frame = lab.locator('[data-sorting-array]');
  const next = button(lab, '下一步');
  const finish = async () => {
    for (let tick = 0; tick < 16 && await next.isEnabled(); tick++) {
      const previous = await frame.getAttribute('data-sorting-step');
      await page.clock.runFor(900);
      await expect(frame).not.toHaveAttribute('data-sorting-step', previous!);
    }
    await expect(next).toBeDisabled();
    await expect(button(lab, csPlay)).toBeVisible();
    await expect(frame).toHaveAttribute('data-sorting-pivot-index', '2');
  };
  await button(lab, csPlay).click();
  await expect(button(lab, pause)).toBeVisible();
  await finish();
  await expect(frame).toHaveAttribute('data-sorting-array', '3,2,5,7,8');
  await button(lab, csPlay).click();
  await expect(frame).toHaveAttribute('data-sorting-step', '0');
  await expect(frame).toHaveAttribute('data-sorting-array', '5,8,2,7,3');
  await button(lab, '另一组数组').click();
  await expect(button(lab, csPlay)).toBeVisible();
  await expect(frame).toHaveAttribute('data-sorting-array', '5,3,8,2,7');
  await button(lab, csPlay).click();
  await expect(button(lab, pause)).toBeVisible();
  await finish();
  await expect(frame).toHaveAttribute('data-sorting-array', '2,3,5,8,7');
});

test('记录四个浅色图解的验收截图', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1170 });
  const sequence = await openDemo(page, 'math.hs.s06', 'sequence-series');
  await sequence.getByLabel('配对进度（%）（数值）').fill('100');
  await expect(sequence.locator('[data-demo-frame]')).toHaveAttribute('data-demo-frame', '100');
  await screenshot(page, '11-demo-sequence-series.png', sequence, 'artifacts');

  const curve = await openDemo(page, 'math.hs.s03', 'curve-geometry');
  await curve.getByLabel('指数点 t（数值）').fill('0');
  await expect(curve.locator('[data-demo-frame]')).toHaveAttribute('data-demo-frame', '0.00');
  await screenshot(page, '12-demo-curve-geometry.png', curve, 'artifacts');

  const prob = await openDemo(page, 'math.prob.s06', 'prob-chart-anim');
  await button(prob, '500 组').click();
  await expect(prob.locator('[data-demo-frame]')).toHaveAttribute('data-demo-frame', '500');
  await screenshot(page, '13-demo-prob-chart.png', prob, 'artifacts');

  const sorting = await openDemo(page, 'cs.ds.ds15', 'cs-sorting-bars');
  await button(sorting, '下一步').click();
  await button(sorting, '下一步').click();
  await button(sorting, '下一步').click();
  await expect(sorting.locator('[data-sorting-step]')).toHaveAttribute('data-sorting-step', '3');
  await screenshot(page, '14-demo-cs-sorting-bars.png', sorting, 'artifacts');
});
