import type { Locator, Page } from '@playwright/test';
import { checkLayout, checkThemeContrast, expect, navigate, screenshot, test } from './fixtures';
import { getProgress, jump, questionCard, saveRubric, showScore, startOpenPaper, startPaper, submit } from './exam-helpers';

const tutorStorageKey = 'kaoyan-tutor-v1';
const teacherButton = (page: Page) => page.getByRole('button', { name: '问老师', exact: true });
const teacherDrawer = (page: Page) => page.getByRole('dialog', { name: '随身老师' });

async function useOfflineTutor(page: Page) {
  await page.addInitScript(key => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ settings: { mode: 'offline' }, messages: [] }));
  }, tutorStorageKey);
}

async function checkLive408Exam(page: Page) {
  await expect(page.getByRole('timer')).toBeVisible();
  await expect(teacherButton(page)).toBeDisabled();
  await expect(teacherButton(page)).toHaveAttribute('title', '模考中已锁定');
  await expect(teacherDrawer(page)).toHaveCount(0);
  await expect(page.locator('.answer-review, .self-assessment, .exam-report, [data-cs-lab]')).toHaveCount(0);
  expect(await page.locator('main').ariaSnapshot()).not.toMatch(/参考答案|完整解析|原文采分依据/);
}

async function choose408Answer(page: Page, value: string) {
  const option = questionCard(page).locator(`input[value="${value}"]`);
  await option.click();
  await expect(option).toBeChecked();
}

const csPapers = [
  { code: 'cs-diag', owner: 'cs.diag', choice: 'C', points: 5 },
  { code: '408-1', owner: 'cs.mock.1', choice: 'B', points: 2, written: '窗口右端入列，达标后逐步收左端。' },
  { code: '408-2', owner: 'cs.mock.2', choice: 'B', points: 2, written: '后序遍历向父结点返回左右子树大小与累计数。' },
] as const;

for (const paper of csPapers) {
  test(`408 考场封存解析、客观题判分与交卷 · ${paper.code}`, async ({ page }) => {
    await useOfflineTutor(page);
    const requests: string[] = [];
    page.on('request', request => {
      requests.push(new URL(request.url()).pathname);
    });
    await navigate(page);
    await teacherButton(page).click();
    await expect(teacherDrawer(page)).toBeVisible();
    await page.evaluate(code => { location.hash = '#/exam/' + code; }, paper.code);
    await startOpenPaper(page);
    await checkLive408Exam(page);

    const q1 = paper.owner + '.q1';
    const q2 = paper.owner + '.q2';
    await expect(questionCard(page)).toHaveAttribute('id', 'question-' + q1);
    await choose408Answer(page, paper.choice);
    await jump(page, q2);
    await choose408Answer(page, 'B');

    const lastQuestion = 'written' in paper ? paper.owner + '.q41' : q2;
    if ('written' in paper) {
      await jump(page, lastQuestion);
      await page.getByLabel('作答草稿（可写步骤或代码）').fill(paper.written);
      await expect.poll(async () => Object.values((await getProgress(page)).attempts)[0]?.answers[lastQuestion]).toBe(paper.written);
    }
    await page.reload();
    await expect(questionCard(page)).toHaveAttribute('id', 'question-' + lastQuestion);
    await checkLive408Exam(page);
    if ('written' in paper) await expect(page.getByLabel('作答草稿（可写步骤或代码）')).toHaveValue(paper.written);

    const dataPaths = requests.filter(path => path.startsWith('/data/'));
    expect([...new Set(dataPaths)].sort()).toEqual(['/data/index.json', `/data/prompt/${paper.owner}.json`]);
    expect(requests.filter(path => path.startsWith('/api/tutor/'))).toEqual([]);
    const review = page.waitForResponse(response => new URL(response.url()).pathname === `/data/review/${paper.owner}.json`);
    await submit(page);
    expect((await review).ok()).toBe(true);
    await expect(teacherButton(page)).toBeEnabled();
    await expect(page.getByRole('heading', { name: '参考答案', exact: true })).toBeVisible();
    const sheet = page.locator('.answer-sheet');
    const mark = (id: string) => sheet.locator(`a[href$="/${id}"] .chip`);
    const max = 'written' in paper ? 150 : 100;
    await showScore(page, paper.points, max);
    await expect(mark(q1)).toHaveText(`${paper.points} / ${paper.points} 分`);
    await expect(mark(q2)).toHaveText(`0 / ${paper.points} 分`);

    if ('written' in paper) {
      await expect(page.locator('.report-overview')).toContainText('已交卷 · 待自评');
      await expect(page.locator('.saved-answer')).toContainText(paper.written);
      const rubric = page.locator('.self-assessment');
      await expect(rubric.locator('.criterion-row')).toHaveCount(7);
      await rubric.locator('select').first().selectOption('4');
      await rubric.getByRole('checkbox').first().check();
      await expect(rubric.locator('output')).toHaveText('3 / 13 分');
      await saveRubric(page);
      await showScore(page, 5, 150);
      await expect(mark(lastQuestion)).toHaveText('3 / 13 分');
      await expect(page.getByRole('heading', { name: '分科得分率' })).toBeVisible();
      return;
    }

    await expect(page.getByRole('heading', { name: '补课路线 · 0–39 分' })).toBeVisible();
    await page.getByRole('button', { name: '计算', exact: true }).click();
    await expect(page.getByRole('button', { name: '计算', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.locator('.diagnosis-list a[href="#/lectures/cs.pre.pre01"]').click();
    await expect(page.getByRole('heading', { name: 'PRE01 一道菜从冰箱到餐盘', level: 1 })).toBeVisible();

    await page.getByRole('navigation', { name: '学习模块' }).getByRole('link', { name: '错题本', exact: true }).click();
    await page.getByLabel('学科').selectOption('math');
    await expect(page.getByRole('heading', { name: '当前筛选没有错题' })).toBeVisible();
    await page.getByLabel('学科').selectOption('cs');
    await expect(page.getByLabel('卷种')).toBeDisabled();
    await page.getByLabel('关卡或试卷').selectOption('cs.diag');
    await page.getByLabel('错因').selectOption('计算');
    const mistake = page.locator('.mistake-card');
    await expect(mistake).toHaveCount(1);
    await mistake.getByRole('link', { name: '从头重做', exact: true }).click();
    await expect(questionCard(page)).toHaveAttribute('id', 'question-' + q2);
    await expect(questionCard(page).locator('input:checked')).toHaveCount(0);
    await choose408Answer(page, 'A');
    await page.getByRole('button', { name: '核对并保存作答' }).click();
    await expect(page.getByRole('status')).toHaveText('作答正确');
    await page.getByRole('link', { name: '返回原学习位置' }).click();
    await expect(page.locator('.mistake-card').filter({ hasText: '把第几个位置换成新值' })).toContainText('做对了');
  });
}

test('408 随身老师跨章检索、微测纠错与记忆本复练', async ({ page }) => {
  await useOfflineTutor(page);
  const requests: string[] = [];
  page.on('request', request => { requests.push(new URL(request.url()).pathname); });
  await navigate(page, '#/lectures/cs.pre/cs.pre.pre04');
  const drawer = teacherDrawer(page);
  await teacherButton(page).click();
  await expect(drawer.getByText('离线伴学', { exact: true })).toBeVisible();
  expect(requests).not.toContain('/data/search-index.json');

  const latest = drawer.locator('.tutor-answer').last();
  const references = latest.getByRole('navigation', { name: '参考教材' });
  const quiz = latest.getByRole('region', { name: '随堂微测卡' });
  const memoryButton = drawer.getByRole('button', { name: '记忆本', exact: true });
  const memory = drawer.getByRole('region', { name: '记忆本' });
  const note = memory.getByRole('article', { name: 'TCP 序号与拥塞窗口', exact: true });
  const tcp = '#/lectures/cs.net/cs.net.net10';
  async function ask(text: string) {
    await drawer.getByLabel('给老师的问题').fill(text);
    await drawer.getByRole('button', { name: '发送', exact: true }).click();
  }
  async function answer(text: string) {
    await quiz.getByLabel('填写答案').fill(text);
    await quiz.getByRole('button', { name: '检查答案', exact: true }).click();
  }

  await ask('Cache 组相联');
  await expect(references.getByRole('link').first()).toHaveAttribute('href', '#/lectures/cs.co/cs.co.co07');
  await expect(latest).toContainText('组号选要查的那组');
  await ask('TCP 慢开始与拥塞窗口 cwnd');
  await expect(references.getByRole('link').first()).toHaveAttribute('href', tcp);
  await expect(latest).toContainText('把门限画成一道横线');
  expect(requests.filter(path => path === '/data/search-index.json')).toHaveLength(1);

  await ask('出一道 TCP 慢开始与拥塞窗口 cwnd 的热身题');
  await expect(quiz).toContainText('5 MSS');
  await expect(quiz.getByText('参考答案', { exact: true })).toHaveCount(0);
  await answer('8');
  await expect(quiz.getByRole('status')).toHaveText('这题答错了');
  await expect(quiz.getByRole('link', { name: '回讲义复习' })).toHaveAttribute('href', tcp);
  await quiz.getByRole('button', { name: '记进薄弱记忆本' }).click();
  await memoryButton.click();
  await expect(note).toContainText('计算机 408');
  await expect(note.getByRole('button', { name: '仍吃力', exact: true })).toBeVisible();
  await expect(note.getByRole('link', { name: '查看教材' })).toHaveAttribute('href', tcp);
  await note.getByRole('button', { name: '让老师按记忆出题' }).click();
  await expect(quiz.getByRole('status')).toHaveCount(0);
  await answer('5');
  await expect(quiz.getByRole('status')).toHaveText('答对了');
  await quiz.getByRole('button', { name: '标记为已掌握' }).click();

  await page.reload();
  await teacherButton(page).click();
  await memoryButton.click();
  await expect(note.getByRole('button', { name: '已听懂', exact: true })).toBeVisible();
  await note.getByRole('link', { name: '查看教材' }).click();
  await expect(page.getByRole('heading', { name: 'NET10 滑动窗口与拥塞折线', level: 1 })).toBeVisible();
  await expect(drawer).toHaveCount(0);
  await checkLayout(page);
  expect(requests.filter(path => path === '/api/tutor/chat')).toEqual([]);
});

const labLessons = {
  'cs-pointers': 'cs.pre.pre04', 'cs-twos-complement': 'cs.pre.pre08', 'cs-circular-queue': 'cs.ds.ds02',
  'cs-tree-mst-traversal': 'cs.ds.ds04', 'cs-hash-probing': 'cs.ds.ds13', 'cs-ieee754-float': 'cs.co.co03',
  'cs-pipeline-hazards': 'cs.co.co12', 'cs-vm-cache-translation': 'cs.cross.x02', 'cs-cpu-scheduling-pv': 'cs.os.os04',
  'cs-page-replacement': 'cs.os.os12', 'cs-cidr-routing': 'cs.net.net07', 'cs-tcp-congestion': 'cs.net.net10',
} as const;

type LabId = keyof typeof labLessons;

async function openCsLab(page: Page, id: LabId, lesson: string = labLessons[id]) {
  await navigate(page, `#/lectures/${lesson.split('.').slice(0, 2).join('.')}/${lesson}`);
  const lab = page.locator(`[data-cs-lab="${id}"]`);
  await expect(lab).toHaveCount(1);
  await expect(lab.locator('.cs-diagram svg[role="img"]').first()).toBeVisible();
  await expect(lab.locator('[data-cs-formulas] .katex').first()).toBeVisible();
  return lab;
}

const control = (lab: Locator, name: string) => lab.getByRole('button', { name, exact: true });
const summary = (lab: Locator) => lab.locator('[data-cs-summary]');
const formula = (lab: Locator) => lab.locator('[data-cs-formulas] annotation[encoding="application/x-tex"]');

async function step(lab: Locator, count = 1) {
  for (let index = 0; index < count; index++) await control(lab, '下一步').click();
}

test('408 实验 PRE04 · 先连后断、孤儿、自环、取址与解引用', async ({ page }) => {
  const lab = await openCsLab(page, 'cs-pointers');
  await step(lab);
  await expect(summary(lab)).toContainText('执行 s->next = p->next');
  await expect(formula(lab)).toContainText(/s\\to next.*0x1040/);
  await step(lab);
  await expect(summary(lab)).toContainText('A → S → B → C');
  await control(lab, '错误顺序（先改 p->next）').click();
  await step(lab);
  await expect(lab.locator('svg text.is-warn').filter({ hasText: '孤儿结点' })).toHaveCount(2);
  await step(lab);
  await expect(summary(lab)).toContainText('S 指回自己，形成自环');
  await control(lab, '变量与地址').click();
  await step(lab);
  await expect(summary(lab)).toContainText('*p = 19');
  await step(lab);
  await expect(summary(lab)).toContainText('p 指向 y，*p = 42');
  await expect(formula(lab)).toContainText('0x1004');
  await checkLayout(page);
});

test('408 实验 PRE08 · 键盘拨码、原码边界和双符号位两种溢出', async ({ page }) => {
  const lab = await openCsLab(page, 'cs-twos-complement');
  await control(lab, '+127').click();
  const sign = control(lab, '翻转第 7 位');
  await sign.press('Space');
  await expect(sign).toBeFocused();
  await expect(sign).toHaveAttribute('aria-pressed', 'true');
  await expect(summary(lab)).toContainText('补码值 -1，无符号值 255，十六进制 0xFF');
  await control(lab, '-128').click();
  await expect(lab.getByText('8 位无法表示', { exact: true })).toHaveCount(2);
  await control(lab, '(+90) + (+60)').click();
  await expect(summary(lab)).toContainText('双符号位 01，正溢出');
  await expect(formula(lab).last()).toContainText('150');
  await control(lab, '(-90) + (-60)').click();
  await expect(summary(lab)).toContainText('双符号位 10，负溢出');
  await expect(lab.locator('.cs-diagram svg text.is-warn')).toContainText('负溢出');
  await checkLayout(page);
});

test('408 实验 DS02 · 填满、取出、写入触发回绕及重置', async ({ page }) => {
  const lab = await openCsLab(page, 'cs-circular-queue');
  await control(lab, '连续填满').click();
  await expect(summary(lab)).toContainText('队满，队长 5，front = 0，rear = 5');
  await control(lab, '出队').click();
  await control(lab, '入队').click();
  await expect(summary(lab)).toContainText('rear 经过槽 5 回绕到槽 0');
  await expect(summary(lab)).toContainText('队长 5，front = 1，rear = 0');
  await expect(formula(lab).first()).toContainText(/0\s*-\s*1\s*\+\s*6/);
  await control(lab, '重置实验').click();
  await expect(summary(lab)).toContainText('队空，队长 0');
  await checkLayout(page);
});

test('408 实验 DS04 / DS08 · 双入口默认页签、层序队列、Kruskal 拒绝成环', async ({ page }) => {
  let lab = await openCsLab(page, 'cs-tree-mst-traversal');
  await expect(lab.getByRole('tab', { name: '二叉树遍历' })).toHaveAttribute('aria-selected', 'true');
  await control(lab, '层序').click();
  await step(lab);
  await expect(summary(lab)).toContainText('队列（左为队首） B → C');
  await step(lab, 4);
  await expect(summary(lab)).toContainText('已输出 A → B → C → D → E');
  await expect(formula(lab)).toContainText(/A.*B.*C.*D.*E/);
  lab = await openCsLab(page, 'cs-tree-mst-traversal', 'cs.ds.ds08');
  const mst = lab.getByRole('tab', { name: '最小生成树' });
  await expect(mst).toHaveAttribute('aria-selected', 'true');
  await expect(control(lab, 'Prim')).toHaveAttribute('aria-pressed', 'true');
  await mst.press('ArrowLeft');
  await expect(lab.getByRole('tab', { name: '二叉树遍历' })).toBeFocused();
  await mst.click();
  await control(lab, 'Kruskal').click();
  await step(lab, 3);
  await expect(summary(lab)).toContainText('拒绝 AC，加入会成环');
  await step(lab);
  await expect(summary(lab)).toContainText('总权值 8');
  await expect(formula(lab).last()).toContainText(/=\s*8/);
  await checkLayout(page);
});

test('408 实验 DS13 · 跨删除标记查找、查重后插入、删除自定义关键字', async ({ page }) => {
  const lab = await openCsLab(page, 'cs-hash-probing');
  await control(lab, '查找 15').click();
  await step(lab, 3);
  await expect(summary(lab)).toContainText('在槽 3 找到 15。 探测序列 1 → 2 → 3');
  await control(lab, '插入 22').click();
  await step(lab, 3);
  await expect(lab.locator('svg')).not.toContainText('22');
  await step(lab);
  await expect(summary(lab)).toContainText('槽 2 写入 22。 探测序列 1 → 2 → 3 → 4');
  await expect(formula(lab)).toContainText(/bmod\s*7/);
  await lab.getByLabel('关键字').fill('22');
  await control(lab, '删除').click();
  await step(lab, 2);
  await expect(summary(lab)).toContainText('槽 2 删除 22');
  await checkLayout(page);
});

test('408 实验 CO03 · binary32 拨码、舍入和 NaN 特殊值', async ({ page }) => {
  const lab = await openCsLab(page, 'cs-ieee754-float');
  await expect(summary(lab)).toContainText('0x3F800000');
  await control(lab, '+6.5').click();
  await expect(summary(lab)).toContainText('0x40D00000 · 规格化数 · 数值 6.5');
  await expect(formula(lab).last()).toContainText('6.5');
  await control(lab, '翻转符号位 S').press('Enter');
  await expect(summary(lab)).toContainText('0xC0D00000');
  await control(lab, '0.1 舍入').click();
  await expect(summary(lab)).toContainText('0x3DCCCCCD');
  await expect(summary(lab)).toContainText('0.100000001490116119384765625');
  await control(lab, 'NaN').click();
  await expect(summary(lab)).toContainText('NaN');
  await expect(formula(lab)).toContainText(/255.*NaN/);
  await checkLayout(page);
});

test('408 实验 CO12 · 转发消除 RAW 停顿，Load-Use 留一个气泡', async ({ page }) => {
  const lab = await openCsLab(page, 'cs-pipeline-hazards');
  await expect(summary(lab)).toContainText('总周期 8，停顿 2 拍');
  await control(lab, '旁路转发').click();
  await expect(summary(lab)).toContainText('总周期 6，停顿 0 拍');
  await control(lab, 'LW → ADD').click();
  await step(lab, 4);
  await expect(summary(lab)).toContainText('STALL（停在 ID）');
  await expect(summary(lab)).toContainText('总周期 7，停顿 1 拍');
  await expect(summary(lab)).toContainText('MEM 4 → EX 5');
  await expect(formula(lab).first()).toContainText(/=\s*7/);
  await checkLayout(page);
});

test('408 实验 X02 · 卷一 Q44 地址链、直接映射冲突、两路组相联与缺页', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1080 });
  const lab = await openCsLab(page, 'cs-vm-cache-translation');
  await step(lab);
  await expect(summary(lab)).toContainText('TLB 命中');
  await step(lab, 3);
  await expect(summary(lab)).toContainText('物理地址 0x09C4，Tag 19，行号 4，块内偏移 4');
  await control(lab, '下一地址').click();
  await step(lab);
  await expect(summary(lab)).toContainText('TLB 未命中');
  await step(lab, 3);
  await expect(summary(lab)).toContainText('物理地址 0x0DC7，Tag 27，行号 4，块内偏移 7');
  await expect(summary(lab)).toContainText('换出标记 19');
  await expect(formula(lab).nth(1)).toContainText('0x0DC7');
  await checkLayout(page);
  await screenshot(page, '11-408-vm-cache-lab-light.png', lab.locator('.cs-lab'));
  await control(lab, '下一地址').click();
  await step(lab, 4);
  await expect(summary(lab)).toContainText('物理地址 0x09C8，Tag 19，行号 4，块内偏移 8');
  await expect(summary(lab)).toContainText('换出标记 27');
  await control(lab, '下一地址').click();
  await step(lab, 2);
  await expect(summary(lab)).toContainText('发生缺页。未取得物理地址，未访问数据 Cache');
  await expect(control(lab, '下一步')).toBeDisabled();
  await lab.getByLabel('十六进制虚地址').fill('0x10000');
  await expect(lab.getByLabel('十六进制虚地址')).toHaveAttribute('aria-invalid', 'true');
  await control(lab, '两路组相联').click();
  for (const address of ['0x12C4', '0x2AC7', '0x12C8']) {
    await control(lab, address).click();
    await step(lab, 4);
  }
  await expect(summary(lab)).toContainText('Tag 19，组号 4，块内偏移 8。数据 Cache 命中');
  await checkLayout(page);
});

test('408 实验 OS04 / OS06 · 三种调度、信号量阻塞与死锁', async ({ page }) => {
  let lab = await openCsLab(page, 'cs-cpu-scheduling-pv');
  await expect(lab.getByRole('tab', { name: 'CPU 调度' })).toHaveAttribute('aria-selected', 'true');
  await expect(summary(lab)).toContainText('平均带权周转 3.44');
  await control(lab, 'SJF').click();
  await expect(summary(lab)).toContainText('平均带权周转 2.56');
  await control(lab, 'RR（时间片 2）').click();
  await expect(summary(lab)).toContainText('平均带权周转 2.38');
  await expect(formula(lab).last()).toContainText('2.38');
  lab = await openCsLab(page, 'cs-cpu-scheduling-pv', 'cs.os.os06');
  await expect(lab.getByRole('tab', { name: 'PV 信号量' })).toHaveAttribute('aria-selected', 'true');
  await control(lab, '生产者－消费者').click();
  await step(lab);
  await expect(summary(lab)).toContainText('full = -1，被阻塞');
  await control(lab, '错误顺序（满缓冲）').click();
  await step(lab, 4);
  await expect(summary(lab)).toContainText('死锁');
  await expect(control(lab, '下一步')).toBeDisabled();
  await checkLayout(page);
});

test('408 实验 OS12 · CLOCK 清位与 FIFO Belady 异常', async ({ page }) => {
  const lab = await openCsLab(page, 'cs-page-replacement');
  await control(lab, 'CLOCK').click();
  await step(lab, 5);
  await expect(summary(lab)).toContainText('清零帧 0、1、2 的访问位');
  await expect(summary(lab)).toContainText('缺页 4 次');
  await expect(formula(lab)).toContainText('80');
  await control(lab, 'Belady 异常').click();
  await expect(control(lab, 'FIFO')).toHaveAttribute('aria-pressed', 'true');
  await expect(lab.getByText('同一序列用 FIFO，3 帧缺页 9 次，4 帧缺页 10 次。')).toBeVisible();
  await control(lab, '4 帧').click();
  await step(lab, 12);
  await expect(summary(lab)).toContainText('缺页 10 次，命中 2 次，缺页率 83.3%');
  await checkLayout(page);
});

test('408 实验 NET07 · CIDR 位切分、广播地址、最长前缀和默认路由', async ({ page }) => {
  const lab = await openCsLab(page, 'cs-cidr-routing');
  await expect(summary(lab)).toContainText('网络地址 192.168.10.128，可用主机 62 个');
  await expect(lab.getByText('192.168.10.191', { exact: true })).toBeVisible();
  await expect(summary(lab)).toContainText('接口 B');
  await control(lab, '比对下一条').click();
  await expect(lab.getByText(/正在比对接口 B/)).toBeVisible();
  await lab.getByLabel('目的 IP').fill('8.8.8.8');
  await expect(summary(lab)).toContainText('接口 D');
  await control(lab, '点对点 /31').click();
  await expect(summary(lab)).toContainText('可用主机 2 个');
  await expect(formula(lab).last()).toContainText(/32\s*-\s*31/);
  await checkLayout(page);
});

test('408 实验 NET09 / NET10 · 握手与累计确认、快恢复和超时', async ({ page }) => {
  let lab = await openCsLab(page, 'cs-tcp-congestion', 'cs.net.net09');
  await expect(lab.getByRole('tab', { name: '累计确认' })).toHaveAttribute('aria-selected', 'true');
  await step(lab);
  await expect(summary(lab)).toContainText('SYN · seq=100');
  await step(lab);
  await expect(summary(lab)).toContainText('SYN-ACK · seq=500 · ack=101');
  await step(lab, 6);
  await expect(summary(lab)).toContainText('重复 ACK · seq=501 · ack=104');
  await step(lab, 2);
  await expect(summary(lab)).toContainText('累计 ACK · seq=501 · ack=110');
  await expect(formula(lab)).toContainText('110');

  await page.setViewportSize({ width: 1440, height: 1040 });
  lab = await openCsLab(page, 'cs-tcp-congestion');
  await page.getByRole('button', { name: '切换深色主题' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(lab.getByRole('tab', { name: '拥塞控制' })).toHaveAttribute('aria-selected', 'true');
  for (const cwnd of [2, 4, 8, 9, 10]) {
    await control(lab, '正常 ACK').click();
    await expect(summary(lab)).toContainText(`cwnd = ${cwnd} MSS`);
  }
  await control(lab, '3 个冗余 ACK').click();
  await expect(summary(lab)).toContainText('cwnd = 8 MSS · ssthresh = 5 MSS · 快恢复');
  await expect(formula(lab).last()).toContainText(/3\s*=\s*8/);
  await control(lab, '正常 ACK').click();
  await expect(summary(lab)).toContainText('cwnd = 5 MSS · ssthresh = 5 MSS');
  await control(lab, '触发超时').click();
  await expect(summary(lab)).toContainText('cwnd = 1 MSS · ssthresh = 2 MSS');
  for (const threshold of [8, 5, 2]) {
    await expect(lab.locator('svg.cs-svg').getByText(`门限 ${threshold}`, { exact: true })).toBeVisible();
  }
  await checkLayout(page);
  await screenshot(page, '12-408-tcp-congestion-lab-dark.png', lab.locator('.cs-lab'));
});

test('408 卷一 Q1 和 Q44 只在交卷后开放对应 SVG 实验', async ({ page }) => {
  await startPaper(page, '408-1');
  await expect(page.locator('[data-cs-lab]')).toHaveCount(0);
  await submit(page);
  const hash = page.locator('.answer-review [data-cs-lab="cs-hash-probing"]');
  await expect(hash.locator('svg')).toBeVisible();
  await step(hash, 3);
  await expect(summary(hash)).toContainText('在槽 3 找到 15');
  await jump(page, 'cs.mock.1.q44');
  const vm = page.locator('.answer-review [data-cs-lab="cs-vm-cache-translation"]');
  await expect(vm.locator('svg').first()).toBeVisible();
  await step(vm, 4);
  await expect(summary(vm)).toContainText('物理地址 0x09C4');
  await checkLayout(page);
});

for (const width of [360, 768, 1440]) {
  for (const theme of ['light', 'dark']) {
    test(`408 视觉巡检 · ${width}px / ${theme} · 12 个实验与双入口模式`, async ({ page }) => {
      await page.setViewportSize({ width, height: 920 });
      await navigate(page);
      if (theme === 'dark') await page.getByRole('button', { name: '切换深色主题' }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await checkThemeContrast(page);
      expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
      for (const id of Object.keys(labLessons) as LabId[]) {
        await test.step(id, async () => {
          const lab = await openCsLab(page, id);
          await checkLayout(page);
          const invalid = await lab.locator('.cs-lab').evaluate(element => {
            const bounds = element.getBoundingClientRect();
            return [...element.querySelectorAll('svg.cs-svg, button, input, select')].flatMap(control => {
              const rect = control.getBoundingClientRect();
              const small = control instanceof HTMLButtonElement && (rect.height < 44 || rect.width < 44);
              return small || rect.left < bounds.left || rect.right > bounds.right ? [control.textContent?.trim()] : [];
            });
          });
          expect(invalid, '图和控件应在实验卡内，按钮的点击区至少 44px').toEqual([]);
        });
      }
      for (const [id, lesson] of [['cs-tree-mst-traversal', 'cs.ds.ds08'], ['cs-cpu-scheduling-pv', 'cs.os.os06'],
        ['cs-tcp-congestion', 'cs.net.net09']] as const) {
        await openCsLab(page, id, lesson);
        await checkLayout(page);
      }
    });
  }
}

test('408 驾驶舱 · 生产版浅色截图包含摸底、讲义、模拟卷入口', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1030 });
  await navigate(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  for (const link of ['408 摸底', '408 讲义', '408 模拟卷一', '408 模拟卷二']) {
    await expect(page.getByRole('link', { name: link, exact: true })).toBeInViewport();
  }
  await checkLayout(page);
  await screenshot(page, '10-408-dashboard-and-lecture-light.png');
});
