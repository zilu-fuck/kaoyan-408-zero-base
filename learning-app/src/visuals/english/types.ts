export interface WordCard {
  id: string
  number: number
  word: string
  ipa: string
  pos: string
  meaning: string
  en: string
  zh: string
  theme: string
  line: number
}

export interface RootCard {
  id: string
  number: number
  root: string
  examples: string[]
  line: number
}

export interface SenseCard {
  id: string
  number: number
  word: string
  common: string
  meaning: string
  en: string
  zh: string
  line: number
}

export interface SentenceSegment {
  start: number
  end: number
  kind: 'predicate' | 'main' | 'modifier'
  label: string
}

export interface WorkshopSentence {
  id: string
  number: number
  group: 'lecture' | 'practice'
  title: string
  original: string
  line: number
  main: string
  chunks: string
  literal: string
  natural: string
  notes: string
  words: string
  criteria: string
  restored?: string
  segments: SentenceSegment[]
}

export interface WorkshopData {
  words: WordCard[]
  roots: RootCard[]
  senses: SenseCard[]
  sentences: WorkshopSentence[]
}
