import type { Locator, Page } from '@playwright/test';
import { checkLayout, expect, navigate, screenshot, test } from './fixtures';

const play = '▶ 播放演示';
const pause = '⏸ 暂停';
const gradient = 'gradient-and-green';
const fourier = 'fourier-waves';
const linear = 'linear-geometry';
const probability = 'prob-expectation-mle';
const tabs = {
  gradient: '偏导与梯度', green: '格林公式',
  determinant: '行列式看面积', dependence: '线性相关看共线', quadratic: '二次型看等高线',
  discrete: '离散分布', expectation: '期望与方差', mle: '最大似然找峰',
};

const button = (lab: Locator, name: string) => lab.getByRole('button', { name, exact: true });
const tab = (lab: Locator, name: string) => lab.getByRole('tab', { name, exact: true });
const frame = (lab: Locator) => lab.locator('svg[data-demo-frame]');

async function openDemo(page: Page, id: string, lesson: string, line: number, initialTab?: string) {
  await navigate(page, '#/lectures/' + lesson);
  await expect(page.locator(`.lecture-heading[data-lesson-line="${line}"]`)).toBeVisible();
  const lab = page.locator(`[data-math-lab="${id}"]`);
  await expect(frame(lab)).toBeVisible();
  if (initialTab) await expect(tab(lab, initialTab)).toHaveAttribute('aria-selected', 'true');
  await expect(button(lab, '原题演练')).toHaveCount(0);
  return lab;
}

async function setNumber(lab: Locator, label: string, value: string) {
  const input = lab.getByRole('spinbutton', { name: `${label}（数值）`, exact: true });
  await input.fill(value);
  await input.press('Enter');
}

async function checkDemoLayout(lab: Locator) {
  const page = lab.page();
  await checkLayout(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  const formulas = lab.locator('.lab-formula');
  await expect(formulas.first()).toBeVisible();
  expect(await formulas.evaluateAll(rows => rows.filter(row =>
    row.scrollWidth > row.clientWidth || row.scrollHeight > row.clientHeight + 1,
  ).map(row => row.querySelector('annotation')?.textContent))).toEqual([]);
}

async function checkPlayback(lab: Locator) {
  const page = lab.page();
  const initial = await frame(lab).getAttribute('data-demo-frame');
  expect(initial).not.toBeNull();
  await expect(button(lab, play)).toHaveAttribute('aria-pressed', 'false');
  await page.clock.runFor(1550);
  await expect(frame(lab)).toHaveAttribute('data-demo-frame', initial!);
  await button(lab, play).click();
  await expect(button(lab, pause)).toHaveAttribute('aria-pressed', 'true');
  await page.clock.runFor(1550);
  await expect(frame(lab)).not.toHaveAttribute('data-demo-frame', initial!);
  await button(lab, pause).click();
  const stopped = await frame(lab).getAttribute('data-demo-frame');
  expect(stopped).not.toBeNull();
  await page.clock.runFor(1550);
  await expect(frame(lab)).toHaveAttribute('data-demo-frame', stopped!);
}

for (const width of [360, 768, 1440]) {
  for (const theme of ['light', 'dark']) {
    test(`四个进阶演示在 ${width}px ${theme} 主题下能切换、播放且公式不滚动`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1020 });
      if (theme === 'light') await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.clock.install();
      const slopes = await openDemo(page, gradient, 'math.calc-down.s01', 11, tabs.gradient);
      if (theme === 'dark') await page.getByRole('button', { name: '切换深色主题' }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));

      await test.step('对准梯度、键盘切换到格林、查看两种方格', async () => {
        await checkPlayback(slopes);
        await button(slopes, '对准梯度（63°）').click();
        await expect(frame(slopes)).toHaveAttribute('data-gradient-peak', 'true');
        await checkDemoLayout(slopes);
        await button(slopes, play).click();
        await tab(slopes, tabs.gradient).press('ArrowRight');
        await expect(tab(slopes, tabs.green)).toHaveAttribute('aria-selected', 'true');
        await expect(button(slopes, play)).toBeVisible();
        await button(slopes, '3×3').click();
        await button(slopes, '找共用边').click();
        await expect(frame(slopes)).toHaveAttribute('data-demo-frame', '1');
        await expect(frame(slopes)).toHaveAttribute('data-grid-size', '3');
        await expect(frame(slopes).locator('.lab-green-paired')).toHaveCount(12);
        await button(slopes, '抵消内边').click();
        await expect(frame(slopes)).toHaveAttribute('data-demo-frame', '2');
        await checkDemoLayout(slopes);
        await openDemo(page, gradient, 'math.calc-down.s02', 108, tabs.gradient);
        const boundary = await openDemo(page, gradient, 'math.calc-down.s10', 996, tabs.green);
        await expect(frame(boundary)).toHaveAttribute('data-grid-size', '2');
        await checkDemoLayout(boundary);
      });

      await test.step('叠加正弦并开关最后一项波形', async () => {
        const waves = await openDemo(page, fourier, 'math.calc-down.s08', 771);
        await expect(button(waves, '1 项')).toHaveAttribute('aria-pressed', 'true');
        await checkPlayback(waves);
        await button(waves, '8 项').click();
        await expect(frame(waves)).toHaveAttribute('data-demo-frame', '8');
        const latest = waves.getByRole('checkbox', { name: '显示最后一项波形' });
        await expect(frame(waves).locator('.lab-fourier-contribution')).toHaveCount(2);
        await latest.uncheck();
        await expect(frame(waves).locator('.lab-fourier-contribution')).toHaveCount(0);
        await checkDemoLayout(waves);
      });

      await test.step('镜像翻面、两箭头共线、二次型切到水槽和马鞍', async () => {
        const geometry = await openDemo(page, linear, 'math.linear.s01', 5, tabs.determinant);
        await checkPlayback(geometry);
        await button(geometry, '镜像翻转').click();
        await setNumber(geometry, '变形进度 t', '0.5');
        await expect(frame(geometry)).toHaveAttribute('data-linear-state', 'collapsed');
        await setNumber(geometry, '变形进度 t', '1');
        await expect(frame(geometry)).toHaveAttribute('data-linear-state', 'reversed');
        await checkDemoLayout(geometry);
        await tab(geometry, tabs.dependence).click();
        await expect(tab(geometry, tabs.dependence)).toHaveAttribute('aria-selected', 'true');
        const vectors = await openDemo(page, linear, 'math.linear.s04', 300, tabs.dependence);
        await setNumber(vectors, '两根箭头的夹角 α（度）', '0');
        await expect(frame(vectors)).toHaveAttribute('data-linear-state', 'collinear');
        await checkDemoLayout(vectors);
        const contours = await openDemo(page, linear, 'math.linear.s07', 553, tabs.quadratic);
        await expect(frame(contours)).toHaveAttribute('data-linear-state', 'positive-definite');
        await button(contours, '不定（马鞍）').click();
        await expect(frame(contours)).toHaveAttribute('data-linear-state', 'indefinite');
        await setNumber(contours, 'λ₂', '0');
        await expect(frame(contours)).toHaveAttribute('data-linear-state', 'positive-semidefinite');
        await checkDemoLayout(contours);
      });

      await test.step('切换离散分布、移动砝码、探针经过最大似然峰顶', async () => {
        const bars = await openDemo(page, probability, 'math.prob.s02', 112, tabs.discrete);
        await checkPlayback(bars);
        await button(bars, '泊松分布').click();
        await setNumber(bars, '平均次数 λ', '3');
        await expect(frame(bars)).toHaveAttribute('data-prob-modes', '2,3');
        await expect(frame(bars)).toHaveAttribute('data-prob-mean', '3.000');
        await bars.getByText('查看各柱概率', { exact: true }).click();
        await expect(bars.getByRole('table')).toBeVisible();
        await checkDemoLayout(bars);
        const balance = await openDemo(page, probability, 'math.prob.s05', 427, tabs.expectation);
        await expect(frame(balance)).toHaveAttribute('data-expectation-variance', '0.500');
        await button(balance, '往两头散开').click();
        await expect(frame(balance)).toHaveAttribute('data-expectation-mean', '3.000');
        await expect(frame(balance)).toHaveAttribute('data-expectation-variance', '4.500');
        await setNumber(balance, '右侧砝码位置 x₃', '5');
        await expect(frame(balance)).toHaveAttribute('data-expectation-mean', '2.750');
        await checkDemoLayout(balance);
        await tab(balance, tabs.mle).click();
        await expect(tab(balance, tabs.mle)).toHaveAttribute('aria-selected', 'true');
        const hill = await openDemo(page, probability, 'math.prob.s08', 741, tabs.mle);
        await setNumber(hill, '正面概率 p', '0.70');
        await expect(frame(hill)).toHaveAttribute('data-mle-side', 'summit');
        await setNumber(hill, '正面概率 p', '0.95');
        await expect(frame(hill)).toHaveAttribute('data-mle-side', 'downhill');
        await checkDemoLayout(hill);
      });
    });
  }
}

async function finishAndRestart(lab: Locator, start: string, end: string,
  highlight?: { after: number; attribute: string; value: string }) {
  const page = lab.page();
  await button(lab, play).click();
  await expect(frame(lab)).toHaveAttribute('data-demo-frame', start);
  if (highlight) {
    await page.clock.runFor(highlight.after);
    await expect(frame(lab)).toHaveAttribute(highlight.attribute, highlight.value);
  }
  await page.clock.runFor(7600 - (highlight?.after ?? 0));
  await expect(frame(lab)).toHaveAttribute('data-demo-frame', end);
  await expect(button(lab, play)).toBeVisible();
  await button(lab, play).click();
  await expect(frame(lab)).toHaveAttribute('data-demo-frame', start);
  await button(lab, pause).click();
}

test('减少动态效果时仍可逐步播放，九种演示在末帧自动停止并从头重播', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install();
  const slopes = await openDemo(page, gradient, 'math.calc-down.s01', 11, tabs.gradient);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await finishAndRestart(slopes, '0.0', '360.0', { after: 1700, attribute: 'data-gradient-peak', value: 'true' });
  await tab(slopes, tabs.green).click();
  await finishAndRestart(slopes, '0', '3', { after: 1600, attribute: 'data-demo-frame', value: '1' });

  const waves = await openDemo(page, fourier, 'math.calc-down.s08', 771);
  expect(await waves.locator('.lab-fourier-sum').evaluate(path => getComputedStyle(path).transitionDuration)).toBe('0s');
  await finishAndRestart(waves, '1', '15', { after: 2900, attribute: 'data-demo-frame', value: '5' });

  const geometry = await openDemo(page, linear, 'math.linear.s01', 5, tabs.determinant);
  await finishAndRestart(geometry, '0.00', '1.00');
  await tab(geometry, tabs.dependence).click();
  await finishAndRestart(geometry, '75.0', '0.0');
  await tab(geometry, tabs.quadratic).click();
  await finishAndRestart(geometry, '2.00,2.00', '2.00,-1.50', {
    after: 2800, attribute: 'data-linear-state', value: 'positive-semidefinite',
  });

  const stats = await openDemo(page, probability, 'math.prob.s02', 112, tabs.discrete);
  await finishAndRestart(stats, '0.100', '0.900');
  await tab(stats, tabs.expectation).click();
  await finishAndRestart(stats, '2.000/4.000/0.250', '0.000/6.000/0.500', {
    after: 3200, attribute: 'data-expectation-variance', value: '4.500',
  });
  await tab(stats, tabs.mle).click();
  await finishAndRestart(stats, '0.100', '0.900', { after: 4000, attribute: 'data-mle-side', value: 'summit' });
});

test('数二在偏导课也能打开梯度演示', async ({ page }) => {
  await navigate(page);
  await page.getByLabel('备考卷种').selectOption('302+204');
  await openDemo(page, gradient, 'math.calc-down.s01', 11, tabs.gradient);
});

test.describe('浅色验收截图', () => {
  test.use({ deviceScaleFactor: 2 });

  test('记录四张进阶数学图解', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1600 });
    const slopes = await openDemo(page, gradient, 'math.calc-down.s02', 108, tabs.gradient);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await button(slopes, '对准梯度（63°）').click();
    await expect(frame(slopes)).toHaveAttribute('data-gradient-peak', 'true');
    await screenshot(page, '19-demo-gradient-green.png', slopes, 'artifacts');

    const waves = await openDemo(page, fourier, 'math.calc-down.s08', 771);
    await button(waves, '8 项').click();
    await expect(frame(waves)).toHaveAttribute('data-demo-frame', '8');
    await screenshot(page, '20-demo-fourier-waves.png', waves, 'artifacts');

    const contours = await openDemo(page, linear, 'math.linear.s07', 553, tabs.quadratic);
    await button(contours, '不定（马鞍）').click();
    await expect(frame(contours)).toHaveAttribute('data-linear-state', 'indefinite');
    await screenshot(page, '21-demo-linear-geometry.png', contours, 'artifacts');

    const hill = await openDemo(page, probability, 'math.prob.s08', 741, tabs.mle);
    await setNumber(hill, '正面概率 p', '0.70');
    await expect(frame(hill)).toHaveAttribute('data-mle-side', 'summit');
    await screenshot(page, '22-demo-prob-expectation-mle.png', hill, 'artifacts');
  });
});
