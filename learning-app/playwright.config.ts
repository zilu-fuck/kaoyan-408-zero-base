import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: ['app.spec.ts', 'tutor.spec.ts', 'cs-slots.spec.ts', 'cs408.spec.ts', 'arcade.spec.ts'],
  globalSetup: './tests/e2e/production-server.ts',
  outputDir: './generated/e2e-results',
  timeout: 60_000,
  expect: { timeout: 8_000 },
  fullyParallel: true,
  workers: 2,
  reporter: 'list',
  use: {
    channel: 'msedge',
    headless: true,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    contextOptions: { reducedMotion: 'reduce' },
    serviceWorkers: 'block',
    launchOptions: { args: ['--no-proxy-server', '--disable-background-networking'] },
    trace: 'retain-on-failure',
  },
});
