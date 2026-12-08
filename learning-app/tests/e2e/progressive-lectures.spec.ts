import type { Page } from '@playwright/test';
import { getProgress, storageKey, studyIndex } from './exam-helpers';
import { checkLayout, expect, navigate, screenshot, test } from './fixtures';

const functionLesson = '#/lectures/math.calc-up.s01';
const pointerLesson = '#/lectures/cs.pre/cs.pre.pre04';
const lecture = (page: Page) => page.locator('.lecture-content');
const groups = (page: Page, kind?: string) =>
  lecture(page).locator(kind ? `.lesson-reveal[data-lesson-group="${kind}"]` : '.lesson-reveal');
const button = (page: Page, name: string | RegExp) => lecture(page).getByRole('button', { name, exact: true });

test('试点讲义先给直觉，再按操作、题目、解答和避坑展开', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await navigate(page, functionLesson);
  await expect(lecture(page).getByRole('heading', { name: /函数怎样读/, level: 1 })).toBeVisible();
  await expect(button(page, '一步步学')).toHaveAttribute('aria-pressed', 'true');
  const brief = lecture(page).locator('.step-brief');
  await expect(brief).toContainText('两台算数机接起来');
  await expect(brief).toBeVisible();
  const exam = lecture(page).locator('details.step-examWeight, .step-examWeight details');
  await expect(exam).not.toHaveAttribute('open', '');
  await expect(exam.locator('summary')).toContainText(/5\s*分/u);

  const steps = groups(page, 'steps');
  const question = groups(page, 'question');
  const solutions = groups(page, 'solution');
  const pitfalls = groups(page, 'pitfalls');
  await expect(steps).toHaveCount(3);
  await expect(solutions).toHaveCount(4);
  await expect(lecture(page).locator('.lesson-reveal:not([hidden])')).toHaveCount(0);
  await expect(question).toHaveAttribute('hidden', 'until-found');
  const footer = lecture(page).locator('.lesson-actions');
  for (const name of ['标为读完', '标为已掌握', '这节吃力？问老师']) {
    await expect(footer.getByRole('button', { name, exact: true })).toBeEnabled();
  }
  await expect(footer.getByRole('heading', { name: '做一道同类题', exact: true })).toBeVisible();
  await expect(footer.locator('a[href^="#/practice/"]').first()).toBeVisible();
  await expect(footer.getByRole('link', { name: /下一节/ })).toBeVisible();
  const start = button(page, /看操作步骤/);
  expect((await start.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await screenshot(page, '08-progressive-lecture-light.png', undefined, 'artifacts');

  await exam.locator('summary').press('Enter');
  await expect(exam).toHaveAttribute('open', '');
  await expect(exam).toContainText('以后判断连续、求导');
  await exam.locator('summary').press('Enter');
  await start.click();
  await expect(steps.nth(0).getByText('第1步，找能放进去的数。', { exact: true })).toBeVisible();
  await expect(steps.nth(1)).toHaveAttribute('hidden', 'until-found');
  await button(page, '全文展开').click();
  await expect(button(page, '全文展开')).toHaveAttribute('aria-pressed', 'true');
  await expect(pitfalls.getByText('避坑', { exact: true })).toBeVisible();
  await expect(lecture(page).locator('.lesson-reveal[hidden]')).toHaveCount(0);
  await button(page, '一步步学').click();
  await expect(steps.nth(0).getByText('第1步，找能放进去的数。', { exact: true })).toBeVisible();
  await expect(steps.nth(1)).toHaveAttribute('hidden', 'until-found');
  await expect(pitfalls).toHaveAttribute('hidden', 'until-found');

  await button(page, /^下一步[：:]\s*第\s*2\s*步/u).click();
  await expect(steps.nth(1)).not.toHaveAttribute('hidden', 'until-found');
  await button(page, /^下一步[：:]\s*第\s*3\s*步/u).click();
  await button(page, /看例题题目/).click();
  await expect(question.getByText('题目', { exact: true })).toBeVisible();
  await expect(solutions.first()).toHaveAttribute('hidden', 'until-found');
  await expect(solutions.first().getByText('解答', { exact: true })).toBeHidden();

  await button(page, /一步步看解答|看解答第\s*1\s*步/u).click();
  await expect(solutions.first().getByText('找能输入的数', { exact: true })).toBeVisible();
  await expect(solutions.nth(1)).toHaveAttribute('hidden', 'until-found');
  for (const [index, label] of ['找换行的位置', '送入 2', '送入 5'].entries()) {
    await button(page, new RegExp(`看解答第\\s*${index + 2}\\s*步`, 'u')).click();
    await expect(solutions.nth(index + 1).getByText(label, { exact: true })).toBeVisible();
  }
  await expect(pitfalls).toHaveAttribute('hidden', 'until-found');
  await button(page, /看避坑红线/).click();
  await expect(pitfalls.getByText('避坑', { exact: true })).toBeVisible();
  await expect(brief).toBeVisible();
  await expect(question.getByText('题目', { exact: true })).toBeVisible();
  await button(page, '收起上一步').click();
  await expect(pitfalls).toHaveAttribute('hidden', 'until-found');
  await expect(solutions.last().getByText('送入 5', { exact: true })).toBeVisible();
  await button(page, '展开本节全部').click();
  await expect(pitfalls.getByText('避坑', { exact: true })).toBeVisible();
});

test('显式行号先展开再定位，刷新后按原稿行号恢复', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 480 });
  await navigate(page, functionLesson + '/l70');
  const target = lecture(page).locator('[id="l70"]');
  await expect(target).toHaveClass(/source-current-line/);
  await expect(target).toBeInViewport();
  await expect(groups(page, 'solution').nth(2)).toHaveAttribute('hidden', 'until-found');
  expect(await lecture(page).locator('[id^="l"]').evaluateAll(nodes => {
    const anchors = nodes.map(node => node.id).filter(id => /^l\d+$/u.test(id));
    return new Set(anchors).size === anchors.length;
  })).toBe(true);

  const savedAnchor = lecture(page).locator('[data-lesson-line="72"]');
  await savedAnchor.evaluate(node => window.scrollBy(0, node.getBoundingClientRect().top - 135));
  await expect.poll(async () => (await getProgress(page)).lessons['math.calc-up.s01']?.position).toBe(72);
  await page.evaluate(hash => history.replaceState(null, '', hash), functionLesson);
  await page.reload();
  await expect(button(page, '一步步学')).toHaveAttribute('aria-pressed', 'true');
  await expect(lecture(page).locator('[id="l72"]')).toBeInViewport();
  await expect(groups(page, 'solution').nth(2)).toHaveAttribute('hidden', 'until-found');

  // Line 23 was the example in the old edition and is a step paragraph today.
  await navigate(page, functionLesson + '/l23');
  await expect(lecture(page).locator('[id="l37"]')).toHaveClass(/source-current-line/);
  const { packId } = await studyIndex();
  await navigate(page, functionLesson + '/l23?pack=' + packId);
  await expect(lecture(page).locator('[id="l23"]')).toHaveClass(/source-current-line/);
});

test('旧版裂项存档回到新版题目，重新保存后使用新的原文行号', async ({ page }) => {
  const oldPack = 'e8ff271d42da395a4721aac7361aecbb923961ba08c4cc880ed796347638fd5e';
  const { packId } = await studyIndex();
  await page.setViewportSize({ width: 768, height: 540 });
  await page.addInitScript(({ key, pack }) => {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, JSON.stringify({ schemaVersion: 1, packId: pack, revision: 0,
      settings: { math: '301', english: '201', theme: 'light', startedOn: '2026-12-07', timeZone: 'Asia/Shanghai' },
      lessons: { 'math.hs.s02': { position: 50 } }, months: {}, reviews: {}, sentences: {}, attempts: {}, mistakes: {},
    }));
  }, { key: storageKey, pack: oldPack });
  await navigate(page, '#/lectures/math.hs.s02');
  await expect(groups(page, 'question').locator('#l108')).toBeInViewport();
  await expect(groups(page, 'solution').first()).toHaveAttribute('hidden', 'until-found');

  const line = lecture(page).locator('[data-lesson-line="112"]');
  await line.evaluate(node => window.scrollBy(0, node.getBoundingClientRect().top - 135));
  await expect.poll(async () => (await getProgress(page)).lessons['math.hs.s02']).toMatchObject({ position: 112, positionPackId: packId });
  await page.reload();
  await expect(line).toBeInViewport();
  expect((await getProgress(page)).packId).toBe(oldPack);
});

test('408 的旧讲义和原稿书签都跳到新版循环队列小节', async ({ page }) => {
  const { packId, lessons } = await studyIndex();
  const lesson = lessons.find(entry => entry.id === 'cs.ds.ds02')!;
  await navigate(page, '#/lectures/cs.ds/cs.ds.ds02/l42');
  const heading = lecture(page).locator('#l' + lesson.line);
  await expect(heading).toHaveClass(/source-current-line/);

  await navigate(page, '#/lectures/source/cs.ds?line=42');
  const rawHeading = page.locator('.raw-doc #l' + lesson.line);
  await expect(rawHeading).toHaveClass(/source-current-line/);
  await expect(rawHeading).toContainText('循环队列');

  await navigate(page, '#/lectures/cs.ds.ds02');
  const sourceLink = lecture(page).locator('.lecture-book-name');
  await expect(sourceLink).toHaveAttribute('href', '#/lectures/source/cs.ds?line=' + lesson.line + '&pack=' + packId);
  await sourceLink.click();
  await expect(rawHeading).toHaveClass(/source-current-line/);
});

test('浏览器触发 beforematch 时同步展开此前的步骤', async ({ page }) => {
  await navigate(page, functionLesson);
  const lastSolution = groups(page, 'solution').last();
  await expect(lastSolution).toHaveAttribute('hidden', 'until-found');
  const openedText = lecture(page).locator('[id="l98"]');
  await lastSolution.evaluate(element => {
    element.addEventListener('beforematch', event => {
      element.setAttribute('data-native-match', String(event.isTrusted));
    }, { once: true });
  });
  // Native fragment navigation also runs the reveal algorithm used by browser Find.
  // Restore the SPA route before its own beforematch listener updates React.
  await page.evaluate(() => {
    const route = location.hash;
    window.addEventListener('beforematch', () => {
      history.replaceState(null, '', route);
    }, { capture: true, once: true });
    window.addEventListener('hashchange', event => {
      event.stopImmediatePropagation();
    }, { capture: true, once: true });
    location.hash = '#l98';
  });
  await expect(lastSolution).toHaveAttribute('data-native-match', 'true');
  await expect(openedText).toBeInViewport();
  await expect(lecture(page).locator('.lesson-reveal[hidden]')).toHaveCount(1);
  await expect(groups(page, 'pitfalls')).toHaveAttribute('hidden', 'until-found');
  await expect(button(page, /看避坑红线/)).toBeVisible();
});

test('打印含折叠的步骤、解答、避坑和考情说明，返回仍在原进度', async ({ page }) => {
  await navigate(page, functionLesson);
  const steps = groups(page, 'steps');
  const pitfalls = groups(page, 'pitfalls');
  await button(page, /看操作步骤/).click();
  await expect(steps.last()).toHaveAttribute('hidden', 'until-found');
  await expect(pitfalls.getByText('避坑', { exact: true })).toBeHidden();
  await page.emulateMedia({ media: 'print' });
  await expect(steps.last().getByText('第3步，拿当前这台收到的数选行。', { exact: true })).toBeVisible();
  await expect(groups(page, 'solution').last().getByText('送入 5', { exact: true })).toBeVisible();
  await expect(pitfalls.getByText('避坑', { exact: true })).toBeVisible();
  await expect(lecture(page).locator('.step-examWeight').getByText(/以后判断连续/)).toBeVisible();
  await expect(button(page, '全文展开')).toBeHidden();
  const printed = await page.pdf({ format: 'A4' });
  expect(printed.subarray(0, 4).toString()).toBe('%PDF');
  await page.emulateMedia({ media: 'screen' });
  await expect(button(page, '一步步学')).toHaveAttribute('aria-pressed', 'true');
  await expect(steps.first().getByText('第1步，找能放进去的数。', { exact: true })).toBeVisible();
  await expect(steps.last()).toHaveAttribute('hidden', 'until-found');
  await expect(pitfalls.getByText('避坑', { exact: true })).toBeHidden();
});

test('PRE04 首屏实验只挂一份，变量与地址入口和直链可直接操作', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1540 });
  await navigate(page, pointerLesson);
  await expect(lecture(page).locator('.step-brief')).toContainText('柜门写着 100，柜里放着 7');
  await expect(groups(page, 'steps').first()).toHaveAttribute('hidden', 'until-found');
  const slot = page.locator('[data-cs-lab="cs-pointers"]');
  await expect(slot).toHaveCount(1);
  await expect(slot.getByRole('button', { name: '链表插入', exact: true })).toBeVisible();
  const variableView = slot.getByRole('button', { name: '变量与地址', exact: true });
  await button(page, /看变量与地址/).click();
  await expect(variableView).toHaveAttribute('aria-pressed', 'true');
  await expect(slot.getByRole('img', { name: '变量门牌、指针的值和解引用' })).toBeVisible();
  await slot.getByRole('button', { name: '下一步', exact: true }).press('Enter');
  await expect(slot.locator('[data-cs-summary]')).toContainText('*p = 19');
  await checkLayout(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await screenshot(page, '10-408-pre04-plain-light.png', undefined, 'artifacts');

  await navigate(page, '#/lectures/lab/cs-pointers');
  await expect(slot).toBeInViewport();
  await expect(page.locator('[id="lab-cs-pointers"]')).toHaveCount(1);
});

test('未展开的操作与完整例题仍可交给随身老师', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('kaoyan-tutor-v1', JSON.stringify({ settings: { mode: 'codex' }, messages: [] }));
  });
  await page.route('**/api/tutor/status', route => route.fulfill({ json: { ok: true,
    codexAvailable: true, codexCommandHint: 'codex.exe', defaultMode: 'codex' } }));
  await page.route('**/api/tutor/chat', route => route.fulfill({ json: {
    ok: true, mode: 'codex', reply: '先找第一台交出的数。' } }));
  await navigate(page, functionLesson);
  await expect(groups(page, 'question')).toHaveAttribute('hidden', 'until-found');
  const asked = page.waitForRequest('**/api/tutor/chat');
  await button(page, '这节吃力？问老师').click();
  expect((await asked).postDataJSON()).toMatchObject({ context: { activeLesson: {
    id: 'math.calc-up.s01',
    line: 3,
    brief: expect.stringContaining('两台算数机接起来'),
    examWeight: expect.stringMatching(/5\s*分选择、填空/u),
    steps: expect.stringContaining('拿当前这台收到的数选行'),
    example: expect.stringContaining('最后得到'),
  } } });
  await expect(page.getByRole('dialog', { name: '随身老师' })).toContainText('先找第一台交出的数。');
  await expect(groups(page, 'question')).toHaveAttribute('hidden', 'until-found');
});
