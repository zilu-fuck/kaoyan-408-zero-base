import { readFileSync } from 'node:fs';
import { getProgress, jump, startPaper, studyIndex, submit } from './exam-helpers';
import { checkLayout, checkThemeContrast, expect, navigate, screenshot, test } from './fixtures';

const annotations: typeof import('../../content/annotations/cs-visuals.json') =
  JSON.parse(readFileSync(new URL('../../content/annotations/cs-visuals.json', import.meta.url), 'utf8'));

test('408 讲义目录和 12 个静态实验入口覆盖全部 17 个讲义挂载点', async ({ page }) => {
  await navigate(page, '#/lectures/cs.pre/cs.pre.pre04');
  const menu = page.getByRole('navigation', { name: '讲义目录' });
  const group = menu.locator('.outline-subject').filter({ has: page.getByRole('heading', { name: '计算机 408 讲义' }) });
  await expect(group.locator('.book-group')).toHaveCount(7);
  await expect(group.getByRole('link', { name: '查公式与算法模板' })).toHaveAttribute('href', '#/lectures/source/cs.ref');

  const { lessons } = await studyIndex();
  for (const entry of annotations.cs) {
    for (const { documentId, lessonId } of entry.lectures) {
      await test.step(lessonId + ' · ' + entry.id, async () => {
        await navigate(page, '#/lectures/' + documentId + '/' + lessonId);
        const lesson = lessons.find(item => item.id === lessonId)!;
        await expect(page.getByRole('heading', { name: lesson.title, exact: true, level: 1 })).toBeVisible();
        const slot = page.locator('[data-cs-lab="' + entry.id + '"]');
        await expect(slot).toHaveCount(1);
        await expect(slot.getByText(entry.title, { exact: true })).toBeVisible();
      });
    }
  }
});

test('408 卷一 Q44 交卷后挂载实验入口，回查链接直达 X02', async ({ page }) => {
  await startPaper(page, '408-1');
  await jump(page, 'cs.mock.1.q44');
  const slot = page.locator('[data-cs-lab="cs-vm-cache-translation"]');
  await expect(slot).toHaveCount(0);
  const teacher = page.locator('.shell-tutor-button');
  await expect(teacher).toBeDisabled();
  const attempt = Object.values((await getProgress(page)).attempts).find(item => item.owner === 'cs.mock.1')!;
  await navigate(page);
  await expect(teacher).toBeDisabled();
  await navigate(page, '#/exam/408-1/' + attempt.id + '/cs.mock.1.q44');
  await submit(page);
  await expect(slot).toBeVisible();
  await expect(teacher).toBeEnabled();
  await page.getByText('完整解析', { exact: true }).click();
  await page.getByRole('link', { name: 'X02', exact: true }).click();
  await expect(page).toHaveURL(/#\/lectures\/cs\.cross\/cs\.cross\.x02$/);
  await expect(slot).toBeVisible();
});

test('408 C 代码和 ASCII 文本图在窄屏浅色及深色主题中可读', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 820 });
  for (const theme of ['light', 'dark'] as const) {
    await navigate(page, '#/lectures/cs.ref/cs.ref.ref05');
    if (theme === 'dark') await page.getByRole('button', { name: '切换深色主题' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const code = page.locator('pre code.language-c').first();
    await expect(code).toContainText('Node *reverse');
    await expect(code).toBeVisible();
    await expect(code).toHaveCSS('font-family', /monospace/);
    await expect(code.locator('..')).toHaveCSS('overflow-x', 'auto');
    await checkLayout(page);
    await checkThemeContrast(page);
    if (theme === 'dark') await screenshot(page, '408-c-code-360-dark.png', code.locator('..'));

    await navigate(page, '#/lectures/cs.pre/cs.pre.pre01');
    await page.getByRole('button', { name: '全文展开', exact: true }).click();
    const textDiagram = page.locator('pre code.language-text').first();
    await expect(textDiagram).toContainText('CPU寄存器与运算器');
    await expect(textDiagram).toBeVisible();
    await checkLayout(page);
  }
});
