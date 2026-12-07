import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import Ajv2020 from 'ajv/dist/2020.js';
import { playArcadeSound } from '../src/arcade/audio.ts';
import * as boss from '../src/arcade/boss/boss-engine.ts';
import { findArcadeExam } from '../src/arcade/exam-guard.ts';
import { applyArcadeAction, awardForClear, earnStars, gameMedal, levelStars, totalStars } from '../src/arcade/progress.ts';
import { parseArcadeRoute } from '../src/arcade/routes.ts';
import { ARCADE_BACKUP_KEY, ARCADE_KEY, createArcadeStore, decodeArcadeArchive, emptyArcadeProgress, exportArcadeArchive, MAX_ARCADE_BYTES } from '../src/arcade/storage.ts';
import { ARCADE_IDS, ARCADE_LEVELS, ARCADE_MAX_STARS } from '../src/arcade/types.ts';
import { chainAddresses, chainAssignments, chainGame, chainInsertionFollowUp, inspectChain, traceChain } from '../src/arcade/games/chain.ts';
import { pipeCacheAddresses, pipeCacheBlockBytes, pipeGame, tracePipeCache, tracePipeReorder, tracePipeSchedule } from '../src/arcade/games/pipe.ts'
import { createSingleSlot, osGame, pageTargets, replacementComparison, replayLockOrders, replayReaderGate,
  singleSlotActors, singleSlotDeadlocked, singleSlotDone, slotGameActors, slotProgram, slotWaiting, stepSingleSlot,
  twoLockCycle } from '../src/arcade/games/os.ts';
import { netGame, routeScenarios, tcpScenarios, windowChoices } from '../src/arcade/games/net.ts';
import { advanceTcpWindow, matchCidrRoutes, parseCidr, parseIpv4 } from '../src/visuals/cs/cs-core.ts';
import { newAttempt, submitAttempt } from '../src/exam/grading.ts';
import { createProgressStore } from '../src/progress/index.ts';
import { BACKUP_KEY, decodeProgress, emptyProgress, recordMistake, STORAGE_KEY } from '../src/progress/model.ts';

const readJson = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const arcadeIndex = await readJson('../public/data/index.json');
const mainSchema = new Ajv2020({ strict: true, allErrors: true }).compile(await readJson('../content/schema/progress.schema.json'));
const dateAt = Date.parse('2026-12-07T02:00:00+08:00');
const dateKey = '2026-12-07';
const arcadeTimeZone = 'Asia/Shanghai';
const qids = ['math.diag.q1', 'en.l0.q1', 'cs.l0.q1', 'cs.l0.q16', 'en.l0.q25', 'math.mock.301.q13', 'math.mock.302.q12'];
const ownerFor = qid => arcadeIndex.collections.find(collection => collection.questions.some(question => question.id === qid));
const reviewsByQid = new Map(await Promise.all(qids.map(async qid => {
  const review = await readJson(`../public/data/review/${ownerFor(qid).id}.json`);
  return [qid, review.questions.find(question => question.id === qid)];
})));
const fullCriteria = review => Object.fromEntries(review.grade.criteria.map(criterion => [criterion.id, criterion.max2]));
const assessment = (criteria = {}, flags = {}) => ({ criteria, alternateActivity: false, confirmedFill: false, ...flags });
let uuidSequence = 0;
const uuid = () => `86f77889-01e0-445f-9141-${String(++uuidSequence).padStart(12, '0')}`;

function studyWithMistakes(...ids) {
  const progress = emptyProgress(arcadeIndex.packId, dateAt, arcadeTimeZone);
  for (const qid of ids) {
    const question = reviewsByQid.get(qid);
    const initial = newAttempt(ownerFor(qid).id, arcadeIndex.packId, [qid], dateAt - 86_400_000, undefined, uuid());
    const completed = submitAttempt(initial, [question], dateAt - 10_000);
    progress.attempts[completed.id] = completed;
    recordMistake(progress, completed, qid, dateAt - 10_000, { reasons: ['条件漏读'], note: '漏读了题意' });
  }
  return progress;
}

function arcadeDisk(t) {
  const data = new Map();
  const writes = [];
  const failures = new Set();
  const locks = new Map();
  const disk = {
    getItem: key => data.get(key) ?? null,
    setItem(key, value) {
      if (failures.delete(key)) throw new Error('storage full');
      data.set(key, value);
      writes.push(key);
    },
    failNext: key => failures.add(key), writes,
  };
  const request = (key, apply) => {
    const next = (locks.get(key) ?? Promise.resolve()).then(apply);
    locks.set(key, next.catch(() => undefined));
    return next;
  };
  for (const [key, value] of Object.entries({ localStorage: disk, navigator: { locks: { request } } })) {
    const before = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => before ? Object.defineProperty(globalThis, key, before) : delete globalThis[key]);
  }
  return { disk, newArcade: () => createArcadeStore(disk, apply => request(ARCADE_KEY, apply)) };
}

function frozenStrike(run, text) {
  return boss.freezeBossAnswer(boss.editBossDraft(run, text), dateAt + 1000);
}

function scoreStrike(run, qid, text, assess) {
  const review = reviewsByQid.get(qid);
  const judged = boss.judgeBossAnswer(frozenStrike(run, text), review, dateAt + 1100);
  return assess ? boss.assessBossAnswer(judged, review, assess, dateAt + 1200) : judged;
}

function writeAccess(disk, store, study) {
  return {
    index: arcadeIndex, update: study.update,
    allow: () => store.hasPersistedBoss(store.getSnapshot().progress.bossRun),
    readPersisted: () => decodeProgress(disk.getItem(STORAGE_KEY), arcadeIndex),
    restoreRevision: () => JSON.parse(disk.getItem(BACKUP_KEY))?.revision ?? null,
  };
}

test('大厅 · 29 关 87 星，数一数二取高分，英语句对取本轮最低分', () => {
  const progress = emptyArcadeProgress();
  assert.deepEqual([ARCADE_IDS.length, ARCADE_LEVELS, ARCADE_MAX_STARS], [6, 29, 87]);
  assert.equal(totalStars(progress), 0);
  for (const game of ['chain', 'pipe', 'os', 'net']) for (let level = 1; level <= 5; level++) earnStars(progress, game, level, 3);
  assert.equal(totalStars(progress), 60);
  assert.equal(gameMedal(progress, 'os'), true);
  for (let level = 1; level <= 4; level++) earnStars(progress, 'math', level, 3);
  earnStars(progress, 'math', 5, 2, { mathCode: '301' });
  earnStars(progress, 'math', 5, 3, { mathCode: '302' });
  earnStars(progress, 'math', 5, 1, { mathCode: '302' });
  for (let pair = 1; pair <= 19; pair++) earnStars(progress, 'english', Math.ceil(pair / 5), 3, { pair });
  assert.equal(levelStars(progress, 'math', 5), 3);
  assert.equal(levelStars(progress, 'english', 4), 0);
  assert.equal(gameMedal(progress, 'english'), false);
  earnStars(progress, 'english', 4, 2, { pair: 20 });
  assert.equal(levelStars(progress, 'english', 4), 2);
  earnStars(progress, 'english', 4, 3, { pair: 20 });
  assert.equal(totalStars(progress), 87);
  assert.equal(gameMedal(progress, 'english'), true);
  assert.throws(() => earnStars(progress, 'english', 2, 3, { pair: 11 }), /范围/);
  assert.deepEqual([awardForClear(3, false, true), awardForClear(3, false, false), awardForClear(2, false, true), awardForClear(3, true, true)], [3, 2, 2, 1]);
});

test('路由 · 识别大厅、Boss、数据、保留入口和越界关号', () => {
  assert.deepEqual(parseArcadeRoute([]), { page: 'lobby' });
  assert.deepEqual(parseArcadeRoute(['boss']), { page: 'boss' });
  assert.deepEqual(parseArcadeRoute(['data']), { page: 'data' });
  assert.deepEqual(parseArcadeRoute(['math', '5']), { page: 'game', game: 'math', level: 5 });
  assert.deepEqual(parseArcadeRoute(['english']), { page: 'game', game: 'english' });
  for (const segments of [['english', '5'], ['chain', '6'], ['chain', '0'], ['chain', '01'], ['net', 'NaN'], ['data', '1'], ['missing'], ['__proto__']]) {
    assert.deepEqual(parseArcadeRoute(segments), { page: 'missing' }, segments.join('/'));
  }
});

test('复盘 · 20 关的讲义和原题链接均可从已编译教材目录定位', () => {
  for (const definition of [chainGame, pipeGame, osGame, netGame]) {
    assert.equal(definition.levels.length, 5);
    for (const level of definition.levels) {
      assert.ok(level.lectures.length && level.questions.length, level.title);
      for (const ref of level.lectures) assert.ok(arcadeIndex.lessons.some(lesson => lesson.id === ref.id), ref.id);
      for (const qid of level.questions) assert.ok(ownerFor(qid), qid);
    }
  }
});

test('封卷 · 数学、英语、408 当前包，数英上版、已过期限及完成态', () => {
  const previousPackId = 'a'.repeat(64);
  const index = { ...arcadeIndex, previousPackId };
  for (const code of ['301', '201', '408-1']) {
    const paper = index.collections.find(item => item.code === code);
    const attempt = newAttempt(paper.id, index.packId, paper.questions.map(item => item.id), dateAt - 36_000_000, paper.minutes, uuid());
    const state = { attempts: { [attempt.id]: attempt } };
    assert.equal(findArcadeExam(index, state)?.href, `#/exam/${code}/${attempt.id}`);
    attempt.packId = previousPackId;
    assert.equal(Boolean(findArcadeExam(index, state)), code !== '408-1');
    attempt.packId = 'c'.repeat(64);
    assert.equal(findArcadeExam(index, state), undefined);
    attempt.packId = index.packId;
    attempt.status = 'submitted';
    assert.equal(findArcadeExam(index, state), undefined);
    attempt.status = 'in-progress';
    attempt.deadlineAt = null;
    assert.equal(findArcadeExam(index, state), undefined);
  }
});

test('游戏存档 · 拒绝旧版本、越界、无效日期、超大 UTF-8 与导入 Boss 待写标记', async () => {
  const progress = emptyArcadeProgress();
  progress.run = { draft: '本机棋盘' };
  progress.bossRun = { pending: { strikeId: uuid() }, draft: '本机答案' };
  const archive = decodeArcadeArchive(exportArcadeArchive(progress));
  assert.equal(archive.settings.sound, false);
  assert.equal(archive.run, undefined);
  assert.equal(archive.bossRun, undefined);
  for (const modified of [{ version: 2 }, { stars: { chain: { 6: 1 } } }, { stars: { pipe: { 1: 4 } } },
    { days: ['2026-02-30'] }, { days: [dateKey, dateKey] }, { bossRun: progress.bossRun }, { run: progress.run }]) {
    assert.throws(() => decodeArcadeArchive(JSON.stringify({ ...archive, ...modified })));
  }
  assert.throws(() => decodeArcadeArchive('界'.repeat(Math.floor(MAX_ARCADE_BYTES / 2))), /1 MiB/);
  assert.throws(() => decodeArcadeArchive('[]'), /类型或版本/);
});

test('游戏存档 · 双标签同一步只提交一次，普通通关和备份恢复从不写学习档', async t => {
  const { disk, newArcade } = arcadeDisk(t);
  const study = studyWithMistakes('en.l0.q1');
  const original = JSON.stringify(study);
  disk.setItem(STORAGE_KEY, original);
  const first = newArcade();
  const second = newArcade();
  const id = uuid();
  await first.transact(draft => { draft.run = { id, game: 'chain', level: 1,
    board: chainGame.create(1, 1), seed: 1, ruleVersion: 1, step: 0, status: 'playing', hearts: 3, short: false, assisted: false, elapsedMs: 0 }; });
  const firstMove = draft => applyArcadeAction(draft, { id, step: 0 }, chainGame, chainAssign('S.next', 'head'), 600, dateKey);
  assert.deepEqual((await Promise.all([first.transact(firstMove), second.transact(firstMove)])).sort(), ['saved', 'unchanged']);
  assert.equal(second.getSnapshot().progress.run.step, 1);
  assert.equal(await second.transact(draft => applyArcadeAction(draft, { id, step: 1 }, chainGame, chainAssign('head', 'S'), 1000, dateKey)), 'saved');
  assert.equal(second.getSnapshot().progress.stars.chain[1], 3);
  assert.deepEqual(second.getSnapshot().progress.days, [dateKey]);
  assert.equal(disk.getItem(STORAGE_KEY), original);
  first.sync({ key: ARCADE_KEY });
  const archived = decodeArcadeArchive(exportArcadeArchive(first.getSnapshot().progress));
  assert.equal(await second.restore(emptyArcadeProgress()), 'saved');
  assert.deepEqual(decodeArcadeArchive(second.readBackup()), archived);
  assert.equal(disk.getItem(STORAGE_KEY), original);
  assert.equal(disk.writes.filter(key => key === STORAGE_KEY).length, 1);
  assert.equal(disk.writes.filter(key => key === ARCADE_BACKUP_KEY).length, 1);
});

test('游戏存档 · 空间不足时保有草稿和可导出成绩，重试加锁后写入', async t => {
  const { disk, newArcade } = arcadeDisk(t);
  const game = newArcade();
  disk.failNext(ARCADE_KEY);
  assert.equal(await game.transact(draft => earnStars(draft, 'os', 1, 2)), 'unsaved');
  assert.equal(disk.getItem(ARCADE_KEY), null);
  assert.match(game.getSnapshot().error, /尚未保存/);
  assert.equal(decodeArcadeArchive(exportArcadeArchive(game.getSnapshot().progress)).stars.os[1], 2);
  assert.equal(await game.retry(), 'saved');
  assert.equal(game.getSnapshot().error, '');
  assert.equal(game.getSnapshot().progress.revision, 1);
  disk.failNext(ARCADE_KEY);
  assert.equal(await game.restore(emptyArcadeProgress()), 'unsaved');
  assert.equal(newArcade().getSnapshot().progress.stars.os[1], 2);
  assert.equal(decodeArcadeArchive(game.readBackup()).stars.os[1], 2);
  assert.equal(await game.retry(), 'saved');
  assert.deepEqual(game.getSnapshot().progress.stars, {});
});

test('共用判定 · 第三次扣心才失败，错步预演不改安全盘面', () => {
  const progress = emptyArcadeProgress();
  const initial = chainGame.create(3, 2);
  const id = uuid();
  progress.run = { id, game: 'chain', level: 3, board: initial, seed: 2, ruleVersion: 1, step: 0,
    status: 'playing', hearts: 3, short: true, assisted: false, elapsedMs: 0 };
  for (let step = 0; step < 3; step++) {
    assert.equal(applyArcadeAction(progress, { id, step }, chainGame, chainAssign('A.next', 'S'), step, dateKey), 'miss');
    assert.equal(progress.run.hearts, 2 - step);
    assert.equal(progress.run.board, initial);
  }
  assert.equal(progress.run.status, 'failed');
  assert.equal(applyArcadeAction(progress, { id, step: 3 }, chainGame, chainAssign('S.next', 'A.next'), 50, dateKey), undefined);
  assert.deepEqual(progress.stars, {});
});

test('本地合成音 · 默认静音，无设备、构造失败和 resume 拒绝都可继续', async t => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext');
  t.after(() => descriptor ? Object.defineProperty(globalThis, 'AudioContext', descriptor) : delete globalThis.AudioContext);
  let attempts = 0;
  globalThis.AudioContext = class { constructor() { attempts++; throw new Error('无设备'); } };
  await playArcadeSound(false, 'clear');
  assert.equal(attempts, 0);
  await playArcadeSound(true, 'clear');
  assert.equal(attempts, 1);
  globalThis.AudioContext = class {
    state = 'suspended';
    async resume() { attempts++; throw new Error('未授权'); }
  };
  await playArcadeSound(true, 'hit');
  assert.equal(attempts, 2);
});

test('Boss 选题 · 一轮最多三招、同日按题号、过滤卷种、空筛选不换成木桩', () => {
  const study = studyWithMistakes('math.diag.q1', 'en.l0.q1', 'cs.l0.q1', 'cs.l0.q16', 'math.mock.302.q12');
  study.mistakes['math.diag.q1'].due = '2026-12-06';
  study.mistakes['legacy.unknown.q1'] = structuredClone(study.mistakes['en.l0.q1']);
  const selected = boss.chooseBossTargets(arcadeIndex, study, 'all');
  assert.deepEqual(selected.targets.map(item => item.question.id), ['math.diag.q1', 'cs.l0.q1', 'cs.l0.q16']);
  assert.deepEqual([selected.total, selected.outOfTrack, selected.unresolved], [6, 1, 1]);
  assert.deepEqual(boss.chooseBossTargets(arcadeIndex, study, 'english').targets.map(item => item.question.id), ['en.l0.q1']);
  assert.equal(boss.createBossRun(arcadeIndex, studyWithMistakes('en.l0.q1'), 'cs', dateAt, null, uuid), undefined);
  const dummy = boss.createBossRun(arcadeIndex, studyWithMistakes(), 'cs', dateAt, null, uuid);
  assert.equal(dummy.mode, 'dummy');
  assert.equal(boss.bossHealth(dummy), 3);
  assert.deepEqual(dummy.strikes.map(item => item.qid), boss.DUMMY_QUESTIONS);
});

test('Boss · 无分选择题按判对状态，猜对、求助、错后重试仅带练，空答扣盾', async () => {
  const study = studyWithMistakes('en.l0.q1');
  const fresh = () => boss.createBossRun(arcadeIndex, study, 'all', dateAt, null, uuid);
  const qid = 'en.l0.q1';
  assert.equal(reviewsByQid.get(qid).grade.max2, null);
  const good = scoreStrike(fresh(), qid, 'A');
  assert.equal(good.phase, 'pending');
  assert.equal(boss.bossHealth(good), 1);
  const blank = scoreStrike(fresh(), qid, '  ');
  assert.deepEqual([blank.phase, blank.shields, boss.bossHealth(blank)], ['retry', 2, 1]);
  const wrong = scoreStrike(fresh(), qid, 'B');
  assert.deepEqual([wrong.phase, wrong.shields], ['retry', 2]);
  for (const run of [boss.markBossGuess(fresh()), boss.markBossHelp(fresh()), boss.retryBossStrike(wrong)]) {
    const hit = scoreStrike(JSON.parse(JSON.stringify(run)), qid, 'A');
    assert.equal(hit.phase, 'won');
    assert.equal(hit.strikes[0].hit, 'guided');
    assert.equal(hit.pending, undefined);
    let writes = 0;
    await boss.syncBossWrite(hit, reviewsByQid.get(qid), { update: () => { writes++; } });
    assert.equal(writes, 0);
  }
});

test('Boss 自评 · 冻结原答、真实半分、部分得分、填空核对与无采分项确认', () => {
  const fresh = qid => boss.createBossRun(arcadeIndex, studyWithMistakes(qid), 'all', dateAt, null, uuid);
  const cs = reviewsByQid.get('cs.l0.q16');
  const locked = boss.judgeBossAnswer(frozenStrike(fresh(cs.id), '两处关键步骤'), cs, dateAt + 1100);
  assert.equal(locked.phase, 'assess');
  assert.equal(boss.editBossDraft(locked, '改成满分').frozen.answer, '两处关键步骤');
  const half = boss.assessBossAnswer(locked, cs, assessment({ [cs.grade.criteria[1].id]: 1 }), dateAt + 1200);
  assert.match(half.message, /0\.5 \/ 5/);
  assert.deepEqual([half.phase, half.shields], ['retry', 2]);
  assert.equal(half.pending, undefined);
  const maximum = boss.assessBossAnswer(locked, cs, assessment(fullCriteria(cs)), dateAt + 1200);
  assert.equal(maximum.phase, 'pending');
  const helpedAssessment = boss.assessBossAnswer(boss.markBossHelp(JSON.parse(JSON.stringify(locked))), cs, assessment(fullCriteria(cs)), dateAt + 1200);
  assert.equal(helpedAssessment.strikes[0].hit, 'guided');
  const fill = reviewsByQid.get('math.mock.301.q13');
  const needCheck = boss.judgeBossAnswer(frozenStrike(fresh(fill.id), '三'), fill, dateAt + 1100);
  assert.equal(needCheck.phase, 'assess');
  assert.equal(boss.assessBossAnswer(needCheck, fill, assessment(), dateAt + 1200).shields, 2);
  const checked = boss.assessBossAnswer(needCheck, fill, assessment({}, { confirmedFill: true }), dateAt + 1200);
  assert.equal(checked.phase, 'pending');
  assert.equal(checked.frozen.answer, '三');
  const manual = reviewsByQid.get('en.l0.q25');
  assert.equal(manual.grade.max2, null);
  assert.equal(manual.grade.criteria.length, 0);
  assert.equal(scoreStrike(fresh(manual.id), manual.id, '独立译文', assessment({}, { manualCorrect: false })).phase, 'retry');
  assert.equal(scoreStrike(fresh(manual.id), manual.id, '独立译文', assessment({}, { manualCorrect: true })).phase, 'pending');
  const checklist = { max2: null, criteria: [{ id: 'x', max2: 1 }, { id: 'y', max2: 1 }] };
  assert.equal(boss.bossMarkCorrect({ status: 'scored', criteria: { x: 1, y: 0 } }, checklist), false);
  assert.equal(boss.bossMarkCorrect({ status: 'scored', criteria: { x: 1, y: 1 } }, checklist), true);
});

test('Boss · 木桩只记练习，未提交离场保连胜，放弃已作答或战败清零', () => {
  const progress = emptyArcadeProgress();
  progress.boss = { wins: 2, losses: 0, streak: 2, bestStreak: 2, dummyWins: 0, dummyLosses: 0 };
  let run = boss.createBossRun(arcadeIndex, studyWithMistakes(), 'all', dateAt, null, uuid);
  progress.bossRun = run;
  for (const [qid, answer] of [['math.diag.q1', '−9+8=−1'], ['en.l0.q1', 'A'], ['cs.l0.q1', 'C']]) {
    const manual = qid === 'math.diag.q1' ? assessment(fullCriteria(reviewsByQid.get(qid))) : undefined;
    const next = scoreStrike(run, qid, answer, manual);
    assert.equal(next.strikes[next.cursor].hit, 'dummy');
    assert.equal(next.pending, undefined);
    boss.setBossRun(progress, next, arcadeTimeZone, dateAt);
    run = boss.nextBossStrike(next);
    boss.setBossRun(progress, run, arcadeTimeZone, dateAt);
  }
  assert.deepEqual([boss.bossHealth(run), progress.boss.dummyWins, progress.boss.streak, progress.days.length], [0, 1, 2, 0]);
  const fresh = () => boss.createBossRun(arcadeIndex, studyWithMistakes('en.l0.q1'), 'all', dateAt, null, uuid);
  progress.bossRun = fresh();
  boss.setBossRun(progress, boss.abandonBoss(progress.bossRun), arcadeTimeZone, dateAt);
  assert.equal(progress.boss.streak, 2);
  progress.bossRun = frozenStrike(fresh(), 'A');
  boss.setBossRun(progress, boss.abandonBoss(progress.bossRun), arcadeTimeZone, dateAt);
  assert.deepEqual([progress.boss.streak, progress.boss.losses], [0, 1]);
  progress.bossRun = fresh();
  for (let step = 0; step < 3; step++) {
    const graded = scoreStrike(progress.bossRun, 'en.l0.q1', 'B');
    boss.setBossRun(progress, boss.retryBossStrike(graded), arcadeTimeZone, dateAt);
  }
  assert.deepEqual([progress.bossRun.phase, progress.bossRun.shields, progress.boss.losses], ['lost', 0, 2]);
});

test('Boss 四步写回 · 三科真实题目、固定 UUID、原 schema 和本地日期 +7 天', async t => {
  const { disk, newArcade } = arcadeDisk(t);
  const original = studyWithMistakes('math.diag.q1', 'en.l0.q1', 'cs.l0.q1');
  disk.setItem(STORAGE_KEY, JSON.stringify(original));
  const learning = createProgressStore(arcadeIndex);
  const game = newArcade();
  let run = boss.createBossRun(arcadeIndex, original, 'all', dateAt, null, uuid);
  assert.deepEqual(run.strikes.map(item => item.qid), ['cs.l0.q1', 'en.l0.q1', 'math.diag.q1']);
  for (const strike of run.strikes) {
    const question = reviewsByQid.get(strike.qid);
    const check = question.grade.method !== 'letter' ? assessment(fullCriteria(question)) : undefined;
    run = scoreStrike(run, strike.qid, question.grade.key ?? '−9+8=−1', check);
    assert.equal(run.pending.strikeId, strike.id);
    assert.equal(await game.transact(draft => { draft.bossRun = run; }), 'saved');
    const result = await boss.syncBossWrite(run, question, writeAccess(disk, game, learning));
    assert.equal(result, 'saved');
    const recorded = JSON.parse(disk.getItem(STORAGE_KEY));
    assert.equal(mainSchema(recorded), true, JSON.stringify(mainSchema.errors));
    assert.equal(recorded.attempts[strike.id].deadlineAt, null);
    assert.equal(recorded.attempts[strike.id].status, 'complete');
    assert.deepEqual(recorded.attempts[strike.id].questionIds, [strike.qid]);
    const mistake = recorded.mistakes[strike.qid];
    assert.equal(mistake.due, '2026-12-14');
    assert.deepEqual(mistake.history.at(-1), { at: run.pending.at, attemptId: strike.id, correct: true, independent: true });
    run = boss.nextBossStrike(boss.finishBossWrite(run, result));
    await game.transact(draft => boss.setBossRun(draft, run, arcadeTimeZone, dateAt));
  }
  const saved = game.getSnapshot().progress;
  assert.deepEqual([saved.bossRun.phase, boss.bossHealth(saved.bossRun), saved.boss.wins, saved.boss.streak], ['won', 0, 1, 1]);
  assert.deepEqual(saved.days, [dateKey]);
  const completed = decodeProgress(disk.getItem(STORAGE_KEY), arcadeIndex);
  assert.equal(completed.revision, 3);
  assert.equal(Object.keys(completed.attempts).length, 6);
});

test('Boss 幂等 · 学习键写满、两键间断电、刷新和双标签各阶段都只写一个 UUID', async t => {
  const { disk, newArcade } = arcadeDisk(t);
  const original = studyWithMistakes('en.l0.q1');
  disk.setItem(STORAGE_KEY, JSON.stringify(original));
  const first = newArcade();
  const learning = createProgressStore(arcadeIndex);
  const question = reviewsByQid.get('en.l0.q1');
  const pending = scoreStrike(boss.createBossRun(arcadeIndex, original, 'all', dateAt, null, uuid), question.id, 'A');
  await first.transact(draft => { draft.bossRun = pending; });
  disk.failNext(STORAGE_KEY);
  const result = await boss.syncBossWrite(pending, question, writeAccess(disk, first, learning));
  assert.equal(result, 'retry');
  assert.equal(JSON.parse(disk.getItem(STORAGE_KEY)).revision, 0);
  assert.equal(boss.finishBossWrite(pending, result).phase, 'pending');
  assert.equal(await boss.syncBossWrite(pending, question, writeAccess(disk, first, learning)), 'saved');
  disk.failNext(ARCADE_KEY);
  assert.equal(await first.transact(draft => boss.setBossRun(draft, boss.finishBossWrite(pending, 'saved'), arcadeTimeZone, dateAt)), 'unsaved');
  assert.equal(JSON.parse(disk.getItem(ARCADE_KEY)).bossRun.phase, 'pending');
  const reload = newArcade();
  const otherTab = newArcade();
  const reloadRun = reload.getSnapshot().progress.bossRun;
  const results = await Promise.all([reload, otherTab].map(store => boss.syncBossWrite(reloadRun, question, writeAccess(disk, store, createProgressStore(arcadeIndex)))));
  assert.deepEqual(results, ['saved', 'saved']);
  for (const store of [reload, otherTab]) await store.transact(draft => {
    const next = boss.finishBossWrite(draft.bossRun, 'saved');
    boss.setBossRun(draft, next, arcadeTimeZone, dateAt);
  });
  const saved = newArcade().getSnapshot().progress;
  assert.equal(saved.boss.streak, 1);
  assert.equal(saved.revision, 2);
  assert.equal(saved.bossRun.pending, undefined);
  const study = decodeProgress(disk.getItem(STORAGE_KEY), arcadeIndex);
  assert.equal(study.revision, 1);
  assert.equal(study.mistakes[question.id].history.filter(item => item.attemptId === reloadRun.pending.strikeId).length, 1);
  assert.equal(disk.writes.filter(key => key === STORAGE_KEY).length, 2);
});

test('Boss 写回门卫 · 新开模考保留待写，学习档恢复或更新后保留新记录', async t => {
  const { disk, newArcade } = arcadeDisk(t);
  const original = studyWithMistakes('en.l0.q1');
  disk.setItem(STORAGE_KEY, JSON.stringify(original));
  const learning = createProgressStore(arcadeIndex);
  const game = newArcade();
  const question = reviewsByQid.get('en.l0.q1');
  const pending = scoreStrike(boss.createBossRun(arcadeIndex, original, 'all', dateAt, null, uuid), question.id, 'A');
  await game.transact(draft => { draft.bossRun = pending; });
  const paper = arcadeIndex.collections.find(item => item.code === '301');
  const exam = newAttempt(paper.id, arcadeIndex.packId, paper.questions.map(item => item.id), dateAt, paper.minutes, uuid());
  await learning.update(draft => { draft.attempts[exam.id] = exam; });
  assert.equal(await boss.syncBossWrite(pending, question, writeAccess(disk, game, learning)), 'sealed');
  await learning.update(draft => { delete draft.attempts[exam.id]; draft.mistakes[question.id].reasons.push('词义'); });
  assert.equal(await boss.syncBossWrite(pending, question, writeAccess(disk, game, learning)), 'newer');
  assert.equal(JSON.parse(disk.getItem(STORAGE_KEY)).revision, 2);
  assert.equal(await learning.restore(original), true);
  assert.equal(await boss.syncBossWrite(pending, question, writeAccess(disk, game, learning)), 'newer');
  const study = decodeProgress(disk.getItem(STORAGE_KEY), arcadeIndex);
  assert.equal(study.revision, 3);
  assert.equal(study.attempts[pending.pending.strikeId], undefined);
  assert.equal(study.mistakes[question.id].due, original.mistakes[question.id].due);
});

function assertBossHelpGolden(engine) {
  const qid = 'en.l0.q1';
  const fresh = engine.createBossRun(arcadeIndex, studyWithMistakes(qid), 'all', dateAt, null, uuid);
  const helped = JSON.parse(JSON.stringify(engine.markBossHelp(fresh)));
  const result = engine.judgeBossAnswer(frozenStrike(helped, 'A'), reviewsByQid.get(qid), dateAt + 1100);
  assert.equal(result.strikes[0].hit, 'guided', '求助后只允许带练击破');
  assert.equal(result.pending, undefined);
}

test('规则变异 · 去掉求助标记的独立资格约束会让同一黄金用例失败', async () => {
  assertBossHelpGolden(boss);
  const mutantUrl = new URL('../src/arcade/boss/boss-engine.ts?mutant=help-keeps-credit', import.meta.url).href;
  const rule = '!strike.helped && ';
  const hooks = registerHooks({ load(url, context, nextLoad) {
    const loaded = nextLoad(url, context);
    if (url !== mutantUrl) return loaded;
    const source = loaded.source.toString();
    assert.ok(source.includes(rule));
    return { ...loaded, source: source.replace(rule, '') };
  } });
  try {
    const mutant = await import(mutantUrl);
    assert.throws(() => assertBossHelpGolden(mutant), /求助后只允许带练击破/);
  } finally { hooks.deregister(); }
});

const chainAssign = (left, right) => ({ kind: 'assign', left, right });
const chainFree = { kind: 'free' };
const chainReverseRound = [chainAssign('tmp', 'cur.next'), chainAssign('cur.next', 'prev'), chainAssign('prev', 'cur'), chainAssign('cur', 'tmp')];

function playChain(level, ...actions) {
  let state = chainGame.create(level, 0);
  const turns = actions.map(action => {
    const turn = chainGame.step(level, state, action);
    state = turn.state;
    return turn;
  });
  return turns;
}

test('断链危机 · 黄金解 2/2/2/3/13 步，双向删除可以换序', () => {
  const forward = chainAssign('p.prior.next', 'p.next');
  const backward = chainAssign('p.next.prior', 'p.prior');
  const solutions = [
    [1, 'head', 'SAB', [chainAssign('S.next', 'head'), chainAssign('head', 'S')]],
    [2, 'head', 'ABS', [chainAssign('tail.next', 'S'), chainAssign('tail', 'S')]],
    [3, 'A', 'ASBC', [chainAssign('S.next', 'A.next'), chainAssign('A.next', 'S')]],
    [4, 'H', 'HACH', [forward, backward, chainFree]],
    [4, 'H', 'HACH', [backward, forward, chainFree]],
    [5, 'head', 'CBA', [...chainReverseRound, ...chainReverseRound, ...chainReverseRound, chainAssign('head', 'prev')]],
  ];
  for (const [level, root, goal, actions] of solutions) {
    const turns = playChain(level, ...actions);
    const last = turns.at(-1);
    for (const turn of turns.slice(0, -1)) assert.equal(turn.kind, 'advance');
    assert.equal(last.kind, 'complete');
    assert.equal(last.optimal, true);
    assert.equal(last.state.steps, actions.length);
    assert.equal(traceChain(last.state, last.state.roots[root]).path.join(''), goal);
    assert.deepEqual(inspectChain(last.state).lost, []);
    if (level === 2) {
      assert.equal(last.state.roots.tail, 'S');
      assert.equal(last.state.nodes.S.next, null);
    }
    if (level === 4) {
      assert.equal(traceChain(last.state, 'H', 'prior').path.join(''), 'HCAH');
      assert.equal(last.state.nodes.B.released, true);
      assert.equal(last.state.roots.p, 'B');
      assert.deepEqual(inspectChain(last.state).dangling, []);
    }
    if (level === 5) {
      assert.deepEqual(Object.keys(last.state.nodes), ['A', 'B', 'C']);
      assert.deepEqual(last.state.roots, { cur: null, prev: 'C', tmp: null, head: 'C' });
    }
    assert.equal(chainGame.step(level, last.state, actions.at(-1)).kind, 'ignore');
  }
  assert.deepEqual([chainAddresses.A, chainAddresses.B, chainAddresses.C, chainAddresses.S], [0x1000, 0x1040, 0x1080, 0x1100]);
  assert.deepEqual(chainGame.levels.map(({ lectures, questions }) => [lectures, questions]), [
    [[{ id: 'cs.pre.pre05' }], ['cs.l0.q6']],
    [[{ id: 'cs.ds.ds01' }], ['cs.l0.q6']],
    [[{ id: 'cs.ds.ds01' }], ['cs.l1.q2']],
    [[{ id: 'cs.ds.ds01' }], ['cs.mock.1.q3']],
    [[{ id: 'cs.ref.ref05', line: 139 }], ['cs.l1.q21']],
  ]);
});

test('断链危机 · 先换 head 会丢表，先换 tail 仍可达，随后接线会自环', () => {
  const [wrongHead] = playChain(1, chainAssign('head', 'S'));
  assert.equal(wrongHead.kind, 'mistake');
  assert.deepEqual(inspectChain(wrongHead.preview).lost, ['A', 'B']);
  assert.deepEqual(wrongHead.state, chainGame.create(1, 0));

  const [moveTail, selfLoop, restoreTail, append, finish] = playChain(2,
    chainAssign('tail', 'S'), chainAssign('tail.next', 'S'), chainAssign('tail', 'head.next'),
    chainAssign('tail.next', 'S'), chainAssign('tail', 'S'));
  assert.equal(moveTail.kind, 'advance');
  assert.deepEqual(inspectChain(moveTail.state).lost, []);
  assert.equal(selfLoop.kind, 'mistake');
  assert.equal(inspectChain(selfLoop.preview).loop, 'S');
  assert.equal(selfLoop.state, moveTail.state);
  assert.equal(restoreTail.state.roots.tail, 'B');
  assert.equal(append.state.nodes.B.next, 'S');
  assert.equal(finish.kind, 'complete');
  assert.equal(finish.optimal, false);
});

test('断链危机 · 中插反序先使 B、C 失联，再让 S 指向自己，错误预演可安全重来', () => {
  const [first, saveSuccessor, insert] = playChain(3, chainAssign('A.next', 'S'),
    chainAssign('S.next', 'A.next'), chainAssign('A.next', 'S'));
  assert.equal(first.kind, 'mistake');
  assert.deepEqual(inspectChain(first.preview).lost, ['B', 'C']);
  assert.equal(inspectChain(first.preview).loop, null);
  assert.deepEqual(first.state, chainGame.create(3, 0));
  const second = chainGame.step(3, first.preview, chainAssign('S.next', 'A.next'));
  assert.equal(second.kind, 'mistake');
  assert.equal(second.preview.nodes.S.next, 'S');
  assert.equal(inspectChain(second.preview).loop, 'S');
  assert.deepEqual(inspectChain(second.preview).lost, ['B', 'C']);
  assert.deepEqual(second.preview, chainInsertionFollowUp(first.preview));
  assert.equal(saveSuccessor.state.nodes.S.next, 'B');
  assert.equal(insert.kind, 'complete');
});

test('断链危机 · 哨兵是合法终点，先释放仍被一侧引用的 B 会留下悬空指针', () => {
  const original = chainGame.create(4, 0);
  assert.deepEqual(traceChain(original, 'H').path, ['H', 'A', 'B', 'C', 'H']);
  assert.deepEqual(traceChain(original, 'H', 'prior').path, ['H', 'C', 'B', 'A', 'H']);
  assert.equal(inspectChain(original).loop, null);
  for (const [link, value, side] of [['p.prior.next', 'p.next', '反向'], ['p.next.prior', 'p.prior', '正向']]) {
    const [repaired, released] = playChain(4, chainAssign(link, value), chainFree);
    assert.equal(repaired.kind, 'advance');
    assert.equal(released.kind, 'mistake');
    assert.match(released.message, new RegExp(`${side}仍会走进已释放的 B`));
    assert.deepEqual(inspectChain(released.preview).dangling, ['B']);
    assert.equal(released.state, repaired.state);
  }
});

test('断链危机 · 逆置可由临时变量保护断开的两段，忘记暂存 tmp 才丢失后缀', () => {
  const [unsaved, saved, reversed, prior] = playChain(5, chainAssign('cur.next', 'prev'), ...chainReverseRound);
  assert.equal(unsaved.kind, 'mistake');
  assert.deepEqual(inspectChain(unsaved.preview).lost, ['B', 'C']);
  assert.equal(saved.state.roots.tmp, 'B');
  assert.equal(reversed.state.nodes.A.next, null);
  assert.deepEqual(inspectChain(reversed.state).reachable.sort(), ['A', 'B', 'C']);
  assert.equal(prior.state.roots.prev, 'A');
  assert.deepEqual(inspectChain(prior.state).lost, []);

  const initial = chainGame.create(5, 0);
  const actions = Object.entries(chainAssignments(5)).flatMap(([left, rights]) => rights.map(right => chainAssign(left, right)));
  const seen = new Set();
  let row = [initial];
  let solvedAt;
  for (let depth = 1; depth <= 13 && solvedAt === undefined; depth++) {
    const nextRow = [];
    for (const state of row) for (const action of actions) {
      const turn = chainGame.step(5, state, action);
      if (turn.kind === 'complete') solvedAt = depth;
      if (turn.kind !== 'advance') continue;
      const signature = JSON.stringify([turn.state.roots, turn.state.nodes]);
      if (seen.has(signature)) continue;
      seen.add(signature);
      nextRow.push(turn.state);
    }
    row = nextRow;
  }
  assert.equal(solvedAt, 13);
});

test('断链危机 · 空表、单结点、自环和单哨兵图边界', () => {
  const empty = { roots: { head: null }, nodes: {} };
  assert.deepEqual(traceChain(empty, null), { path: [], loop: null, dangling: null });
  assert.deepEqual(inspectChain(empty), { reachable: [], lost: [], dangling: [], loop: null });
  const single = { roots: { head: 'A' }, nodes: { A: { next: null } } };
  assert.deepEqual(traceChain(single, 'A'), { path: ['A'], loop: null, dangling: null });
  assert.equal(inspectChain({ ...single, nodes: { A: { next: 'A' } } }).loop, 'A');
  const sentinel = { roots: { H: 'H' }, nodes: { H: { next: 'H', prior: 'H' } }, sentinel: 'H' };
  assert.deepEqual(traceChain(sentinel, 'H', 'prior').path, ['H', 'H']);
  assert.equal(inspectChain(sentinel).loop, null);
});

const issuePipe = (...ids) => ({ type: 'issue', ids })
const waitPipe = { type: 'wait' }
const forwardPipe = { type: 'forwarding', enabled: true }

function playPipe(game, level, ...actions) {
  let state = game.create(level, 29)
  return actions.map(action => {
    const turn = game.step(level, state, action)
    state = turn.state
    return turn
  })
}

test('流水线 · 三条独立指令连续发射 7 拍，空拍合法，同一拍两条才会撞车', () => {
  const actions = [issuePipe('A'), issuePipe('B'), issuePipe('C')]
  const turns = playPipe(pipeGame, 1, ...actions)
  assert.deepEqual(turns.map(turn => turn.kind), ['advance', 'advance', 'complete'])
  assert.equal(turns.at(-1).optimal, true)
  assert.deepEqual(turns.at(-1).state.slots, ['A', 'B', 'C'])
  assert.equal(tracePipeSchedule(1, turns.at(-1).state.slots, false).cycles, 7)

  const withWait = playPipe(pipeGame, 1, issuePipe('A'), waitPipe, issuePipe('B'), issuePipe('C'))
  assert.deepEqual(withWait.map(turn => turn.kind), ['advance', 'advance', 'advance', 'complete'])
  assert.equal(withWait.at(-1).optimal, false)
  const waitTrace = tracePipeSchedule(1, withWait.at(-1).state.slots, false)
  assert.equal(waitTrace.cycles, 8)
  assert.deepEqual(waitTrace.bubbleCycles, [4])

  const [collision, outOfOrder, noIssue] = playPipe(pipeGame, 1, issuePipe('A', 'B'), issuePipe('B'), issuePipe())
  assert.equal(collision.kind, 'mistake')
  assert.match(collision.message, /撞车/)
  assert.equal(outOfOrder.kind, 'mistake')
  assert.match(outOfOrder.message, /程序顺序/)
  assert.deepEqual(noIssue.state.slots, [])
  assert.equal(noIssue.kind, 'ignore')
  assert.equal(pipeGame.step(1, turns.at(-1).state, waitPipe).kind, 'ignore')
})

test('流水线 · ALU 转发 EX3→EX4，无转发必须等到 WB5 写后 ID5 读', () => {
  const forwarded = playPipe(pipeGame, 2, forwardPipe, issuePipe('A'), issuePipe('B')).at(-1)
  const trace = tracePipeSchedule(2, forwarded.state.slots, true)
  assert.equal(forwarded.kind, 'complete')
  assert.equal(forwarded.optimal, true)
  assert.equal(trace.cycles, 6)
  assert.deepEqual(trace.bubbleCycles, [])
  assert.deepEqual(trace.forwarding, [{ register: 'r1', from: 'A', to: 'B', fromStage: 'EX', fromCycle: 3, toCycle: 4 }])
  assert.equal(trace.registers.r4, 11)

  const turns = playPipe(pipeGame, 2, issuePipe('A'), issuePipe('B'), waitPipe, issuePipe('B'), waitPipe, issuePipe('B'))
  assert.deepEqual(turns.map(turn => turn.kind), ['advance', 'mistake', 'advance', 'mistake', 'advance', 'complete'])
  assert.equal(turns[1].state, turns[0].state)
  assert.match(turns[1].message, /旧值 r1=99/)
  assert.equal(tracePipeSchedule(2, turns[1].preview.slots, false).registers.r4, 95)
  const noForwarding = tracePipeSchedule(2, turns.at(-1).state.slots, false)
  assert.equal(noForwarding.cycles, 8)
  assert.deepEqual(noForwarding.forwarding, [])
  assert.equal(noForwarding.entries[1].issue + 1, noForwarding.entries[0].issue + 4)
  assert.equal(noForwarding.registers.r4, 11)
})

function assertPipeLoadUseGolden(game, traceSchedule) {
  const [selection, producer, rejected, wait, accepted] = playPipe(game, 3,
    forwardPipe, issuePipe('L'), issuePipe('U'), waitPipe, issuePipe('U'))
  assert.equal(selection.kind, 'advance')
  assert.equal(rejected.kind, 'mistake', 'LD followed by immediate use must fail')
  assert.equal(rejected.state, producer.state)
  assert.match(rejected.message, /EX4.*MEM4/)
  assert.deepEqual(traceSchedule(3, rejected.preview.slots, true).hazards, [{
    register: 'r1', from: 'L', to: 'U', readyStage: 'MEM', readyCycle: 4, neededCycle: 4, oldValue: 99,
  }])
  assert.equal(wait.kind, 'advance')
  assert.equal(accepted.kind, 'complete')
  assert.equal(accepted.optimal, true)
  const result = traceSchedule(3, accepted.state.slots, true)
  assert.equal(result.cycles, 7)
  assert.deepEqual(result.bubbleCycles, [4])
  assert.deepEqual(result.forwarding, [{ register: 'r1', from: 'L', to: 'U', fromStage: 'MEM', fromCycle: 4, toCycle: 5 }])
  assert.equal(result.registers.r4, 10)
}

test('流水线 · load-use 仍须让 EX4 留空，MEM4→EX5 共 7 拍，无转发 8 拍', () => {
  assertPipeLoadUseGolden(pipeGame, tracePipeSchedule)
  const turns = playPipe(pipeGame, 3, issuePipe('L'), waitPipe, issuePipe('U'), waitPipe, issuePipe('U'))
  assert.equal(turns[2].kind, 'mistake')
  assert.equal(turns.at(-1).kind, 'complete')
  assert.equal(turns.at(-1).optimal, false)
  assert.equal(tracePipeSchedule(3, turns.at(-1).state.slots, false).cycles, 8)
})

function pipePermutations(items) {
  if (!items.length) return [[]]
  return items.flatMap((item, index) => pipePermutations([...items.slice(0, index), ...items.slice(index + 1)])
    .map(rest => [item, ...rest]))
}

test('流水线 · 穷举 24 排列，3 种守依赖，仅 LIUJ 8 拍且寄存器保持正确', () => {
  const permutations = pipePermutations(['L', 'U', 'I', 'J'])
  assert.equal(permutations.length, 24)
  const outcomes = permutations.map(order => [order.join(''), tracePipeReorder(order)])
  const valid = outcomes.filter(([, trace]) => trace.correct)
  assert.deepEqual(valid.map(([order, trace]) => [order, trace.cycles]), [['LUIJ', 9], ['LIUJ', 8], ['ILUJ', 9]])
  for (const [, trace] of valid) {
    assert.deepEqual([trace.registers.r1, trace.registers.r4, trace.registers.r6, trace.registers.r9], [6, 10, 1, 9])
  }
  const fastButWrong = tracePipeReorder(['U', 'L', 'I', 'J'])
  assert.equal(fastButWrong.cycles, 8)
  assert.equal(fastButWrong.correct, false)
  assert.equal(fastButWrong.registers.r4, 103)
  assert.deepEqual(fastButWrong.violated, [['L', 'U']])

  const submit = { type: 'run-order' }
  const original = playPipe(pipeGame, 4, submit).at(-1)
  assert.equal(original.kind, 'complete')
  assert.equal(original.optimal, false)
  const [moved, optimal] = playPipe(pipeGame, 4, { type: 'move', id: 'I', to: 1 }, submit)
  assert.equal(moved.kind, 'advance')
  assert.equal(optimal.kind, 'complete')
  assert.equal(optimal.optimal, true)
  const [misordered, rejected] = playPipe(pipeGame, 4, { type: 'move', id: 'U', to: 0 }, submit)
  assert.equal(rejected.kind, 'mistake')
  assert.equal(rejected.state, misordered.state)
  assert.equal(rejected.preview.checked, true)
})

test('流水线 Cache · 等容量 128 B，每块 16 B，访存 30/14 拍与整段 34/18 拍', () => {
  const direct = tracePipeCache(1)
  const twoWay = tracePipeCache(2)
  assert.equal(pipeCacheBlockBytes, 16)
  assert.deepEqual([direct.sets.length, direct.ways, direct.capacity], [8, 1, 128])
  assert.deepEqual([twoWay.sets.length, twoWay.ways, twoWay.capacity], [4, 2, 128])
  assert.deepEqual(direct.steps.map(step => step.address), pipeCacheAddresses)
  assert.deepEqual(direct.steps.map(step => step.hit), [false, false, false, false, false, false])
  assert.deepEqual(twoWay.steps.map(step => step.hit), [false, false, true, true, true, true])
  assert.deepEqual(direct.steps.map(step => [step.set, step.tag]), [[4, 19], [4, 27], [4, 19], [4, 27], [4, 19], [4, 27]])
  assert.deepEqual(twoWay.steps.map(step => [step.set, step.tag]), [[0, 39], [0, 55], [0, 39], [0, 55], [0, 39], [0, 55]])
  assert.deepEqual(direct.steps.map(step => step.evicted), [undefined, 19, 27, 19, 27, 19])
  assert.deepEqual(tracePipeCache(2, 3).sets[0], [55, 39], 'hit must refresh LRU order')
  assert.deepEqual([direct.misses, direct.memoryCycles, direct.programCycles], [6, 30, 34])
  assert.deepEqual([twoWay.misses, twoWay.memoryCycles, twoWay.programCycles], [2, 14, 18])
  assert.deepEqual(twoWay.steps.map(step => [step.memStart, step.memEnd, step.wb]),
    [[4, 8, 9], [9, 13, 14], [14, 14, 15], [15, 15, 16], [16, 16, 17], [17, 17, 18]])
})

test('流水线 Cache · 逐次判命中，错猜不改变盘面，完美两路才达到最优目标', () => {
  const config = ways => ({ type: 'cache-config', ways })
  const answer = hit => ({ type: 'cache-answer', hit })
  const [beforeConfig, configured, wrong, miss, refusedSwitch, ...rest] = playPipe(pipeGame, 5,
    answer(true), config(2), answer(true), answer(false), config(1),
    answer(false), answer(true), answer(true), answer(true), answer(true))
  assert.equal(beforeConfig.kind, 'ignore')
  assert.equal(configured.state.count, 0)
  assert.equal(wrong.kind, 'mistake')
  assert.equal(wrong.state, configured.state)
  assert.equal(miss.state.count, 1)
  assert.equal(refusedSwitch.state, miss.state)
  assert.equal(rest.at(-1).kind, 'complete')
  assert.equal(rest.at(-1).optimal, true)
  const direct = playPipe(pipeGame, 5, config(1), ...Array.from({ length: 6 }, () => answer(false))).at(-1)
  assert.equal(direct.kind, 'complete')
  assert.equal(direct.optimal, false)
})

test('流水线规则变异 · 去掉加载后停一拍，原黄金断言就会失败', async () => {
  const mutantUrl = new URL('../src/arcade/games/pipe.ts?mutant=load-ready-at-ex', import.meta.url).href
  const originalRule = "return instruction.operation === 'LD' ? 3 : 2"
  const hooks = registerHooks({
    load(url, context, nextLoad) {
      const loaded = nextLoad(url, context)
      if (url !== mutantUrl) return loaded
      const source = loaded.source.toString()
      assert.ok(source.includes(originalRule), 'could not find the load latency rule to mutate')
      return { ...loaded, source: source.replace(originalRule, 'return 2') }
    },
  })
  try {
    const mutant = await import(mutantUrl)
    assert.throws(() => assertPipeLoadUseGolden(mutant.pipeGame, mutant.tracePipeSchedule), /LD followed by immediate use must fail/)
  } finally {
    hooks.deregister()
  }
})

const slotTicketFirst = { producer: 'ticket-first', consumer: 'ticket-first' };
const slotCounts = state => ['empty', 'full', 'mutex'].map(signal => state.signals[signal].available);

function allSlotTerminals(initial, orders, first) {
  const terminals = [];
  function walk(state) {
    assert.ok(slotCounts(state).every(value => value === 0 || value === 1));
    if (singleSlotDone(state) || singleSlotDeadlocked(state)) {
      terminals.push(state);
      return;
    }
    for (const actor of singleSlotActors(state)) {
      const operation = slotProgram(actor, orders[actor])[state.positions[actor]].op;
      if (operation === 'store' || operation === 'take') {
        assert.equal(state.mutexOwner, actor);
        assert.equal(state.filled, operation === 'take');
      }
      walk(stepSingleSlot(state, orders, actor));
    }
  }
  walk(first ? stepSingleSlot(initial, orders, first) : initial);
  return terminals;
}

test('街机 OS · 穷举单格 PV 空槽、满槽的全部可运行交错', () => {
  for (const full of [false, true]) {
    const initial = createSingleSlot(full);
    const good = allSlotTerminals(initial, slotTicketFirst);
    assert.ok(good.length > 1);
    for (const end of good) {
      assert.ok(singleSlotDone(end));
      assert.deepEqual(end.positions, { producer: 5, consumer: 5 });
      assert.deepEqual(slotCounts(end), full ? [0, 1, 1] : [1, 0, 1]);
      assert.equal(end.filled, full);
      assert.equal(end.mutexOwner, null);
    }
    const first = full ? 'producer' : 'consumer';
    const second = full ? 'consumer' : 'producer';
    const wrong = { ...slotTicketFirst, [first]: 'mutex-first' };
    const bad = allSlotTerminals(initial, wrong, first).find(singleSlotDeadlocked);
    assert.ok(bad);
    assert.equal(bad.mutexOwner, first);
    assert.equal(slotWaiting(bad, first), full ? 'empty' : 'full');
    assert.equal(slotWaiting(bad, second), 'mutex');
  }
});

test('街机 OS · PV 普通阻塞不扣心，两张快照共享同一份申请顺序', () => {
  let board = osGame.create(1, 0);
  const send = action => {
    const turn = osGame.step(1, board, action);
    board = turn.state;
    return turn;
  };
  send({ type: 'slot-order', actor: 'producer', order: 'ticket-first' });
  send({ type: 'slot-order', actor: 'consumer', order: 'ticket-first' });
  send({ type: 'slot-start' });
  assert.equal(send({ type: 'slot-step', actor: 'producer' }).kind, 'ignore');
  const wait = send({ type: 'slot-step', actor: 'consumer' });
  assert.equal(wait.kind, 'advance');
  assert.equal(slotWaiting(board.slot, 'consumer'), 'full');
  assert.match(wait.message, /另一方还可运行/);
  let outcome;
  for (let step = 0; step < 19; step += 1) {
    if (step === 9) {
      assert.equal(board.challenge, 1);
      assert.deepEqual(slotGameActors(board), ['producer']);
      assert.equal(send({ type: 'slot-order', actor: 'consumer', order: 'mutex-first' }).kind, 'ignore');
    }
    outcome = send({ type: 'slot-step', actor: slotGameActors(board)[0] });
  }
  assert.equal(outcome.kind, 'complete');
  assert.equal(outcome.optimal, true);
  assert.deepEqual(slotCounts(board.slot), [0, 1, 1]);
});

test('街机 OS · 两锁各能回滚一方，统一任一取锁方向可提交，交叉顺序有等待环', () => {
  for (const actor of ['T1', 'T2']) {
    for (const order of ['AB', 'BA']) {
      let board = osGame.create(2, 0);
      const send = action => {
        const turn = osGame.step(2, board, action);
        board = turn.state;
        return turn;
      };
      const other = actor === 'T1' ? 'T2' : 'T1';
      assert.ok(twoLockCycle(board.table));
      assert.equal(send({ type: 'lock-wait' }).kind, 'mistake');
      send({ type: 'lock-rollback', actor });
      assert.equal(board.rolledBack, actor);
      assert.deepEqual(board.table.owners, { A: other, B: other });
      assert.deepEqual(board.table.waits, { T1: null, T2: null });
      assert.equal(send({ type: 'lock-rollback', actor: other }).kind, 'ignore');
      send({ type: 'lock-settle' });
      assert.deepEqual(board.table.committed, [other]);
      send({ type: 'lock-restart' });
      assert.deepEqual(board.table.committed, [other, actor]);
      send({ type: 'lock-order', actor, order });
      send({ type: 'lock-order', actor: other, order });
      send({ type: 'lock-run' });
      const frames = replayLockOrders({ T1: order, T2: order });
      let last;
      for (const frame of frames) {
        last = send({ type: 'lock-step' });
        assert.deepEqual(board.table, frame.table);
      }
      assert.equal(last.kind, 'complete');
      assert.equal(last.optimal, true);
      assert.deepEqual(board.table.committed, ['T1', 'T2']);
    }
  }
  for (const orders of [{ T1: 'AB', T2: 'BA' }, { T1: 'BA', T2: 'AB' }]) {
    const last = replayLockOrders(orders).at(-1);
    assert.ok(twoLockCycle(last.table));
    assert.deepEqual(last.table.committed, []);
    let board = osGame.create(2, 0);
    let result;
    for (const action of [
      { type: 'lock-rollback', actor: 'T1' }, { type: 'lock-settle' }, { type: 'lock-restart' },
      { type: 'lock-order', actor: 'T1', order: orders.T1 }, { type: 'lock-order', actor: 'T2', order: orders.T2 },
      { type: 'lock-run' }, ...replayLockOrders(orders).map(() => ({ type: 'lock-step' })),
    ]) {
      result = osGame.step(2, board, action);
      board = result.state;
    }
    assert.equal(result.kind, 'mistake');
    assert.ok(twoLockCycle(result.preview.table));
    assert.equal(board.stage, 'order');
  }
});

test('街机 OS · gate=1 先进先出，读者优先发生越队并能连续拖住写者', () => {
  const fifo = replayReaderGate('fifo');
  assert.deepEqual(fifo.entries, ['W', 'R3', 'R4']);
  assert.deepEqual(fifo.overtakes, []);
  assert.equal(fifo.writerStatus, '写完');
  assert.equal(fifo.overlaps, 0);
  assert.equal(fifo.waitingWaves, 0);
  assert.ok(fifo.frames.some(row => row.signals.gate.queue.join(',') === 'R3,R4'
    && row.gateOwner === 'W' && row.signals.room.queue[0] === 'W'));
  assert.deepEqual(fifo.frames.find(row => row.writer === '写入中').readers, []);
  assert.deepEqual(fifo.frames.at(-1).signals.gate, { available: 1, queue: [] });
  assert.deepEqual(fifo.frames.at(-1).signals.room, { available: 1, queue: [] });
  const bypass = replayReaderGate('bypass', 3);
  assert.deepEqual(bypass.overtakes, ['R3', 'R4', 'R5', 'R6', 'R7', 'R8']);
  assert.equal(bypass.waitingWaves, 3);
  assert.equal(bypass.overlaps, 0);

  let board = osGame.create(3, 0);
  const send = action => {
    const turn = osGame.step(3, board, action);
    board = turn.state;
    return turn;
  };
  send({ type: 'fair-mode', mode: 'bypass' });
  assert.equal(send({ type: 'fair-step' }).kind, 'advance');
  const mistake = send({ type: 'fair-step' });
  assert.equal(mistake.kind, 'mistake');
  assert.match(mistake.message, /R3/);
  assert.equal(board.mode, null);
  send({ type: 'fair-mode', mode: 'fifo' });
  let last;
  for (let frame = 1; frame < fifo.frames.length; frame += 1) last = send({ type: 'fair-step' });
  assert.equal(last.kind, 'complete');
  assert.equal(last.optimal, true);
});

test('街机 OS · LRU 命中刷新，六缺页依次淘汰 2、3、1，较远未来可由 OPT 省一缺页', () => {
  let board = osGame.create(4, 0);
  const decisions = [0, 1, 2, 0, 1, 2, 0];
  let result;
  for (const [index, frame] of decisions.entries()) {
    if (index === 3 || index === 4) {
      const wrong = osGame.step(4, board, { type: 'page-frame', frame: 2 });
      assert.equal(wrong.kind, 'mistake');
      assert.equal(wrong.state, board);
    }
    result = osGame.step(4, board, { type: 'page-frame', frame });
    board = result.state;
    if (index === 3) assert.equal(board.frames[0].lastUsed, 3);
  }
  assert.equal(result.kind, 'complete');
  assert.equal(result.optimal, true);
  assert.deepEqual(board.visits.map(visit => visit.hit), [false, false, false, true, false, false, false]);
  assert.deepEqual(board.visits.flatMap(({ evicted }) => evicted === null ? [] : [evicted]), [2, 3, 1]);
  assert.equal(replacementComparison.shortOpt, 5);
});

test('街机 OS · OPT 7 缺页，穷举并列最远选择，Belady 同一访问串 3 框到 4 框为 9→10', () => {
  const decisionPrefix = [0, 1, 2, 2, 0, 1, 2, 0, 1];
  let board = osGame.create(5, 0);
  for (const frame of decisionPrefix) {
    const step = osGame.step(5, board, { type: 'page-frame', frame });
    assert.equal(step.kind, 'advance');
    board = step.state;
  }
  assert.deepEqual(pageTargets(5, board), [0, 1]);
  assert.equal(osGame.step(5, board, { type: 'page-frame', frame: 2 }).kind, 'mistake');
  for (const firstTie of [0, 1]) {
    const paired = osGame.step(5, board, { type: 'page-frame', frame: firstTie });
    assert.equal(paired.kind, 'advance');
    assert.deepEqual(pageTargets(5, paired.state), [0, 1]);
    for (const secondTie of [0, 1]) {
      const fourth = osGame.step(5, paired.state, { type: 'page-frame', frame: secondTie });
      const final = osGame.step(5, fourth.state, { type: 'page-frame', frame: 2 });
      assert.equal(final.kind, 'complete');
      assert.equal(final.optimal, true);
      assert.deepEqual(final.state.visits.map(visit => visit.hit), [false, false, false, false, true, true, false, true, true, false, false, true]);
      if (firstTie === 0 && secondTie === 0) {
        assert.deepEqual(final.state.visits.flatMap(({ evicted }) => evicted === null ? [] : [evicted]), [3, 4, 1, 3]);
      }
    }
  }
  assert.deepEqual(replacementComparison.anomaly, [
    { algorithm: 'FIFO', counts: [9, 10] }, { algorithm: 'LRU', counts: [10, 8] }, { algorithm: 'OPT', counts: [7, 6] },
  ]);
});

function routeOrders(values) {
  if (values.length < 2) return [values];
  return values.flatMap((entry, index) => routeOrders(values.filter((_, other) => other !== index)).map(tail => [entry, ...tail]));
}

function assertArcadeRouteOracle(game) {
  for (const [index, golden] of ['ADAD', 'ABCD', 'AABCD'].entries()) {
    const level = index + 1;
    for (const routes of routeOrders(routeScenarios[index].routes)) {
      let board = { ...game.create(level, 0), routes };
      let step;
      for (const exit of golden) {
        step = game.step(level, board, { type: 'route', exit });
        assert.ok(['advance', 'complete'].includes(step.kind), `最长前缀未送达 ${level}/${exit}`);
        board = step.state;
      }
      assert.equal(step.kind, 'complete');
      assert.equal(step.optimal, true);
      assert.equal(board.answers.join(''), golden);
    }
  }
}

test('街机网络 · 黄金 ADAD / ABCD / AABCD 与任意路由表顺序，逐位定位两类错选', () => {
  assertArcadeRouteOracle(netGame);
  let board = netGame.create(2, 14);
  const mismatch = netGame.step(2, board, { type: 'route', exit: 'B' });
  assert.equal(mismatch.kind, 'mistake');
  assert.equal(mismatch.state, board);
  assert.equal(mismatch.preview.evidence.selected.matches, false);
  assert.deepEqual(mismatch.preview.evidence.highlight, [24]);
  assert.match(mismatch.message, /第 25 位/);
  board = netGame.step(2, board, { type: 'route', exit: 'A' }).state;
  board = netGame.step(2, board, { type: 'route', exit: 'B' }).state;
  const shorter = netGame.step(2, board, { type: 'route', exit: 'B' });
  assert.equal(shorter.kind, 'mistake');
  assert.equal(shorter.preview.evidence.selected.matches, true);
  assert.equal(shorter.preview.evidence.winner.interface, 'C');
  assert.deepEqual(shorter.preview.evidence.highlight, [26]);
  assert.match(shorter.message, /多匹配了 1 位/);
});

test('街机网络 · /0、/23、/32 在边界上按二进制最长前缀查找', () => {
  const routes = [{ subnet: '0.0.0.0/0', interface: 'D' }, { subnet: '172.16.8.0/23', interface: 'A' },
    { subnet: '172.16.9.255/32', interface: 'H' }];
  assert.equal(parseCidr(routes[1].subnet).mask, parseIpv4('255.255.254.0'));
  for (const [ip, exit] of [
    ['0.0.0.0', 'D'], ['172.16.7.255', 'D'], ['172.16.8.0', 'A'], ['172.16.9.254', 'A'], ['172.16.9.255', 'H'],
    ['172.16.10.0', 'D'], ['255.255.255.255', 'D'],
  ]) {
    for (const order of [routes, routes.toReversed()]) {
      const result = matchCidrRoutes(parseIpv4(ip), order);
      assert.equal(result.winner.interface, exit);
      assert.equal(result.compared.find(candidate => candidate.prefix === 0).matches, true);
    }
  }
});

test('街机网络 · 慢开始、经典 Reno 的各阶段，快速恢复中立即超时按原在途量计算', () => {
  const expected = [
    [[2, 8, 'slow-start'], [4, 8, 'slow-start'], [8, 8, 'avoidance'], [9, 8, 'avoidance'], [10, 8, 'avoidance']],
    [[8, 5, 'recovery'], [5, 5, 'avoidance'], [6, 5, 'avoidance'], [7, 5, 'avoidance'], [8, 5, 'avoidance'], [1, 4, 'slow-start']],
  ];
  for (const [index, golden] of expected.entries()) {
    const level = index + 4;
    let board = netGame.create(level, 97);
    let turn;
    for (const [round, [cwnd, ssthresh, phase]] of golden.entries()) {
      const event = tcpScenarios[index].events[round];
      const choices = windowChoices(board.window, event, board.seed);
      assert.equal(new Set(choices.map(choice => `${choice.cwnd},${choice.ssthresh}`)).size, 4);
      const wrong = choices.find(choice => choice.cwnd !== cwnd || choice.ssthresh !== ssthresh);
      const miss = netGame.step(level, board, { type: 'window', ...wrong });
      assert.equal(miss.kind, 'mistake');
      assert.equal(miss.state, board);
      turn = netGame.step(level, board, { type: 'window', cwnd, ssthresh });
      board = turn.state;
      assert.deepEqual([board.window.cwnd, board.window.ssthresh, board.window.phase], [cwnd, ssthresh, phase]);
      if (level === 5 && round === 0) {
        assert.equal(board.window.recoveringFlight, 10);
        assert.deepEqual(advanceTcpWindow(board.window, 'timeout'), { round: 2, cwnd: 1, ssthresh: 5, phase: 'slow-start' });
        assert.throws(() => advanceTcpWindow(board.window, 'triple-ack'), RangeError);
      }
    }
    assert.equal(turn.kind, 'complete');
    assert.equal(turn.optimal, true);
  }
  assert.throws(() => advanceTcpWindow(tcpScenarios[0].initial, 'triple-ack'), RangeError);
});

test('街机变异 · 暂时改用首个匹配项会使最长前缀黄金路线失败', async () => {
  assertArcadeRouteOracle(netGame);
  const suffix = '?mutant=first-match';
  const netUrl = new URL('../src/arcade/games/net.ts' + suffix, import.meta.url).href;
  const coreUrl = new URL('../src/visuals/cs/cs-core.ts' + suffix, import.meta.url).href;
  const priority = '!best || row.prefix > best.prefix';
  const hooks = registerHooks({ load(url, context, nextLoad) {
    const loaded = nextLoad(url, context);
    if (url === netUrl) {
      const dependency = '../../visuals/cs/cs-core.ts';
      return { ...loaded, source: loaded.source.toString().replace(dependency, dependency + suffix) };
    }
    if (url !== coreUrl) return loaded;
    const source = loaded.source.toString();
    assert.ok(source.includes(priority));
    return { ...loaded, source: source.replace(priority, '!best') };
  } });
  try {
    const { netGame: mutated } = await import(netUrl);
    assert.throws(() => assertArcadeRouteOracle(mutated), /最长前缀未送达/);
  } finally { hooks.deregister(); }
});
