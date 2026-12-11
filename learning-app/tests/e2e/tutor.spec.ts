import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer, type ServerResponse } from 'node:http';
import type { Page } from '@playwright/test';
import { checkLayout, expect, navigate, screenshot, test } from './fixtures';
import { getProgress, questionCard, startOpenPaper, submit } from './exam-helpers';

const tutorStorage = 'kaoyan-tutor-v1';
const limitLesson = '#/lectures/math.calc-up.s02';
const limitPractice = '#/practice/math.l1/math.l1.q4';
const drawer = (page: Page) => page.getByRole('dialog', { name: '随身老师' });
const askTeacher = (page: Page) => page.getByRole('button', { name: '问老师', exact: true });
const latestReply = (page: Page) => drawer(page).locator('.tutor-answer').last();
const quizCard = (page: Page) => latestReply(page).getByRole('region', { name: '随堂微测卡' });
const memoryPanel = (page: Page) => drawer(page).getByRole('region', { name: '记忆本' });
const relativeClause = '#/lectures/en.grammar/en.grammar.s06';
const doubleAngle = '#/lectures/math.hs/math.hs.s04';

async function offline(page: Page) {
  await page.addInitScript(key => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ settings: { mode: 'offline' }, messages: [] }));
  }, tutorStorage);
}

async function sendQuestion(page: Page, question: string) {
  await drawer(page).getByLabel('给老师的问题').fill(question);
  await drawer(page).getByRole('button', { name: '发送', exact: true }).click();
}

test('驾驶舱先给出下一步，老师一键梳理并可用快捷提问、回车和清空', async ({ page }) => {
  await offline(page);
  const forwarded: string[] = [];
  page.on('request', request => { if (request.url().includes('/api/tutor/')) forwarded.push(request.url()); });
  await navigate(page);
  await expect(page.getByRole('heading', { name: '今天学什么' })).toBeVisible();
  const route = page.locator('.month-panel');
  await expect(route.getByText('本月目标', { exact: true })).toBeVisible();
  await expect(route.getByLabel('我已完成本月验收')).toBeVisible();
  await expect(route.locator('details')).not.toHaveAttribute('open', '');
  await route.getByText('四科明细与学习起始日').click();
  await expect(route.getByLabel('从哪天开始备考')).toBeVisible();

  await page.getByRole('button', { name: '让老师梳理错难点', exact: true }).click();
  await expect(latestReply(page)).toContainText('错题本还是空的');
  await expect(drawer(page).getByText('离线伴学', { exact: true })).toBeVisible();
  await drawer(page).getByRole('button', { name: '补一下需要的高中基础' }).click();
  await expect(latestReply(page)).toContainText('试一下');
  const composer = drawer(page).getByLabel('给老师的问题');
  await composer.fill('左右极限是怎么回事？');
  await composer.press('Shift+Enter');
  await expect(composer).toHaveValue('左右极限是怎么回事？\n');
  await composer.press('Enter');
  await expect(latestReply(page)).toContainText('两边接近同一个高度');
  await page.keyboard.press('Escape');
  await expect(drawer(page)).toHaveCount(0);
  await page.reload();
  await askTeacher(page).click();
  await expect(latestReply(page)).toContainText('两边接近同一个高度');
  await drawer(page).getByRole('button', { name: '清空', exact: true }).click();
  await expect(latestReply(page)).toHaveCount(0);
  expect(forwarded).toEqual([]);
});

test('讲义馆专注阅读往返，带公式和卡片的解答直达同类练习', async ({ page }) => {
  await offline(page);
  await page.setViewportSize({ width: 1440, height: 1120 });
  await navigate(page, limitLesson);
  const menu = page.getByRole('navigation', { name: '讲义目录' });
  await expect(menu).toBeVisible();
  const focus = page.getByRole('button', { name: /专注阅读/ });
  await focus.click();
  await expect(menu).toBeHidden();
  await expect(focus).toHaveAttribute('aria-expanded', 'false');
  await focus.click();
  await expect(menu).toBeVisible();
  await expect(focus).toHaveAttribute('aria-expanded', 'true');

  await page.getByRole('button', { name: '这节吃力？问老师' }).click();
  await expect(drawer(page).locator('.tutor-bound')).toContainText('左右极限、连续与三类间断点');
  await expect(latestReply(page).locator('.katex').first()).toBeVisible();
  const practice = latestReply(page).getByRole('link', { name: /做一道练习/ });
  await expect(practice).toHaveAttribute('href', limitPractice);
  expect(await practice.evaluate(link => link.getBoundingClientRect().bottom <= link.closest('.tutor-log')!.getBoundingClientRect().bottom)).toBe(true);
  await checkLayout(page);
  await screenshot(page, '05-tutor-drawer-lecture-light.png');
  await practice.click();
  await expect(page).toHaveURL(new RegExp(limitPractice.replaceAll('.', '\\.')));
  await expect(drawer(page)).toHaveCount(0);
  await expect(questionCard(page)).toHaveAttribute('id', 'question-math.l1.q4');
});

test('解析和错题卡片能直接求助，深色错题复盘给出三步跳转', async ({ page }) => {
  await offline(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await navigate(page, limitPractice);
  const help = page.getByRole('button', { name: '这题卡壳？问老师拆解' });
  await expect(help).toHaveCount(0);
  await page.getByLabel('你的作答').fill('我把右边的值当成极限。');
  await page.getByRole('button', { name: '核对并保存作答' }).click();
  await page.getByRole('button', { name: '揭晓答案' }).click();
  await help.click();
  await expect(latestReply(page)).toContainText('我把右边的值当成极限');
  await expect(latestReply(page)).toContainText('从这里下手');
  await expect(latestReply(page)).toContainText('参考答案');
  await drawer(page).getByRole('button', { name: '关闭老师抽屉' }).click();
  await page.getByRole('combobox', { name: '错因', exact: true }).selectOption('条件漏读');
  await page.getByLabel('第一处卡点').fill('漏看左边的区间');
  await page.getByRole('button', { name: '记到错题本' }).click();
  await expect(page.getByText('已记录', { exact: true })).toBeVisible();

  await navigate(page, '#/mistakes');
  await page.getByRole('button', { name: '切换深色主题' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: '问老师这题' }).click();
  await expect(latestReply(page)).toContainText('漏看左边的区间');
  await drawer(page).getByRole('button', { name: '清空', exact: true }).click();
  await drawer(page).getByRole('button', { name: '关闭老师抽屉' }).click();
  await page.getByRole('button', { name: '让老师梳理我的全部错难点' }).click();
  await expect(latestReply(page)).toContainText('条件漏读 1 道');
  await expect(latestReply(page)).toContainText('三步安排');
  await expect(latestReply(page).getByRole('link')).toHaveCount(3);
  await checkLayout(page);
  await screenshot(page, '06-tutor-mistakes-review-dark.png');
  await latestReply(page).getByRole('link', { name: /先补这节讲义/ }).click();
  await expect(page.getByRole('heading', { name: /左右极限、连续与三类间断点/ })).toBeVisible();
  await expect(drawer(page)).toHaveCount(0);
});

for (const paper of ['math-diag', '301']) {
  test(`老师随计时作答锁定并在交卷后解锁 · ${paper}`, async ({ page }) => {
    await offline(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await navigate(page);
    await askTeacher(page).click();
    await expect(drawer(page)).toBeVisible();
    await page.evaluate(code => { location.hash = '#/exam/' + code; }, paper);
    await expect(drawer(page)).toBeVisible();
    await startOpenPaper(page);
    await expect(drawer(page)).toHaveCount(0);
    await expect(askTeacher(page)).toBeDisabled();
    await expect(askTeacher(page)).toHaveAttribute('title', '模考中已锁定');
    await expect(page.getByRole('timer')).toBeVisible();
    await page.reload();
    await expect(askTeacher(page)).toBeDisabled();
    await expect(drawer(page)).toHaveCount(0);
    await submit(page);
    await expect(askTeacher(page)).toBeEnabled();
    await page.getByRole('button', { name: '让老师帮我复盘这次失分', exact: true }).click();
    await expect(latestReply(page)).toContainText('先看这几处失分');
    await expect(latestReply(page).getByRole('link', { name: /独立重做/ })).toBeVisible();
  });
}

for (const width of [360, 768, 1440]) {
  for (const theme of ['light', 'dark']) {
    test(`老师聊天与设置无横向溢出 · ${width}px ${theme}`, async ({ page }) => {
      await offline(page);
      await page.setViewportSize({ width, height: width === 360 ? 760 : 900 });
      await navigate(page, limitLesson);
      if (theme === 'dark') await page.getByRole('button', { name: '切换深色主题' }).click();
      await page.getByRole('button', { name: '这节吃力？问老师' }).click();
      await expect(latestReply(page).locator('.katex')).not.toHaveCount(0);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await checkLayout(page);
      const panel = drawer(page);
      await expect(panel.getByRole('button', { name: '出一道更简单的热身题' })).toBeVisible();
      await panel.getByRole('button', { name: '设置', exact: true }).click();
      await panel.getByRole('radio', { name: /自定义 API/ }).check();
      await expect(panel.getByLabel('API Key（可留空）')).toHaveAttribute('type', 'password');
      const box = await panel.evaluate(element => ({ left: element.getBoundingClientRect().left,
        right: element.getBoundingClientRect().right, width: innerWidth, scrollWidth: element.scrollWidth, clientWidth: element.clientWidth }));
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(box.width + 1);
      expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth + 1);
      await checkLayout(page);
      await panel.getByRole('radio', { name: /离线伴学/ }).check();
      await panel.getByRole('button', { name: '设置', exact: true }).click();
      await panel.getByRole('button', { name: '出一道更简单的热身题' }).click();
      await expect(quizCard(page).getByLabel('填写答案')).toBeVisible();
      expect(await quizCard(page).evaluate(element => element.scrollWidth - element.clientWidth), '微测卡横向溢出').toBeLessThanOrEqual(1);
      await panel.getByRole('button', { name: '记忆本', exact: true }).click();
      await expect(memoryPanel(page).getByText('学习画像', { exact: true })).toBeVisible();
      for (const selector of ['.tutor-drawer', '.tutor-memory']) {
        const overflow = await page.locator(selector).evaluate(element => element.scrollWidth - element.clientWidth);
        expect(overflow, selector + ' 横向溢出').toBeLessThanOrEqual(1);
      }
      await checkLayout(page);
    });
  }
}

for (const paper of ['math-diag', 'en-diag']) {
  test(`离开考场仍跨标签页锁定老师并按时交卷 · ${paper}`, async ({ page, context }) => {
    const time = new Date('2026-12-07T01:00:00Z');
    const study = await context.newPage();
    await page.clock.install({ time });
    await study.clock.install({ time });
    await navigate(study);
    await askTeacher(study).click();
    await expect(drawer(study)).toBeVisible();
    await navigate(page, '#/exam/' + paper);
    await startOpenPaper(page);
    const attempt = Object.values((await getProgress(page)).attempts)[0];
    await expect(drawer(study)).toHaveCount(0);
    await expect(askTeacher(study)).toBeDisabled();
    await page.getByRole('link', { name: '讲义馆', exact: true }).click();
    await expect(askTeacher(page)).toBeDisabled();
    await page.close();
    const now = await study.evaluate(() => Date.now());
    await study.clock.fastForward(attempt.deadlineAt! - now + 1000);
    await expect.poll(async () => (await getProgress(study)).attempts[attempt.id].submittedAt).toBe(attempt.deadlineAt);
    await expect(askTeacher(study)).toBeEnabled();
    const result = (await getProgress(study)).attempts[attempt.id];
    expect(result.status).toBe('complete');
    expect(result.scores[attempt.questionIds[0]]).toMatchObject({ status: 'blank', score2: 0 });
  });
}

test('探测到 Codex 也默认离线，主动切换后可选模型并停止回答', async ({ page }) => {
  const pendingResponse: { release?: () => void } = {};
  const delayed = new Promise<void>(resolve => { pendingResponse.release = resolve; });
  await page.route('**/api/tutor/status', route => route.fulfill({ json: { ok: true, codexAvailable: true,
    codexCommandHint: 'codex.exe', defaultMode: 'codex', modes: ['codex', 'openai-compatible', 'offline'] } }));
  await page.route('**/api/tutor/chat', async route => {
    await delayed;
    await route.fulfill({ json: { ok: true, mode: 'codex', reply: '已被停止的回答。' } }).catch(() => {});
  });
  try {
    await navigate(page);
    await askTeacher(page).click();
    await expect(drawer(page).getByText('离线伴学', { exact: true })).toBeVisible();
    let offlineRequests = 0;
    page.on('request', request => { if (request.url().endsWith('/api/tutor/chat')) offlineRequests++; });
    await drawer(page).getByRole('button', { name: '帮我梳理错题与薄弱点' }).click();
    await expect(latestReply(page)).toContainText('错题本还是空的');
    expect(offlineRequests).toBe(0);
    await drawer(page).getByRole('button', { name: '清空', exact: true }).click();
    const settings = drawer(page).getByRole('button', { name: '设置', exact: true });
    await settings.click();
    await drawer(page).getByRole('radio', { name: /本机 Codex/ }).check();
    await expect(drawer(page).getByText('已找到本机 Codex')).toBeVisible();
    await drawer(page).getByRole('button', { name: '选用 gpt-6.2-sol' }).click();
    await drawer(page).getByLabel('思考速度').selectOption('high');
    await settings.click();
    const sent = page.waitForRequest(request => request.url().endsWith('/api/tutor/chat'));
    await drawer(page).getByRole('button', { name: '帮我梳理错题与薄弱点' }).click();
    expect((await sent).postDataJSON()).toMatchObject({ mode: 'codex', codex: { model: 'gpt-6.2-sol', reasoningEffort: 'high' } });
    await drawer(page).getByRole('button', { name: '停止', exact: true }).click();
    const stored = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}'), tutorStorage);
    expect(stored.messages).toHaveLength(1);
    await expect(drawer(page).getByText('已停止生成。')).toBeVisible();
    await expect(latestReply(page)).toHaveCount(0);
  } finally {
    pendingResponse.release?.();
  }
});

test('高数页查二倍角和定语从句，参考教材可以跳到另一章', async ({ page }) => {
  await offline(page);
  const indexRequests: string[] = [];
  page.on('request', request => { if (request.url().endsWith('/search-index.json')) indexRequests.push(request.url()); });
  await navigate(page, limitLesson);
  await askTeacher(page).click();
  expect(indexRequests).toHaveLength(0);
  await sendQuestion(page, '二倍角公式');
  const references = () => latestReply(page).getByRole('navigation', { name: '参考教材' });
  await expect(references().getByRole('link').first()).toHaveAttribute('href', doubleAngle);
  await expect(latestReply(page)).toContainText('把');
  await expect(latestReply(page).locator('.katex').first()).toBeVisible();
  await sendQuestion(page, '定语从句怎么切');
  const chapter = references().getByRole('link').first();
  await expect(chapter).toHaveAttribute('href', relativeClause);
  await expect(latestReply(page)).toContainText('I kept the note');
  await chapter.click();
  await expect(page).toHaveURL(new RegExp(relativeClause.replaceAll('.', '\\.')));
  await expect(page.getByRole('heading', { name: '俄罗斯套娃：从句给谁干活' })).toBeVisible();
  await expect(drawer(page)).toHaveCount(0);
  expect(indexRequests).toHaveLength(1);
});

test('随堂微测卡用手写分式，答错降难度，等价答对标记掌握', async ({ page }) => {
  await offline(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await navigate(page);
  await askTeacher(page).click();
  await sendQuestion(page, '二倍角公式');
  await expect(latestReply(page).getByRole('navigation', { name: '参考教材' }).getByRole('link').first()).toHaveAttribute('href', doubleAngle);
  await drawer(page).getByRole('button', { name: '出一道更简单的热身题' }).click();
  const quiz = quizCard(page);
  await expect(quiz.locator('.katex-html .mfrac').first()).toBeVisible();
  await expect(latestReply(page).getByRole('navigation', { name: '参考教材' })).toBeVisible();
  await expect(quiz.getByText('参考答案')).toHaveCount(0);
  await checkLayout(page);
  await screenshot(page, '08-tutor-quiz-and-rag-light.png');

  await quiz.getByRole('button', { name: '先看提示' }).click();
  await expect(quiz.getByText('把两个数代进', { exact: false })).toBeVisible();
  await quiz.getByRole('button', { name: '收起提示' }).click();
  await quiz.getByLabel('填写答案').fill('0');
  await quiz.getByRole('button', { name: '检查答案' }).click();
  await expect(quiz.getByRole('status')).toHaveText('这题答错了');
  await expect(quiz.locator('.tutor-quiz-result .katex-html .mfrac').first()).toBeVisible();
  await expect(quiz.getByRole('link', { name: '回讲义复习' })).toHaveAttribute('href', doubleAngle);
  await quiz.getByRole('button', { name: '记进薄弱记忆本' }).click();
  await expect(quiz.getByRole('button', { name: '已记进记忆本' })).toBeDisabled();
  await quiz.getByRole('button', { name: '再降难度出一道更简单的' }).click();
  await expect(quiz).toContainText('系数');
  await quiz.getByLabel('填写答案').fill('4/2');
  await quiz.getByRole('button', { name: '检查答案' }).click();
  await expect(quiz.getByRole('status')).toHaveText('答对了');
  await quiz.getByRole('button', { name: '标记为已掌握' }).click();
  await expect(quiz.getByRole('button', { name: '已标记为已掌握' })).toBeDisabled();
  const memory = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}').memory, tutorStorage);
  expect(memory).toEqual([expect.objectContaining({ status: 'mastered', href: doubleAngle })]);
  await quiz.getByRole('button', { name: '再来一道进阶热身' }).click();
  await expect(quiz).toContainText('已知');
  await expect(quiz.locator('.katex-html .mfrac').first()).toBeVisible();
});

test('记忆本能同步错题、记下老师反馈、改状态、刷新，再用独立备份恢复', async ({ page }) => {
  await offline(page);
  await page.setViewportSize({ width: 1440, height: 1080 });
  await navigate(page, limitPractice);
  await page.getByLabel('你的作答').fill('只看了一边的值');
  await page.getByRole('button', { name: '核对并保存作答' }).click();
  await page.getByRole('button', { name: '揭晓答案' }).click();
  await page.getByRole('combobox', { name: '错因', exact: true }).selectOption('条件漏读');
  await page.getByLabel('第一处卡点').fill('没对照左右两边的值');
  await page.getByRole('button', { name: '记到错题本' }).click();
  await expect(page.getByText('已记录', { exact: true })).toBeVisible();
  await navigate(page);
  await page.getByRole('button', { name: '切换深色主题' }).click();
  await askTeacher(page).click();
  const memoryButton = drawer(page).getByRole('button', { name: '记忆本', exact: true });
  await memoryButton.click();
  const panel = memoryPanel(page);
  await expect(panel.getByText('条件漏读 1', { exact: true })).toBeVisible();
  await panel.getByRole('button', { name: '从错题本同步薄弱点' }).click();
  await expect(panel.getByText('没对照左右两边的值', { exact: false })).toBeVisible();
  await panel.getByLabel('主题').fill('二倍角');
  await panel.getByLabel('学科').selectOption('math');
  await panel.getByLabel('一句话备注').fill('余弦那一项容易写反');
  await panel.getByRole('button', { name: '添加到记忆本' }).click();
  const manual = panel.getByRole('article', { name: '二倍角', exact: true });
  await manual.getByRole('button', { name: '编辑' }).click();
  await panel.getByLabel('一句话备注').fill('正余弦的位置容易放反');
  await panel.getByRole('button', { name: '保存修改' }).click();
  await expect(manual).toContainText('正余弦的位置容易放反');
  await drawer(page).getByRole('button', { name: '设置', exact: true }).click();
  await expect(panel).toHaveCount(0);
  await memoryButton.click();
  await expect(drawer(page).getByRole('region', { name: '连接设置' })).toHaveCount(0);
  await memoryButton.click();

  await sendQuestion(page, '二倍角公式');
  await expect(latestReply(page)).toContainText('正余弦的位置容易放反');
  await latestReply(page).getByRole('button', { name: '仍吃力，记进记忆本' }).click();
  await expect(latestReply(page).getByText('已记进记忆本。', { exact: true })).toBeVisible();
  await memoryButton.click();
  await manual.getByRole('button', { name: '仍吃力', exact: true }).click();
  await manual.getByRole('button', { name: '好转中', exact: true }).click();
  await expect(manual.getByRole('button', { name: '已听懂', exact: true })).toBeVisible();
  await page.reload();
  await askTeacher(page).click();
  await memoryButton.click();
  await expect(manual.getByRole('button', { name: '已听懂', exact: true })).toBeVisible();
  await expect(manual.getByRole('link', { name: '查看教材' })).toHaveAttribute('href', doubleAngle);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await checkLayout(page);
  await screenshot(page, '09-tutor-memory-profile-dark.png');

  await manual.getByRole('button', { name: '让老师按记忆出题' }).click();
  await expect(quizCard(page)).toContainText('已知');
  await expect(quizCard(page).locator('.katex-html .mfrac').first()).toBeVisible();
  await navigate(page, '#/mistakes/data');
  const pendingDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出老师记忆' }).click();
  const download = await pendingDownload;
  const backup = await readFile(await download.path());
  expect(JSON.parse(backup.toString()).memory).toHaveLength(2);
  await askTeacher(page).click();
  await memoryButton.click();
  await manual.getByRole('button', { name: '删除' }).click();
  await expect(manual).toHaveCount(0);
  await drawer(page).getByRole('button', { name: '关闭老师抽屉' }).click();
  await page.getByLabel('导入老师记忆').setInputFiles({ name: download.suggestedFilename(), mimeType: 'application/json', buffer: backup });
  await expect(page.getByText('已将备份中的 2 条记忆合并到记忆本。')).toBeVisible();
  await askTeacher(page).click();
  await memoryButton.click();
  await expect(manual.getByRole('button', { name: '已听懂', exact: true })).toBeVisible();
});

test('流式回复分片可见，quiz-json 保持隐藏，停止会断开上游且不保存半条回复', async ({ page }) => {
  const upstream: { response: ServerResponse; body: { stream: boolean; messages: { content: string }[] } }[] = [];
  const fakeApi = createServer(async (request, response) => {
    let received = '';
    for await (const part of request) received += part;
    response.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    response.flushHeaders();
    upstream.push({ response, body: JSON.parse(received) });
  });
  fakeApi.listen(0, '127.0.0.1');
  await once(fakeApi, 'listening');
  const address = fakeApi.address();
  if (!address || typeof address === 'string') throw new Error('测试上游未取得监听端口');

  try {
    await page.addInitScript(key => localStorage.setItem(key, JSON.stringify({
      settings: { mode: 'openai-compatible', baseUrl: 'http://127.0.0.1:1/v1', apiModel: 'playwright' },
      memory: [{ id: 'memory-test', topic: '二倍角', subject: 'math', status: 'struggling', note: '记得乘二', updatedAt: 1, source: 'manual' }],
    })), tutorStorage);
    await page.route('**/api/tutor/chat', route => {
      const payload = route.request().postDataJSON();
      return route.continue({ postData: JSON.stringify({ ...payload, api: { ...payload.api, baseUrl: `http://127.0.0.1:${address.port}/v1` } }) });
    });
    await navigate(page);
    await askTeacher(page).click();
    const settings = drawer(page).getByRole('button', { name: '设置', exact: true });
    await settings.click();
    await drawer(page).getByRole('checkbox', { name: /随提问发送学习记录/ }).check();
    await settings.click();
    const request = page.waitForRequest(request => request.url().endsWith('/api/tutor/chat'));
    await sendQuestion(page, '出一道二倍角的热身题');
    expect((await request).postDataJSON()).toMatchObject({ stream: true, context: {
      retrieved: expect.arrayContaining([expect.objectContaining({ href: doubleAngle })]),
      learnerMemory: [expect.objectContaining({ topic: '二倍角', note: '记得乘二' })],
    } });
    await expect.poll(() => upstream.length).toBe(1);
    expect(upstream[0].body.stream).toBe(true);
    expect(upstream[0].body.messages.at(-1)?.content).toContain('记得乘二');
    const delta = (res: ServerResponse, text: string) => res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\r\n\r\n`);
    const draft = drawer(page).locator('.tutor-draft');
    const source = upstream[0].response;
    delta(source, '先写第一步。');
    await expect(draft).toHaveText('先写第一步。');
    await expect(quizCard(page)).toHaveCount(0);
    delta(source, '\n\n再做一道小题。\n```qui');
    await expect(draft).toContainText('再做一道小题。');
    await expect(draft).not.toContainText('qui');
    const quiz = { kind: 'choice', difficulty: 'warmup', topic: '二倍角', subject: 'math',
      prompt: '计算 $\\frac{1}{2}+\\frac{1}{4}$。', options: [
        { id: 'A', text: '$\\frac{3}{4}$' }, { id: 'B', text: '$\\frac{1}{4}$' },
        { id: 'C', text: '$\\frac{1}{8}$' }, { id: 'D', text: '$\\frac{1}{2}$' },
      ], answer: 'A', hint: '先通分。', explanation: '**手写解析** $\\frac{2}{4}+\\frac{1}{4}=\\frac{3}{4}$。', lessonHref: doubleAngle };
    delta(source, 'z-json\n' + JSON.stringify(quiz) + '\n```');
    source.end('data: [DONE]\r\n\r\n');
    await expect(draft).toHaveCount(0);
    await expect(quizCard(page).getByRole('group', { name: '选择一项作答' }).getByRole('button')).toHaveCount(4);
    await expect(latestReply(page)).not.toContainText('quiz-json');
    await expect(latestReply(page)).not.toContainText('手写解析');
    await expect(latestReply(page).locator('pre')).toHaveCount(0);
    await quizCard(page).locator('.tutor-quiz-option').first().click();
    await expect(quizCard(page).getByRole('status')).toHaveText('答对了');

    await sendQuestion(page, '再解释一下二倍角');
    await expect.poll(() => upstream.length).toBe(2);
    delta(upstream[1].response, '这半句等下要停止。');
    await expect(draft).toContainText('这半句等下要停止。');
    await drawer(page).getByRole('button', { name: '停止', exact: true }).click();
    await expect(draft).toHaveCount(0);
    await expect(drawer(page).getByText('已停止生成。', { exact: true })).toBeVisible();
    await expect.poll(() => upstream[1].response.destroyed).toBe(true);
    const messages = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}').messages, tutorStorage);
    expect(messages.map((message: { role: string }) => message.role)).toEqual(['user', 'assistant', 'user']);
    expect(JSON.stringify(messages)).not.toContain('这半句等下要停止。');
    await checkLayout(page);
  } finally {
    const closed = once(fakeApi, 'close');
    fakeApi.close();
    fakeApi.closeAllConnections();
    await closed;
  }
});

test('自定义 API 设置持久化，远程 Markdown 只渲染安全文本、公式和本机链接', async ({ page }) => {
  await offline(page);
  await page.route('**/api/tutor/chat', route => route.fulfill({ json: { ok: true, mode: 'openai-compatible',
    reply: '**先看公式** $x^2$。\n\n$$\n\\frac{1}{2}\n$$\n\n先做 1/(k+1)，结果 3/4。日期 2026/03/04，地址 https://example.test/3/4。\n\n1. `对照`\n\n<img src="https://example.test/leak.png">\n\n[外站](https://example.test)\n\n[本机](#/mistakes)',
  } }));
  await navigate(page);
  await askTeacher(page).click();
  const settings = drawer(page).getByRole('button', { name: '设置', exact: true });
  await settings.click();
  await drawer(page).getByRole('radio', { name: /自定义 API/ }).check();
  await drawer(page).getByLabel('Base URL').fill('https://example.test/v1');
  await drawer(page).getByLabel('API Key（可留空）').fill('TEST_KEY');
  await drawer(page).getByLabel('Model', { exact: true }).fill('classroom');
  await settings.click();
  const sent = page.waitForRequest(request => request.url().endsWith('/api/tutor/chat'));
  await drawer(page).getByRole('button', { name: '用大白话再讲一遍' }).click();
  expect((await sent).postDataJSON()).toMatchObject({ mode: 'openai-compatible', api: {
    baseUrl: 'https://example.test/v1', apiKey: 'TEST_KEY', model: 'classroom',
  } });
  await expect(latestReply(page).locator('.katex')).toHaveCount(4);
  await expect(latestReply(page).locator('.katex-html .mfrac')).toHaveCount(3);
  await expect(latestReply(page)).toContainText('日期 2026/03/04，地址 https://example.test/3/4。');
  await expect(latestReply(page).locator('ol code')).toHaveText('对照');
  await expect(latestReply(page).locator('img')).toHaveCount(0);
  await expect(latestReply(page).getByRole('link', { name: '外站' })).toHaveCount(0);
  await expect(latestReply(page).getByRole('link', { name: '本机' })).toHaveAttribute('href', '#/mistakes');
  await page.reload();
  await askTeacher(page).click();
  await settings.click();
  await expect(drawer(page).getByLabel('API Key（可留空）')).toHaveValue('TEST_KEY');
});

test('生产服务保留静态安全行为，只为老师开放两条 API 路径', async ({ request, baseURL }) => {
  const status = await request.get('/api/tutor/status');
  expect(status.status()).toBe(200);
  expect(await status.json()).toMatchObject({ ok: true, modes: ['codex', 'openai-compatible', 'offline'] });
  const start = await request.get('/');
  expect(start.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
  expect((await request.post('/')).status()).toBe(405);
  expect((await request.get('/', { headers: { Host: new URL(baseURL!).host.replace('127.0.0.1', 'localhost') } })).status()).toBe(421);
  expect((await request.get('/that-file-does-not-exist')).status()).toBe(404);
  expect((await request.get('/api/tutor/unknown')).status()).toBe(404);
  expect((await request.post('/api/tutor/chat', { headers: { Origin: 'https://example.test' }, data: { mode: 'offline', text: '测试' } })).status()).toBe(403);
});
