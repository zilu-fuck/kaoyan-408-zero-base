import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test as base, type Locator, type Page } from '@playwright/test';

const loopback = new Set(['127.0.0.1', 'localhost']);
export const test = base.extend<{ offlineAudit: void }>({
  baseURL: async ({}, use) => {
    const origin = process.env.KAOYAN_E2E_ORIGIN;
    if (!origin) throw new Error('生产测试服务没有提供本机地址。');
    await use(origin);
  },
  offlineAudit: [async ({ context }, use) => {
    const failures: string[] = [];
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (loopback.has(url.hostname) && (url.protocol === 'http:' || url.protocol === 'https:')) {
        await route.continue();
      } else {
        failures.push(`非本机请求 ${url.href}`);
        await route.abort('blockedbyclient');
      }
    });
    await context.routeWebSocket('**/*', async connection => {
      const url = new URL(connection.url());
      if (loopback.has(url.hostname)) {
        connection.connectToServer();
      } else {
        failures.push('非本机 WebSocket ' + url.href);
        await connection.close({ code: 1008, reason: '仅允许本机连接' });
      }
    });
    context.on('response', response => {
      if (response.status() >= 400) failures.push(`${response.status()} ${response.url()}`);
    });
    context.on('console', message => {
      if (message.type() === 'error') failures.push(`控制台 ${message.text()}`);
    });
    context.on('weberror', error => { failures.push(`页面异常 ${error.error().message}`); });
    await use();
    expect(failures, '离线请求、资源状态和控制台').toEqual([]);
  }, { auto: true }],
});

export { expect };

export async function navigate(page: Page, hash = '#/') {
  await page.goto('/' + hash);
  await expect(page.getByRole('navigation', { name: '学习模块' })).toBeVisible();
}

export async function openLab(page: Page, id: string, questionId?: string) {
  await navigate(page, `#/lectures/lab/${id}${questionId ? '/' + questionId : ''}`);
  const lab = page.locator(`[data-math-lab="${id}"]`);
  await expect(lab).toBeVisible();
  await expect(lab.locator('svg[role="img"]').first()).toBeVisible();
  return lab;
}

export async function checkLayout(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('.katex-error')).toHaveCount(0);
  const dimensions = await page.evaluate(() => ({ width: window.innerWidth, pageWidth: document.documentElement.scrollWidth }));
  expect(dimensions.pageWidth, `页面宽 ${dimensions.pageWidth}，窗口宽 ${dimensions.width}，${page.url()}`).toBeLessThanOrEqual(dimensions.width + 1);
  await expect(page.locator('main')).not.toContainText('\uFFFD');
}

export async function checkThemeContrast(page: Page) {
  const ratios = await page.evaluate(() => {
    const theme = getComputedStyle(document.documentElement);
    function luminance(name: string) {
      const hex = theme.getPropertyValue(name).trim();
      if (!/^#[\da-f]{6}$/i.test(hex)) throw new Error('主题颜色格式无效 ' + name);
      const components = [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255);
      const [red, green, blue] = components.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    }
    return [
      ['--ink', '--paper'], ['--ink', '--surface'], ['--muted', '--paper'], ['--muted', '--surface'],
      ['--accent', '--surface'], ['--on-accent', '--accent'],
    ].map(([foreground, background]) => {
      const levels = [luminance(foreground), luminance(background)];
      return { foreground, background, ratio: (Math.max(...levels) + 0.05) / (Math.min(...levels) + 0.05) };
    });
  });
  for (const { foreground, background, ratio } of ratios) {
    expect(ratio, foreground + ' / ' + background + ' 对比度').toBeGreaterThanOrEqual(4.5);
  }
}

export async function screenshot(page: Page, name: string, locator?: Locator, target: 'generated' | 'artifacts' = 'generated') {
  const directory = target === 'artifacts'
    ? join(process.cwd(), 'artifacts')
    : join(process.cwd(), 'generated', 'e2e-screenshots');
  await mkdir(directory, { recursive: true });
  const options = { path: join(directory, name), animations: 'disabled' as const };
  await page.evaluate(() => document.fonts.ready);
  if (locator) await locator.screenshot(options);
  else await page.screenshot(options);
}
