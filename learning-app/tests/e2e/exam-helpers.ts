import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import type { Collection, Progress, StudyIndex } from '../../src/types/index.ts';
import { expect, navigate } from './fixtures';

export const storageKey = 'kaoyan-learning-progress-v1';
export const papers = [
  { code: '301', owner: 'math.mock.301', minutes: 180 },
  { code: '302', owner: 'math.mock.302', minutes: 180 },
  { code: '201', owner: 'en.mock.201', minutes: 180 },
  { code: '204', owner: 'en.mock.204', minutes: 180 },
  { code: 'math-diag', owner: 'math.diag', minutes: 45 },
  { code: 'en-diag', owner: 'en.diag', minutes: 45 },
  { code: 'cs-diag', owner: 'cs.diag', minutes: 45 },
  { code: '408-1', owner: 'cs.mock.1', minutes: 180 },
  { code: '408-2', owner: 'cs.mock.2', minutes: 180 },
] as const;

export async function readDist<T>(id: string): Promise<T> {
  return JSON.parse(await readFile(join(process.cwd(), 'dist', 'data', id + '.json'), 'utf8'));
}

export async function studyIndex() { return readDist<StudyIndex>('index'); }

export async function startOpenPaper(page: Page) {
  await page.getByRole('button', { name: '开始计时', exact: true }).click();
  await expect(page.locator('.exam-live .question-card')).toBeVisible();
}

export async function startPaper(page: Page, code: string) {
  await navigate(page, '#/exam/' + code);
  await startOpenPaper(page);
}

export function questionCard(page: Page) { return page.locator('.question-card'); }

export async function jump(page: Page, questionId: string) {
  const sheet = page.locator('.answer-sheet');
  if (await sheet.getAttribute('open') === null) await sheet.locator('summary').click();
  const link = sheet.locator('a[href$="/' + questionId + '"]');
  await link.click();
  await expect(questionCard(page)).toHaveAttribute('id', 'question-' + questionId);
}

export async function submit(page: Page) {
  await page.getByRole('button', { name: '交卷', exact: true }).click();
  await page.getByRole('button', { name: '确认交卷', exact: true }).click();
  await expect(page.locator('.report-overview')).toBeVisible();
}

export async function showScore(page: Page, earned: number, maximum: number) {
  await expect(page.locator('.report-overview h2')).toHaveText(earned + ' / ' + maximum + ' 分');
}

export async function getProgress(page: Page): Promise<Progress> {
  const raw = await page.evaluate(key => localStorage.getItem(key), storageKey);
  if (!raw) throw new Error('浏览器本次尚未保存进度');
  return JSON.parse(raw);
}

export async function getCollection(code: string): Promise<Collection> {
  const index = await studyIndex();
  const collection = index.collections.find(entry => entry.code === code);
  if (!collection) throw new Error('找不到试卷 ' + code);
  return collection;
}

export async function importFile(page: Page, content: string) {
  await page.getByLabel('选择存档文件').setInputFiles({
    name: 'learning-progress.json',
    mimeType: 'application/json',
    buffer: Buffer.from(content),
  });
}

export async function saveRubric(page: Page) {
  await page.getByRole('button', { name: '保存本题自评', exact: true }).click();
  await expect(page.getByRole('heading', { name: '逐项自评', exact: true })).toHaveCount(0);
}

export async function earnMaxRubric(page: Page) {
  for (const option of await page.locator('.criterion-row select:enabled').all()) {
    const maximum = await option.locator('option').last().getAttribute('value');
    if (maximum === null) throw new Error('找不到采分上限');
    await option.selectOption(maximum);
  }
  for (const box of await page.locator('.criterion-row input[type=checkbox]:enabled').all()) await box.check();
}
