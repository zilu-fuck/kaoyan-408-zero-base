export type MathCode = '301' | '302'
export type EnglishCode = '201' | '204'
export type PaperCode = MathCode | EnglishCode | 'math-diag' | 'en-diag' | 'cs-diag' | '408-1' | '408-2'
export type Scope = 'all' | Subject | MathCode | EnglishCode
export type Subject = 'math' | 'english' | 'cs'
export type CsDomain = 'PRE' | 'DS' | 'CO' | 'OS' | 'CN'

export interface QuestionLink {
  id: string
  label: string
  scope: Scope
  remediate: string[]
  max2: number | null
  knowledge?: string
  domain?: CsDomain
}
export interface Collection {
  id: string
  title: string
  subject: Subject
  scope: Scope
  code?: PaperCode
  minutes?: number
  max2?: number
  questions: QuestionLink[]
}
export interface DocumentLink { id: string; title: string; path: string; scope: Scope; role: string }
export interface LessonLink { id: string; doc: string; title: string; scope: Scope; line: number }
export interface Month { id: string; title: string; math: string; english: string; cs: string; politics: string; check: string }
export interface StudyIndex {
  packId: string
  previousPackId?: string
  documents: DocumentLink[]
  lessons: LessonLink[]
  collections: Collection[]
  months: Month[]
  reviewIds?: string[]
  sentenceIds?: string[]
}

export interface ChartData {
  title: string
  figcaption: string
  groups: string[]
  series: { label: string; values: number[] }[]
}
export interface Figure { id: string; chart?: ChartData }
export interface Option { key: string; html: string }
export interface PromptQuestion {
  id: string
  number?: number | null
  label: string
  scope: Scope
  section: string
  prompt: string
  input: 'letter' | 'math' | 'text'
  max2: number | null
  options?: Option[]
  passage?: string
  figure?: Figure
  knowledge?: string
  domain?: CsDomain
}
export interface Passage {
  id: string
  title: string
  html: string
  paragraphs: { id: string; label: string; html: string }[]
  options?: Option[]
}
export interface PromptPack { id: string; title: string; questions: PromptQuestion[]; passages: Passage[]; intro?: string; prelude?: string }
export interface Criterion { id: string; html: string; max2: number; allowed2: number[]; group?: string; sourceHtml?: string; line?: number }
export type Method = 'letter' | 'scalar' | 'interval' | 'line' | 'pair' | 'rubric' | 'checklist'
export interface Grade { method: Method; max2: number | null; key: string | null; criteria: Criterion[]; policy: string | null }
export interface Location { paragraph: string; quote?: string; html?: string }
export interface ReviewQuestion {
  id: string
  grade: Grade
  hint?: string
  work?: string
  steps?: string[]
  pitfall?: string
  answer: string
  review?: string
  reason?: string
  location?: Location
  remediate: string[]
  visuals?: string[]
  source?: { doc: string; line: number }
}
export interface Translation { id: string; paragraphs: { id: string; label: string; en: string; zh: string }[] }
export interface ReviewPack { questions: ReviewQuestion[]; passages: Translation[]; appendix?: string }

export interface Settings { math: MathCode; english: EnglishCode; theme: 'light' | 'dark'; startedOn: string; timeZone: string }
export interface ReviewSchedule { firstDay: string; step: number; due: string; last: 'again' | 'known' }
export type Review = ReviewSchedule
export interface SentenceProgress {
  translation: string
  stages: number[]
  predicate?: string
  first?: { predicate: string; translation: string; at: number }
}
export type MarkStatus = 'correct' | 'incorrect' | 'blank' | 'review' | 'rubric' | 'scored'
export interface Mark {
  score2: number | null
  max2: number | null
  status: MarkStatus
  criteria?: Record<string, number>
  alternateActivity?: boolean
}
export interface Attempt {
  id: string
  owner: string
  packId: string
  startedAt: number
  deadlineAt: number | null
  status: 'in-progress' | 'submitted' | 'complete'
  questionIds: string[]
  answers: Record<string, string>
  flagged: string[]
  hints: Record<string, number[]>
  scores: Record<string, Mark>
  frozenAt?: number
  submittedAt?: number
  completedAt?: number
  evidence?: Record<string, boolean>
}
export interface MistakeRun { at: number; correct: boolean; independent: boolean; attemptId: string }
export interface Mistake { attempts: string[]; reasons: string[]; firstError: string; due: string; history: MistakeRun[] }
export interface Progress {
  schemaVersion: 1
  packId: string
  revision: number
  settings: Settings
  lessons: Record<string, { position?: number; positionPackId?: string; visitedAt?: number; readAt?: number; masteredAt?: number }>
  labVisits?: Record<string, number>
  months: Record<string, boolean>
  reviews: Record<string, ReviewSchedule>
  sentences: Record<string, SentenceProgress>
  attempts: Record<string, Attempt>
  mistakes: Record<string, Mistake>
}
export type UpdateProgress = (change: (draft: Progress) => void) => Promise<boolean>
export interface PageProps {
  index: StudyIndex
  progress: Progress
  update: UpdateProgress
  segments: string[]
  storageError: string | null
  prepareImport: (text: string) => Progress
  restore: (candidate: Progress) => Promise<boolean>
}

export function inScope(scope: Scope, settings: Settings) {
  return scope === 'all' || scope === 'math' || scope === 'english' || scope === 'cs' || scope === settings.math || scope === settings.english
}
