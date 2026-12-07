import type { ReviewSchedule } from '../types/index.ts'

export function localDay(now: number, timeZone: string) {
  const fields = new Intl.DateTimeFormat('en-CA', { timeZone, day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(now)
  const values = Object.fromEntries(fields.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

export function addDays(day: string, days: number) {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function updateReview(previous: ReviewSchedule | undefined, result: ReviewSchedule['last'], today: string): ReviewSchedule {
  const firstDay = previous?.firstDay ?? today
  const previousStep = previous?.step ?? 0
  if (result === 'again') return { firstDay, step: previousStep, due: addDays(today, 1), last: result }

  const step = Math.min(previousStep + 1, 4)
  const offsets = [0, 1, 3, 6]
  const due = step === 4 ? addDays(today, 7) : addDays(firstDay, offsets[step])
  return { firstDay, step, due: due > today ? due : addDays(today, 1), last: result }
}
