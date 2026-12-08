import type { Locator } from '@playwright/test';
import { jump, questionCard, startPaper } from './exam-helpers';
import { checkLayout, expect, navigate, screenshot, test } from './fixtures';

const inlineMath = '.katex:not(.katex-display .katex), .tutor-math:not(.tutor-math-block)';
const scrollRows = '.math-scroll, .tutor-math-block, .arcade-math-tex, .lab-formula, .cs-formula';
const displayMath = scrollRows + ', .katex-display';
const samples = [
  { route: '#/lectures/math.hs.s02', caption: '裂项' },
  { route: '#/lectures/math.calc-up.s04', caption: '极限与洛必达' },
  { route: '#/lectures/math.calc-up.s01', caption: '分段函数的选行规则' },
  { route: '#/lectures/math.calc-up.s02', caption: '分段函数的多行公式' },
];
const wideRow = Array(8).fill('123456789').join(' & ');
const tutorReply = [
  '先看行内的 $\\dfrac{1}{2}$，再看 $\\lim\\limits_{x\\to0}\\dfrac{\\sin x}{x}=1$。',
  '把第二个式子写在独立的一行。',
  '$$\n\\int_0^1 \\dfrac{1}{1+x}\\,dx=\\ln 2\n$$',
  '$$\n\\sum_{k=1}^{n}\\dfrac{1}{k(k+1)}=1-\\dfrac{1}{n+1}\n$$',
  '最后看一个很宽的矩阵。',
  ['$$', '\\begin{bmatrix}', wideRow, '\\\\', wideRow, '\\end{bmatrix}', '$$'].join('\n'),
].join('\n\n');

async function checkFormulaLayout(content: Locator, { wideRows = 0, requireDisplay = true } = {}) {
  await expect(content.locator(inlineMath).first()).toBeVisible();
  if (requireDisplay) await expect(content.locator(displayMath).first()).toBeVisible();
  await content.page().evaluate(() => document.fonts.ready);
  const layout = await content.evaluate((container, { inline, displays, scrollers }) => {
    const inlineErrors: unknown[] = [];
    for (const formula of container.querySelectorAll<HTMLElement>(inline)) {
      if (!formula.checkVisibility()) continue;
      const { overflowX, overflowY } = getComputedStyle(formula);
      if (overflowX !== 'visible' || overflowY !== 'visible') {
        inlineErrors.push({ formula: formula.querySelector('annotation')?.textContent, overflowX, overflowY });
      }
      const line = formula.closest('p, li, td, th');
      if (line && formula.querySelector('.katex-html :is(.mfrac, .op-limits, .large-op)')) {
        const { fontSize, lineHeight } = getComputedStyle(line);
        const rhythm = parseFloat(lineHeight) / parseFloat(fontSize);
        if (rhythm < 2.05) inlineErrors.push({ formula: formula.querySelector('annotation')?.textContent, rhythm });
      }
    }

    const displayErrors: unknown[] = [];
    let oversize = 0;
    for (const row of container.querySelectorAll<HTMLElement>(displays)) {
      if (!row.checkVisibility()) continue;
      const { overflowX, overflowY, scrollbarWidth } = getComputedStyle(row);
      const owner = row.matches('.katex-display') ? row.closest(scrollers) : null;
      const details = { formula: row.querySelector('annotation')?.textContent, classes: row.className };
      if (row.scrollHeight > row.clientHeight + 1 || overflowY === 'auto' || overflowY === 'scroll') {
        displayErrors.push({ ...details, height: row.clientHeight, scrollHeight: row.scrollHeight, overflowY });
      }
      if (owner ? overflowX !== 'visible' || overflowY !== 'visible'
        : overflowX !== 'auto' || overflowY !== 'hidden' || scrollbarWidth !== 'thin') {
        displayErrors.push({ ...details, overflowX, overflowY, scrollbarWidth });
      }
      if (row.scrollWidth > row.clientWidth + 1) {
        if (!owner) oversize++;
        else if (owner.scrollWidth <= owner.clientWidth + 1) {
          displayErrors.push({ ...details, width: row.clientWidth, scrollWidth: row.scrollWidth });
        }
      }
    }
    return { inlineErrors, displayErrors, oversize };
  }, { inline: inlineMath, displays: displayMath, scrollers: scrollRows });

  expect(layout.inlineErrors).toEqual([]);
  expect(layout.displayErrors).toEqual([]);
  expect(layout.oversize).toBe(wideRows);
}

for (const width of [360, 768, 1440]) {
  for (const theme of ['light', 'dark']) {
    test('公式滚动条 · ' + width + 'px · ' + theme, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 360 ? 850 : 1050 });
      await page.addInitScript(reply => {
        localStorage.setItem('kaoyan-tutor-v1', JSON.stringify({
          settings: { mode: 'offline' },
          messages: [{ role: 'assistant', content: reply }],
        }));
      }, tutorReply);
      await navigate(page, samples[0].route);
      if (theme === 'dark') await page.getByRole('button', { name: '切换深色主题' }).click();

      for (const { route, caption } of samples) {
        await test.step(caption, async () => {
          if (route !== samples[0].route) await navigate(page, route);
          await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
          await page.getByRole('button', { name: '全文展开', exact: true }).click();
          const content = page.locator('.lecture-content');
          await expect(content.locator('.katex-html .mfrac').first()).toBeVisible();
          await checkFormulaLayout(content);
          await checkLayout(page);
          if (route === samples[0].route && width === 1440 && theme === 'light') {
            const solved = content.locator('.step-example').filter({ hasText: '画掉中间项' });
            await screenshot(page, '09-math-zero-scrollbars-light.png', solved, 'artifacts');
          }
        });
      }

      await test.step('随身老师', async () => {
        await page.getByRole('button', { name: '问老师', exact: true }).click();
        const reply = page.getByRole('dialog', { name: '随身老师' }).locator('.tutor-reply');
        await expect(reply.locator('.tutor-math-block')).toHaveCount(3);
        await expect(reply.locator('.tutor-math:not(.tutor-math-block)')).toHaveCount(2);
        await checkFormulaLayout(reply, { wideRows: 1 });
        await checkLayout(page);
        const wide = reply.locator('.tutor-math-block').last();
        const start = await wide.evaluate(element => {
          const body = element.querySelector('.katex-html > .katex-base')!;
          return { left: body.getBoundingClientRect().left - element.getBoundingClientRect().left, scroll: element.scrollLeft };
        });
        expect(start.left).toBeGreaterThanOrEqual(-1);
        expect(start.scroll).toBe(0);
        await wide.focus();
        await expect(wide).toBeFocused();
        await wide.press('ArrowRight');
        await expect.poll(() => wide.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
        const end = await wide.evaluate(element => {
          element.scrollLeft = element.scrollWidth;
          const body = element.querySelector('.katex-html > .katex-base')!;
          return body.getBoundingClientRect().right - element.getBoundingClientRect().right;
        });
        expect(end).toBeLessThanOrEqual(1);
      });
    });
  }
}

test('超宽行内式独占一行，放宽页面后回到原来的段落', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 850 });
  await navigate(page, '#/lectures/source/math.mock.302');
  const anchor = page.locator('.raw-doc p').filter({ hasText: '并写出全部取值点' });
  const wide = anchor.getByRole('region', { name: '可横向滚动的公式' });
  await expect(wide).toHaveCount(1);
  await checkFormulaLayout(anchor, { wideRows: 1 });
  await checkLayout(page);
  await wide.press('ArrowRight');
  await expect.poll(() => wide.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);

  await page.setViewportSize({ width: 1440, height: 1050 });
  await expect(wide).toHaveCount(0);
  await expect(anchor.locator('.katex')).toHaveCount(5);
  await expect(anchor).toContainText('答案按');
  await checkLayout(page);
});

test('360px 实际练习、错题求助、考场与数学拆弹的公式无竖向滚动', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 900 });
  await page.addInitScript(() => {
    if (!localStorage.getItem('kaoyan-tutor-v1')) {
      localStorage.setItem('kaoyan-tutor-v1', JSON.stringify({ settings: { mode: 'offline' }, messages: [] }));
    }
  });

  await test.step('练习题干和解析', async () => {
    await navigate(page, '#/practice/math.l1/math.l1.q4');
    await checkFormulaLayout(questionCard(page), { requireDisplay: false });
    await page.getByLabel('你的作答').fill('把右侧函数值当成两侧的极限。');
    await page.getByRole('button', { name: '核对并保存作答' }).click();
    await expect(page.getByRole('button', { name: '重新独立做题' })).toBeVisible();
    await page.getByRole('button', { name: '避坑与图解' }).click();
    await checkFormulaLayout(page.locator('.practice-reveal'), { requireDisplay: false });
    await checkLayout(page);
    await page.getByRole('combobox', { name: '错因', exact: true }).selectOption('条件漏读');
    await page.getByLabel('第一处卡点').fill('漏看左侧区间。');
    await page.getByRole('button', { name: '记到错题本' }).click();
    await expect(page.getByText('已记录', { exact: true })).toBeVisible();
  });

  await test.step('错题本求助', async () => {
    await navigate(page, '#/mistakes');
    await page.getByRole('button', { name: '问老师这题' }).click();
    const reply = page.getByRole('dialog', { name: '随身老师' }).locator('.tutor-reply').last();
    await checkFormulaLayout(reply, { requireDisplay: false });
    await checkLayout(page);
    await page.getByRole('button', { name: '关闭老师抽屉' }).click();
  });

  await test.step('数学拆弹', async () => {
    await navigate(page, '#/arcade/math/1?play=single');
    const methods: Record<string, string> = { Q1: 'factor', Q2: 'conjugate', Q3: 'trig-limit', Q11: 'verify-lhopital' };
    const board = page.locator('[data-math-card]');
    await board.getByRole('button', { name: '舒缓模式' }).click();
    const card = await board.getAttribute('data-math-card') ?? '';
    expect(Object.hasOwn(methods, card)).toBe(true);
    await board.locator('[data-math-method="' + methods[card] + '"]').click();
    await expect(board.locator('[data-math-result] .katex').first()).toBeVisible();
    await checkFormulaLayout(board);
    await checkLayout(page);
  });

  await test.step('考场', async () => {
    await startPaper(page, '302');
    await jump(page, 'math.mock.302.q1');
    await checkFormulaLayout(questionCard(page), { requireDisplay: false });
    await checkLayout(page);
  });
});

test.describe('双倍显示比例', () => {
  // 1440 physical pixels at 200% give a 720 CSS pixel reading viewport.
  test.use({ viewport: { width: 720, height: 525 }, deviceScaleFactor: 2 });

  test('按 200% 的阅读宽度与像素密度显示完整分式', async ({ page }) => {
    await navigate(page, '#/lectures/math.hs.s02');
    await page.getByRole('button', { name: '全文展开', exact: true }).click();
    expect(await page.evaluate(() => [innerWidth, devicePixelRatio])).toEqual([720, 2]);
    await checkFormulaLayout(page.locator('.lecture-content'));
    await checkLayout(page);
  });
});
