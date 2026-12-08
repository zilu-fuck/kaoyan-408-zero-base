import { readFileSync } from 'node:fs';
import { getProgress, jump, startPaper, studyIndex, submit } from './exam-helpers';
import { checkLayout, checkThemeContrast, expect, navigate, screenshot, test } from './fixtures';

const annotations: typeof import('../../content/annotations/cs-visuals.json') =
  JSON.parse(readFileSync(new URL('../../content/annotations/cs-visuals.json', import.meta.url), 'utf8'));
const demos = new Set([
  'cs-pointers', 'cs-circular-queue', 'cs-tree-mst-traversal', 'cs-hash-probing', 'cs-pipeline-hazards',
  'cs-vm-cache-translation', 'cs-cpu-scheduling-pv', 'cs-page-replacement', 'cs-tcp-congestion', 'cs-sorting-bars',
]);

test('408 讲义目录和 13 个实验入口覆盖全部 19 个讲义挂载点', async ({ page }) => {
  expect(annotations.cs).toHaveLength(13);
  expect(annotations.cs.flatMap(entry => entry.lectures)).toHaveLength(19);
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
        if (demos.has(entry.id)) {
          await expect(slot.getByRole('button', { name: '▶ 自动演示', exact: true })).toHaveAttribute('aria-pressed', 'false');
        }
        if (entry.id === 'cs-sorting-bars') {
          const initialTab = lessonId === 'cs.ds.ds15' ? '快排一趟挖坑' : '插入排序逐格挪位';
          await expect(slot.getByRole('tab', { name: initialTab })).toHaveAttribute('aria-selected', 'true');
        }
      });
    }
  }
});

test('408 自动演示依次走过循环队列回绕、调度时间片和拥塞回落', async ({ page }) => {
  await page.clock.install();
  const play = { name: '▶ 自动演示', exact: true };
  const pause = { name: '⏸ 暂停', exact: true };
  const next = { name: '下一步', exact: true };

  await test.step('循环队列填满、腾位后回绕', async () => {
    await navigate(page, '#/lectures/cs.ds/cs.ds.ds02');
    const lab = page.locator('[data-cs-lab="cs-circular-queue"]');
    const summary = lab.locator('[data-cs-summary]');
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    await lab.getByRole('button', play).click();
    await expect(lab.getByRole('button', pause)).toBeVisible();
    for (const count of [1, 2, 3, 4, 5, 4, 5]) {
      await page.clock.runFor(900);
      await expect(summary).toContainText(`队长 ${count}`);
    }
    await expect(summary).toContainText('rear 经过槽 5 回绕到槽 0');
    await expect(lab.getByRole('button', next)).toBeDisabled();
    await expect(lab.getByRole('button', play)).toBeVisible();
  });

  await test.step('CPU 调度高亮时间片，切到信号量时暂停', async () => {
    await navigate(page, '#/lectures/cs.os/cs.os.os04');
    const lab = page.locator('[data-cs-lab="cs-cpu-scheduling-pv"]');
    const summary = lab.locator('[data-cs-summary]');
    await lab.getByRole('button', { name: 'RR（时间片 2）', exact: true }).click();
    await lab.getByRole('button', play).click();
    await expect(lab.getByRole('button', pause)).toBeVisible();
    await page.clock.runFor(900);
    await expect(summary).toContainText('从 0 到 2');
    await lab.getByRole('tab', { name: 'CPU 调度' }).press('ArrowRight');
    await expect(lab.getByRole('tab', { name: 'PV 信号量' })).toHaveAttribute('aria-selected', 'true');
    await expect(lab.getByRole('button', play)).toBeVisible();
    const initial = await summary.textContent();
    await page.clock.runFor(1800);
    await expect(summary).toHaveText(initial!);
  });

  await test.step('拥塞窗口增长、快恢复后因超时回到 1', async () => {
    await navigate(page, '#/lectures/cs.net/cs.net.net10');
    const lab = page.locator('[data-cs-lab="cs-tcp-congestion"]');
    const summary = lab.locator('[data-cs-summary]');
    await lab.getByRole('button', play).click();
    await expect(lab.getByRole('button', pause)).toBeVisible();
    for (const [index, size] of [2, 4, 8, 9, 7, 4, 5, 1, 2].entries()) {
      await page.clock.runFor(900);
      await expect(summary).toContainText(`第 ${index + 1} 轮 · cwnd = ${size}`);
    }
    await expect(lab.getByRole('button', next)).toBeDisabled();
    await expect(lab.getByRole('button', play)).toBeVisible();
  });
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
