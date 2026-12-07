import type { Page } from '@playwright/test';
import type { ArcadeProgress } from '../../src/arcade/types';
import type { WorkshopData } from '../../src/visuals/english/types';
import { checkLayout, checkThemeContrast, expect, navigate, screenshot, test } from './fixtures';
import { earnMaxRubric, getProgress, questionCard, readDist, saveRubric, startPaper, storageKey, submit } from './exam-helpers';

const arcadeKey = 'kaoyan-arcade-v1';
const desktop = { width: 1440, height: 900 };
const fixedDay = new Date('2026-12-07T04:00:00Z');
const sevenDaysLater = '2026-12-14';
const main = (page: Page) => page.getByRole('main');
const nav = (page: Page) => page.getByRole('navigation', { name: '学习模块' });
const button = (page: Page, name: string | RegExp) => main(page).getByRole('button', { name, exact: true });
const stageFeedback = (page: Page) => page.locator('.arcade-turn-status .arcade-feedback');
const mistakeFeedback = (page: Page) => page.locator('.arcade-turn-status .is-mistake');
const recap = (page: Page) => page.locator('.arcade-recap');
const advance = (page: Page) => button(page, '迎接下一招');
const gameCleared = (page: Page) => main(page).getByText('通关', { exact: true });

async function savedGame(page: Page): Promise<ArcadeProgress> {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}'), arcadeKey);
}

async function learningBytes(page: Page) {
  return page.evaluate(key => localStorage.getItem(key), storageKey);
}

async function expectRecap(page: Page, lesson: string, question: string) {
  await expect(recap(page).locator(`a[href="${lesson}"]`)).toBeVisible();
  await expect(recap(page).locator(`a[href="${question}"]`)).toBeVisible();
  await expect(recap(page).getByRole('button', { name: '问老师', exact: true })).toBeEnabled();
}

async function chooseChain(page: Page, left: string, right: string) {
  await button(page, `左值 ${left}`).click();
  await button(page, `右值 ${right}`).click();
  await button(page, '确认操作').click();
}

async function issue(page: Page, instruction: RegExp) {
  await button(page, instruction).click();
  await button(page, '发射所选指令').click();
}

test('副本的三个入口、六张卡、深链刷新、后退与越界容错', async ({ page }) => {
  await navigate(page);
  await main(page).getByRole('link', { name: /副本闯关.*约 2 分钟/ }).click();
  await expect(page).toHaveURL(/#\/arcade$/u);
  await expect(main(page).getByRole('heading', { name: '副本闯关', exact: true })).toBeVisible();
  await expect(page.locator('.arcade-game-card')).toHaveCount(6);
  await expect(page.locator('.arcade-medals [role=img]')).toHaveCount(6);
  await expect(page.locator('.arcade-game-grades a')).toHaveCount(29);
  await expect(main(page).getByRole('progressbar', { name: '总星数' })).toHaveAttribute('max', '87');

  await main(page).getByRole('link', { name: '断链危机', exact: true }).click();
  await main(page).getByRole('link', { name: /1\. 头插救援/ }).click();
  await expect(page).toHaveURL(/#\/arcade\/chain\/1\?play=single$/u);
  await chooseChain(page, 'S.next', 'head');
  await expect(stageFeedback(page)).toContainText('S.next = head');
  await page.reload();
  await expect(stageFeedback(page)).toContainText('S.next = head');
  await expect(main(page).getByRole('img', { name: /S 的 next 指向 A/ })).toBeVisible();
  await page.goBack();
  await expect(main(page).getByRole('heading', { name: '断链危机', exact: true })).toBeVisible();

  await nav(page).getByRole('link', { name: '副本闯关', exact: true }).click();
  await expect(main(page).getByRole('heading', { name: '副本闯关', exact: true })).toBeVisible();
  await nav(page).getByRole('link', { name: '错题本', exact: true }).click();
  await main(page).getByRole('link', { name: '进入错题 Boss 讨伐战', exact: true }).click();
  await expect(page).toHaveURL(/#\/arcade\/boss$/u);
  await main(page).getByRole('link', { name: /副本大厅/ }).click();
  await expect(page).toHaveURL(/#\/arcade$/u);

  for (const path of ['chain/0', 'english/5', 'math/999', 'missing/1']) {
    await navigate(page, `#/arcade/${path}`);
    await expect(main(page).getByRole('heading', { name: '找不到这个副本关卡' })).toBeVisible();
    await main(page).getByRole('link', { name: '返回副本大厅' }).click();
    await expect(page).toHaveURL(/#\/arcade$/u);
  }
});

test('断链危机全键盘头插三星，中插丢失 B/C 并有回链', async ({ page }) => {
  await page.setViewportSize(desktop);
  await navigate(page);
  await page.getByLabel('备考卷种').selectOption('302+204');
  await expect.poll(() => learningBytes(page)).not.toBeNull();
  const before = await learningBytes(page);
  await navigate(page, '#/arcade/chain/1?play=single');
  await expect(button(page, '左值 S.next')).toBeEnabled();
  await page.keyboard.press('ArrowRight');
  await expect(button(page, '左值 S.next')).toBeFocused();
  await page.keyboard.press('1');
  await expect(button(page, '右值 head')).toBeFocused();
  await page.keyboard.press('1');
  await expect(button(page, '确认操作')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(stageFeedback(page)).toContainText('S.next = head');
  await page.keyboard.press('2');
  await expect(button(page, '右值 head')).toBeFocused();
  await page.keyboard.press('2');
  await page.keyboard.press('Enter');
  await expect(gameCleared(page)).toBeVisible();
  expect((await savedGame(page)).stars.chain?.[1]).toBe(3);

  await navigate(page, '#/arcade/chain/3?play=single');
  await chooseChain(page, 'A.next', 'S');
  await expect(mistakeFeedback(page)).toContainText('B、C 失去所有入口');
  await expect(page.locator('.arcade-chain-node[data-lost=true]')).toHaveCount(2);
  await expect(main(page)).toContainText('护心 2 / 3');
  await expectRecap(page, '#/lectures/cs.ds/cs.ds.ds01', '#/practice/cs.l1/cs.l1.q2');
  await screenshot(page, '14-arcade-chain-and-pipe.png');
  await button(page, '看下一步预演').click();
  await expect(page.locator('.arcade-chain-thread[data-loop=true]')).toHaveCount(1);
  await button(page, '回到安全盘面').click();
  await expect(page.locator('.arcade-chain-node[data-lost=true]')).toHaveCount(0);
  expect(await learningBytes(page)).toBe(before);
  await recap(page).locator('a[href="#/lectures/cs.ds/cs.ds.ds01"]').click();
  await expect(main(page).getByRole('heading', { name: /链表/ }).first()).toBeVisible();
  await expect(page).toHaveURL(/#\/lectures\/cs\.ds\/cs\.ds\.ds01$/u);
});

test('流水线 EX3 转发通关，LD 过早使用时必须留气泡', async ({ page }) => {
  await navigate(page, '#/arcade/pipe/2?play=single');
  const before = await learningBytes(page);
  await button(page, '开启转发').click();
  await expect(button(page, '开启转发')).toHaveAttribute('aria-pressed', 'true');
  await issue(page, /A.*ADD r1/);
  await expect(stageFeedback(page)).toContainText('在第 1 拍');
  await issue(page, /B.*SUB r4/);
  await expect(gameCleared(page)).toBeVisible();
  await expect(stageFeedback(page)).toContainText('第 6 拍写回');
  await expect(page.locator('.pipe-forwarding')).toContainText('EX3 → EX4');

  await navigate(page, '#/arcade/pipe/3?play=single');
  await button(page, '开启转发').click();
  await expect(button(page, '开启转发')).toHaveAttribute('aria-pressed', 'true');
  await issue(page, /L.*LD r1/);
  await expect(stageFeedback(page)).toContainText('在第 1 拍');
  await issue(page, /U.*ADD r4/);
  await expect(mistakeFeedback(page)).toContainText('EX4 一开始就要 r1，新值在 MEM4 末才到');
  await expectRecap(page, '#/lectures/cs.co/cs.co.co12', '#/practice/cs.l2/cs.l2.q18');
  await button(page, '空等一拍').click();
  await expect(stageFeedback(page)).toContainText('第 2 拍取指位留空');
  await issue(page, /U.*ADD r4/);
  await expect(gameCleared(page)).toBeVisible();
  await expect(stageFeedback(page)).toContainText('第 7 拍写回');
  await expect(page.locator('.pipe-forwarding')).toContainText('MEM4 → EX5');
  for (let cycle = 7; cycle > 4; cycle--) {
    await button(page, '上一拍').click();
    await expect(main(page).getByRole('img', { name: `第 ${cycle - 1} 拍的流水线工位` })).toBeVisible();
  }
  await expect(main(page).getByRole('img', { name: '第 4 拍的流水线工位' })).toHaveAccessibleDescription(/执行 气泡/);
  expect(await learningBytes(page)).toBe(before);
});

test('死锁急救室 OPT 报出淘汰原因，七次缺页并打开 Belady 对照', async ({ page }) => {
  await navigate(page, '#/arcade/os/5?play=single');
  const before = await learningBytes(page);
  const pickFrame = (number: number) => button(page, new RegExp(`^第 ${number} 格`));
  const frames = [1, 2, 3, 3, 1, 2, 3, 1, 2, 1, 1, 3];
  const visits = page.getByRole('list', { name: '换页记录' }).getByRole('listitem');
  for (let index = 0; index < frames.length; index++) {
    if (index === 3) {
      await pickFrame(1).click();
      await expect(mistakeFeedback(page)).toContainText(/下次|最晚/u);
      await expect(visits).toHaveCount(3);
      await expectRecap(page, '#/lectures/cs.os/cs.os.os12', '#/practice/cs.l3/cs.l3.q13');
    }
    await pickFrame(frames[index]).click();
    await expect(visits).toHaveCount(index + 1);
  }
  await expect(gameCleared(page)).toBeVisible();
  await expect(stageFeedback(page)).toContainText('共 7 次缺页');
  await main(page).getByText('Belady 彩蛋 · FIFO 9→10', { exact: true }).click();
  await expect(main(page).getByRole('row', { name: 'FIFO 9 10' })).toBeVisible();
  expect(await learningBytes(page)).toBe(before);
});

test('路由器最长前缀优先，TCP Reno 恢复收到新确认后收窗', async ({ page }) => {
  await navigate(page, '#/arcade/net/2?play=single');
  const before = await learningBytes(page);
  await button(page, '出口 A').click();
  await expect(stageFeedback(page)).toContainText('A 口');
  await button(page, '出口 A').click();
  await expect(mistakeFeedback(page)).toContainText('出口 B 多匹配了 2 位（/26）');
  await expectRecap(page, '#/lectures/cs.net/cs.net.net07', '#/practice/cs.l4/cs.l4.q10');
  for (const exit of ['B', 'C', 'D']) {
    await button(page, `出口 ${exit}`).click();
    await expect(stageFeedback(page)).toContainText(`${exit} 口`);
  }
  await expect(gameCleared(page)).toBeVisible();

  await navigate(page, '#/arcade/net/5?play=single');
  for (const [index, [cwnd, threshold]] of [[8, 5], [5, 5], [6, 5], [7, 5], [8, 5], [1, 4]].entries()) {
    await button(page, `窗口 ${cwnd} · 门限 ${threshold}`).click();
    await expect(main(page).getByRole('list', { name: '窗口调整记录' }).getByRole('listitem')).toHaveCount(index + 1);
    if (index === 0) await expect(stageFeedback(page)).toContainText('临时窗口还要加上 3 个');
    if (index === 1) await expect(stageFeedback(page)).toContainText('窗口收回到门限 5');
  }
  await expect(gameCleared(page)).toBeVisible();
  await expect(stageFeedback(page)).toContainText('超时把窗口降到 1');
  expect(await learningBytes(page)).toBe(before);
});

const mathBoard = (page: Page) => page.locator('[data-math-card]');
const mathMethod = (page: Page, id: string) => mathBoard(page).locator(`[data-math-method="${id}"]`);
const mathTimer = (page: Page) => mathBoard(page).getByRole('timer', { name: '剩余时间' });
const mathFinalMethods = {
  '301': { Q24: 'geometric', Q25: 'test-endpoints', Q27: 'arc-length', Q29: 'surface-area' },
  '302': { B1: 'expand-second-order', B4: 'split-zero', B17: 'recurrence-parts', B20: 'cubic-boundaries' },
};
const mathCommonMethods = { Q16: 'split-zero', Q21: 'inner-x', Q22: 'triangle-y', Q23: 'polar-jacobian' };

async function finishMathDeck(page: Page, methods: Record<string, string>, beforeSolve?: (id: string) => Promise<void>) {
  const seen = new Set<string>();
  for (let index = 0; index < 4; index++) {
    await expect(mathBoard(page).locator('button[data-math-method]')).toHaveCount(4);
    const id = (await mathBoard(page).getAttribute('data-math-card'))!;
    expect(Object.hasOwn(methods, id), `本卷允许发出的牌 ${id}`).toBe(true);
    expect(seen.has(id)).toBe(false);
    seen.add(id);
    const formula = mathBoard(page).locator('[data-math-formula]');
    await expect(formula.locator('.katex').first()).toBeVisible();
    const before = await formula.locator('annotation').allTextContents();
    await beforeSolve?.(id);
    await mathMethod(page, methods[id]).click();
    await expect(formula).toHaveAttribute('aria-label', '变形后的式子');
    await expect(mathBoard(page).locator('[data-math-result] .katex').first()).toBeVisible();
    expect(await formula.locator('annotation').allTextContents()).not.toEqual(before);
    await button(page, index === 3 ? '结算本局' : '下一张牌').click();
    if (index < 3) await expect(mathBoard(page)).not.toHaveAttribute('data-math-card', id);
  }
  await expect(gameCleared(page)).toBeVisible();
  expect([...seen].sort()).toEqual(Object.keys(methods).sort());
}

test('数学拆弹分卷发牌、KaTeX 变形、错牌理由与改数题的老师上下文', async ({ page }) => {
  await page.setViewportSize(desktop);
  await navigate(page);
  await page.getByLabel('备考卷种').selectOption('302+204');
  await expect.poll(async () => (await getProgress(page)).settings.math).toBe('302');
  const before = await learningBytes(page);

  await navigate(page, '#/arcade/math/5?play=single');
  const volume = page.getByRole('combobox', { name: '数学卷种' });
  await expect(volume).toHaveValue('');
  await expect(mathBoard(page)).toHaveAttribute('data-math-card', /^B(?:1|4|17|20)$/u);
  await volume.selectOption('301');
  await expect(mathBoard(page)).toHaveAttribute('data-math-card', /^Q(?:24|25|27|29)$/u);
  await button(page, '舒缓模式').click();
  await expect(mathTimer(page)).toHaveCount(0);
  await finishMathDeck(page, mathFinalMethods['301'], async id => {
    await expect(recap(page).locator(`a[href="#/practice/math.l1/math.l1.q${id.slice(1)}"]`)).toBeVisible();
  });
  await expect(stageFeedback(page)).toContainText('100 分');
  expect((await savedGame(page)).mathFinal).toEqual({ '301': 3 });

  await volume.selectOption('302');
  await expect(mathBoard(page)).toHaveAttribute('data-math-card', /^B(?:1|4|17|20)$/u);
  await button(page, '舒缓模式').click();
  await expect(button(page, '舒缓模式')).toHaveAttribute('aria-pressed', 'true');
  const dataRequests: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.includes('math.mock.302.json')) dataRequests.push(path);
  });
  await finishMathDeck(page, mathFinalMethods['302'], async id => {
    await expect(recap(page).locator(`a[href="#/practice/math.mock.302/math.mock.302.q${id.slice(1)}"]`)).toBeVisible();
    await expect(recap(page).locator('a[href*="math.calc-down.s07"], a[href*="math.l1.q24"], a[href*="math.l1.q25"], a[href*="math.l1.q27"], a[href*="math.l1.q29"]')).toHaveCount(0);
    await expect(mathBoard(page)).not.toContainText(/级数|曲线积分|曲面积分/u);
    if (id === 'B1') {
      await expectRecap(page, '#/lectures/math.calc-up/math.calc-up.s05', '#/practice/math.mock.302/math.mock.302.q1');
      await mathMethod(page, 'first-order-only').click();
      await expect(mistakeFeedback(page)).toContainText('分母是二阶，需要再看分子的二阶项');
      await expect(main(page)).toContainText('护心 2 / 3');
      await mathMethod(page, 'no-square').click();
      await expect(stageFeedback(page)).toContainText('系数的 3 也要平方');
      await expect(main(page)).toContainText('护心 2 / 3');
      await recap(page).getByRole('button', { name: '问老师', exact: true }).click();
      const drawer = page.getByRole('dialog', { name: /老师/ });
      await expect(drawer).toContainText('找出分子里第一个没抵消的项');
      await expect(drawer).toContainText('3x');
      await drawer.getByRole('button', { name: '关闭老师抽屉' }).click();
    }
    if (id === 'B17') {
      await page.evaluate(() => window.scrollTo(0, 0));
      await checkLayout(page);
      await screenshot(page, '15-arcade-math-and-english.png');
    }
  });
  expect(dataRequests).toEqual([]);
  expect((await savedGame(page)).mathFinal).toEqual({ '301': 3, '302': 1 });
  await page.reload();
  await expect(volume).toHaveValue('302');
  await expect(mathBoard(page)).toHaveAttribute('data-math-card', /^B(?:1|4|17|20)$/u);
  await navigate(page, '#/arcade/math/4?play=single');
  await button(page, '舒缓模式').click();
  await expect(button(page, '舒缓模式')).toHaveAttribute('aria-pressed', 'true');
  await finishMathDeck(page, mathCommonMethods);
  await navigate(page, '#/arcade');
  await expect(page.locator('.arcade-card-math a[aria-label="第 5 关 · 3 星"]')).toBeVisible();
  expect(await learningBytes(page)).toBe(before);
});

test('数学每牌十秒，后台、老师、完整复盘暂停，舒缓模式关计时', async ({ page }) => {
  await page.clock.install({ time: fixedDay });
  await navigate(page, '#/arcade/math/1?play=single');
  await expect(mathTimer(page)).toBeVisible();
  const teacher = page.locator('.shell-tutor-button');
  const drawer = page.getByRole('dialog', { name: /老师/ });
  const close = drawer.getByRole('button', { name: '关闭老师抽屉' });
  await teacher.click();
  await expect(drawer).toBeVisible();
  await close.click();
  await expect(drawer).toHaveCount(0);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await button(page, '重开本关').click();
  await expect(mathTimer(page)).toHaveText('10 秒');
  await page.clock.runFor(3000);
  await expect(mathTimer(page)).toHaveText('7 秒');

  await teacher.click();
  await expect(drawer).toBeVisible();
  await expect(mathBoard(page).locator('.arcade-math-timer')).toContainText('暂停');
  await page.clock.runFor(12_000);
  await expect(mathTimer(page)).toHaveText('7 秒');
  await close.click();
  await button(page, '看完整解法').click();
  await expect(mathBoard(page).locator('[data-math-result]')).toBeVisible();
  await expect(mathBoard(page).locator('.arcade-math-timer')).toContainText('暂停');
  await page.clock.runFor(12_000);
  await expect(mathTimer(page)).toHaveText('7 秒');
  await button(page, '收起完整解法').click();

  // Headless Edge can keep both tabs visible. Deliver the same browser event explicitly.
  async function setHidden(hidden: boolean) {
    await page.evaluate(value => {
      Object.defineProperty(document, 'hidden', { configurable: true, value });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  }
  await setHidden(true);
  await expect(mathBoard(page).locator('.arcade-math-timer')).toContainText('暂停');
  await page.clock.runFor(12_000);
  await expect(mathTimer(page)).toHaveText('7 秒');
  await setHidden(false);
  await expect(mathBoard(page).locator('.arcade-math-timer')).not.toContainText('暂停');
  await page.clock.runFor(7000);
  await expect(mistakeFeedback(page)).toContainText('10 秒到了');
  await expect(main(page)).toContainText('护心 2 / 3');
  await expect(mathTimer(page)).toHaveCount(0);

  const firstCardChoices: Record<string, string> = { Q1: 'factor', Q2: 'conjugate', Q3: 'trig-limit', Q11: 'verify-lhopital' };
  const id = (await mathBoard(page).getAttribute('data-math-card'))!;
  await mathMethod(page, firstCardChoices[id]).click();
  await button(page, '下一张牌').click();
  await expect(mathTimer(page)).toHaveText('10 秒');
  await button(page, '舒缓模式').click();
  await expect(mathTimer(page)).toHaveCount(0);
  await page.clock.runFor(20_000);
  await expect(main(page)).toContainText('护心 2 / 3');
  await expect(mathBoard(page).locator('button[data-math-method]')).toHaveCount(4);
});

const englishLine = (page: Page, id: string) => page.locator(`[data-english-sentence="${id}"]`);

async function cutEnglish(page: Page, workshop: WorkshopData, id: string, ordinal: number) {
  const group = id.startsWith('L') ? 'lecture' : 'practice';
  const item = workshop.sentences.find(sentence => sentence.group === group && sentence.number === Number(id.slice(1)))!;
  const part = item.segments.filter(segment => segment.kind === 'modifier')[ordinal - 1];
  const choice = englishLine(page, id).locator(`button[data-english-offset="${part.start}"]`);
  await choice.click();
  await expect(choice).toHaveAttribute('data-cut', 'true');
}

test('英语完整过第一轮，切 rang 整块、保留 woke，五句对最低星计入大厅', async ({ page }) => {
  const workshop = await readDist<WorkshopData>('workshop');
  await navigate(page, '#/arcade/english/1');
  const before = await learningBytes(page);
  const firstRound = [
    [[1, 2], [1, 2]], [[], [1]], [[1, 2], [1, 2]], [[1, 2], [1, 2]], [[2], [1, 2]],
  ];
  for (const [index, [lecture, practice]] of firstRound.entries()) {
    const pair = index + 1;
    if (pair === 2) {
      const line = englishLine(page, 'L2');
      const woke = line.getByRole('button', { name: 'woke', exact: true });
      const rang = line.getByRole('button', { name: 'rang', exact: true });
      await rang.click();
      await expect(line.getByRole('list', { name: '收进页边的词块' })).toContainText('which the keeper rang at dawn');
      await expect(woke).toBeEnabled();
      await woke.click();
      await expect(mistakeFeedback(page)).toContainText('woke」是主句谓语');
      await expect(main(page)).toContainText('护心 2 / 3');
      await expect(woke).toBeEnabled();
      await expect(recap(page).locator('a[href="#/lectures/en.sentences/en.sentences.s03"]')).toBeVisible();
      await cutEnglish(page, workshop, 'L2', 2);
    } else {
      for (const ordinal of lecture) await cutEnglish(page, workshop, `L${pair}`, ordinal);
    }
    const review = page.getByRole('region', { name: '教材对照' });
    await expect(review.getByRole('heading', { name: '主干', exact: true })).toBeVisible();
    await expect(review.getByRole('heading', { name: '顺译', exact: true })).toBeVisible();
    await expect(review.getByRole('link', { name: '去拆句台' })).toHaveAttribute('href', `#/workshop/sentences/lecture/${pair}`);
    await expect(review.getByRole('link', { name: '看对应讲义' })).toHaveAttribute('href', `#/lectures/en.sentences/en.sentences.s0${pair + 1}`);
    await button(page, `下一句 · P${pair}`).click();
    for (const ordinal of practice) await cutEnglish(page, workshop, `P${pair}`, ordinal);
    await expect(gameCleared(page)).toBeVisible();
    await expectRecapPractice(page, pair);
    if (pair < 5) await main(page).getByRole('link', { name: `下一句对 · ${pair + 1} →`, exact: true }).click();
  }
  expect((await savedGame(page)).englishPairs).toEqual({ 1: 3, 2: 2, 3: 3, 4: 3, 5: 3 });
  expect(await learningBytes(page)).toBe(before);
  await page.getByRole('link', { name: '去拆句台' }).click();
  await expect(page).toHaveURL(/#\/workshop\/sentences\/practice\/5$/u);
  await expect(main(page)).toContainText('Although the printer');
  await navigate(page, '#/arcade');
  await expect(page.locator('.arcade-card-english a[aria-label="第 1 关 · 2 星"]')).toBeVisible();
});

async function expectRecapPractice(page: Page, pair: number) {
  const practice = `#/practice/en.l1/en.l1.q${pair}`;
  const review = page.getByRole('region', { name: '教材对照' });
  await expect(review.getByRole('link', { name: '去拆句台' })).toHaveAttribute('href', `#/workshop/sentences/practice/${pair}`);
  await expect(review.getByRole('link', { name: '去原练习' })).toHaveAttribute('href', practice);
  await expect(recap(page).locator(`a[href="${practice}"]`)).toBeVisible();
}

test('英语 L16、P8 一键还原强调，联合收起准位 that 并保留 made 和 led', async ({ page }) => {
  const workshop = await readDist<WorkshopData>('workshop');
  async function restore(id: string, offset: number, verb: string) {
    const line = englishLine(page, id);
    await line.getByRole('button', { name: '还原强调', exact: true }).click();
    await expect(line.locator('button[data-english-offset="0"]')).toHaveAttribute('data-cut', 'true');
    await expect(line.locator(`button[data-english-offset="${offset}"]`)).toHaveAttribute('data-cut', 'true');
    await expect(line.getByRole('button', { name: verb, exact: true })).toBeEnabled();
    await expect(line.locator('.arcade-english-status')).toContainText('已切 1 /');
    await expect(line.getByRole('button', { name: '已还原强调', exact: true })).toBeDisabled();
  }

  await navigate(page, '#/arcade/english/4?pair=16');
  await restore('L16', 110, 'made');
  await expect(englishLine(page, 'L16').getByRole('button', { name: 'that', exact: true })).toHaveCount(1);
  await page.reload();
  await expect(englishLine(page, 'L16').getByRole('button', { name: '已还原强调', exact: true })).toBeDisabled();
  await cutEnglish(page, workshop, 'L16', 2);
  await cutEnglish(page, workshop, 'L16', 3);
  await expect(page.getByRole('region', { name: '教材对照' })).toContainText('还原语序');

  await navigate(page, '#/arcade/english/2?pair=8');
  await cutEnglish(page, workshop, 'L8', 1);
  await cutEnglish(page, workshop, 'L8', 3);
  await button(page, '下一句 · P8').click();
  await restore('P8', 78, 'led');
  await englishLine(page, 'P8').getByRole('button', { name: 'into', exact: true }).click();
  await expect(stageFeedback(page)).toContainText('方向要保留');
  await expect(main(page)).toContainText('护心 3 / 3');
  await cutEnglish(page, workshop, 'P8', 2);
  await expect(gameCleared(page)).toBeVisible();
  await expect(page.getByRole('region', { name: '教材对照' })).toContainText('还原语序');
  await expectRecapPractice(page, 8);
});

async function createPracticeMistakes(page: Page) {
  for (const [owner, id, wrong] of [['cs.l0', 'cs.l0.q1', 'A'], ['en.l0', 'en.l0.q1', 'B']]) {
    await navigate(page, `#/practice/${owner}/${id}`);
    await questionCard(page).locator(`input[value="${wrong}"]`).check();
    await button(page, '核对并保存作答').click();
    await expect(main(page).getByText('这题需要再练', { exact: true })).toBeVisible();
  }
  await navigate(page, '#/practice/math.l1/math.l1.q21');
  await page.getByLabel('你的作答').fill('把 y 固定为 1，再把 2y 当成 2。');
  await button(page, '核对并保存作答').click();
  await button(page, '打开参考作答').click();
  await saveRubric(page);
  await page.getByRole('combobox', { name: '错因', exact: true }).selectOption('方法');
  await button(page, '记到错题本').click();
  await expect(main(page).getByText('已记录', { exact: true })).toBeVisible();
}

test('真实三科错题 Boss 独立作答和自评，旧错题本写回并推进七天', async ({ page }) => {
  await page.clock.setFixedTime(fixedDay);
  await page.setViewportSize(desktop);
  await createPracticeMistakes(page);
  const before = await getProgress(page);
  const ids = ['cs.l0.q1', 'en.l0.q1', 'math.l1.q21'];
  expect(Object.keys(before.mistakes).sort()).toEqual(ids);
  await nav(page).getByRole('link', { name: '错题本', exact: true }).click();
  await expect(page.locator('.mistake-card')).toHaveCount(3);
  await main(page).getByRole('link', { name: '进入错题 Boss 讨伐战', exact: true }).click();
  await expect(page).toHaveURL(/#\/arcade\/boss$/u);
  await button(page, '开始讨伐').click();
  await expect(main(page)).toContainText('Boss 3 / 3 血');
  await expect(questionCard(page)).toHaveAttribute('id', 'question-cs.l0.q1');
  await page.getByRole('button', { name: '切换深色主题' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await checkLayout(page);
  await checkThemeContrast(page);
  await screenshot(page, '16-arcade-boss-dark.png');

  for (const [index, answer] of ['C', 'A'].entries()) {
    await expect(questionCard(page)).toHaveAttribute('id', `question-${ids[index]}`);
    await questionCard(page).locator(`input[value="${answer}"]`).check();
    await button(page, '提交原答').click();
    await expect(main(page)).toContainText(`Boss ${2 - index} / 3 血`);
    await advance(page).click();
  }
  await expect(questionCard(page)).toHaveAttribute('id', 'question-math.l1.q21');
  const solution = '固定 y，先对 x 从 0 到 2 积分得 2+4y，再对 y 从 0 到 1 积分得 4。';
  await page.getByLabel('你的作答').fill(solution);
  await button(page, '提交原答').click();
  await expect(page.locator('.saved-answer p')).toHaveText(solution);
  await expect(main(page).getByRole('heading', { name: '逐项自评' })).toBeVisible();
  await earnMaxRubric(page);
  await saveRubric(page);
  await expect(main(page).getByRole('heading', { name: '讨伐成功' })).toBeVisible();
  await expect(main(page).getByText('真实 Boss 连胜 1', { exact: true })).toBeVisible();
  expect((await savedGame(page)).boss).toMatchObject({ wins: 1, streak: 1, bestStreak: 1 });
  await main(page).getByRole('link', { name: /回错题本查看复做记录/ }).click();
  await expect(page).toHaveURL(/#\/mistakes$/u);
  await expect(page.getByText('最近独立重做', { exact: true })).toHaveCount(3);
  await expect(page.getByText(`下次 · ${sevenDaysLater}`, { exact: true })).toHaveCount(3);
  await expect(page.locator('.mistake-detail dd').filter({ hasText: /做对了$/u })).toHaveCount(3);

  const after = await getProgress(page);
  const strikes = (await savedGame(page)).bossRun!.strikes;
  for (const id of ids) {
    const history = after.mistakes[id].history;
    const strikeId = strikes.find(strike => strike.qid === id)!.id;
    expect(history.slice(0, -1)).toEqual(before.mistakes[id].history);
    expect(history.at(-1)).toMatchObject({ correct: true, independent: true, attemptId: strikeId });
    expect(after.mistakes[id].due).toBe(sevenDaysLater);
    expect(after.attempts[strikeId]).toMatchObject({ status: 'complete', questionIds: [id], deadlineAt: null });
  }
});

test('空错题本三血试炼木桩可打完，学习进度逐字节相同', async ({ page }) => {
  await navigate(page);
  await page.getByLabel('备考卷种').selectOption('302+204');
  await expect.poll(() => learningBytes(page)).not.toBeNull();
  const before = await learningBytes(page);
  await navigate(page, '#/arcade/boss');
  await expect(main(page).getByRole('heading', { name: '试炼木桩 · 3 血' })).toBeVisible();
  await expect(main(page)).toContainText('木桩 3 / 3 血');
  await expect(questionCard(page)).toHaveAttribute('id', 'question-math.diag.q1');
  await page.getByLabel('你的作答').fill('−3² = −9，2(5−1) = 8，所以原式等于 −1。');
  await button(page, '提交原答').click();
  await expect(main(page).getByRole('heading', { name: '逐项自评' })).toBeVisible();
  await earnMaxRubric(page);
  await saveRubric(page);
  await expect(main(page)).toContainText('木桩 2 / 3 血');
  await advance(page).click();

  for (const [id, answer, hp] of [['en.l0.q1', 'A', 1], ['cs.l0.q1', 'C', 0]] as const) {
    await expect(questionCard(page)).toHaveAttribute('id', `question-${id}`);
    await questionCard(page).locator(`input[value="${answer}"]`).check();
    await button(page, '提交原答').click();
    if (hp) {
      await expect(main(page)).toContainText(`木桩 ${hp} / 3 血`);
      await advance(page).click();
    }
  }
  await expect(main(page).getByRole('heading', { name: '讨伐成功' })).toBeVisible();
  await expect(main(page)).toContainText('木桩胜场 1');
  expect((await savedGame(page)).boss).toMatchObject({ dummyWins: 1, wins: 0, streak: 0 });
  expect(await learningBytes(page)).toBe(before);
});

for (const [subject, paper] of [['数学', '302'], ['英语', '201'], ['408', '408-1']]) {
  test(`${subject}计时模考跨标签立即封卷，冷启动 Boss 无解析请求并回原卷`, async ({ page, context }) => {
    await navigate(page, '#/arcade/chain/1?play=single');
    await expect(button(page, '左值 S.next')).toBeVisible();
    const teacher = page.locator('.shell-tutor-button');
    await teacher.click();
    await expect(page.getByRole('dialog', { name: /老师/ })).toBeVisible();
    const requests: string[] = [];
    page.on('request', request => {
      const path = new URL(request.url()).pathname;
      if (/\/data\/(?:prompt\/|review\/|workshop\.)|\/assets\/(?:MathGame|EnglishGame|BossArena)-/u.test(path)) requests.push(path);
    });
    const exam = await context.newPage();
    await startPaper(exam, paper);
    const attempt = Object.values((await getProgress(exam)).attempts).find(item => item.status === 'in-progress')!;
    expect(attempt.deadlineAt).not.toBeNull();
    const returnUrl = `#/exam/${paper}/${attempt.id}`;
    async function isSealed() {
      await expect(main(page).getByRole('heading', { name: '计时模考进行中', exact: true })).toBeVisible();
      await expect(teacher).toBeDisabled();
      await expect(teacher).toHaveAttribute('title', '模考中已锁定');
      await expect(page.locator('#tutor-drawer')).toHaveCount(0);
      await expect(main(page).getByRole('link', { name: '回到考场', exact: true })).toHaveAttribute('href', returnUrl);
      expect(await main(page).ariaSnapshot()).toBe(`- main:\n  - heading "计时模考进行中" [level=1]\n  - link "回到考场":\n    - /url: "${returnUrl}"`);
    }
    await isSealed();
    await navigate(page, '#/arcade');
    await isSealed();
    await navigate(page, '#/arcade/boss');
    await page.reload();
    await isSealed();
    expect(requests).toEqual([]);
    await main(page).getByRole('link', { name: '回到考场', exact: true }).click();
    await expect(page.getByRole('timer')).toBeVisible();
    expect(new URL(page.url()).hash).toBe(returnUrl);
    expect((await getProgress(page)).attempts[attempt.id].deadlineAt).toBe(attempt.deadlineAt);
    await submit(page);
    await navigate(page, '#/arcade');
    await expect(main(page).getByRole('heading', { name: '副本闯关' })).toBeVisible();
    await expect(teacher).toBeEnabled();
  });
}

for (const viewport of [{ width: 360, height: 800 }, { width: 768, height: 1024 }, desktop]) {
  for (const theme of ['light', 'dark']) {
    test(`副本大厅与六款棋盘、Boss · ${viewport.width}×${viewport.height} ${theme}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await navigate(page, '#/arcade');
      await expect(main(page).getByRole('heading', { name: '副本闯关', exact: true })).toBeVisible();
      if (theme === 'dark') await page.getByRole('button', { name: '切换深色主题' }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await checkLayout(page);
      await checkThemeContrast(page);
      if (viewport.width === desktop.width && theme === 'light') await screenshot(page, '13-arcade-hub-light.png');

      for (const [path, board] of [
        ['chain/3', '.arcade-chain-diagram'], ['pipe/3', '.pipe-timeline'], ['os/5', '.arcade-os-board'],
        ['net/2', '.arcade-net-routes'], ['math/5', '[data-math-card]'], ['english/4?pair=16', '[data-english-sentence=L16]'],
        ['boss', '.arcade-boss-score'],
      ]) {
        await navigate(page, `#/arcade/${path}`);
        await expect(page.locator(board)).toBeVisible();
        await checkLayout(page);
        await checkThemeContrast(page);
      }
    });
  }
}
