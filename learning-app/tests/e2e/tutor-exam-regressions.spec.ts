import { expect, navigate, test } from './fixtures';
import { getProgress, startPaper, showScore } from './exam-helpers';

test('提前手动交卷后离开考场，评分仍完成且保留原交卷时间', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-07T01:00:00Z') });
  let started!: () => void;
  let release!: () => void;
  const responseStarted = new Promise<void>(resolve => { started = resolve });
  const responseMayFinish = new Promise<void>(resolve => { release = resolve });
  await page.route('**/data/review/math.diag.json', async route => {
    started();
    await responseMayFinish;
    await route.continue();
  });

  await startPaper(page, 'math-diag');
  const original = Object.values((await getProgress(page)).attempts)[0];
  const originalUrl = page.url();
  await page.getByRole('button', { name: '交卷', exact: true }).click();
  await page.getByRole('button', { name: '确认交卷', exact: true }).click();
  await responseStarted;
  const teacher = page.getByRole('button', { name: '问老师', exact: true });
  const frozenAt = (await getProgress(page)).attempts[original.id].frozenAt!;
  try {
    expect(frozenAt).toBeLessThan(original.deadlineAt!);
    await page.getByRole('link', { name: '讲义馆', exact: true }).click();
    await expect(page).toHaveURL(/#\/lectures$/u);
    await expect(teacher).toBeDisabled();
  } finally { release(); }

  await expect(teacher).toBeEnabled();
  const progress = await getProgress(page);
  expect(progress.attempts[original.id]).toMatchObject({ status: 'complete', frozenAt, submittedAt: frozenAt });
  expect(Object.values(progress.mistakes).every(mistake => mistake.attempts.length === 1)).toBe(true);
  await page.goto(originalUrl);
  await showScore(page, 0, 100);
  expect(await getProgress(page)).toEqual(progress);
});

test('联网会话隔离离线和旧历史，学习记录需主动开启，切换或刷新后重置', async ({ page }) => {
  const offline = 'offline-only-synthetic-marker-408';
  const legacy = 'legacy-synthetic-marker';
  const note = 'private-note-synthetic-marker';
  const outgoing: { mode: string; text: string; history: { role: string; content: string }[]; context: Record<string, unknown> }[] = [];
  await page.addInitScript(({ legacy, note }) => {
    if (!localStorage.getItem('kaoyan-tutor-v1')) localStorage.setItem('kaoyan-tutor-v1', JSON.stringify({
      messages: [{ role: 'user', content: legacy, id: 'legacy' }],
      memory: [{ id: 'local-note', topic: '二倍角', subject: 'math', status: 'struggling', note, updatedAt: 1, source: 'manual' }],
    }));
  }, { legacy, note });
  await page.route('**/api/tutor/status', route => route.fulfill({ json: { ok: true, codexAvailable: true } }));
  await page.route('**/api/tutor/chat', async route => {
    outgoing.push(route.request().postDataJSON());
    await route.fulfill({ json: { ok: true, reply: 'Mock reply ' + outgoing.length } });
  });

  await navigate(page);
  const teacher = page.getByRole('button', { name: '问老师', exact: true });
  await teacher.click();
  const box = page.getByRole('dialog', { name: '随身老师' });
  const settings = box.getByRole('button', { name: '设置', exact: true });
  const sharing = box.getByRole('checkbox', { name: /随提问发送学习记录/ });
  const ask = async (text: string) => {
    await box.getByLabel('给老师的问题').fill(text);
    await box.getByRole('button', { name: '发送', exact: true }).click();
  };
  const askOnline = async (text: string, n: number) => {
    await ask(text);
    await expect(box.locator('.tutor-answer').last()).toHaveText(new RegExp('Mock reply ' + n));
    expect(outgoing).toHaveLength(n);
    const payload = outgoing[n - 1];
    expect(JSON.stringify(payload)).not.toContain(offline);
    expect(JSON.stringify(payload)).not.toContain(legacy);
    return payload;
  };

  await ask(offline);
  await expect(box.locator('.tutor-answer').last()).toBeVisible();
  expect(outgoing).toHaveLength(0);
  await settings.click();
  await box.getByRole('radio', { name: /自定义 API/ }).check();
  await box.getByLabel('Base URL', { exact: true }).fill('http://127.0.0.1:61111/v1');
  await box.getByLabel('Model', { exact: true }).fill('mock');
  await expect(sharing).not.toBeChecked();
  expect(outgoing).toHaveLength(0);
  await settings.click();
  const first = await askOnline('第一个联网问题', 1);
  expect(first.history).toEqual([]);
  expect(first.context).not.toHaveProperty('learnerMemory');
  expect(first.context).not.toHaveProperty('weakSummary');
  await expect(box.getByText(offline, { exact: true })).toBeVisible();
  const second = await askOnline('同一连接继续问', 2);
  expect(second.history).toContainEqual({ role: 'user', content: '第一个联网问题' });

  await settings.click();
  await sharing.check();
  await settings.click();
  const third = await askOnline('允许分享学习记录', 3);
  expect(third.history).toEqual([]);
  expect(third.context.learnerMemory).toEqual([expect.objectContaining({ note })]);

  await settings.click();
  await box.getByLabel('API Key（可留空）').fill('synthetic-key-new-account');
  await expect(sharing).not.toBeChecked();
  await settings.click();
  const fourth = await askOnline('同一地址换账号', 4);
  expect(fourth.history).toEqual([]);
  expect(fourth.context).not.toHaveProperty('learnerMemory');

  await page.reload();
  await teacher.click();
  const fifth = await askOnline('刷新后新问题', 5);
  expect(fifth.history).toEqual([]);
  expect(fifth.context).not.toHaveProperty('learnerMemory');
  await expect(box.getByText(offline, { exact: true })).toBeVisible();

  await settings.click();
  await box.getByRole('radio', { name: /本机 Codex/ }).check();
  await settings.click();
  const sixth = await askOnline('切到本机 Codex', 6);
  expect(sixth.mode).toBe('codex');
  expect(sixth.history).toEqual([]);
});

test('当前作答也不会随联网请求默认发送', async ({ page }) => {
  const answer = 'private-answer-synthetic-marker';
  await page.addInitScript(() => localStorage.setItem('kaoyan-tutor-v1', JSON.stringify({
    settings: { mode: 'openai-compatible', baseUrl: 'http://127.0.0.1:61111/v1', apiModel: 'mock' },
  })));
  await page.route('**/api/tutor/chat', route => route.fulfill({ json: { ok: true, reply: 'Mock reply.' } }));
  await navigate(page, '#/practice/math.l1/math.l1.q4');
  await page.getByLabel('你的作答').fill(answer);
  await page.getByRole('button', { name: '核对并保存作答' }).click();
  await page.getByRole('button', { name: '揭晓答案' }).click();
  const help = page.getByRole('button', { name: '这题卡壳？问老师拆解' });
  const nextRequest = () => page.waitForRequest(request => new URL(request.url()).pathname === '/api/tutor/chat');
  const first = nextRequest();
  await help.click();
  const defaultPayload = (await first).postDataJSON();
  expect(defaultPayload.context.activeQuestion).toHaveProperty('id', 'math.l1.q4');
  expect(defaultPayload.context.activeQuestion).not.toHaveProperty('userAnswer');
  expect(JSON.stringify(defaultPayload)).not.toContain(answer);
  const box = page.getByRole('dialog', { name: '随身老师' });
  const settings = box.getByRole('button', { name: '设置', exact: true });
  await settings.click();
  await box.getByRole('checkbox', { name: /随提问发送学习记录/ }).check();
  await settings.click();
  const second = nextRequest();
  await help.click();
  expect((await second).postDataJSON().context.activeQuestion.userAnswer).toBe(answer);
});
