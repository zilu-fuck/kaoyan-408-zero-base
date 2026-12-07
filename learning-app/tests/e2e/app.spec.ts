import type { Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import type { Attempt, Collection, Progress, PromptPack, ReviewPack } from '../../src/types/index.ts';
import { expect, test, checkLayout, checkThemeContrast, navigate, openLab, screenshot } from './fixtures';
import { earnMaxRubric, getCollection, getProgress, importFile, jump, papers, questionCard, readDist, saveRubric, showScore, startOpenPaper, startPaper, storageKey, studyIndex, submit } from './exam-helpers';
import { registerMathCases } from './math-cases';

registerMathCases();

test('四种卷种组合，数二折叠数一章节，切回仍有进度', async ({ page }) => {
  await navigate(page);
  const track = page.getByLabel('备考卷种');
  for (const [math, english] of [['301', '201'], ['302', '204'], ['301', '204'], ['302', '201']]) {
    await track.selectOption(math + '+' + english);
    await expect(page.getByRole('link', { name: '数学 ' + math, exact: true })).toHaveAttribute('href', '#/exam/' + math);
    await expect(page.getByRole('link', { name: '英语 ' + english, exact: true })).toHaveAttribute('href', '#/exam/' + english);
    await page.reload();
    await expect(track).toHaveValue(math + '+' + english);
  }

  await track.selectOption('301+201');
  await navigate(page, '#/lectures/math.prob.s01');
  await page.getByRole('button', { name: '标为已掌握', exact: true }).click();
  await expect(page.getByRole('button', { name: '✓ 已掌握' })).toHaveAttribute('aria-pressed', 'true');
  const marked = (await getProgress(page)).lessons['math.prob.s01'];
  await navigate(page);
  await track.selectOption('302+204');
  await navigate(page, '#/lectures/math.calc-down.s05');
  const menu = page.getByRole('navigation', { name: '讲义目录' });
  const probability = menu.locator('.other-track').filter({ has: page.locator('summary', { hasText: '概率论与数理统计' }) });
  await expect(probability).toHaveCount(1);
  await expect(probability).not.toHaveAttribute('open', '');
  await expect(probability.getByText('概率论与数理统计', { exact: false })).toBeHidden();
  const specialized = menu.locator('.other-track').filter({ has: page.locator('summary', { hasText: '其他卷种 · 7 节' }) });
  await expect(specialized).not.toHaveAttribute('open', '');
  await expect(specialized.getByRole('link', { name: /幂级数的范围/ })).toBeHidden();

  await navigate(page, '#/lectures/formulas');
  const formulaFold = page.locator('main details.card.other-track')
    .filter({ has: page.getByText('数一专属公式 · 2 节', { exact: true }) });
  await expect(formulaFold).toHaveCount(1);
  await expect(formulaFold).not.toHaveAttribute('open', '');
  await expect(formulaFold.getByRole('heading', { name: '概率分布与数字特征', includeHidden: true })).toBeHidden();

  await navigate(page, '#/practice');
  const probabilityLevel = page.getByRole('heading', { name: '数学第 3 关 · 概率论', exact: true, includeHidden: true });
  const levelFold = page.locator('main details.card').filter({ has: probabilityLevel });
  await expect(levelFold).toHaveCount(1);
  await expect(levelFold).not.toHaveAttribute('open', '');
  await expect(probabilityLevel).toBeHidden();

  const lab = await openLab(page, 'polar-area');
  const angle = lab.getByRole('slider', { name: /扫角|角度/ }).first();
  const before = await angle.inputValue();
  await angle.press('Home');
  await angle.press('ArrowRight');
  await expect(angle).not.toHaveValue(before);
  await expect(lab.locator('[data-lab-summary]')).not.toBeEmpty();
  await page.reload();
  await expect(lab).toBeVisible();
  await navigate(page);
  await track.selectOption('301+201');
  await navigate(page, '#/lectures/math.prob.s01');
  await expect(page.getByRole('button', { name: '✓ 已掌握' })).toHaveAttribute('aria-pressed', 'true');
  const after = (await getProgress(page)).lessons['math.prob.s01'];
  expect([after.readAt, after.masteredAt]).toEqual([marked.readAt, marked.masteredAt]);
});

for (const width of [360, 768, 1440]) {
  for (const theme of ['light', 'dark'] as const) {
    test('视觉巡检 ' + width + 'px · ' + theme, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 360 ? 850 : 1000 });
      await navigate(page);
      await expect(page.getByRole('heading', { name: '学习驾驶舱', exact: true })).toBeVisible();
      if (theme === 'dark') await page.getByRole('button', { name: '切换深色主题' }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await checkThemeContrast(page);
      await checkLayout(page);
      if (width === 1440 && theme === 'light') await screenshot(page, '01-dashboard-light.png');

      await navigate(page, '#/lectures/formulas');
      await expect(page.getByRole('heading', { name: '公式墙', exact: true })).toBeVisible();
      await expect(page.locator('main .katex').first()).toBeVisible();
      await checkLayout(page);
      expect(await page.evaluate(() => Array.from(document.fonts).some(font => font.family.includes('KaTeX') && font.status === 'loaded'))).toBe(true);

      await navigate(page, '#/workshop/sentences/lecture/1');
      const sentence = page.locator('.sentence-source');
      await expect(sentence).toBeVisible();
      const word = sentence.getByRole('button').first();
      await word.press('Enter');
      await expect(word).toHaveAttribute('aria-pressed', 'true');
      await page.getByRole('button', { name: '留主干', exact: true }).click();
      await expect(page.getByRole('heading', { name: '主干', exact: true })).toBeVisible();
      await checkLayout(page);

      await startPaper(page, '201');
      await jump(page, 'en.mock.201.q21');
      await expect(page.getByRole('heading', { name: 'A Blue That Can Travel' })).toBeVisible();
      await checkLayout(page);
      await jump(page, 'en.mock.201.q52');
      const cartoon = page.locator('.essay-illustration');
      await expect(cartoon).toBeVisible();
      await expect(cartoon.locator('title')).toContainText(/纸桥/);
      await checkLayout(page);
      if (width === 1440 && theme === 'dark') await screenshot(page, '03-english-paper-bridge-dark.png', questionCard(page));

      await startPaper(page, '204');
      await jump(page, 'en.mock.204.q48');
      await checkBarChart(page, [50, 35, 15, 38, 32, 30, 28, 27, 45]);
      await checkLayout(page);

      await navigate(page, '#/practice/en.l3/en.l3.q22');
      await checkBarChart(page, [50, 40, 35, 35, 15, 25]);
      await checkLayout(page);

      const lab = width === 360
        ? await openLab(page, 'double-integral-slices')
        : await openLab(page, 'lagrange-tangency', 'math.mock.301.q18');
      await checkLayout(page);
      if (width === 1440 && theme === 'light') {
        await lab.getByRole('button', { name: '贴到最大值', exact: true }).click();
        await expect(lab.getByRole('button', { name: '贴到最大值', exact: true })).toBeFocused();
        await screenshot(page, '02-math-lab-lagrange.png', lab);
      }
      if (width === 360 && theme === 'light') {
        await lab.evaluate(element => element.scrollIntoView({ block: 'start' }));
        await screenshot(page, '04-mobile-360-lecture.png');
      }
    });
  }
}

test('讲义第 50 行的裂项例题显示上下分式', async ({ page }) => {
  await navigate(page, '#/lectures/math.hs.s02/l50');
  await expect(page.getByRole('heading', { name: '分式通分与裂项', exact: true })).toBeVisible();
  const section = page.locator('.step-example');
  const paragraph = section.locator('p[data-line="50"]');
  await expect(paragraph).toContainText('三项展开为');
  await expect(paragraph.locator('.katex-html .mfrac')).toHaveCount(12);
  expect((await paragraph.locator('.katex-html').allTextContents()).join('')).not.toContain('/');

  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await page.getByRole('button', { name: '切换深色主题' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    for (const width of [360, 768, 1440]) {
      await test.step(`${width}px · ${theme}`, async () => {
        await page.setViewportSize({ width, height: width === 360 ? 850 : 1000 });
        await checkLayout(page);
        const layout = await paragraph.evaluate(element => {
          const paragraphBox = element.getBoundingClientRect();
          const formulas = Array.from(element.querySelectorAll('.katex'));
          const clipped = formulas.filter(formula => {
            const formulaBox = formula.getBoundingClientRect();
            return formula.scrollWidth > formula.clientWidth + 1
              || Array.from(formula.querySelectorAll('.katex-html > .katex-base')).some(base => {
                const { top, bottom } = base.getBoundingClientRect();
                return top < Math.max(formulaBox.top, paragraphBox.top) - 1
                  || bottom > Math.min(formulaBox.bottom, paragraphBox.bottom) + 1;
              });
          });
          return { width: element.clientWidth, scrollWidth: element.scrollWidth, clipped: clipped.map(formula => formula.textContent) };
        });
        expect(layout.scrollWidth).toBeLessThanOrEqual(layout.width + 1);
        expect(layout.clipped).toEqual([]);
        if (width === 1440 && theme === 'light') await screenshot(page, '07-handwritten-math-fractions.png', section);
      });
    }
  }
});

async function checkBarChart(page: Page, values: number[]) {
  const question = questionCard(page);
  await expect(question.getByRole('table')).toBeVisible();
  await question.getByText('查看图表', { exact: true }).press('Enter');
  const chart = question.locator('.essay-illustration');
  await expect(chart).toBeVisible();
  const bars = chart.getByRole('button');
  await expect(bars).toHaveCount(values.length);
  expect(await bars.evaluateAll(items => items.map(bar => Number(bar.getAttribute('aria-label')?.match(/(\d+)%$/)?.[1])))).toEqual(values);
  await bars.first().press('Enter');
  await expect(bars.first()).toHaveAttribute('data-selected', 'true');
  await expect(bars.first()).toBeFocused();
}

const secretKeys = /^(grade|answer|answers|keyAnswers|answerKey|explanations|translation|translations|zh|hint|steps|work|review|appendix|location|solution|solutions)$/i;
const secretCopy = /参考答案|完整解析|全文精翻|逐段精翻|答案速查|全卷速查|全卷解析|解题图示/;

function collectSpoilers(value: unknown, path: string, issues: string[]) {
  if (typeof value === 'string') {
    // The index contains source bibliography (including the title of each explanation document).
    if (/^\/data\/index\.json\.documents\.\d+\.(title|path)$/.test(path)) return;
    if (secretCopy.test(value)) issues.push(path + ' 出现解析或速查文字');
  } else if (value !== null && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      const next = path + '.' + key;
      const optionKey = key === 'key' && /\.options\.\d+$/.test(path) && typeof child === 'string' && /^[A-G]$/.test(child);
      if (secretKeys.test(key) || (key === 'key' && !optionKey)) issues.push(next + ' 出现解析字段');
      collectSpoilers(child, next, issues);
    }
  }
}

async function assertNoSpoilers(page: Page) {
  await expect(page.locator('.answer-review, .exam-report, .translation-text, .reading-note, [data-math-lab], [data-cs-lab]')).toHaveCount(0);
  const main = page.locator('main');
  expect(await main.evaluate(element => element.innerHTML)).not.toMatch(secretCopy);
  expect(await main.ariaSnapshot()).not.toMatch(secretCopy);
}

for (const paper of papers) {
  test('考场防剧透 · ' + paper.code, async ({ page }) => {
    const requested: string[] = [];
    const pendingJson: Promise<{ path: string; body: unknown }>[] = [];
    page.on('request', request => { requested.push(new URL(request.url()).pathname); });
    page.on('response', response => {
      const path = new URL(response.url()).pathname;
      if (path.endsWith('.json') && response.ok()) pendingJson.push(response.json().then(body => ({ path, body })));
    });
    await navigate(page, '#/exam/' + paper.code);
    await expect(page.getByRole('button', { name: '开始计时', exact: true })).toBeVisible();
    await assertNoSpoilers(page);
    await startOpenPaper(page);
    await expect(page.getByRole('timer')).toBeVisible();
    await expect(page.getByRole('button', { name: '问老师', exact: true })).toBeDisabled();
    const sheet = page.locator('.answer-sheet');
    await sheet.locator('summary').click();
    await expect(sheet.getByRole('link').first()).toBeVisible();
    await assertNoSpoilers(page);
    await page.emulateMedia({ media: 'print' });
    await expect(sheet).toBeHidden();
    await assertNoSpoilers(page);
    await page.emulateMedia({ media: 'screen' });

    if (paper.code === '201' || paper.code === '204') {
      await jump(page, paper.owner + '.q41');
      await expect(page.getByRole('heading', { name: '共用选项' })).toBeVisible();
      await expect(questionCard(page).getByRole('radio')).toHaveCount(7);
      const option = questionCard(page).locator('input[value="A"]');
      await option.click();
      await expect(option).toBeChecked();
      await jump(page, paper.owner + '.q42');
      await expect(questionCard(page).getByRole('radio')).toHaveCount(7);
      await jump(page, paper.owner + '.q41');
      await expect(questionCard(page).locator('input[value="A"]')).toBeChecked();
      await assertNoSpoilers(page);
    }

    if (paper.code === '201') {
      await jump(page, paper.owner + '.q1');
      const option = questionCard(page).locator('input[value="A"]');
      await option.click();
      await expect(option).toBeChecked();
      await jump(page, paper.owner + '.q47');
      const marker = page.locator('[data-question="' + paper.owner + '.q46"]');
      await expect(marker.locator('u')).toBeVisible();
      await marker.press('Enter');
      await expect(questionCard(page)).toHaveAttribute('id', 'question-' + paper.owner + '.q46');
      await expect(marker).toHaveAttribute('aria-current', 'true');
      await expect(marker.locator('xpath=ancestor::*[contains(@class,"reading-paragraph")]')).toHaveClass(/active-question/);
      await page.getByLabel('你的作答').fill('读者查不到熟悉的词，可能对词义作出误判。');
      await expect.poll(async () => Object.values((await getProgress(page)).attempts)[0]?.answers[paper.owner + '.q46']).toContain('读者查不到');
      await page.reload();
      await expect(page.getByLabel('你的作答')).toHaveValue('读者查不到熟悉的词，可能对词义作出误判。');
      await assertNoSpoilers(page);
    }

    expect([...new Set(requested.filter(path => path.endsWith('.json')))].sort()).toEqual([
      '/data/index.json',
      '/data/prompt/' + paper.owner + '.json',
    ].sort());
    const payloads = await Promise.all(pendingJson);
    expect(new Set(payloads.map(entry => entry.path))).toEqual(new Set(['/data/index.json', '/data/prompt/' + paper.owner + '.json']));
    const spoilers: string[] = [];
    for (const { path, body } of payloads) collectSpoilers(body, path, spoilers);
    expect(spoilers).toEqual([]);
    const revealed = page.waitForResponse(response => new URL(response.url()).pathname === '/data/review/' + paper.owner + '.json');
    await submit(page);
    expect((await revealed).ok()).toBe(true);
    await expect(page.getByRole('button', { name: '问老师', exact: true })).toBeEnabled();
    await expect(page.getByRole('heading', { name: '参考答案', exact: true })).toBeVisible();
    const full = page.getByText(paper.owner.startsWith('cs.') ? '完整解析' : '完整解析与范文', { exact: true });
    await expect(full).toBeVisible();
    await full.click();
    await expect(full.locator('xpath=parent::details')).toHaveAttribute('open', '');
    if (paper.code === '201') {
      await expect(page.locator('.report-overview')).toContainText('已交卷 · 待自评');
      await showScore(page, 0.5, 100);
      await expect(page.locator('.translation-text').first()).toBeVisible();
      await page.locator('.criterion-row input[type=checkbox]').first().check();
      await page.getByRole('button', { name: '保存本题自评', exact: true }).click();
      await showScore(page, 1, 100);
      await expect(page.locator('.report-overview')).toContainText('已完成');
    }
  });
}

test('408 闯关草稿、分步核对、自评、错题筛选', async ({ page }) => {
  await navigate(page);
  await expect(page.getByRole('link', { name: '408 摸底', exact: true })).toHaveAttribute('href', '#/exam/cs-diag');
  await expect(page.getByRole('link', { name: '408 讲义', exact: true })).toHaveAttribute('href', '#/lectures/cs.pre');
  await navigate(page, '#/practice');
  await expect(page.locator('#practice-cs .paper-card')).toHaveCount(5);

  const practice = await readDist<PromptPack>('prompt/cs.l0');
  const choose = practice.questions.find(question => question.input === 'letter')!;
  const written = practice.questions.find(question => question.input === 'text')!;
  const reviews = await readDist<ReviewPack>('review/cs.l0');
  const wrong = reviews.questions.find(({ id }) => id === choose.id)?.grade.key === 'A' ? 'B' : 'A';
  await navigate(page, '#/practice/cs.l0/' + choose.id);
  await questionCard(page).locator('input[value="' + wrong + '"]').check();
  await page.getByRole('button', { name: '核对并保存作答' }).click();
  await expect(page.getByRole('status')).toHaveText('这题需要再练');

  await navigate(page, '#/practice/cs.l0/' + written.id);
  const editor = page.getByLabel('作答草稿（可写步骤或代码）');
  const code = 'int n = 2;\n    n += 3;';
  await editor.fill(code);
  await expect.poll(async () => Object.values((await getProgress(page)).attempts).some(attempt => attempt.answers[written.id] === code)).toBe(true);
  await page.reload();
  await expect(editor).toHaveValue(code);
  await page.getByRole('button', { name: '提示卡', exact: true }).click();
  await expect(page.getByRole('heading', { name: '参考答案' })).toHaveCount(0);
  await page.getByRole('button', { name: '逐步拆解', exact: true }).click();
  await expect(page.getByRole('button', { name: '这题卡壳？问老师拆解' })).toBeEnabled();
  await page.getByRole('button', { name: '核对并保存作答' }).click();
  await page.getByRole('button', { name: '打开参考作答' }).click();
  await expect(page.locator('.saved-answer p')).toHaveText(code);
  await earnMaxRubric(page);
  await saveRubric(page);
  await expect(page.getByRole('status')).toHaveText('已保存自评');

  await navigate(page, '#/mistakes');
  await page.getByLabel('学科').selectOption('cs');
  await expect(page.locator('.mistake-card')).toHaveCount(1);
  await expect(page.locator('.mistake-card')).toContainText(choose.label);
  await page.getByLabel('学科').selectOption('math');
  await expect(page.getByRole('heading', { name: '当前筛选没有错题' })).toBeVisible();
});

test('408 摸底前置优先、模拟卷代码自评和分科得分率', async ({ page }) => {
  await startPaper(page, 'cs-diag');
  await submit(page);
  await showScore(page, 0, 100);
  await expect(page.getByRole('heading', { name: '补课路线 · 0–39 分' })).toBeVisible();
  await expect(page.getByText('前置基础低于 25 分，优先补 PRE01–PRE09。')).toBeVisible();
  await expect(page.locator('.cs-score-breakdown dl > div')).toHaveCount(5);
  await expect(page.locator('.diagnosis-list li').first().locator('a[href="#/lectures/cs.pre.pre01"]')).toBeVisible();

  await startPaper(page, '408-1');
  await jump(page, 'cs.mock.1.q41');
  const code = 'while (right < n) {\n    ++right;\n}';
  await page.getByLabel('作答草稿（可写步骤或代码）').fill(code);
  await submit(page);
  await expect(page.locator('.saved-answer p')).toHaveText(code);
  await earnMaxRubric(page);
  await saveRubric(page);
  await showScore(page, 13, 150);
  await expect(page.getByRole('heading', { name: '分科得分率' })).toBeVisible();
  await expect(page.locator('.cs-score-breakdown dl > div')).toHaveCount(4);
  await expect(page.getByText('13 / 45 分 · 29%', { exact: true })).toBeVisible();
  await jump(page, 'cs.mock.1.q1');
  await expect(page.locator('[data-cs-lab="cs-hash-probing"]')).toBeVisible();
});

test('旧教材的未交数学答卷在 408 教材中仍可继续计时和交卷', async ({ page }) => {
  const index = await studyIndex();
  const collection = await getCollection('math-diag');
  const previousPackId = index.previousPackId!;
  expect(previousPackId).toBeTruthy();
  const attemptId = 'c35d4e18-d1db-4aa6-98d1-668870d9e604';
  await page.addInitScript(({ collection, previousPackId, attemptId, storageKey }) => {
    if (localStorage.getItem(storageKey)) return;
    const now = Date.now();
    const attempt: Attempt = {
      id: attemptId, packId: previousPackId, owner: collection.id,
      startedAt: now - 60_000, deadlineAt: now + 44 * 60_000,
      status: 'in-progress', questionIds: collection.questions.map(({ id }) => id),
      answers: {}, flagged: [], hints: {}, scores: {},
    };
    const progress: Progress = {
      schemaVersion: 1, packId: previousPackId, revision: 1,
      settings: { math: '301', english: '201', theme: 'light', startedOn: '2026-12-07', timeZone: 'Asia/Shanghai' },
      lessons: {}, months: {}, reviews: {}, sentences: {}, mistakes: {}, attempts: { [attemptId]: attempt },
    };
    localStorage.setItem(storageKey, JSON.stringify(progress));
  }, { collection, previousPackId, attemptId, storageKey });
  await navigate(page, '#/exam/math-diag');
  await expect(page.getByRole('timer')).toBeVisible();
  await expect(page.getByRole('button', { name: '问老师', exact: true })).toBeDisabled();
  await submit(page);
  expect((await getProgress(page)).attempts[attemptId]).toMatchObject({ status: 'complete', packId: previousPackId });
});

async function advanceNearDeadline(page: Page, deadline: number, remaining: number) {
  const now = await page.evaluate(() => Date.now());
  await page.clock.fastForward(deadline - now - remaining);
}

test('45 分钟摸底，后台跨过截止点自动交卷且空答为零', async ({ page, context }) => {
  await page.clock.install({ time: new Date('2026-12-07T01:00:00Z') });
  await startPaper(page, 'math-diag');
  await expect(page.getByRole('timer')).toHaveText(/^00:4[45]:/);
  const original = Object.values((await getProgress(page)).attempts)[0];
  expect(original.deadlineAt! - original.startedAt).toBe(45 * 60_000);

  const foregroundTab = await context.newPage();
  await navigate(foregroundTab);
  await foregroundTab.bringToFront();
  await advanceNearDeadline(page, original.deadlineAt!, 8000);
  await expect(page.getByRole('timer')).toHaveText(/^00:00:0[4-8]$/);
  await page.clock.fastForward(10_000);
  await expect(page.locator('.report-overview')).toBeVisible();
  await showScore(page, 0, 100);
  await expect(page.locator('.diagnosis h2')).toContainText('0–39 分');
  const result = (await getProgress(page)).attempts[original.id];
  expect(result.submittedAt).toBe(original.deadlineAt);
  expect(result.status).toBe('complete');
  expect(Object.values(result.scores).every(mark => mark.status === 'blank' && mark.score2 === 0)).toBe(true);
  await page.bringToFront();
  await page.reload();
  await showScore(page, 0, 100);
  expect((await getProgress(page)).attempts[original.id]).toEqual(result);
});

test('180 分钟整卷，离开考场和刷新后仍按原截止时间交卷', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-07T01:00:00Z') });
  await startPaper(page, '302');
  await expect(page.getByRole('timer')).toHaveText(/^(03:00:00|02:59:\d\d)$/);
  const original = Object.values((await getProgress(page)).attempts)[0];
  expect(original.deadlineAt! - original.startedAt).toBe(180 * 60_000);
  const attemptUrl = page.url();
  await advanceNearDeadline(page, original.deadlineAt!, 60_000);
  await expect(page.getByRole('timer')).toHaveText(/^(00:01:00|00:00:5\d)$/);
  await navigate(page);
  await expect(page.getByRole('heading', { name: '学习驾驶舱', exact: true })).toBeVisible();
  await page.clock.fastForward(61_000);
  expect((await getProgress(page)).attempts[original.id].status).toBe('in-progress');
  await page.evaluate(url => history.replaceState(null, '', url), attemptUrl);
  await expect(page.locator('.exam-live')).toHaveCount(0);
  await page.reload();
  await showScore(page, 0, 150);
  const restored = (await getProgress(page)).attempts[original.id];
  expect(restored).toMatchObject({ deadlineAt: original.deadlineAt, submittedAt: original.deadlineAt, status: 'complete' });
});

test('同一份答卷在两个标签同时按交卷，重复载入只得到同一份报告', async ({ page, context }) => {
  await startPaper(page, '301');
  const other = await context.newPage();
  await other.goto(page.url());
  for (const tab of [page, other]) await tab.getByRole('button', { name: '交卷', exact: true }).click();

  // Hold the real same-origin write lock until both tabs have queued their submission.
  await page.evaluate(key => new Promise<void>(locked => {
    void navigator.locks.request(key, () => new Promise<void>(release => {
      document.addEventListener('test-release-submission-lock', () => release(), { once: true });
      locked();
    }));
  }), storageKey);
  try {
    await Promise.all([page, other].map(tab => tab.getByRole('button', { name: '确认交卷', exact: true }).dispatchEvent('click')));
    await expect.poll(() => page.evaluate(async key => (await navigator.locks.query()).pending?.filter(lock => lock.name === key).length, storageKey)).toBe(2);
  } finally {
    await page.evaluate(() => document.dispatchEvent(new Event('test-release-submission-lock')));
  }

  await Promise.all([page, other].map(tab => showScore(tab, 0, 150)));
  const progress = await getProgress(page);
  expect(Object.keys(progress.attempts)).toHaveLength(1);
  const [result] = Object.values(progress.attempts);
  expect(result.status).toBe('complete');
  expect(Object.keys(result.scores)).toHaveLength(22);
  expect(Object.values(progress.mistakes).every(mistake => mistake.attempts.length === 1)).toBe(true);
  await Promise.all([page, other].map(tab => tab.reload()));
  await Promise.all([page, other].map(tab => showScore(tab, 0, 150)));
  expect(await getProgress(other)).toEqual(progress);
});

test('英语摸底改约其他活动，逐项自评最多 9 分', async ({ page }) => {
  await startPaper(page, 'en-diag');
  await jump(page, 'en.diag.mini-writing');
  await expect(questionCard(page).getByRole('heading', { name: '迷你写作' })).toBeVisible();
  await page.getByLabel('你的作答').fill(
    'Dear Sam,\nI would like to meet you in the park for a walk this Saturday morning, because the paths near our school are quiet and shady. Please bring a bottle of water, and we can stop by the pond to watch the birds for a while. Let me know by text message whether you can join me.\nBest wishes,\nLi Ming',
  );
  await submit(page);
  await expect(page.locator('.report-overview')).toContainText('已交卷 · 待自评');
  const alternate = page.getByLabel(/把邀请改成了其他活动/);
  await alternate.check();
  await expect(page.locator('.criterion-row input:disabled')).toHaveCount(8);
  await earnMaxRubric(page);
  await expect(page.locator('.self-assessment-footer output')).toHaveText('9 / 20 分');
  await saveRubric(page);
  await showScore(page, 9, 100);
  await expect(page.locator('.diagnosis h2')).toContainText('0–39 分');
  const result = Object.values((await getProgress(page)).attempts)[0];
  expect(result.scores['en.diag.mini-writing']).toMatchObject({ status: 'scored', score2: 18, max2: 40, alternateActivity: true });

  await page.locator('.diagnosis').getByRole('link', { name: '把长句缩回五种骨架' }).click();
  await expect(page.getByRole('heading', { name: '把长句缩回五种骨架', exact: true })).toBeVisible();
  await page.locator('.lesson-exercises a[href*="/en.l0.q6"]').click();
  await expect(questionCard(page)).toHaveAttribute('id', 'question-en.l0.q6');
  await questionCard(page).locator('input[value="A"]').click();
  await expect(questionCard(page).locator('input[value="A"]')).toBeChecked();
  await page.getByRole('button', { name: '核对并保存作答', exact: true }).click();
  await expect(page.locator('.practice-actions output')).toHaveText('这题需要再练');
  await page.getByRole('navigation', { name: '学习模块' }).getByRole('link', { name: '错题本' }).click();
  const mistake = page.locator('.mistake-card').filter({ hasText: '英语第 0 关' });
  await mistake.getByRole('link', { name: '从头重做' }).click();
  await page.getByRole('button', { name: '重新独立做题', exact: true }).click();
  await questionCard(page).locator('input[value="D"]').click();
  await expect(questionCard(page).locator('input[value="D"]')).toBeChecked();
  await page.getByRole('button', { name: '核对并保存作答', exact: true }).click();
  await expect(page.locator('.practice-actions output')).toHaveText('作答正确');
});

const englishDiagnosticKeys = 'BDACBDCABDACBDACDBBDAC';

function scoreAllocation(collection: Collection, points: number) {
  let remaining = points * 2;
  const scores = collection.questions.map((question, index) => {
    const maximum = question.max2 ?? 0;
    const proposed = Math.min(maximum, remaining);
    if (collection.code === 'en-diag' && index < englishDiagnosticKeys.length && proposed < maximum) return 0;
    remaining -= proposed;
    return proposed;
  });
  if (remaining !== 0) throw new Error('分档输入没有精确分配到小题');
  return scores;
}

function completedDiagnostic(collection: Collection, packId: string, score2s: number[], startedAt: number): Attempt {
  const questions = collection.questions;
  const answers: Attempt['answers'] = {};
  const scores: Attempt['scores'] = {};
  for (const [index, question] of questions.entries()) {
    const score2 = score2s[index] ?? 0;
    const isLetter = collection.code === 'en-diag' && index < englishDiagnosticKeys.length;
    if (score2) answers[question.id] = isLetter ? englishDiagnosticKeys[index] : '已完成自评的历史作答';
    scores[question.id] = { max2: question.max2, score2, status: score2 === 0 ? 'blank' : isLetter ? 'correct' : 'scored' };
  }
  const submittedAt = startedAt + 60_000;
  return {
    id: crypto.randomUUID(), owner: collection.id, packId, questionIds: questions.map(question => question.id),
    startedAt, deadlineAt: startedAt + 45 * 60_000, frozenAt: submittedAt, submittedAt, completedAt: submittedAt,
    status: 'complete', answers, flagged: [], hints: {}, scores,
  };
}

async function setUpDiagnosticHistory(page: Page, collection: Collection, rows: number[][]) {
  // Import valid historical answer sheets so exact edge scores are exercised through the actual report.
  await navigate(page);
  await page.getByRole('checkbox', { name: '我已完成本月验收' }).click();
  await expect(page.getByRole('checkbox', { name: '我已完成本月验收' })).toBeChecked();
  const progress = await getProgress(page);
  const attempts = rows.map((scores, index) => completedDiagnostic(collection, progress.packId, scores, Date.UTC(2026, 11, 1, index)));
  await navigate(page, '#/mistakes/data');
  await importFile(page, JSON.stringify({ ...progress, attempts: Object.fromEntries(attempts.map(attempt => [attempt.id, attempt])) }));
  await expect(page.locator('.restore-preview')).toContainText(attempts.length + ' 份');
  await page.getByRole('button', { name: '确认恢复' }).click();
  await expect(page.getByRole('status')).toContainText('存档已恢复');
  return attempts;
}

async function openDiagnosticHistory(page: Page, code: string, attempt: Attempt) {
  await navigate(page, '#/exam/' + code);
  await page.locator('.exam-history').locator('a[href="#/exam/' + code + '/' + attempt.id + '"]').click();
  await expect(page.locator('.diagnosis')).toBeVisible();
}

const diagnosticBands = [
  ['math-diag', [
    [39.5, '0–39'], [40, '40–69'], [69.5, '40–69'], [70, '70–89'],
    [89.5, '70–89'], [90, '90–100'], [100, '90–100'],
  ]],
  ['en-diag', [
    [39, '0–39'], [40, '40–59'], [59, '40–59'], [60, '60–79'],
    [79, '60–79'], [80, '80–100'], [100, '80–100'],
  ]],
] as const;

for (const [code, boundaries] of diagnosticBands) {
  test('摸底分档边界和满分报告 · ' + code, async ({ page }) => {
    const collection = await getCollection(code);
    const attempts = await setUpDiagnosticHistory(page, collection, boundaries.map(([score]) => scoreAllocation(collection, score)));
    for (const [index, [score, band]] of boundaries.entries()) {
      await openDiagnosticHistory(page, code, attempts[index]);
      await showScore(page, score, 100);
      await expect(page.locator('.diagnosis h2')).toHaveText('补课路线 · ' + band + ' 分');
    }
  });
}

test('英语摸底同为 62 分，阅读单项不同会跳向不同课节', async ({ page }) => {
  const collection = await getCollection('en-diag');
  const withReadingLoss = [
    ...Array<number>(10).fill(4), ...Array<number>(8).fill(6), 12, 12, 0, 0, 8, 4, 0, 0,
  ];
  const withReadingFull = [
    ...Array<number>(10).fill(4), ...Array<number>(6).fill(6), 0, 0, 12, 12, 12, 12, 0, 0, 0, 0,
  ];
  const [needsReading, needsLongSentences] = await setUpDiagnosticHistory(page, collection, [withReadingLoss, withReadingFull]);
  await openDiagnosticHistory(page, 'en-diag', needsReading);
  await showScore(page, 62, 100);
  const diagnosis = page.locator('.diagnosis-list');
  await expect(diagnosis).toContainText('阅读只对 0–2 题');
  await diagnosis.getByRole('link', { name: '先看题，去哪一段找证据' }).click();
  await expect(page).toHaveURL(/#\/lectures\/en\.reading\.s01$/);
  await expect(page.getByRole('heading', { name: '先看题，去哪一段找证据', exact: true })).toBeVisible();
  await openDiagnosticHistory(page, 'en-diag', needsLongSentences);
  await showScore(page, 62, 100);
  await expect(diagnosis).not.toContainText('阅读只对 0–2 题');
  await diagnosis.getByRole('link', { name: /which 给名词贴标签/ }).click();
  await expect(page).toHaveURL(/#\/lectures\/en\.sentences\.s03$/);
  await expect(page.getByRole('heading', { name: /which 给名词贴标签/ })).toBeVisible();
});

test('数二 Q20 补课与错题重做，导出清空后恢复，坏文件和写满保护原存档', async ({ page }) => {
  await navigate(page);
  await page.getByLabel('备考卷种').selectOption('302+204');
  await page.getByRole('link', { name: '数学 302', exact: true }).click();
  await startOpenPaper(page);
  await jump(page, 'math.mock.302.q11');
  await page.getByLabel('你的填空答案').fill('y-2x=5');
  await jump(page, 'math.mock.302.q20');
  await page.getByLabel('你的作答').fill('交点是 (0,0) 和 (1,1)。竖穿从 y=x² 到 y=√x，x 从 0 到 1。');
  await submit(page);
  await showScore(page, 5, 150);
  await expect(page.locator('.report-overview')).toContainText('已交卷 · 待自评');
  const exam = Object.values((await getProgress(page)).attempts)[0];
  expect(exam.scores['math.mock.302.q11']).toMatchObject({ status: 'correct', score2: 10 });
  await expect(page.locator('[data-math-lab="double-integral-slices"] .math-lab')).toHaveAttribute('data-lab-mode', 'review');
  const criteria = page.locator('.criterion-row select');
  await criteria.nth(0).selectOption('4');
  await criteria.nth(1).selectOption('4');
  await saveRubric(page);
  await showScore(page, 9, 150);
  const diagnosis = page.locator('.diagnosis-list li').filter({ has: page.locator('.report-question-link[href$="/math.mock.302.q20"]') });
  await expect(diagnosis).toContainText('两种次序');
  await diagnosis.getByRole('link', { name: '看图 · 第 20 题', exact: true }).click();
  const lab = page.locator('[data-math-lab="double-integral-slices"] .math-lab');
  await expect(lab).toHaveAttribute('data-lab-mode', 'review');
  await expect(lab.locator('svg[role="img"]').first()).toBeVisible();
  const horizontal = lab.getByRole('button', { name: /横穿/ });
  await horizontal.press('Enter');
  await expect(horizontal).toHaveAttribute('aria-pressed', 'true');
  const vertical = lab.getByRole('button', { name: /竖穿/ });
  await vertical.click();
  await expect(vertical).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(lab).toHaveAttribute('data-lab-mode', 'review');

  const exercise = page.locator('.lesson-exercises').getByRole('link', { name: /第 21 题/ });
  await exercise.click();
  await expect(questionCard(page)).toHaveAttribute('id', 'question-math.l1.q21');
  await page.getByLabel('你的作答').fill('我把外层和内层的次序写反了。');
  await page.getByRole('button', { name: '核对并保存作答', exact: true }).click();
  await page.getByRole('button', { name: '打开参考作答', exact: true }).click();
  await saveRubric(page);
  const note = page.locator('.mistake-note');
  await note.getByLabel('错因').selectOption('方法');
  await note.getByLabel('第一处卡点').fill('没先从固定的外层变量读边界');
  await note.getByRole('button', { name: '记到错题本', exact: true }).click();
  await expect(note.getByRole('status')).toHaveText('已记录');

  await page.getByRole('navigation', { name: '学习模块' }).getByRole('link', { name: '错题本' }).click();
  const mistake = page.locator('.mistake-card')
    .filter({ hasText: '数学第 1 关' })
    .filter({ has: page.getByRole('heading', { name: '第 21 题', exact: true }) });
  await expect(mistake).toContainText('没先从固定的外层变量读边界');
  await mistake.getByRole('link', { name: '从头重做' }).click();
  await page.getByRole('button', { name: '重新独立做题', exact: true }).click();
  await expect(page.getByLabel('你的作答')).toHaveValue('');
  await page.getByLabel('你的作答').fill('先对 x 做内层积分，再把得到的式子对 y 积分。');
  await page.getByRole('button', { name: '核对并保存作答', exact: true }).click();
  await page.getByRole('button', { name: '打开参考作答', exact: true }).click();
  await earnMaxRubric(page);
  await expect(page.locator('.self-assessment-footer output')).toHaveText('完成 3 / 3 项');
  await saveRubric(page);
  await expect(page.getByText('重做历史 · 2 次', { exact: true })).toBeVisible();

  await navigate(page, '#/mistakes/data');
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出当前存档' }).click();
  const download = await event;
  expect(download.suggestedFilename()).toMatch(/考研自习室进度-.*\.json$/);
  const path = await download.path();
  if (!path) throw new Error('已下载的存档文件没有路径');
  const exportedText = await readFile(path, 'utf8');
  const exported = JSON.parse(exportedText) as Progress;
  expect(Object.values(exported.attempts).filter(attempt => attempt.owner === 'math.l1')).toHaveLength(2);
  expect(exported.mistakes['math.l1.q21'].history.at(-1)).toMatchObject({ correct: true, independent: true });
  expect(exported.attempts[exam.id].scores['math.mock.302.q20'].score2).toBe(8);

  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByRole('heading', { name: '恢复进度' })).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), storageKey)).toBeNull();
  await importFile(page, exportedText);
  await expect(page.locator('.restore-preview')).toContainText(Object.keys(exported.attempts).length + ' 份');
  await expect(page.locator('.restore-preview')).toContainText(Object.keys(exported.mistakes).length + ' 道');
  await page.getByRole('button', { name: '确认恢复' }).click();
  await expect(page.getByRole('status')).toContainText('存档已恢复');
  const restored = await getProgress(page);
  expect({ ...restored, revision: exported.revision }).toEqual(exported);
  await navigate(page, '#/mistakes');
  await expect(mistake).toContainText('做对了');
  await navigate(page, '#/exam/302/' + exam.id + '/math.mock.302.q11');
  await showScore(page, 9, 150);
  await expect(questionCard(page)).toContainText('y-2x=5');

  await navigate(page, '#/mistakes/data');
  for (const invalid of ['{broken', JSON.stringify({ ...exported, schemaVersion: 999 })]) {
    await importFile(page, invalid);
    await expect(page.getByRole('alert')).toContainText(/JSON|存档格式无效/);
    await expect(page.getByRole('button', { name: '确认恢复' })).toHaveCount(0);
    expect(await getProgress(page)).toEqual(restored);
  }

  await page.evaluate(key => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (entry, value) {
      if (entry === key) throw new DOMException('用于测试的配额限制', 'QuotaExceededError');
      return setItem.call(this, entry, value);
    };
  }, storageKey);
  await importFile(page, JSON.stringify({ ...exported, settings: { ...exported.settings, theme: 'dark' } }));
  await page.getByRole('button', { name: '确认恢复' }).click();
  await expect(page.getByText('恢复失败，之前保存的进度仍然可用。')).toBeVisible();
  expect(await getProgress(page)).toEqual(restored);
  await page.reload();
  await expect(page.getByRole('heading', { name: '恢复进度' })).toBeVisible();
  expect(await getProgress(page)).toEqual(restored);
});
