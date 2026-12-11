import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { loadPack } from '../data';
import { compatibleAttemptPack } from '../progress/model';
import type { Progress, PromptPack, ReviewPack, StudyIndex } from '../types';
import { readActiveTimedExam } from './exam-lock';
import { safeTutorHref } from './links';
import { deleteLearnerMemory, importLearnerMemory, mergeLearnerMemory, readLearnerMemory, summarizeLearnerMemory,
  syncLearnerMemory, upsertLearnerMemory, validateMemoryTarget } from './memory';
import type { LearnerMemoryNote, LearnerMemoryStatus, LearnerMemoryTarget } from './memory';
import { isStudySummaryRequest, materialText, offlineTutor, summarizeTutorExam, summarizeWeaknesses } from './offline-tutor';
import { buildOfflineQuiz, isTutorQuizRequest, parseTutorQuizBlock, stripTutorQuizBlock, validateTutorQuizCard } from './quiz';
import type { TutorQuizCard } from './quiz';
import { retrieveTutorChunks } from './retrieval';
import type { TutorRetrievedChunk, TutorSearchIndex } from './retrieval';
import { readTutorResponse } from './stream';
import { TUTOR_PROMPTS, tutorContextSubject, tutorSubjectFromId } from './types';
import type { TutorContext, TutorEffort, TutorLesson, TutorLink, TutorMode, TutorPageContext, TutorReference, TutorReply } from './types';

const storageKey = 'kaoyan-tutor-v1';
const modes = ['codex', 'openai-compatible', 'offline'] as const;
const efforts = ['low', 'medium', 'high'] as const;
const messageLimit = 32;
const replyLimit = 18_000;
export const tutorInputLimit = 3000;

interface TutorSettings {
  mode?: TutorMode;
  reasoningEffort: TutorEffort;
  codexModel: string;
  baseUrl: string;
  apiKey: string;
  apiModel: string;
}

export interface TutorMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  links?: TutorLink[];
  references?: TutorReference[];
  quiz?: TutorQuizCard;
  route?: string;
  topic?: LearnerMemoryTarget;
  obstacle?: string;
  // Runtime-only scope; Symbol values are omitted from the persisted session.
  onlineThread?: symbol;
}
type TutorQuizPlan = { topic?: LearnerMemoryTarget; easierThan?: TutorQuizCard; harderThan?: TutorQuizCard };
interface TutorStatus { codexAvailable: boolean; codexCommandHint: string | null }
interface TutorSession { settings: TutorSettings; messages: TutorMessage[]; memory: LearnerMemoryNote[] }
interface TutorControls {
  context: TutorContext;
  open: boolean;
  openTutor: (presetPrompt?: string, extraContext?: TutorPageContext) => void;
  closeTutor: () => void;
  askTutor: (text: string) => Promise<void>;
  stopTutor: () => void;
  clearChat: () => void;
  settings: TutorSettings;
  changeSettings: (change: Partial<TutorSettings>) => void;
  shareStudyContext: boolean;
  changeStudySharing: (share: boolean) => void;
  mode: TutorMode;
  messages: TutorMessage[];
  draft: string;
  stage: string;
  busy: boolean;
  feedback: string;
  storageError: boolean;
  status: TutorStatus | null;
  checkingStatus: boolean;
  detectStatus: () => Promise<TutorStatus | null>;
  memory: LearnerMemoryNote[];
  saveMemory: (note: LearnerMemoryTarget & { id?: string; status: LearnerMemoryStatus; note: string }) => void;
  removeMemory: (id: string) => void;
  changeMemoryStatus: (note: LearnerMemoryNote, status: LearnerMemoryStatus) => void;
  syncMemory: () => void;
  restoreMemory: (text: string) => number;
  rememberReply: (message: TutorMessage, status: LearnerMemoryStatus) => string;
  rememberQuiz: (quiz: TutorQuizCard, status: LearnerMemoryStatus, topic?: LearnerMemoryTarget) => void;
  quizMemory: (note: LearnerMemoryNote) => void;
  nextQuiz: (quiz: TutorQuizCard, direction: 'easier' | 'harder', message: TutorMessage) => void;
}

const defaultSettings: TutorSettings = { reasoningEffort: 'low', codexModel: '', baseUrl: '', apiKey: '', apiModel: '' };

function savedLinks(value: unknown): TutorLink[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter(link => link && typeof link.href === 'string' && link.href.length <= 200 && safeTutorHref(link.href) && typeof link.label === 'string')
    .slice(0, 8).map(link => ({
      href: link.href.slice(0, 200),
      label: link.label.slice(0, 100),
      description: typeof link.description === 'string' ? link.description.slice(0, 200) : undefined,
    }));
}

function savedReferences(value: unknown): TutorReference[] | undefined {
  if (!Array.isArray(value) || !value.length) return undefined;
  return value.filter(chunk => chunk && typeof chunk.id === 'string' && typeof chunk.href === 'string' &&
    chunk.href.length <= 200 && safeTutorHref(chunk.href) && typeof chunk.title === 'string' && typeof chunk.subtitle === 'string')
    .slice(0, 3).map(chunk => ({ id: chunk.id.slice(0, 120), href: chunk.href,
      title: chunk.title.slice(0, 120), subtitle: chunk.subtitle.slice(0, 90) }));
}

function readSession(): TutorSession {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
    const settings: TutorSettings = { ...defaultSettings };
    const saved = stored.settings;
    if (saved) {
      if (modes.includes(saved.mode)) settings.mode = saved.mode;
      if (efforts.includes(saved.reasoningEffort)) settings.reasoningEffort = saved.reasoningEffort;
      for (const key of ['codexModel', 'baseUrl', 'apiKey', 'apiModel'] as const) {
        if (typeof saved[key] === 'string') settings[key] = saved[key].slice(0, 4096);
      }
    }
    const messages: TutorMessage[] = [];
    if (Array.isArray(stored.messages)) {
      for (const message of stored.messages.slice(-messageLimit)) {
        if (message && (message.role === 'user' || message.role === 'assistant') && typeof message.content === 'string') {
          messages.push({
            id: typeof message.id === 'string' ? message.id.slice(0, 120) : `saved-${messages.length}`,
            role: message.role, content: message.content.slice(0, replyLimit), links: savedLinks(message.links),
            references: savedReferences(message.references), quiz: validateTutorQuizCard(message.quiz),
            route: typeof message.route === 'string' ? message.route.slice(0, 220) : undefined,
            topic: validateMemoryTarget(message.topic), obstacle: typeof message.obstacle === 'string' ? message.obstacle.slice(0, 260) : undefined,
          });
        }
      }
    }
    return { settings, messages, memory: readLearnerMemory(stored.memory) };
  } catch {
    return { settings: { ...defaultSettings }, messages: [], memory: [] };
  }
}

async function fillQuestion(context: TutorContext, index: StudyIndex, progress: Progress): Promise<TutorContext> {
  const question = context.activeQuestion;
  if (!question || context.examLocked || question.prompt) return context;
  const collection = index.collections.find(entry => entry.id === question.owner && entry.questions.some(link => link.id === question.id));
  if (!collection) return context;
  const attempts = Object.values(progress.attempts).filter(attempt => attempt.owner === collection.id &&
    compatibleAttemptPack(index, collection, attempt) && attempt.status !== 'in-progress' && attempt.questionIds.includes(question.id));
  const finished = context.examAttemptId ? attempts.find(attempt => attempt.id === context.examAttemptId) :
    attempts.sort((first, second) => second.startedAt - first.startedAt)[0];
  if (collection.code && !finished) return context;
  const canReview = Boolean(finished) || context.route.startsWith('#/mistakes');

  const [prompt, review] = await Promise.allSettled([
    loadPack<PromptPack>('prompt/' + collection.id),
    canReview ? loadPack<ReviewPack>('review/' + collection.id) : Promise.resolve(undefined),
  ]);
  const promptPack = prompt.status === 'fulfilled' ? prompt.value : undefined;
  const source = promptPack?.questions.find(entry => entry.id === question.id);
  const passage = promptPack?.passages.find(entry => entry.id === source?.passage);
  const solution = review.status === 'fulfilled' ? review.value?.questions.find(entry => entry.id === question.id) : undefined;
  return { ...context, activeQuestion: {
    ...question,
    subject: question.subject ?? collection.subject,
    domain: question.domain ?? source?.domain,
    prompt: source?.prompt,
    knowledge: question.knowledge ?? source?.knowledge,
    options: source?.options ?? passage?.options,
    passage: passage?.html,
    userAnswer: question.userAnswer ?? finished?.answers[question.id],
    answer: solution?.answer,
    work: solution?.work,
    steps: solution?.steps,
    review: solution?.review,
    reason: solution?.reason,
    pitfall: solution?.pitfall,
    remediate: solution?.remediate ?? question.remediate,
  } };
}

function remoteContext(context: TutorContext, shareStudyContext: boolean) {
  const clip = (value?: string, limit = 1300) => value ? materialText(value).slice(0, limit) : undefined;
  const { activeLesson: lesson, activeQuestion: question, retrievedLesson: _retrieved, memoryFocus: _focus,
    weakSummary, learnerMemory, examSummary, examAttemptId, ...base } = context;
  return {
    ...base,
    ...(shareStudyContext ? { weakSummary, learnerMemory, examSummary, examAttemptId } : {}),
    ...(!shareStudyContext && examAttemptId && base.route.startsWith('#/exam/') ? { route: base.route.split('/').slice(0, 3).join('/') } : {}),
    activeLesson: lesson && {
      ...lesson,
      brief: clip(lesson.brief), steps: clip(lesson.steps, 2000), examWeight: clip(lesson.examWeight, 400),
      example: clip(lesson.example), extra: clip(lesson.extra, 500),
    },
    activeQuestion: question && {
      ...question,
      prompt: clip(question.prompt), passage: clip(question.passage, 1800),
      options: question.options?.slice(0, 8).map(option => ({ key: option.key, text: clip(option.html, 250) })),
      userAnswer: shareStudyContext ? question.userAnswer?.slice(0, 1300) : undefined, answer: clip(question.answer),
      steps: question.steps?.slice(0, 5).map(step => clip(step, 650)), hint: clip(question.hint, 500),
      work: clip(question.work), review: clip(question.review, 2200),
      reason: clip(question.reason, 500), pitfall: clip(question.pitfall, 500), loss: shareStudyContext ? question.loss?.slice(0, 500) : undefined,
    },
  };
}

const pagePrompts: readonly string[] = [
  TUTOR_PROMPTS.explain, TUTOR_PROMPTS.steps, TUTOR_PROMPTS.foundation, TUTOR_PROMPTS.csFoundation, TUTOR_PROMPTS.warmup,
];

function pageTopic(context: TutorContext, index: StudyIndex) {
  const question = context.activeQuestion;
  const questionLesson = question?.remediate?.[0] ?? index.collections.find(owner => owner.id === question?.owner)
    ?.questions.find(entry => entry.id === question?.id)?.remediate[0];
  const lesson = context.activeLesson ?? index.lessons.find(entry => entry.id === questionLesson);
  if (lesson) return {
    topic: lesson.title, subject: tutorSubjectFromId(lesson.id) ?? 'general',
    lessonId: lesson.id, href: `#/lectures/${lesson.doc}/${lesson.id}`,
  } satisfies LearnerMemoryTarget;
  if (question?.knowledge) return { topic: question.knowledge, subject: question.subject ?? 'general' } satisfies LearnerMemoryTarget;
}

function retrievalLesson(index: StudyIndex, chunk?: TutorRetrievedChunk) {
  if (!chunk) return;
  const [, route, doc, id] = chunk.href.split('/');
  if (route === 'lectures') return index.lessons.find(lesson => lesson.id === id && lesson.doc === doc);
}

function memoryTopic(text: string, index: StudyIndex, context: TutorContext, memory: LearnerMemoryNote[], preferred?: LearnerMemoryTarget) {
  if (preferred) return preferred;
  if (isStudySummaryRequest(text)) return;
  const ask = text.normalize('NFKC').toLowerCase();
  const matchingNote = memory.filter(note => ask.includes(note.topic.normalize('NFKC').toLowerCase()))
    .sort((a, b) => b.topic.length - a.topic.length)[0];
  const page = pageTopic(context, index);
  const primary = context.retrieved?.[0];
  const lesson = retrievalLesson(index, primary);
  if (matchingNote) return validateMemoryTarget({ ...matchingNote, href: matchingNote.href ?? primary?.href,
    lessonId: matchingNote.lessonId ?? lesson?.id });
  if (page && pagePrompts.includes(text)) return page;
  if (primary) return validateMemoryTarget({ topic: primary.title, href: primary.href, lessonId: lesson?.id,
    subject: primary.scope === 'all' ? page?.subject ?? 'general' : primary.scope === 'cs' ? 'cs' :
      ['math', '301', '302'].includes(primary.scope) ? 'math' : 'english' });
  return page ?? (!pagePrompts.includes(text) ? validateMemoryTarget({ topic: text, subject: tutorContextSubject(context) ?? 'general' }) : undefined);
}

async function retrieve(text: string, context: TutorContext, index: StudyIndex, preferred: LearnerMemoryTarget | undefined, signal: AbortSignal) {
  if (context.examLocked || isStudySummaryRequest(text)) return [];
  const query = preferred?.topic ?? (pagePrompts.includes(text) ? pageTopic(context, index)?.topic : text);
  if (!query) return [];
  const searchIndex = await loadPack<TutorSearchIndex>('search-index').catch(() => undefined);
  signal.throwIfAborted();
  return searchIndex ? retrieveTutorChunks(query, searchIndex, context) : [];
}

async function getTutorLesson(index: StudyIndex, context: TutorContext) {
  const entry = retrievalLesson(index, context.retrieved?.[0]);
  if (!entry || entry.id === context.activeLesson?.id) return;
  const pack = await loadPack<{ lessons: Omit<TutorLesson, 'doc'>[] }>('lectures/' + entry.doc).catch(() => undefined);
  const lesson = pack?.lessons.find(lesson => lesson.id === entry.id);
  if (lesson) return { ...lesson, doc: entry.doc };
}

function requestSettings(mode: TutorMode, settings: TutorSettings) {
  if (mode === 'codex') return { codex: { model: settings.codexModel.trim(), reasoningEffort: settings.reasoningEffort } };
  if (mode !== 'openai-compatible') return {};
  const baseUrl = settings.baseUrl.trim();
  const model = settings.apiModel.trim();
  if (!baseUrl || !model) throw new Error('请在设置中填好 Base URL 和 Model，再试一次。');
  return { api: { baseUrl, model, apiKey: settings.apiKey.trim() } };
}

const ControlsContext = createContext<TutorControls | null>(null);
const PageContext = createContext<{ route: string; report: (route: string, value: TutorPageContext) => () => void } | null>(null);

export function useTutor() {
  const controls = useContext(ControlsContext);
  if (!controls) throw new Error('TutorProvider is required');
  return controls;
}

export function useTutorPageContext(context?: TutorPageContext) {
  const reporter = useContext(PageContext);
  useLayoutEffect(() => {
    if (reporter && context) return reporter.report(reporter.route, context);
  }, [reporter, context]);
}

type ProviderProps = {
  children: ReactNode;
  index: StudyIndex;
  progress: Progress;
  route: string;
  pageTitle: string;
  examLocked: boolean;
};

export function TutorProvider({ children, index, progress, route, pageTitle, examLocked }: ProviderProps) {
  const [session] = useState(readSession);
  const [messages, setMessages] = useState(session.messages);
  const [settings, setSettings] = useState(session.settings);
  const [onlineThread, setOnlineThread] = useState(() => Symbol());
  const [shareStudyContext, setShareStudyContext] = useState(false);
  const [memory, setMemory] = useState(session.memory);
  const [storageError, setStorageError] = useState(false);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const [stage, setStage] = useState('');
  const [feedback, setFeedback] = useState('');
  const [status, setStatus] = useState<TutorStatus | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const statusRequest = useRef<Promise<TutorStatus | null> | null>(null);
  const request = useRef<AbortController | null>(null);
  const [pageReport, setPageReport] = useState<{ route: string; value: TutorPageContext; ticket: symbol }>();
  const [selection, setSelection] = useState<{ route: string; value: TutorPageContext }>();
  const weakSummary = useMemo(() => summarizeWeaknesses(index, progress), [index, progress]);

  const report = useCallback((reportedRoute: string, value: TutorPageContext) => {
    const ticket = Symbol();
    setPageReport({ route: reportedRoute, value, ticket });
    return () => setPageReport(current => current?.ticket === ticket ? undefined : current);
  }, []);
  const reporter = useMemo(() => ({ route, report }), [route, report]);

  const pageContext = !examLocked && pageReport?.route === route ? pageReport.value : undefined;
  const currentPage: TutorContext = {
    route, pageTitle, examLocked, weakSummary,
    track: { math: progress.settings.math, english: progress.settings.english },
    ...pageContext,
  };
  const context: TutorContext = {
    ...currentPage,
    ...(!examLocked && selection?.route === route ? selection.value : undefined),
  };

  const detectStatus = useCallback(() => {
    if (statusRequest.current) return statusRequest.current;
    setCheckingStatus(true);
    const pending = fetch('/api/tutor/status', { signal: AbortSignal.timeout(2500), cache: 'no-store' })
      .then(async response => {
        if (!response.ok) return null;
        const result = await response.json();
        if (result.ok !== true || typeof result.codexAvailable !== 'boolean') return null;
        return {
          codexAvailable: result.codexAvailable,
          codexCommandHint: typeof result.codexCommandHint === 'string' ? result.codexCommandHint : null,
        } satisfies TutorStatus;
      }).catch(() => null).then(result => {
        setStatus(result);
        setCheckingStatus(false);
        return result;
      });
    statusRequest.current = pending;
    void pending.finally(() => { if (statusRequest.current === pending) statusRequest.current = null; });
    return pending;
  }, []);
  const mode = settings.mode ?? 'offline';
  const shouldDetect = visible && !examLocked && settings.mode === 'codex';
  useEffect(() => { if (shouldDetect) void detectStatus(); }, [shouldDetect, detectStatus]);

  const stopPending = useCallback(() => {
    const active = request.current;
    request.current = null;
    active?.abort();
    setDraft('');
    setStage('');
    setBusy(false);
  }, []);
  const closeTutor = useCallback(() => {
    stopPending();
    setVisible(false);
  }, [stopPending]);
  useLayoutEffect(() => { if (examLocked) closeTutor(); }, [examLocked, closeTutor]);
  useLayoutEffect(() => {
    setSelection(current => !examLocked && current?.route === route ? current : undefined);
  }, [route, examLocked]);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ settings, messages, memory }));
      setStorageError(false);
    } catch { setStorageError(true); }
  }, [settings, messages, memory]);

  function resetOnlineThread() {
    stopPending();
    setOnlineThread(Symbol());
  }

  function changeSettings(change: Partial<TutorSettings>) {
    if (['mode', 'baseUrl', 'apiKey', 'apiModel', 'codexModel'].some(key => {
      const field = key as keyof TutorSettings;
      return change[field] !== undefined && change[field] !== settings[field];
    })) {
      resetOnlineThread();
      setShareStudyContext(false);
    }
    setSettings(current => ({ ...current, ...change }));
  }

  async function answer(text: string, currentContext: TutorContext, plan: TutorQuizPlan = {}) {
    const value = text.trim();
    if (examLocked || currentContext.examLocked || readActiveTimedExam(index) || request.current || !value) return;
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    setBusy(true);
    setFeedback('');
    const content = value.slice(0, tutorInputLimit);
    const id = crypto.randomUUID();
    const thread = mode === 'offline' ? undefined : onlineThread;
    const canUseStudyContext = mode === 'offline' || shareStudyContext;
    const tutorMemory = canUseStudyContext ? memory : [];
    const history = messages.filter(message => message.onlineThread === thread);
    setMessages(current => [...current, { id, role: 'user' as const, content, onlineThread: thread }].slice(-messageLimit));

    const quizRequested = Boolean(plan.topic || plan.easierThan || plan.harderThan || isTutorQuizRequest(content));
    const resumeTopic = content === TUTOR_PROMPTS.warmup || /^(?:考考我|再来一题)[。！!]?$/u.test(content);
    const priorTopic = resumeTopic ? history.findLast(message => message.route === currentContext.route && message.topic)?.topic : undefined;
    const requestedTopic = plan.topic ?? priorTopic;
    let rawDraft = '';
    let frame: number | undefined;
    try {
      const [detail, retrieved] = await Promise.all([
        fillQuestion(currentContext, index, progress),
        retrieve(content, currentContext, index, requestedTopic, signal),
      ]);
      signal.throwIfAborted();
      if (readActiveTimedExam(index)) return;
      const enriched: TutorContext = { ...detail, retrieved, learnerMemory: summarizeLearnerMemory(tutorMemory),
        examSummary: detail.examAttemptId ? summarizeTutorExam(index, progress, detail.examAttemptId) : undefined };
      const topic = memoryTopic(content, index, enriched, tutorMemory, requestedTopic);
      enriched.memoryFocus = topic;
      const quizOptions = { ...plan, topic: requestedTopic, question: content, retrieved };
      let reply: TutorReply;
      if (mode === 'offline') {
        enriched.retrievedLesson = await getTutorLesson(index, enriched);
        signal.throwIfAborted();
        reply = offlineTutor(content, index, progress, enriched, quizRequested ? quizOptions : undefined);
      } else {
        const connection = requestSettings(mode, settings);
        const previousQuiz = plan.easierThan ?? plan.harderThan;
        const quizText = requestedTopic ? `请围绕「${requestedTopic.topic}」出一道微测。${content}` : content;
        const remoteText = previousQuiz ? `${quizText}上一题是「${previousQuiz.prompt}」，请出同一知识点的另一道题。` : quizText;
        const response = await fetch('/api/tutor/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream, application/json' },
          body: JSON.stringify({ mode, stream: true, text: remoteText.slice(0, tutorInputLimit), context: remoteContext(enriched, shareStudyContext), ...connection,
            history: history.slice(-6).map(message => ({ role: message.role, content: message.content.slice(0, 1000) })) }),
          signal,
        }).catch(error => {
          if (signal.aborted) throw error;
          throw new Error('连不上本机老师服务。请用「开始学习」重新打开学习站，或切到离线伴学。');
        });
        const result = await readTutorResponse(response, signal, {
          status: statusText => setStage(statusText.slice(0, 160)),
          delta: textDelta => {
            if (rawDraft.length >= replyLimit) return;
            rawDraft = (rawDraft + textDelta).slice(0, replyLimit);
            frame ??= requestAnimationFrame(() => {
              frame = undefined;
              if (!signal.aborted) setDraft(stripTutorQuizBlock(rawDraft));
            });
          },
        });
        const parsed = parseTutorQuizBlock(result.reply);
        const repeats = parsed.quiz && previousQuiz && (
          parsed.quiz.prompt === previousQuiz.prompt || parsed.quiz.difficulty !== (plan.easierThan ? 'warmup' : 'standard')
        );
        const quiz = repeats ? undefined : parsed.quiz;
        const localQuiz = !quiz && quizRequested ? buildOfflineQuiz(enriched, index, tutorMemory, quizOptions) : undefined;
        reply = { reply: repeats ? '接着用一道同类题练这一步。' : parsed.reply, quiz: quiz ?? localQuiz, links: savedLinks(result.links) };
      }
      if (!signal.aborted) setMessages(current => [...current, {
        id: id + '-reply', role: 'assistant' as const, onlineThread: thread, content: reply.reply.slice(0, replyLimit), links: reply.links,
        references: savedReferences(retrieved), quiz: reply.quiz, route: currentContext.route, topic: topic ?? (reply.quiz && quizTarget(reply.quiz)),
        obstacle: (detail.activeQuestion?.loss || (pagePrompts.includes(content) ? '' : content)).slice(0, 260),
      }].slice(-messageLimit));
    } catch (error) {
      if (!signal.aborted) setFeedback(error instanceof Error ? error.message : '没有生成回复，请再试一次。');
    } finally {
      if (frame !== undefined) cancelAnimationFrame(frame);
      if (request.current === controller) {
        request.current = null;
        setDraft('');
        setStage('');
        setBusy(false);
      }
    }
  }

  function openTutor(presetPrompt?: string, extraContext?: TutorPageContext) {
    if (examLocked || readActiveTimedExam(index)) return;
    setVisible(true);
    setSelection(extraContext ? { route, value: extraContext } : undefined);
    if (presetPrompt) {
      stopPending();
      void answer(presetPrompt, { ...currentPage, ...extraContext });
    }
  }

  function saveMemory(note: LearnerMemoryTarget & { id?: string; status: LearnerMemoryStatus; note?: string; source: LearnerMemoryNote['source'] }) {
    if (examLocked) return;
    const now = Date.now();
    setMemory(current => upsertLearnerMemory(current, note, now));
  }

  function quizTarget(quiz: TutorQuizCard, prior?: LearnerMemoryTarget): LearnerMemoryTarget {
    const existing = prior && memory.find(note => note.subject === prior.subject && note.topic === prior.topic);
    return { topic: existing?.topic ?? quiz.topic, subject: existing?.subject ?? quiz.subject,
      href: quiz.lessonHref ?? prior?.href, lessonId: prior?.lessonId ?? quiz.lessonHref?.split('/')[3] };
  }

  const controls: TutorControls = {
    context, open: visible && !examLocked, openTutor, closeTutor,
    askTutor: text => answer(text, context),
    stopTutor: () => { stopPending(); setFeedback('已停止生成。'); },
    clearChat: () => { stopPending(); setMessages([]); setFeedback(''); },
    settings, changeSettings, shareStudyContext,
    changeStudySharing: share => { resetOnlineThread(); setShareStudyContext(share); },
    mode, messages, draft, stage, busy, feedback, storageError, status, checkingStatus, detectStatus,
    memory,
    saveMemory: note => saveMemory({ ...note, source: 'manual' }),
    removeMemory: id => { if (!examLocked) setMemory(current => deleteLearnerMemory(current, id)); },
    changeMemoryStatus: (note, status) => saveMemory({ ...note, status }),
    syncMemory: () => {
      const now = Date.now();
      if (!examLocked) setMemory(current => syncLearnerMemory(current, index, progress, now));
    },
    restoreMemory: text => {
      if (examLocked) return 0;
      const restored = importLearnerMemory([], text);
      setMemory(current => mergeLearnerMemory(current, restored));
      return restored.length;
    },
    rememberReply: (message, status) => {
      if (examLocked || !message.topic) return '这条回复没有单独的知识点。';
      saveMemory({ ...message.topic, status, source: 'auto',
        note: status === 'struggling' ? message.obstacle || '这一步还想再练一遍。' : undefined });
      return status === 'mastered' ? '已标记为听懂。' : '已记进记忆本。';
    },
    rememberQuiz: (quiz, status, topic) => saveMemory({ ...quizTarget(quiz, topic), status, source: 'auto',
      note: status === 'struggling' ? `在这道微测卡住 · ${quiz.prompt}` : undefined }),
    quizMemory: note => {
      if (mode !== 'offline' && !shareStudyContext) {
        setFeedback('记忆本内容默认只留在本机。请先在设置中允许附带学习记录，或切回离线伴学。');
        return;
      }
      void answer(`请按「${note.topic}」出一道热身题`, context, { topic: note });
    },
    nextQuiz: (quiz, direction, message) => {
      if (mode !== 'offline' && message.onlineThread !== onlineThread) {
        setFeedback('这张微测卡不属于当前联网对话。可以直接问一道新题，或切回离线伴学继续练。');
        return;
      }
      const target = quizTarget(quiz, message.topic);
      const text = direction === 'easier' ? '再降难度出一道更简单的' : '再来一道进阶热身';
      void answer(text, context, { topic: target, ...(direction === 'easier' ? { easierThan: quiz } : { harderThan: quiz }) });
    },
  };
  return <PageContext.Provider value={reporter}>
    <ControlsContext.Provider value={controls}>{children}</ControlsContext.Provider>
  </PageContext.Provider>;
}
