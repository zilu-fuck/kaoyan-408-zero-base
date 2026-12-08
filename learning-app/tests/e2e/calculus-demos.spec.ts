import type { Locator, Page } from '@playwright/test';
import { checkLayout, expect, navigate, screenshot, test } from './fixtures';

const play = '▶ 播放演示';
const pause = '⏸ 暂停';
const demos = {
  taylor: { id: 'taylor-approx', lesson: 'math.calc-up.s05', tab: '泰勒多项式贴近曲线',
    alternateLesson: 'math.calc-down.s07', alternateTab: '幂级数收敛半径' },
  mvt: { id: 'mean-value-theorem', lesson: 'math.calc-up.s08', tab: '平行尺找切点',
    alternateLesson: 'math.calc-up.s03', alternateTab: '电梯穿过地面' },
  arc: { id: 'arc-and-inverse-trig', lesson: 'math.calc-up.s12', tab: '勾股折线逼近弧长',
    alternateLesson: 'math.hs.s05', alternateTab: '反三角只留一段照镜子' },
  ode: { id: 'ode-slope-field', lesson: 'math.calc-up.s13', tab: '一阶斜率场水流',
    alternateLesson: 'math.calc-up.s14', alternateTab: '二阶特征根三种解曲线' },
} as const;
type Demo = typeof demos[keyof typeof demos];

const button = (lab: Locator, name: string) => lab.getByRole('button', { name, exact: true });
const tab = (lab: Locator, name: string) => lab.getByRole('tab', { name, exact: true });
const frame = (lab: Locator) => lab.locator('svg[data-demo-frame]');

async function openDemo(page: Page, demo: Demo, alternate = false) {
  await navigate(page, '#/lectures/' + (alternate ? demo.alternateLesson : demo.lesson));
  const lab = page.locator(`[data-math-lab="${demo.id}"]`);
  await expect(frame(lab)).toBeVisible();
  await expect(tab(lab, alternate ? demo.alternateTab : demo.tab)).toHaveAttribute('aria-selected', 'true');
  await expect(button(lab, '原题演练')).toHaveCount(0);
  return lab;
}

async function checkDemoLayout(lab: Locator) {
  await checkLayout(lab.page());
  const formulas = lab.locator('.lab-formula');
  await expect(formulas.first()).toBeVisible();
  expect(await formulas.evaluateAll(elements => elements.filter(element =>
    element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1,
  ).map(element => element.querySelector('annotation')?.textContent))).toEqual([]);
}

async function checkPlayback(lab: Locator) {
  const page = lab.page();
  const initial = await frame(lab).getAttribute('data-demo-frame');
  expect(initial).not.toBeNull();
  const startButton = button(lab, play);
  await expect(startButton).toHaveAttribute('aria-pressed', 'false');
  expect(await startButton.evaluate(element => element.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  await page.clock.runFor(1100);
  await expect(frame(lab)).toHaveAttribute('data-demo-frame', initial!);

  await startButton.click();
  await expect(button(lab, pause)).toHaveAttribute('aria-pressed', 'true');
  await page.clock.runFor(1100);
  await expect(frame(lab)).not.toHaveAttribute('data-demo-frame', initial!);
  await button(lab, pause).click();
  const paused = await frame(lab).getAttribute('data-demo-frame');
  await page.clock.runFor(1100);
  await expect(frame(lab)).toHaveAttribute('data-demo-frame', paused!);
}

for (const width of [360, 768, 1440]) {
  for (const theme of ['light', 'dark']) {
    test(`高数四个演示在 ${width}px ${theme} 主题可操作且公式无滚动条`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1020 });
      await page.clock.install();
      const taylor = await openDemo(page, demos.taylor);
      if (theme === 'dark') await page.getByRole('button', { name: '切换深色主题' }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));

      await test.step('泰勒阶数、换函数与收敛区间', async () => {
        await checkPlayback(taylor);
        await checkDemoLayout(taylor);
        await button(taylor, play).click();
        await button(taylor, 'eˣ').click();
        await expect(button(taylor, play)).toBeVisible();
        await expect(frame(taylor)).toHaveAttribute('data-demo-frame', '0');
        await button(taylor, '4 阶').click();
        await taylor.getByLabel('探针位置 x（数值）').fill('2.1');
        await expect(frame(taylor).getByText('x = 2.1')).toBeVisible();
        await checkDemoLayout(taylor);
        await expect(taylor.locator('.lab-taylor-polynomial')).toHaveCSS('transition-duration', '0s');
        await tab(taylor, demos.taylor.tab).press('ArrowRight');
        await expect(tab(taylor, demos.taylor.alternateTab)).toBeFocused();
        await button(taylor, 'N = 16').click();
        await expect(frame(taylor)).toHaveAttribute('data-demo-frame', '16');
        await checkDemoLayout(taylor);
      });

      await test.step('平行尺、水平尺与电梯', async () => {
        const mvt = await openDemo(page, demos.mvt);
        await checkPlayback(mvt);
        await checkDemoLayout(mvt);
        await tab(mvt, demos.mvt.tab).press('ArrowRight');
        await expect(tab(mvt, '两端同高找平顶')).toBeFocused();
        await mvt.getByLabel('横尺高度 y（数值）').fill('3');
        await expect(frame(mvt)).toHaveAttribute('data-mvt-highlight', 'summit');
        await checkDemoLayout(mvt);
        await tab(mvt, '两端同高找平顶').press('End');
        await expect(tab(mvt, demos.mvt.alternateTab)).toHaveAttribute('aria-selected', 'true');
        await mvt.getByLabel('电梯位置 x（数值）').fill('0.682');
        await expect(frame(mvt)).toHaveAttribute('data-mvt-highlight', 'ground');
        await checkDemoLayout(mvt);
      });

      await test.step('勾股放大图与两种反三角翻折', async () => {
        const arc = await openDemo(page, demos.arc);
        await checkPlayback(arc);
        await button(arc, '16 段').click();
        await expect(arc.locator('[data-lab-summary]')).toContainText('2.9573');
        await checkDemoLayout(arc);
        await tab(arc, demos.arc.tab).press('ArrowRight');
        await expect(tab(arc, demos.arc.alternateTab)).toBeFocused();
        await checkDemoLayout(arc);
        await button(arc, 'arccos').click();
        await arc.getByLabel('翻折进度（%）（数值）').fill('100');
        await expect(frame(arc)).toHaveAttribute('data-demo-frame', '100');
        await checkDemoLayout(arc);
      });

      await test.step('改变纸船高度与三种特征根', async () => {
        const ode = await openDemo(page, demos.ode);
        await checkPlayback(ode);
        await button(ode, play).click();
        await ode.getByRole('group', { name: '起点高度' }).getByRole('button', { name: '-1', exact: true }).click();
        await expect(button(ode, play)).toBeVisible();
        await expect(frame(ode)).toHaveAttribute('data-demo-frame', '0.00');
        await checkDemoLayout(ode);
        await tab(ode, demos.ode.tab).press('ArrowRight');
        await expect(tab(ode, demos.ode.alternateTab)).toBeFocused();
        for (const [name, rootLabel] of [['不等实根', 'Δ > 0'], ['相等重根', 'Δ = 0'], ['共轭复根', 'Δ < 0']]) {
          await button(ode, name).click();
          await expect(frame(ode).getByText(rootLabel, { exact: true })).toBeVisible();
          await checkDemoLayout(ode);
        }
      });
    });
  }
}

test('八个讲义入口打开与课节相符的页签并保持静止', async ({ page }) => {
  await page.clock.install();
  for (const demo of Object.values(demos)) {
    for (const alternate of [false, true]) {
      const lab = await openDemo(page, demo, alternate);
      const initial = await frame(lab).getAttribute('data-demo-frame');
      await page.clock.runFor(1100);
      await expect(frame(lab)).toHaveAttribute('data-demo-frame', initial!);
      await expect(button(lab, play)).toBeVisible();
    }
  }
});

async function finishAndRestart(lab: Locator, start: string, end: string, duration: number,
  highlight?: { time: number; value: string }) {
  await expect(frame(lab)).toHaveAttribute('data-demo-frame', start);
  await button(lab, play).click();
  if (highlight) {
    await lab.page().clock.runFor(highlight.time);
    await expect(frame(lab)).toHaveAttribute('data-mvt-highlight', highlight.value);
  }
  await lab.page().clock.runFor(duration - (highlight?.time ?? 0));
  await expect(frame(lab)).toHaveAttribute('data-demo-frame', end);
  await expect(button(lab, play)).toBeVisible();
  await button(lab, play).click();
  await expect(frame(lab)).toHaveAttribute('data-demo-frame', start);
  await button(lab, pause).click();
}

test('九个页签按顺序播放，关键点显亮，到末帧停下并从头重播', async ({ page }) => {
  await page.clock.install();
  const taylor = await openDemo(page, demos.taylor);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await finishAndRestart(taylor, '1', '7', 3300);
  await tab(taylor, demos.taylor.alternateTab).click();
  await finishAndRestart(taylor, '1', '16', 4400);

  const mvt = await openDemo(page, demos.mvt);
  await finishAndRestart(mvt, '0.000', '3.000', 5400, { time: 2340, value: 'parallel' });
  await tab(mvt, '两端同高找平顶').click();
  await finishAndRestart(mvt, '0.750', '3.000', 4100);
  await tab(mvt, demos.mvt.alternateTab).click();
  await finishAndRestart(mvt, '0.000', '1.000', 5200, { time: 3020, value: 'ground' });

  const arc = await openDemo(page, demos.arc);
  await finishAndRestart(arc, '1', '16', 3200);
  await tab(arc, demos.arc.alternateTab).click();
  await finishAndRestart(arc, '0', '100', 4600);

  const ode = await openDemo(page, demos.ode);
  await finishAndRestart(ode, '0.00', '4.00', 5400);
  await tab(ode, demos.ode.alternateTab).click();
  await button(ode, '共轭复根').click();
  await finishAndRestart(ode, '0.00', '6.00', 5400);
});

test.describe('浅色验收截图', () => {
  test.use({ deviceScaleFactor: 2 });

  test('记录四张高数图解', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1600 });
    const taylor = await openDemo(page, demos.taylor);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await button(taylor, '3 阶').click();
    await taylor.getByLabel('探针位置 x（数值）').fill('2.2');
    await taylor.getByLabel('探针位置 x（数值）').press('Enter');
    await expect(frame(taylor)).toHaveAttribute('data-demo-frame', '3');
    await screenshot(page, '15-demo-taylor-approx.png', taylor, 'artifacts');

    const mvt = await openDemo(page, demos.mvt);
    await mvt.getByLabel('探针位置 x（数值）').fill('1.5');
    await mvt.getByLabel('探针位置 x（数值）').press('Enter');
    await expect(frame(mvt)).toHaveAttribute('data-mvt-highlight', 'parallel');
    await screenshot(page, '16-demo-mean-value-theorem.png', mvt, 'artifacts');

    const arc = await openDemo(page, demos.arc);
    await button(arc, '4 段').click();
    await expect(frame(arc)).toHaveAttribute('data-demo-frame', '4');
    await screenshot(page, '17-demo-arc-inverse-trig.png', arc, 'artifacts');

    const ode = await openDemo(page, demos.ode);
    await ode.getByLabel('纸船位置 x（数值）').fill('2.5');
    await ode.getByLabel('纸船位置 x（数值）').press('Enter');
    await expect(frame(ode)).toHaveAttribute('data-demo-frame', '2.50');
    await screenshot(page, '18-demo-ode-slope-field.png', ode, 'artifacts');
  });
});
