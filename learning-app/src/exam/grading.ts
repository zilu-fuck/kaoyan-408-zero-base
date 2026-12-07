import type { Attempt, Grade, Mark, ReviewQuestion } from '../types/index.ts'
import { compareFill } from './math-answer.ts'

export function gradeAnswer(answer: string, grade: Grade): Mark {
  const max2 = grade.max2
  if (!answer.trim() || (grade.policy === 'mini-writing' && !hasEnglishBody(answer))) return { status: 'blank', score2: max2 === null ? null : 0, max2 }
  switch (grade.method) {
    case 'rubric':
    case 'checklist':
      return { status: 'rubric', score2: null, max2 }
    case 'letter': {
      const letter = answer.normalize('NFKC').trim().toUpperCase()
      const correct = /^[A-G]$/.test(letter) && letter === grade.key
      return { status: correct ? 'correct' : 'incorrect', score2: max2 === null ? null : correct ? max2 : 0, max2 }
    }
    default: {
      const result = compareFill(answer, grade.key ?? '', grade.method)
      if (result === 'unknown') return { status: 'review', score2: null, max2 }
      return { status: result === 'equal' ? 'correct' : 'incorrect', score2: result === 'equal' ? max2 : 0, max2 }
    }
  }
}

const greeting = /^(?:dear|hi|hello)\b[^,!\n]*[,!]?\s*$/i
const closing = /^(?:yours(?:\s+(?:faithfully|sincerely|truly))?|(?:best|kind|warm)\s+(?:regards|wishes)|regards|sincerely|with best wishes|li\s+ming|thanks,|thank you,)[,.!]?$/i

export function writingBody(answer: string) {
  const lines = answer.trim().split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  if (greeting.test(lines[0] ?? '')) lines.shift()
  else if (/^(?:dear|hi|hello)\s+[^,!\n]+[,!]\s+/i.test(lines[0] ?? '')) {
    lines[0] = lines[0].replace(/^(?:dear|hi|hello)\s+[^,!\n]+[,!]\s+/i, '')
  }
  while (closing.test(lines.at(-1) ?? '')) lines.pop()
  return lines.join(' ')
}

export function hasEnglishBody(answer: string) {
  return /[A-Za-z]+/.test(writingBody(answer))
}

export function writingWordCount(answer: string) {
  const body = writingBody(answer)
  return body ? body.split(/\s+/).filter((word) => /[A-Za-z0-9]/.test(word)).length : 0
}

function alternateActivityExcluded(group: string | undefined, index: number) {
  const invitationGroups = ['告知见面时间', '告知见面地点', '指定一样要带的东西', '说明这件东西的用途', '请对方回复']
  return invitationGroups.includes(group ?? '') || (group === '邀请目的与书写' && index === 11)
}

export function scoreRubric(grade: Grade, answer: string, values: Record<string, number>, alternateActivity = false): Mark {
  const max2 = grade.max2
  if (grade.policy === 'mini-writing' && !hasEnglishBody(answer)) {
    return { status: 'blank', score2: 0, max2 }
  }
  if (grade.method !== 'rubric' && grade.method !== 'checklist') throw new Error('这道题没有逐项自评')
  const criteria: Record<string, number> = {}
  let total = 0
  for (const [index, criterion] of grade.criteria.entries()) {
    let value = values[criterion.id] ?? 0
    if (!criterion.allowed2.includes(value) || value > criterion.max2) throw new Error('自评分值超出原题采分范围')
    if (grade.policy === 'mini-writing') {
      if (criterion.group === '正文长度') {
        const words = writingWordCount(answer)
        value = words >= 50 && words <= 70 ? 4 : words >= 40 && words <= 80 ? 2 : 0
      }
      if (alternateActivity && alternateActivityExcluded(criterion.group, index)) value = 0
    }
    criteria[criterion.id] = value
    total += value
  }
  if (grade.policy === 'mini-writing' && alternateActivity) total = Math.min(total, 18)
  return { status: 'scored', score2: max2 === null ? total : Math.min(total, max2), max2, criteria, ...(grade.policy === 'mini-writing' ? { alternateActivity } : {}) }
}

export function newAttempt(owner: string, packId: string, questionIds: string[], startedAt: number, minutes?: number, id = crypto.randomUUID()): Attempt {
  return {
    id, owner, packId, startedAt, deadlineAt: minutes ? startedAt + minutes * 60_000 : null,
    status: 'in-progress', questionIds, answers: {}, flagged: [], hints: {}, scores: {},
  }
}

export function canEdit(attempt: Attempt, now: number) {
  return attempt.status === 'in-progress' && attempt.frozenAt === undefined && (attempt.deadlineAt === null || now < attempt.deadlineAt)
}

export function freezeAttempt(attempt: Attempt, at: number): Attempt {
  if (attempt.status !== 'in-progress' || attempt.frozenAt !== undefined) return attempt
  return { ...attempt, frozenAt: Math.max(attempt.startedAt, Math.min(attempt.deadlineAt ?? at, at)) }
}

export function hasPending(attempt: Attempt) {
  return Object.values(attempt.scores).some(({ status }) => status === 'review' || status === 'rubric')
}

export function submitAttempt(attempt: Attempt, review: ReviewQuestion[], at: number): Attempt {
  if (attempt.status !== 'in-progress') return attempt
  const grades = new Map(review.map((question) => [question.id, question.grade]))
  const scores: Record<string, Mark> = {}
  for (const id of attempt.questionIds) {
    const grade = grades.get(id)
    if (!grade) throw new Error('缺少题目评分资料：' + id)
    scores[id] = gradeAnswer(attempt.answers[id] ?? '', grade)
  }
  const submittedAt = freezeAttempt(attempt, at).frozenAt!
  const updated: Attempt = { ...attempt, scores, submittedAt, status: 'submitted' }
  if (!hasPending(updated)) {
    updated.status = 'complete'
    updated.completedAt = submittedAt
  }
  return updated
}

export function saveMark(attempt: Attempt, id: string, question: ReviewQuestion, values: Record<string, number>, at: number, alternateActivity = false, confirmedFill = false) {
  if (attempt.status !== 'submitted' || question.id !== id) return attempt
  const previous = attempt.scores[id]
  if (!previous || (previous.status !== 'rubric' && previous.status !== 'review')) return attempt
  const score = previous.status === 'review'
    ? { status: confirmedFill ? 'correct' as const : 'incorrect' as const, score2: confirmedFill ? previous.max2 : 0, max2: previous.max2 }
    : scoreRubric(question.grade, attempt.answers[id] ?? '', values, alternateActivity)
  const updated: Attempt = { ...attempt, scores: { ...attempt.scores, [id]: score } }
  if (!hasPending(updated)) {
    updated.status = 'complete'
    updated.completedAt = Math.max(at, attempt.submittedAt ?? attempt.startedAt)
  }
  return updated
}

export function totalScore2(attempt: Attempt) {
  return Object.values(attempt.scores).reduce((total, mark) => total + (mark.score2 ?? 0), 0)
}

export function makeClock(deadlineAt: number, wallAt = Date.now(), tickAt = performance.now()) {
  let remaining = Math.max(0, deadlineAt - wallAt)
  return (wall = Date.now(), tick = performance.now()) => {
    remaining = Math.max(0, Math.min(remaining, deadlineAt - wall, deadlineAt - wallAt - (tick - tickAt)))
    return remaining
  }
}
