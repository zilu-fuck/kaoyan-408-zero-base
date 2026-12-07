import type { CsDomain, EnglishCode, MathCode, Option, Scope, Subject } from '../types/index.ts';
import type { LearnerMemoryTarget, summarizeLearnerMemory } from './memory.ts';
import type { TutorQuizCard } from './quiz.ts';
import type { TutorRetrievedChunk } from './retrieval.ts';

export type TutorMode = 'codex' | 'openai-compatible' | 'offline';
export type TutorEffort = 'low' | 'medium' | 'high';

export interface TutorLink {
  href: string;
  label: string;
  description?: string;
}

export type TutorReference = Pick<TutorRetrievedChunk, 'id' | 'href' | 'title' | 'subtitle'>;

export interface TutorReply {
  reply: string;
  links?: TutorLink[];
  quiz?: TutorQuizCard;
}

export interface TutorLesson {
  id: string;
  doc: string;
  title: string;
  scope?: Scope;
  line?: number;
  brief?: string;
  examWeight?: string;
  steps?: string;
  example?: string;
  extra?: string;
}

export interface TutorQuestion {
  id: string;
  owner: string;
  label: string;
  subject?: Subject;
  domain?: CsDomain;
  knowledge?: string;
  prompt?: string;
  userAnswer?: string;
  answer?: string;
  steps?: string[];
  hint?: string;
  work?: string;
  review?: string;
  reason?: string;
  pitfall?: string;
  passage?: string;
  options?: Option[];
  remediate?: string[];
  loss?: string;
  source?: { doc: string; line: number };
}

export interface TutorWeakTopic {
  title: string;
  count: number;
  lost2: number;
  lessonId?: string;
  questionId: string;
  owner: string;
}

export interface TutorExamSummary {
  id: string;
  title: string;
  score2: number;
  max2: number;
  pending: number;
  weakTopics: TutorWeakTopic[];
}

export interface TutorWeakSummary {
  mistakeCount: number;
  dueMistakes: number;
  reviewDueCount: number;
  topReasons: { reason: string; count: number }[];
  weakTopics: TutorWeakTopic[];
  recentExam?: TutorExamSummary;
}

export interface TutorContext {
  route: string;
  pageTitle: string;
  track: { math: MathCode; english: EnglishCode };
  activeLesson?: TutorLesson;
  activeQuestion?: TutorQuestion;
  examLocked: boolean;
  weakSummary: TutorWeakSummary;
  examAttemptId?: string;
  examSummary?: TutorExamSummary;
  retrieved?: TutorRetrievedChunk[];
  learnerMemory?: ReturnType<typeof summarizeLearnerMemory>;
  retrievedLesson?: TutorLesson;
  memoryFocus?: LearnerMemoryTarget;
}

export type TutorPageContext = Pick<TutorContext, 'activeLesson' | 'activeQuestion' | 'examAttemptId'> & Partial<Pick<TutorContext, 'track'>>;

export function tutorSubjectFromId(id?: string): Subject | undefined {
  if (id?.startsWith('cs.')) return 'cs';
  if (id?.startsWith('en.')) return 'english';
  if (id?.startsWith('math.')) return 'math';
}

export function tutorContextSubject(context: TutorContext): Subject | undefined {
  return context.activeQuestion?.subject ?? tutorSubjectFromId(context.activeLesson?.id)
    ?? tutorSubjectFromId(context.activeQuestion?.id) ?? tutorSubjectFromId(context.route.match(/(?:^|\/)((?:cs|math|en)\.[^/?]+)/u)?.[1])
    ?? (/计算机|\b408\b/u.test(context.pageTitle) ? 'cs' : /英语|英文/u.test(context.pageTitle) || context.route.startsWith('#/workshop') ? 'english' : undefined);
}

export const TUTOR_PROMPTS = {
  explain: '用大白话再讲一遍',
  weaknesses: '帮我梳理错题与薄弱点',
  steps: '我卡在这一步，一步步带我',
  foundation: '补一下需要的高中基础',
  csFoundation: '补一下需要的前置知识',
  warmup: '出一道更简单的热身题',
  exam: '帮我复盘这次失分',
} as const;
