import validator from '../../generated/progress-validator.mjs'
import manifest from '../../content/manifest.json' with { type: 'json' }
import legacy from '../../content/pilot-legacy-lines.json' with { type: 'json' }
import type { Attempt, Collection, Mistake, Progress, StudyIndex } from '../types/index.ts'
import { addDays, localDay } from './calendar.ts'

export const STORAGE_KEY = 'kaoyan-learning-progress-v1'
export const BACKUP_KEY = STORAGE_KEY + '-backup'

export const mistakeReasons = [
  '条件漏读', '方法', '计算', '词义', '主干', '定位', '干扰项', '时间', '猜对',
  '偷换概念', '无中生有', '以偏概全', '因果倒置', '过度推断', '正反混淆',
]

export const MAX_IMPORT_BYTES = 8 * 1024 * 1024

export function emptyProgress(packId: string, now = Date.now(), timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone): Progress {
  return {
    schemaVersion: 1, packId, revision: 0,
    settings: { math: '301', english: '201', theme: 'light', startedOn: localDay(now, timeZone), timeZone },
    lessons: {}, months: {}, reviews: {}, sentences: {}, attempts: {}, mistakes: {},
  }
}

function ensure(condition: unknown, problem: string): asserts condition {
  if (!condition) throw new Error(problem)
}

function dayExists(day: string) {
  const parsed = new Date(day + 'T00:00:00Z')
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().startsWith(day)
}

export function compatibleFullPack(active: string, stored: string) {
  return stored === active ||
    (active === manifest.beforeCanonicalLf.toFullPackId && stored === manifest.beforeCanonicalLf.fullPackId) ||
    (active === manifest.packId && (stored === legacy.fullPackId || stored === legacy.beforeRewrite.fullPackId))
}

export function compatibleAttemptPack(
  index: Pick<StudyIndex, 'packId' | 'previousPackId'>,
  collection: Pick<Collection, 'subject'>,
  attempt: Pick<Attempt, 'packId'>,
) {
  if (compatibleFullPack(index.packId, attempt.packId)) return true
  if (collection.subject === 'cs') return false
  const { packId } = attempt
  return packId === index.previousPackId ||
    (index.packId === manifest.beforeCanonicalLf.toFullPackId && packId === manifest.beforeCanonicalLf.mathEnglishPackId) ||
    (index.packId === manifest.packId && (packId === legacy.mathEnglishPackId || packId === legacy.beforeRewrite.mathEnglishPackId))
}

export function validateProgress(value: unknown, index: StudyIndex): Progress {
  ensure(validator(value), '存档格式无效 ' + (validator.errors?.[0]?.instancePath ?? '') + ' ' + (validator.errors?.[0]?.message ?? ''))
  const progress = value as Progress
  localDay(0, progress.settings.timeZone)
  ensure(dayExists(progress.settings.startedOn), '学习起始日无效')
  const activePack = index.packId === progress.packId
  const collections = new Map(index.collections.map((collection) => [collection.id, collection]))
  const questionIds = new Set(index.collections.flatMap((collection) => collection.questions.map((question) => question.id)))
  const activeExams = new Set<string>()
  const lessonIds = new Set(index.lessons.map((lesson) => lesson.id))
  const monthIds = new Set(index.months.map((month) => month.id))

  for (const [id, attempt] of Object.entries(progress.attempts)) {
    const collection = collections.get(attempt.owner)
    const belongsToPack = collection ? compatibleAttemptPack(index, collection, attempt) : compatibleFullPack(index.packId, attempt.packId)
    const timed = attempt.deadlineAt !== null
    ensure(id === attempt.id, '答卷编号不一致')
    ensure(!belongsToPack || collection, '答卷引用了未知试卷或关卡')
    if (timed) {
      const duration = (attempt.deadlineAt! - attempt.startedAt) / 60_000
      ensure(duration === 45 || duration === 180, '答卷截止时间无效')
      if (collection && belongsToPack) {
        ensure(collection.minutes === duration, '答卷时长与原卷不符')
        ensure(collection.questions.map((question) => question.id).join() === attempt.questionIds.join(), '试卷题目或顺序不完整')
      }
      if (attempt.status === 'in-progress') {
        const key = (belongsToPack ? index.packId : attempt.packId) + '/' + attempt.owner
        ensure(!activeExams.has(key), '同一试卷有多份进行中的答卷')
        activeExams.add(key)
      }
    }
    const order = new Set(attempt.questionIds)
    for (const reference of [...Object.keys(attempt.answers), ...attempt.flagged, ...Object.keys(attempt.hints), ...Object.keys(attempt.scores), ...Object.keys(attempt.evidence ?? {})]) {
      ensure(order.has(reference), '答卷字段引用了卷内不存在的题')
    }
    const links = new Map(collection?.questions.map((question) => [question.id, question]) ?? [])
    for (const questionId of order) {
      const link = links.get(questionId)
      const mark = attempt.scores[questionId]
      ensure(!belongsToPack || link, '答卷引用了未知题目')
      if (attempt.status === 'in-progress') continue
      ensure(mark, '交卷后缺少题目成绩')
      ensure(!link || !belongsToPack || mark.max2 === link.max2, '题目满分与原卷不符')
      ensure(mark.score2 === null || mark.max2 === null || mark.score2 <= mark.max2, '题目得分超过满分')
      const pending = mark.status === 'review' || mark.status === 'rubric'
      ensure(!pending || mark.score2 === null, '待自评题目已有确定得分')
      ensure(pending || mark.max2 === null || mark.score2 !== null, '已判题目未保存得分')
      ensure(mark.status !== 'blank' || !mark.score2, '空答得分无效')
      ensure(mark.status !== 'incorrect' || !mark.score2, '错答得分无效')
      ensure(mark.status !== 'correct' || mark.score2 === mark.max2, '正确答案得分无效')
      if (mark.criteria) {
        const score = Object.values(mark.criteria).reduce((total, value) => total + value, 0)
        ensure(mark.status === 'scored' && mark.score2 === score, '采分点合计与题目分值不符')
        ensure(!mark.alternateActivity || (questionId === 'en.diag.mini-writing' && score <= 18), '迷你写作分值超出改约活动上限')
      }
      ensure(attempt.status !== 'complete' || !pending, '完成的答卷仍有待评题')
    }
    if (attempt.status === 'in-progress') {
      ensure(!Object.keys(attempt.scores).length && attempt.submittedAt === undefined && attempt.completedAt === undefined, '未交卷已有交卷结果')
    } else {
      ensure(attempt.submittedAt !== undefined && attempt.submittedAt >= attempt.startedAt && (!timed || attempt.submittedAt <= attempt.deadlineAt!), '交卷时间无效')
      if (attempt.status === 'complete') ensure(attempt.completedAt !== undefined && attempt.completedAt >= attempt.submittedAt, '自评完成时间无效')
      else ensure(attempt.completedAt === undefined && Object.values(attempt.scores).some((mark) => ['review', 'rubric'].includes(mark.status)), '待自评状态与成绩不符')
    }
    if (attempt.frozenAt !== undefined) {
      ensure(attempt.frozenAt >= attempt.startedAt && (!timed || attempt.frozenAt <= attempt.deadlineAt!), '交卷锁定时间无效')
      ensure(attempt.submittedAt === undefined || attempt.submittedAt === attempt.frozenAt, '交卷锁定时间与交卷时间不一致')
    }
  }
  for (const [id, mistake] of Object.entries(progress.mistakes)) {
    ensure(dayExists(mistake.due), '错题复做日无效')
    const attemptIds = new Set(mistake.attempts)
    ensure(questionIds.has(id) || !activePack || mistake.attempts.some((key) => progress.attempts[key]?.packId !== index.packId), '错题引用了未知题目')
    for (const attempt of attemptIds) ensure(progress.attempts[attempt]?.questionIds.includes(id), '错题关联的答卷不存在或未包含该题')
    const historyIds = new Set<string>()
    for (const run of mistake.history) {
      ensure(attemptIds.has(run.attemptId) && !historyIds.has(run.attemptId), '错题复做记录引用了不存在或重复的答卷')
      historyIds.add(run.attemptId)
    }
  }
  if (activePack) {
    ensure(Object.keys(progress.lessons).every((id) => lessonIds.has(id)), '讲义进度引用了未知课节')
    ensure(Object.keys(progress.labVisits ?? {}).every((id) => questionIds.has(id)), '数学实验进度引用了未知题目')
    ensure(Object.keys(progress.months).every((id) => monthIds.has(id)), '路线进度引用了未知月份')
    if (index.reviewIds) {
      const reviewIds = new Set(index.reviewIds)
      ensure(Object.keys(progress.reviews).every((id) => reviewIds.has(id)), '词卡进度引用了未知卡片')
    }
    if (index.sentenceIds) {
      const sentenceIds = new Set(index.sentenceIds)
      ensure(Object.keys(progress.sentences).every((id) => sentenceIds.has(id)), '拆句进度引用了未知句子')
    }
  }
  for (const review of Object.values(progress.reviews)) {
    ensure(dayExists(review.firstDay) && dayExists(review.due) && review.due >= review.firstDay, '词汇复习日期无效')
  }
  return progress
}

export function decodeProgress(text: string, index: StudyIndex) {
  ensure(text.length <= MAX_IMPORT_BYTES && new TextEncoder().encode(text).length <= MAX_IMPORT_BYTES, '存档超过 8 MiB')
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    throw new Error('存档不是有效的 JSON')
  }
  return validateProgress(value, index)
}

export function recordMistake(progress: Progress, attempt: Attempt, questionId: string, at: number, options: { correct?: boolean; reasons?: string[]; note?: string; force?: boolean } = {}) {
  const mark = attempt.scores[questionId]
  const reasons = options.reasons ?? []
  const previous = progress.mistakes[questionId]
  const independent = !(attempt.hints[questionId]?.length) && !reasons.includes('猜对')
  const correct = options.correct ?? (mark?.status === 'correct' || (mark?.status === 'scored' && mark.score2 === mark.max2))
  if (!previous && !options.force && (correct || !mark || mark.status === 'review' || mark.status === 'rubric')) return
  const today = localDay(at, progress.settings.timeZone)
  const updated: Mistake = previous ?? { attempts: [], reasons: [], firstError: '', due: addDays(today, 1), history: [] }
  if (!updated.attempts.includes(attempt.id)) updated.attempts.push(attempt.id)
  updated.reasons = [...new Set([...updated.reasons, ...reasons])]
  if (!updated.firstError && options.note) updated.firstError = options.note
  const pending = mark?.status === 'review' || mark?.status === 'rubric'
  const matchingRun = updated.history.find((run) => run.attemptId === attempt.id)
  if (matchingRun && reasons.includes('猜对')) {
    matchingRun.independent = false
    updated.due = addDays(today, 1)
  }
  if (!pending && attempt.status !== 'in-progress' && !matchingRun) {
    updated.history.push({ at, correct, independent, attemptId: attempt.id })
    updated.due = addDays(today, correct && independent ? 7 : 1)
  }
  progress.mistakes[questionId] = updated
}
