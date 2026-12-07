import type { Attempt, Collection, CsDomain, StudyIndex } from '../types/index.ts'
import { totalScore2 } from './grading.ts'

export interface DiagnosisRoute {
  lessonId: string
  text: string
  questionIds: string[]
  practice?: { owner: string; question: string }
  lost2?: number
  firstLoss?: string
}
export interface Diagnosis {
  band?: string
  sourceLine?: number
  plan?: string
  routes: DiagnosisRoute[]
  subjects?: CsSubjectScore[]
  foundationPriority?: boolean
}

interface CsSubjectScore {
  domain: CsDomain
  name: string
  score2: number
  max2: number
  questionIds: string[]
  advice?: string
}

const csNames: Record<CsDomain, string> = {
  PRE: '前置基础', DS: '数据结构', CO: '计算机组成原理', OS: '操作系统', CN: '计算机网络',
}

function csSubjects(attempt: Attempt, collection: Collection, domains: CsDomain[]): CsSubjectScore[] {
  return domains.map((domain) => {
    const questions = collection.questions.filter((question) => question.domain === domain)
    const ids = questions.map(({ id }) => id)
    return { domain, name: csNames[domain], score2: points(attempt, ids), max2: questions.reduce((total, question) => total + (question.max2 ?? 0), 0), questionIds: ids }
  })
}

const csBands = [
  { below: 40, band: '0–39 分', plan: '先补前置急救包 PRE01–PRE09。每天学两小节，每节关书重做例题。再按分科表补失分最多的一科。' },
  { below: 65, band: '40–64 分', plan: '选失分最多的两栏，先做讲义例题，再做对应关卡的基础题。每做 3 题，把每题的第一步写出来。' },
  { below: 85, band: '65–84 分', plan: '按分科回看错题对应的小节，每科选 3 道同类型的新题。能说清为什么用这个方法，再做限时成套题。' },
  { below: Infinity, band: '85–100 分', plan: '用 180 分钟完整做一套 408 模拟卷。把选对但靠猜的题也记下，按对应小节复习后换题验证。' },
]

function csDiagnostic(attempt: Attempt, collection: Collection, losses: Record<string, string>, guesses: string[]): Diagnosis {
  const subjects = csSubjects(attempt, collection, ['PRE', 'DS', 'CO', 'OS', 'CN'])
  const total = totalScore2(attempt) / 2
  const { band, plan } = csBands.find(({ below }) => total < below)!
  const foundationPriority = subjects[0].score2 < 50
  if (foundationPriority) subjects[0].advice = '低于 25 分。先读 PRE01–PRE09，再做第 0 关。'
  if (subjects[1].score2 < 30) subjects[1].advice = '低于 15 分。跟画队列、搜索树、图和稳定排序的过程，再练第 1 关。'
  if (subjects[2].score2 < 20) subjects[2].advice = '低于 10 分。分别写出时间账、字节地址和缓存块号，再练第 2 关。'
  if (subjects[3].score2 < 20) subjects[3].advice = '低于 10 分。画进程状态、信号量和页的头尾，再练第 3 关。'
  if (subjects[4].score2 === 10) subjects[4].advice = '只对 1 道。回看错题对应的小节，再做第 4 关的同类题。'
  if (subjects[4].score2 === 0) subjects[4].advice = '两道都错。分两次补，先算时延，再画 TCP 字节号。'
  const routes: DiagnosisRoute[] = []
  if (foundationPriority || total < 40) routes.push({
    lessonId: 'cs.pre.pre01',
    text: '从 PRE01 顺读到 PRE09，卡住就停下来跟写例题。前置题复做到 25 分后，再安排四门专业课。',
    questionIds: subjects[0].questionIds.filter((id) => attempt.scores[id]?.status !== 'correct' || guesses.includes(id)),
  })
  const sortByLoss = (a: CsSubjectScore, b: CsSubjectScore) => (b.max2 - b.score2) - (a.max2 - a.score2)
  const priorities = subjects.slice(total < 40 ? 1 : 0).sort(sortByLoss)
  const suggestedSubjects = priorities.slice(0, total < 40 ? 1 : 2).filter(({ max2, score2 }) => max2 > score2)
  const relatedRoutes = mockDiagnostic(attempt, collection, losses, guesses).routes
  for (const subject of priorities) {
    routes.push(...relatedRoutes.filter(({ questionIds }) => subject.questionIds.includes(questionIds[0])))
  }
  return {
    band, plan: total < 65 && suggestedSubjects.length
      ? plan + ' 这次失分最多的是' + suggestedSubjects.map(({ name }) => name).join('、') + '。'
      : plan,
    sourceLine: 260, routes, subjects, foundationPriority,
  }
}

const ranges = (first: number, last: number) => Array.from({ length: last - first + 1 }, (_, index) => first + index)

function qids(attempt: Attempt, ...numbers: number[]) {
  return numbers.map((number) => attempt.owner + '.q' + number)
}

function points(attempt: Attempt, ids: string[]) {
  return ids.reduce((total, id) => total + (attempt.scores[id]?.score2 ?? 0), 0)
}

function correctCount(attempt: Attempt, first: number, last: number) {
  return qids(attempt, ...ranges(first, last)).filter((id) => attempt.scores[id]?.status === 'correct').length
}

function loses(attempt: Attempt, ...numbers: number[]) {
  return qids(attempt, ...numbers).filter((id) => {
    const score = attempt.scores[id]
    return score && score.score2 !== null && score.score2 < (score.max2 ?? 0)
  })
}

function mathDiagnostic(attempt: Attempt): Diagnosis {
  const total2 = totalScore2(attempt)
  const bands = [
    { band: '0–39 分', sourceLine: 79, lesson: 'math.hs.s01', examples: [1, 2, 3, 4, 5, 6], plan: '先练运算、去括号、移项和因式分解，再练定义域。第 2 个月补斜率、三角值、指数对数和方程，月底重做整卷。' },
    { band: '40–69 分', sourceLine: 80, lesson: 'math.hs.s01', examples: [1, 2, 3, 4, 5, 6, 7, 8], plan: '先回练前 8 题的错题类型，每种做 3 道。第 2 个月练因式分解、约分型极限和差商，月底重做第 7–15 题。' },
    { band: '70–89 分', sourceLine: 81, lesson: 'math.calc-up.s01', examples: [7, 8, 14, 15], plan: '先限时复做薄弱的高中题，整理定义域和图像。第 2 个月学导数、最值、原函数和定积分。' },
    { band: '90–100 分', sourceLine: 82, lesson: 'math.calc-up.s04', examples: [14, 15], plan: '先用一周重做错题和猜对题，再练极限、复合求导和导数应用。第 2 个月练换元与分部积分，再学线性方程组和矩阵。' },
  ]
  const selected = bands[total2 < 80 ? 0 : total2 < 140 ? 1 : total2 < 180 ? 2 : 3]
  const routes: DiagnosisRoute[] = []
  const domain = loses(attempt, 7, 8)
  if (domain.length) routes.push({ lessonId: 'math.calc-up.s01', text: '定义域与代入先补两次，再做后续练习。', questionIds: domain })
  const limit = loses(attempt, 14, 15)
  if (limit.length) {
    routes.push({ lessonId: 'math.hs.s01', text: '回看分解、约分和平方展开，再重做极限与导数。', questionIds: limit })
    if (limit.includes(attempt.owner + '.q15')) routes.push({ lessonId: 'math.hs.s10', text: '把平方展开写到差商里，观察如何消掉 h。', questionIds: [attempt.owner + '.q15'] })
  }
  routes.push({ lessonId: selected.lesson, text: '按总分安排的起点', questionIds: qids(attempt, ...selected.examples) })
  return { band: selected.band, sourceLine: selected.sourceLine, plan: selected.plan, routes }
}

function englishDiagnostic(attempt: Attempt): Diagnosis {
  const total = totalScore2(attempt) / 2
  const routes: DiagnosisRoute[] = []
  const writing = 'en.diag.mini-writing'
  let band: string
  let sourceLine: number
  if (total < 40) {
    band = '0–39 分'
    sourceLine = 721
    routes.push({ lessonId: 'en.grammar.s02', text: '从“谁做什么”开始，用第 13 题练划主干。', questionIds: qids(attempt, 13) })
    if (correctCount(attempt, 1, 10) <= 4) routes.push({ lessonId: 'en.vocab.s04', text: '词义只对 0–4 题，今天再记五个带例句的词。', questionIds: qids(attempt, ...ranges(1, 10)) })
  } else if (total < 60) {
    band = '40–59 分'
    sourceLine = 722
    if (correctCount(attempt, 11, 18) <= 4) routes.push({ lessonId: 'en.grammar.s02', text: '语法错了至少 4 题，先补五种骨架和动词。', questionIds: qids(attempt, ...ranges(11, 18)) })
    routes.push({ lessonId: 'en.vocab.s03', text: '用第 3、7 或 9 题比较熟义和句中的意思。', questionIds: qids(attempt, 3, 7, 9) })
  } else if (total < 80) {
    band = '60–79 分'
    sourceLine = 723
    if (correctCount(attempt, 19, 22) <= 2) routes.push({ lessonId: 'en.reading.s01', text: '阅读只对 0–2 题，先回原文找证据，用一句话反驳一个错项。', questionIds: qids(attempt, ...ranges(19, 22)) })
    routes.push({ lessonId: 'en.sentences.s03', text: '拿第 25 题练遮住从句、留下主线。', questionIds: qids(attempt, 25) })
  } else {
    band = '80–100 分'
    sourceLine = 724
    if (points(attempt, [writing]) < 28) routes.push({ lessonId: 'en.writing.s02', text: '写作不到 14 分，用自己的时刻和地点重写邀请便条。', questionIds: [writing] })
    routes.push({ lessonId: 'en.reading.s02', text: '用文中一句话证明选择，再做四篇阅读训练。', questionIds: qids(attempt, ...ranges(19, 22)) })
  }
  if (points(attempt, qids(attempt, 23, 24, 25)) < 16) routes.push({ lessonId: 'en.translation.s02', text: '三句翻译不到 8 分，划出动作、谁做和限制词，再重译。', questionIds: qids(attempt, 23, 24, 25) })
  if (attempt.evidence?.['en.diag.q21'] === false && correctCount(attempt, 19, 22) > 0) {
    routes.push({ lessonId: 'en.reading.s05', text: '做对了却讲不出依据，回到第 21 题，把 it 换回指代的名词。', questionIds: qids(attempt, 21) })
  }
  return { band, sourceLine, routes }
}

function mockDiagnostic(attempt: Attempt, collection: Collection, losses: Record<string, string>, guesses: string[] = []): Diagnosis {
  const grouped = new Map<string, DiagnosisRoute>()
  for (const question of collection.questions) {
    const score = attempt.scores[question.id]
    if (!score || score.score2 === null) continue
    const lost = (score.max2 ?? 0) - score.score2
    if ((lost <= 0 && !guesses.includes(question.id)) || !question.remediate[0]) continue
    const lessonId = question.remediate[0]
    const route = grouped.get(lessonId) ?? { lessonId, text: '回看这节课的例题，再独立做一道同类题。', questionIds: [], lost2: 0 }
    route.questionIds.push(question.id)
    route.lost2 = (route.lost2 ?? 0) + lost
    route.firstLoss ??= losses[question.id]
    grouped.set(lessonId, route)
  }
  return { routes: [...grouped.values()].sort((a, b) => (b.lost2 ?? 0) - (a.lost2 ?? 0)) }
}

export function diagnose(attempt: Attempt, collection: Collection, index: StudyIndex, losses: Record<string, string> = {}, guesses: string[] = []) {
  const result = collection.code === 'math-diag' ? mathDiagnostic(attempt)
    : collection.code === 'en-diag' ? englishDiagnostic(attempt)
      : collection.code === 'cs-diag' ? csDiagnostic(attempt, collection, losses, guesses)
        : mockDiagnostic(attempt, collection, losses)
  if (collection.subject === 'cs' && collection.code !== 'cs-diag') {
    result.subjects = csSubjects(attempt, collection, ['DS', 'CO', 'OS', 'CN'])
  }
  for (const route of result.routes) {
    const level = index.collections.find((candidate) => !candidate.code && candidate.subject === collection.subject
      && candidate.questions.some((entry) => entry.remediate.includes(route.lessonId)))
    const sameType = level?.questions.find((entry) => entry.remediate.includes(route.lessonId))
    const original = route.questionIds[0]
    if (sameType && level) route.practice = { owner: level.id, question: sameType.id }
    else if (original) route.practice = { owner: collection.id, question: original }
  }
  return result
}
