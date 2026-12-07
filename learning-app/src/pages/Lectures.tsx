import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { usePack } from '../data';
import { FourStepLesson, SourceHtml } from '../reader';
import type { LessonStep } from '../reader';
import { inScope } from '../types';
import type { ChartData, DocumentLink, LessonLink, PageProps, Scope } from '../types';
import { labHref, mathVisuals, MathVisualSlots } from '../visuals/math/registry';
import type { MathVisualId } from '../visuals/math/registry';
import { EssayFigure } from '../visuals/essays';
import { CsVisualSlots } from '../visuals/cs/registry';
import { useTutor, useTutorPageContext } from '../tutor/context';
import { TUTOR_PROMPTS } from '../tutor/types';
import type { TutorPageContext } from '../tutor/types';

type LessonBlock = { line: number; html: string; step: LessonStep | 'extra' };
type LectureFigure = { id: string; chart?: ChartData; line: number; isMath?: boolean; isCs?: boolean };
type Lesson = Pick<LessonLink, 'id' | 'title' | 'line' | 'scope'> & Record<LessonStep, string> & {
  extra?: string;
  sections?: LessonBlock[];
  figures?: LectureFigure[];
};
type LecturePack = { id: string; title: string; html: string; lessons: Lesson[] };

const scopeLabels: Partial<Record<Scope, string>> = { '301': '数一', '302': '数二', '201': '英一', '204': '英二' };

function lectureHref(doc: string, lesson?: string, line?: number) {
  return `#/lectures/${doc}${lesson ? `/${lesson}` : ''}${line ? `/l${line}` : ''}`;
}

function sourceHref(doc: string, line?: number) {
  return `#/lectures/source/${doc}${line ? `?line=${line}` : ''}`;
}

function measurePosition(container: HTMLElement) {
  const points = [...container.querySelectorAll<HTMLElement>('[data-lesson-line]')];
  const visible = points.findLast(point => point.getBoundingClientRect().top <= 140);
  return Number((visible ?? points[0])?.dataset.lessonLine) || undefined;
}

function scrollToLine(container: HTMLElement, line: number, flash: boolean) {
  const exact = container.querySelector<HTMLElement>(`[id="l${line}"]`);
  const blocks = [...container.querySelectorAll<HTMLElement>('[data-lesson-line], [data-line], [id^="l"]')];
  const previous = blocks.findLast(block => {
    const number = Number(block.dataset.lessonLine || block.dataset.line || block.id.slice(1));
    return Number.isFinite(number) && number <= line;
  });
  const target = exact ?? previous;
  if (!target) return;
  target.scrollIntoView({ block: 'start' });
  if (!flash) return;
  target.classList.add('source-current-line');
  return () => target.classList.remove('source-current-line');
}

function useLessonPosition(container: RefObject<HTMLDivElement | null>, page: PageProps, lesson?: Lesson, jump?: number) {
  const { update, progress } = page;
  const lessonId = lesson?.id;
  const startingLine = lesson?.line;
  const latest = useRef(progress.lessons);
  latest.current = progress.lessons;
  const visit = useRef('');

  useEffect(() => {
    const content = container.current;
    if (!content) return;
    const position = lessonId ? latest.current[lessonId]?.position : undefined;
    const target = jump ?? position;
    if (target && target !== startingLine) return scrollToLine(content, target, jump !== undefined);
    if (jump && target) return scrollToLine(content, target, true);
    window.scrollTo({ top: 0 });
  }, [container, lessonId, startingLine, jump]);

  useEffect(() => {
    const content = container.current;
    if (!content || !lessonId || !startingLine) return;
    if (visit.current !== lessonId) {
      visit.current = lessonId;
      void update(draft => {
        const current = draft.lessons[lessonId] ??= { position: startingLine };
        current.visitedAt = Date.now();
      });
    }
    let timer: number | undefined;
    let pending: number | undefined;
    const save = () => {
      const line = pending;
      pending = undefined;
      if (line === undefined || line === latest.current[lessonId]?.position) return;
      void update(draft => {
        const current = draft.lessons[lessonId] ??= {};
        current.position = line;
      });
    };
    const read = () => {
      pending = measurePosition(content);
      window.clearTimeout(timer);
      timer = window.setTimeout(save, 350);
    };
    window.addEventListener('scroll', read, { passive: true });
    return () => {
      window.removeEventListener('scroll', read);
      window.clearTimeout(timer);
      save();
    };
  }, [container, lessonId, startingLine, update]);
}

function LessonMenu({ page, documentId, lessonId, close }: { page: PageProps; documentId: string; lessonId?: string; close: () => void }) {
  const { index, progress } = page;
  const lectureDocs = index.documents.filter(doc => doc.role === 'lecture' && doc.id !== 'math.formulas');
  const matches = (scope: Scope) => inScope(scope, progress.settings);

  function book(doc: DocumentLink) {
    const lessons = index.lessons.filter(lesson => lesson.doc === doc.id);
    const visible = lessons.filter(lesson => matches(lesson.scope));
    const other = lessons.filter(lesson => !matches(lesson.scope));
    function item(lesson: LessonLink) {
      const stored = progress.lessons[lesson.id];
      return <li key={lesson.id}><a href={lectureHref(doc.id, lesson.id)} onClick={close}
        aria-current={lessonId === lesson.id ? 'page' : undefined}>
        <span>{lesson.title}</span>{stored?.masteredAt ? <span className="lesson-mark" aria-label="已掌握">✓</span>
          : stored?.readAt ? <span className="lesson-mark" aria-label="已读完">·</span> : null}
      </a></li>;
    }
    return <details className="book-group" key={doc.id} open={doc.id === documentId}>
      <summary>{doc.title}{scopeLabels[doc.scope] && <span className="scope-tag">{scopeLabels[doc.scope]}</span>}</summary>
      <ul>{(matches(doc.scope) ? visible : lessons).map(item)}</ul>
      {matches(doc.scope) && other.length > 0 && <details className="other-track" open={other.some(lesson => lesson.id === lessonId)}>
        <summary>其他卷种 · {other.length} 节</summary><ul>{other.map(item)}</ul>
      </details>}
    </details>;
  }

  return <nav aria-label="讲义目录" className="lecture-menu">
    <a className="menu-shortcut" href="#/lectures/formulas" onClick={close} aria-current={documentId === 'math.formulas' && !lessonId ? 'page' : undefined}>公式墙</a>
    <a className="menu-shortcut" href={sourceHref('guide.route')} onClick={close} aria-current={documentId === 'guide.route' ? 'page' : undefined}>备考路线</a>
    <a className="menu-shortcut" href={sourceHref('guide.books')} onClick={close} aria-current={documentId === 'guide.books' ? 'page' : undefined}>书单与避坑</a>
    {(['math', 'en'] as const).map(subject => {
      const docs = lectureDocs.filter(doc => doc.id.startsWith(`${subject}.`));
      const other = docs.filter(doc => !matches(doc.scope));
      return <section className="outline-subject" key={subject}>
        <h2>{subject === 'math' ? '数学讲义' : '英语讲义'}</h2>
        {docs.filter(doc => matches(doc.scope)).map(book)}
        {other.length > 0 && <details className="other-track" open={other.some(doc => doc.id === documentId)}>
          <summary>其他卷种</summary>{other.map(book)}
        </details>}
      </section>;
    })}
    <section className="outline-subject">
      <h2>计算机 408 讲义</h2>
      <a className="menu-shortcut" href={sourceHref('cs.ref')} onClick={close}
        aria-current={documentId === 'cs.ref' && !lessonId ? 'page' : undefined}>查公式与算法模板</a>
      {lectureDocs.filter(doc => doc.scope === 'cs').map(book)}
    </section>
    <details className="outline-source">
      <summary>查原稿</summary>
      <ul>{index.documents.filter(doc => doc.role !== 'guide').map(doc => <li key={doc.id}>
        <a href={sourceHref(doc.id)} onClick={close}>{doc.title}</a>
      </li>)}</ul>
    </details>
  </nav>;
}

function FormulaWall({ data, page }: { data: LecturePack; page: PageProps }) {
  const own = data.lessons.filter(lesson => inScope(lesson.scope, page.progress.settings));
  const extra = data.lessons.filter(lesson => !inScope(lesson.scope, page.progress.settings));
  function formula(lesson: Lesson) {
    const tables = lesson.sections?.filter(section => section.html.includes('<table')) ?? [];
    return <section className="card" key={lesson.id}>
      <h2>{lesson.title}</h2>
      {tables.length > 0 ? tables.map(table => <div className="formula-table" key={table.line}>
        <SourceHtml html={table.html} />
        <a className="text-link" href={sourceHref(data.id, table.line)}>对照原表第 {table.line} 行</a>
      </div>) : <SourceHtml html={lesson.steps} />}
      <a className="text-link" href={lectureHref(data.id, lesson.id)}>读四步讲义 →</a>
    </section>;
  }
  return <div className="stack">
    <header className="page-heading"><h1>公式墙</h1><p>每个公式和它的用法、易错点放在同一行。</p></header>
    {own.map(formula)}
    {extra.length > 0 && <details className="card other-track"><summary>数一专属公式 · {extra.length} 节</summary><div className="stack">{extra.map(formula)}</div></details>}
  </div>;
}

function LessonContent({ data, lesson, page, line, lab, questionId }: {
  data: LecturePack; lesson: Lesson; page: PageProps; line?: number; lab?: MathVisualId; questionId?: string;
}) {
  const content = useRef<HTMLDivElement>(null);
  useLessonPosition(content, page, lesson, line);
  const { progress, update, index } = page;
  const { openTutor } = useTutor();
  const tutorPage = useMemo<TutorPageContext>(() => ({
    activeLesson: {
      id: lesson.id, doc: data.id, title: lesson.title, line: lesson.line, scope: lesson.scope,
      brief: lesson.brief, examWeight: lesson.examWeight, steps: lesson.steps,
      example: lesson.example, extra: lesson.extra,
    },
  }), [data.id, lesson]);
  useTutorPageContext(tutorPage);
  const recordLabPreset = useCallback((id: string) => {
    const now = Date.now();
    void update(draft => { (draft.labVisits ??= {})[id] ??= now; });
  }, [update]);
  useEffect(() => {
    if (!lab) return;
    const id = requestAnimationFrame(() => {
      const target = document.getElementById(`lab-${lab}`);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'start' });
    });
    return () => cancelAnimationFrame(id);
  }, [lab, questionId, lesson.id]);
  const mark = progress.lessons[lesson.id];
  const sections = lesson.sections ?? [];
  const related = index.collections.filter(collection => !collection.code && inScope(collection.scope, progress.settings)).flatMap(collection =>
    collection.questions.filter(question => inScope(question.scope, progress.settings) && question.remediate.includes(lesson.id))
      .map(question => ({ collection, question })),
  ).slice(0, 3);
  const next = index.lessons.filter(entry => entry.doc === data.id && entry.line > lesson.line && inScope(entry.scope, progress.settings))[0];
  const topic = scopeLabels[lesson.scope];
  // Keep a single mounted lab per lesson, using the closer of the original
  // section heading and its worked example when both are annotated.
  const figures = [...new Map(lesson.figures?.map(figure => [figure.id, figure])).values()];
  const mounts = figures.map(figure => {
    const block = figure.line <= lesson.line
      ? sections.findLast(section => section.step === 'steps')
      : sections.findLast(section => section.line <= figure.line);
    return { figure, line: block?.line };
  });

  function figureAt({ figure }: { figure: LectureFigure }) {
    const preset = figure.id === lab ? questionId : undefined;
    if (figure.isCs) return <CsVisualSlots key={figure.id} visualId={figure.id} lessonId={lesson.id}
      documentId={data.id} line={figure.line} />;
    if (figure.isMath) return <MathVisualSlots key={figure.id} visualId={figure.id} lessonId={lesson.id}
      documentId={data.id} line={figure.line} phase={preset ? 'review' : 'lesson'} questionId={preset}
      onReviewPreset={recordLabPreset} />;
    return <EssayFigure key={figure.id} id={figure.id} chart={figure.chart} inline />;
  }

  function block(step: LessonBlock['step'], html = '') {
    const blocks = sections.filter(section => section.step === step);
    if (!blocks.length) return <SourceHtml html={html} />;
    return blocks.map((section, i) => <div className="lesson-block" data-lesson-line={section.line} key={`${section.line}-${i}`}>
      <SourceHtml html={section.html} />
      {mounts.filter(item => item.line === section.line).map(figureAt)}
    </div>);
  }

  function note(action: 'readAt' | 'masteredAt') {
    void update(draft => {
      const current = draft.lessons[lesson.id] ??= { position: lesson.line };
      current[action] = Date.now();
      if (action === 'masteredAt') current.readAt ??= current.masteredAt;
    });
  }

  return <div className="lecture-content" ref={content} key={lesson.id}>
    <header className="lecture-heading page-heading" data-lesson-line={lesson.line}>
      <div className="cluster">
        <a className="text-link lecture-book-name" href={sourceHref(data.id, lesson.line)}>{data.title}</a>
        {topic && <span className="chip">{topic}</span>}
      </div>
      <div className="section-bar lecture-title-actions">
        <h1>{lesson.title}</h1>
        <button type="button" className="tutor-page-button no-print" onClick={() => openTutor(TUTOR_PROMPTS.explain)}>
          这节吃力？问老师
        </button>
      </div>
    </header>
    <FourStepLesson intro={block('extra', lesson.extra)} sections={{
      brief: block('brief', lesson.brief), examWeight: block('examWeight', lesson.examWeight),
      steps: block('steps', lesson.steps), example: block('example', lesson.example),
    }} />
    {mounts.filter(item => item.line === undefined).map(figureAt)}
    <footer className="card lesson-actions stack">
      <div className="cluster">
        <button type="button" aria-pressed={Boolean(mark?.readAt)} onClick={() => note('readAt')}>{mark?.readAt ? '✓ 已读完' : '标为读完'}</button>
        <button type="button" aria-pressed={Boolean(mark?.masteredAt)} onClick={() => note('masteredAt')}>{mark?.masteredAt ? '✓ 已掌握' : '标为已掌握'}</button>
        <a className="text-link" href={sourceHref(data.id, lesson.line)}>回原稿第 {lesson.line} 行</a>
      </div>
      {related.length > 0 && <div className="lesson-exercises"><h2>做一道同类题</h2><ul>{related.map(({ collection, question }) => {
        const comeback = lab ? labHref(lab, questionId) : lectureHref(data.id, lesson.id, mark?.position);
        return <li key={question.id}><a className="text-link" href={`#/practice/${collection.id}/${question.id}?return=${encodeURIComponent(comeback)}`}>
          {collection.title} · {question.label} →
        </a></li>;
      })}</ul></div>}
      {next && <a className="button button-primary" href={lectureHref(next.doc, next.id)}>下一节 · {next.title} →</a>}
    </footer>
  </div>;
}

function RawReader({ pack, line }: { pack: LecturePack; line?: number }) {
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (line && content.current) return scrollToLine(content.current, line, true);
    window.scrollTo({ top: 0 });
  }, [line, pack.id]);
  return <div ref={content} className="card raw-doc"><SourceHtml html={pack.html} /></div>;
}

export default function Lectures(page: PageProps) {
  const { segments, index, progress } = page;
  const [outline, setOutline] = useState(false);
  const [focusReading, setFocusReading] = useState(false);
  const [mode, first, second, third] = segments;
  const source = mode === 'source';
  const lab = mode === 'lab' ? mathVisuals.find(visual => visual.id === first) : undefined;
  const labLesson = lab?.lectures[0]?.lessonId;
  const questionId = lab?.questions.find(question => question.questionId === second)?.questionId;
  const requested = index.lessons.find(lesson => lesson.id === (labLesson ?? mode));
  const next = index.lessons.filter(lesson => inScope(lesson.scope, progress.settings)).slice().sort((a, b) =>
    (progress.lessons[b.id]?.visitedAt ?? 0) - (progress.lessons[a.id]?.visitedAt ?? 0),
  )[0];
  const docId = source ? first : requested?.doc ?? (mode === 'formulas' ? 'math.formulas' : mode ?? next?.doc);
  const doc = index.documents.find(entry => entry.id === docId);
  const { data: pack, error, retry } = usePack<LecturePack>(doc ? `lectures/${doc.id}` : undefined);
  const explicit = requested?.id ?? (!mode ? next?.id : first?.startsWith(`${docId}.`) ? first : undefined);
  const chosen = pack?.lessons.find(lesson => lesson.id === explicit);
  const formulaWall = docId === 'math.formulas' && !source && !explicit;
  const lesson = !source && !formulaWall ? chosen ?? pack?.lessons.find(lesson => inScope(lesson.scope, progress.settings)) ?? pack?.lessons[0] : undefined;
  const lineArg = [third, second, first].find(value => value && /^l?\d+$/iu.test(value));
  const line = lineArg ? Number(lineArg.replace(/^l/iu, '')) : undefined;

  return <div className={'lecture-layout' + (focusReading ? ' lecture-focused' : '')}>
    <aside className="sidebar lecture-sidebar">
      <button className="outline-toggle" aria-expanded={outline} aria-controls="lecture-outline" type="button" onClick={() => setOutline(open => !open)}>
        讲义目录 <span aria-hidden="true">{outline ? '−' : '+'}</span>
      </button>
      <div id="lecture-outline" className={outline ? 'outline-open' : ''}>
        <LessonMenu page={page} documentId={doc?.id ?? ''} lessonId={lesson?.id} close={() => setOutline(false)} />
      </div>
    </aside>
    <div className="lecture-main">
      <div className="lecture-focus-control no-print">
        <button type="button" aria-expanded={!focusReading} aria-controls="lecture-outline" onClick={() => setFocusReading(value => !value)}>
          专注阅读（{focusReading ? '展开目录' : '收起目录'}）
        </button>
      </div>
      {!doc ? <section className="empty-state"><h1>找不到这份讲义</h1><a href="#/lectures">返回讲义馆</a></section>
        : error ? <div className="empty-state" role="alert"><p>{error}</p><button type="button" onClick={retry}>重试</button></div>
        : !pack ? <p role="status">正在打开讲义…</p>
        : formulaWall ? <FormulaWall data={pack} page={page} />
        : lesson ? <LessonContent data={pack} lesson={lesson} page={page} line={line} lab={lab?.id} questionId={questionId} />
        : <RawReader pack={pack} line={line} />}
    </div>
  </div>;
}
