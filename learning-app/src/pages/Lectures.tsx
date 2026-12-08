import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { flushSync } from 'react-dom';
import { usePack } from '../data';
import { FourStepLesson, ReadingModeControl, SourceHtml } from '../reader';
import { groupLessonBlocks, standaloneLessonLabel } from '../reader/lesson-groups';
import type { LessonBlock, LessonStep } from '../reader/lesson-groups';
import { hasLegacyLessonLines, remapLessonLine, remapSourceLine } from '../reader/lesson-lines';
import { inScope } from '../types';
import type { ChartData, DocumentLink, LessonLink, PageProps, Scope } from '../types';
import { mathVisuals, MathVisualSlots } from '../visuals/math/registry';
import { EssayFigure } from '../visuals/essays';
import { csVisuals, CsVisualSlots } from '../visuals/cs/registry';
import type { PointerScene } from '../visuals/cs/registry';
import { useTutor, useTutorPageContext } from '../tutor/context';
import { TUTOR_PROMPTS } from '../tutor/types';
import type { TutorPageContext } from '../tutor/types';

type LectureFigure = { id: string; chart?: ChartData; line: number; isMath?: boolean; isCs?: boolean };
type Lesson = Pick<LessonLink, 'id' | 'title' | 'line' | 'scope'> & Record<LessonStep, string> & {
  extra?: string;
  sections?: LessonBlock[];
  figures?: LectureFigure[];
};
type LecturePack = { id: string; title: string; html: string; lessons: Lesson[] };

const scopeLabels: Partial<Record<Scope, string>> = { '301': '数一', '302': '数二', '201': '英一', '204': '英二' };
const sharedScopes = { math: '数一／数二', english: '英一／英二', cs: '408', all: '通用' } as const;

function lectureHref(doc: string, lesson?: string, line?: number, packId?: string) {
  return `#/lectures/${doc}${lesson ? `/${lesson}` : ''}${line ? `/l${line}${packId ? `?pack=${packId}` : ''}` : ''}`;
}

function sourceHref(doc: string, line?: number, packId?: string) {
  const suffix = packId && hasLegacyLessonLines(doc) ? '&pack=' + packId : '';
  return `#/lectures/source/${doc}${line ? `?line=${line}${suffix}` : ''}`;
}

function measurePosition(container: HTMLElement) {
  const visible = [...container.querySelectorAll<HTMLElement>('[data-lesson-line]')].filter(point =>
    !point.closest('[hidden], details:not([open])') && point.getClientRects().length > 0);
  const current = visible.findLast(point => point.getBoundingClientRect().top <= 140);
  return Number((current ?? visible[0])?.dataset.lessonLine) || undefined;
}

function findLine(container: HTMLElement, line: number) {
  const exact = container.querySelector<HTMLElement>(`[id="l${line}"]`);
  if (exact) return exact;
  const blocks = container.querySelectorAll<HTMLElement>('[data-lesson-line], [data-line]');
  let previous: HTMLElement | undefined;
  let closest = 0;
  for (const block of blocks) {
    const number = Number(block.dataset.lessonLine ?? block.dataset.line);
    if (number > closest && number <= line) {
      previous = block;
      closest = number;
    }
  }
  return previous;
}

function scrollToTarget(target: HTMLElement, flash = false) {
  target.scrollIntoView({ block: 'start', behavior: 'instant' });
  if (!flash) return;
  target.classList.add('source-current-line');
  return () => target.classList.remove('source-current-line');
}

function revealCount(target: HTMLElement) {
  return Number(target.closest<HTMLElement>('[data-reveal-through]')?.dataset.revealThrough ?? 0);
}

function storedLessonLine(lesson: Lesson, progress: PageProps['progress']) {
  const mark = progress.lessons[lesson.id];
  const line = mark?.position;
  return line === undefined ? undefined : remapLessonLine(lesson, line, mark.positionPackId ?? progress.packId);
}

function useLessonPosition(container: RefObject<HTMLDivElement | null>, page: PageProps, lesson: Lesson,
  jump: number | undefined, linePack: string | undefined, lab: string | undefined, questionId: string | undefined,
  revealThrough: (count: number) => void) {
  const { update, progress, index } = page;
  const { id: lessonId, line: startingLine } = lesson;
  const latest = useRef(progress);
  latest.current = progress;
  const moving = useRef(false);
  const printing = useRef(false);
  const withLegacyLines = hasLegacyLessonLines(lessonId.slice(0, lessonId.lastIndexOf('.')));

  useLayoutEffect(() => {
    const content = container.current;
    if (!content) return;
    const line = jump === undefined ? storedLessonLine(lesson, latest.current) : remapLessonLine(lesson, jump, linePack);
    const labTarget = lab ? content.querySelector<HTMLElement>(`[id="lab-${lab}"]`) : null;
    const target = labTarget ?? (line !== undefined && (line !== startingLine || jump !== undefined) ? findLine(content, line) : undefined);
    moving.current = true;
    if (target) {
      revealThrough(revealCount(target));
      const details = target.closest('details');
      if (details) details.open = true;
    }
    let unmark: (() => void) | undefined;
    const frame = requestAnimationFrame(() => {
      moving.current = false;
      if (target) {
        if (labTarget) labTarget.focus({ preventScroll: true });
        unmark = scrollToTarget(target, !labTarget && jump !== undefined);
      } else {
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
    });
    return () => { cancelAnimationFrame(frame); unmark?.(); };
  }, [container, lesson, startingLine, jump, linePack, lab, questionId, revealThrough]);

  useEffect(() => {
    const content = container.current;
    if (!content) return;
    void update(draft => {
      const current = draft.lessons[lessonId] ??= {};
      if (current.position === undefined) {
        current.position = startingLine;
        if (withLegacyLines && draft.packId !== index.packId) current.positionPackId = index.packId;
      }
      current.visitedAt = Date.now();
    });
    let timer: number | undefined;
    let pending: number | undefined;
    const save = () => {
      const line = pending;
      pending = undefined;
      if (line === undefined) return;
      const saved = latest.current.lessons[lessonId];
      const needsVersion = withLegacyLines && (saved?.positionPackId ?? latest.current.packId) !== index.packId;
      if (line === saved?.position && !needsVersion) return;
      void update(draft => {
        const current = draft.lessons[lessonId] ??= {};
        current.position = line;
        if (withLegacyLines) {
          if (draft.packId === index.packId) delete current.positionPackId;
          else current.positionPackId = index.packId;
        }
      });
    };
    const read = () => {
      if (moving.current || printing.current) return;
      pending = measurePosition(content);
      window.clearTimeout(timer);
      timer = window.setTimeout(save, 350);
    };
    let printState: { top: number; left: number; details: HTMLDetailsElement[] } | undefined;
    let afterPrintFrame = 0;
    const beforePrint = () => {
      if (printState) return;
      const details = [...content.querySelectorAll<HTMLDetailsElement>('details:not([open])')];
      printState = { top: window.scrollY, left: window.scrollX, details };
      printing.current = true;
      window.clearTimeout(timer);
      save();
      details.forEach(detail => { detail.open = true; });
    };
    const afterPrint = () => {
      if (!printState) return;
      const { details, left, top } = printState;
      printState = undefined;
      details.forEach(detail => { detail.open = false; });
      window.scrollTo({ left, top, behavior: 'instant' });
      afterPrintFrame = requestAnimationFrame(() => { printing.current = false; });
    };
    window.addEventListener('beforeprint', beforePrint);
    window.addEventListener('afterprint', afterPrint);
    window.addEventListener('scroll', read, { passive: true });
    return () => {
      window.removeEventListener('beforeprint', beforePrint);
      window.removeEventListener('afterprint', afterPrint);
      window.removeEventListener('scroll', read);
      cancelAnimationFrame(afterPrintFrame);
      window.clearTimeout(timer);
      save();
    };
  }, [container, lessonId, startingLine, update, index.packId, withLegacyLines]);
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
        <a className="text-link" href={sourceHref(data.id, table.line, page.index.packId)}>对照原表第 {table.line} 行</a>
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

function LessonContent({ data, lesson, page, line, linePack, lab, questionId, focusControl }: {
  data: LecturePack; lesson: Lesson; page: PageProps; line?: number; linePack?: string; lab?: string; questionId?: string;
  focusControl: ReactNode;
}) {
  const content = useRef<HTMLDivElement>(null);
  const nativeFind = useMemo(() => {
    const element = document.createElement('div');
    element.setAttribute('hidden', 'until-found');
    return element.hidden === 'until-found';
  }, []);
  const reference = data.id === 'cs.ref' || data.id === 'math.formulas';
  const [full, setFull] = useState(!nativeFind || reference);
  const [revealed, setRevealed] = useState(0);
  const [pointerScene, setPointerScene] = useState<PointerScene>('list');
  const revealThrough = useCallback((count: number) => setRevealed(current => Math.max(current, count)), []);
  useLessonPosition(content, page, lesson, line, linePack, lab, questionId, revealThrough);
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
  useLayoutEffect(() => {
    const node = content.current;
    if (!node) return;
    const beforeMatch = (event: Event) => {
      if (!(event.target instanceof HTMLElement)) return;
      const count = revealCount(event.target);
      if (count) flushSync(() => revealThrough(count));
    };
    const find = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') flushSync(() => setFull(true));
    };
    node.addEventListener('beforematch', beforeMatch, true);
    if (!nativeFind) window.addEventListener('keydown', find);
    return () => {
      node.removeEventListener('beforematch', beforeMatch, true);
      if (!nativeFind) window.removeEventListener('keydown', find);
    };
  }, [nativeFind, revealThrough]);
  const mark = progress.lessons[lesson.id];
  const sections = useMemo(() => lesson.sections ?? [], [lesson.sections]);
  const groups = useMemo(() => groupLessonBlocks(sections.length ? sections : [
    { step: 'steps', line: lesson.line, html: lesson.steps },
    { step: 'example', line: lesson.line, html: lesson.example },
  ]), [lesson, sections]);
  const related = index.collections.filter(collection => !collection.code && inScope(collection.scope, progress.settings)).flatMap(collection =>
    collection.questions.filter(question => inScope(question.scope, progress.settings) && question.remediate.includes(lesson.id))
      .map(question => ({ collection, question })),
  ).slice(0, 3);
  const next = index.lessons.filter(entry => entry.doc === data.id && entry.line > lesson.line && inScope(entry.scope, progress.settings))[0];
  const topic = scopeLabels[lesson.scope] ?? sharedScopes[lesson.scope as keyof typeof sharedScopes];
  // A lab can have two source references. Keep one interactive copy, with its most specific reference.
  const figures = [...new Map(lesson.figures?.map(figure => [figure.id, figure])).values()];
  const earlyFigures = figures.filter(figure => figure.isCs || figure.isMath);
  const mounts = figures.filter(figure => !figure.isCs && !figure.isMath).map(figure => {
    const block = figure.line <= lesson.line
      ? sections.findLast(section => section.step === 'steps')
      : sections.findLast(section => section.line <= figure.line);
    return { figure, line: block?.line };
  });

  function figureAt({ figure }: { figure: LectureFigure }) {
    const preset = figure.id === lab ? questionId : undefined;
    const pointerIntro = lesson.id === 'cs.pre.pre04' && figure.id === 'cs-pointers';
    if (figure.isCs) return <CsVisualSlots key={figure.id} visualId={figure.id} lessonId={lesson.id}
      documentId={data.id} line={figure.line} questionId={preset}
      pointerScene={pointerIntro ? pointerScene : undefined} onPointerSceneChange={pointerIntro ? setPointerScene : undefined} />;
    if (figure.isMath) return <MathVisualSlots key={figure.id} visualId={figure.id} lessonId={lesson.id}
      documentId={data.id} line={figure.line} phase={preset ? 'review' : 'lesson'} questionId={preset}
      onReviewPreset={recordLabPreset} />;
    return <EssayFigure key={figure.id} id={figure.id} chart={figure.chart} inline />;
  }

  function sourceBlock(section: LessonBlock) {
    const heading = standaloneLessonLabel(section.html);
    return <div className={heading ? 'lesson-block lesson-block-heading' : 'lesson-block'}
      data-lesson-line={section.line} key={`${section.step}-${section.line}`}>
      <SourceHtml html={section.html} />
      {mounts.filter(item => item.line === section.line).map(figureAt)}
    </div>;
  }

  function block(step: LessonBlock['step'], html = '') {
    const blocks = sections.filter(section => section.step === step);
    if (!blocks.length) return <SourceHtml html={html} />;
    return blocks.map(sourceBlock);
  }

  function focusSection(id: string) {
    const target = content.current?.querySelector<HTMLElement>(`[id="${id}"]`);
    target?.focus({ preventScroll: true });
    if (target) scrollToTarget(target);
  }

  function advance(count: number) {
    flushSync(() => setRevealed(count));
    focusSection(count ? `lesson-group-${count}` : 'lesson-brief');
  }

  function expand() {
    flushSync(() => setFull(true));
    focusSection(`lesson-group-${revealed + 1}`);
  }

  function changeMode(showFull: boolean) {
    if (showFull === full) return;
    flushSync(() => setFull(showFull));
    if (!showFull && revealed > 0) focusSection(`lesson-group-${revealed}`);
  }

  function note(action: 'readAt' | 'masteredAt') {
    void update(draft => {
      const current = draft.lessons[lesson.id] ??= {};
      if (current.position === undefined) {
        current.position = lesson.line;
        if (hasLegacyLessonLines(data.id) && draft.packId !== index.packId) current.positionPackId = index.packId;
      }
      current[action] = Date.now();
      if (action === 'masteredAt') current.readAt ??= current.masteredAt;
    });
  }

  const firstExample = groups.findIndex(group => group.kind !== 'steps');
  const position = storedLessonLine(lesson, progress);
  return <div className="lecture-content" ref={content}>
    <header className="lecture-heading page-heading" id={`l${lesson.line}`} data-lesson-line={lesson.line}>
      <div className="cluster">
        <a className="text-link lecture-book-name" href={sourceHref(data.id, lesson.line, index.packId)}>{data.title}</a>
        <span className="chip">{topic}</span>
      </div>
      <h1>{lesson.title}</h1>
      <div className="lecture-title-actions no-print">
        {!reference && <ReadingModeControl full={full} onChange={changeMode} />}
        {focusControl}
      </div>
      {full && !reference && <nav aria-label="本节直达" className="lesson-quick-links no-print">
        {groups[0]?.kind === 'steps' && <button type="button" onClick={() => focusSection('lesson-group-1')}>公式与步骤</button>}
        {firstExample >= 0 && <button type="button" onClick={() => focusSection(`lesson-group-${firstExample + 1}`)}>例题</button>}
      </nav>}
    </header>
    <FourStepLesson intro={block('extra', lesson.extra)} exam={block('examWeight', lesson.examWeight)} examHtml={lesson.examWeight}
      brief={block('brief', lesson.brief)} groups={groups} revealed={revealed} full={full} nativeFind={nativeFind}
      renderBlock={sourceBlock} onAdvance={advance} onExpand={expand} visuals={earlyFigures.length > 0 && <div className="lesson-visuals">
        {lesson.id === 'cs.pre.pre04' && <button type="button" className="no-print" aria-controls="lab-cs-pointers" onClick={() => {
          flushSync(() => setPointerScene('variable'));
          focusSection('lab-cs-pointers');
        }}>看变量与地址</button>}
        {earlyFigures.map(figure => figureAt({ figure }))}
      </div>} />
    {mounts.filter(item => item.line === undefined).map(figureAt)}
    <footer className="card lesson-actions stack no-print">
      <div className="cluster">
        <button type="button" aria-pressed={Boolean(mark?.readAt)} onClick={() => note('readAt')}>{mark?.readAt ? '✓ 已读完' : '标为读完'}</button>
        <button type="button" aria-pressed={Boolean(mark?.masteredAt)} onClick={() => note('masteredAt')}>{mark?.masteredAt ? '✓ 已掌握' : '标为已掌握'}</button>
        <button type="button" className="tutor-page-button" onClick={() => openTutor(TUTOR_PROMPTS.explain)}>这节吃力？问老师</button>
        <a className="text-link" href={sourceHref(data.id, lesson.line, index.packId)}>回原稿第 {lesson.line} 行</a>
      </div>
      {related.length > 0 && <div className="lesson-exercises"><h2>做一道同类题</h2><ul>{related.map(({ collection, question }) => {
        const comeback = lab ? `#/lectures/lab/${lab}${questionId ? `/${questionId}` : ''}`
          : lectureHref(data.id, lesson.id, position, hasLegacyLessonLines(data.id) ? index.packId : undefined);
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
    const target = line && content.current ? findLine(content.current, line) : undefined;
    if (target) return scrollToTarget(target, true);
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
  const lab = mode === 'lab' ? [...mathVisuals, ...csVisuals].find(visual => visual.id === first) : undefined;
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
  const queryPack = new URLSearchParams(window.location.hash.split('?')[1]).get('pack');
  const linePack = queryPack && /^[0-9a-f]{64}$/u.test(queryPack) ? queryPack : undefined;
  const focusControl = <div className="lecture-focus-control no-print">
    <button type="button" aria-expanded={!focusReading} aria-controls="lecture-outline" onClick={() => setFocusReading(value => !value)}>
      专注阅读（{focusReading ? '展开目录' : '收起目录'}）
    </button>
  </div>;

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
      {!lesson && focusControl}
      {!doc ? <section className="empty-state"><h1>找不到这份讲义</h1><a href="#/lectures">返回讲义馆</a></section>
        : error ? <div className="empty-state" role="alert"><p>{error}</p><button type="button" onClick={retry}>重试</button></div>
        : !pack ? <p role="status">正在打开讲义…</p>
        : formulaWall ? <FormulaWall data={pack} page={page} />
        : lesson ? <LessonContent key={lesson.id} data={pack} lesson={lesson} page={page} line={line}
          linePack={linePack} lab={lab?.id} questionId={questionId} focusControl={focusControl} />
        : <RawReader pack={pack} line={line === undefined ? undefined : remapSourceLine(pack.id, pack.lessons, line, linePack)} />}
    </div>
  </div>;
}
