import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { findArcadeExam, readArcadeExam } from './arcade/exam-guard';
import { openArcadeHeaderTutor } from './arcade/session';
import { usePack } from './data';
import { useProgress } from './progress';
import { compatibleFullPack } from './progress/model';
import { TutorProvider, useTutor } from './tutor/context';
import { findTimedCollection, timedAttemptForRoute } from './tutor/exam-lock';
import type { PageProps, StudyIndex } from './types';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Lectures = lazy(() => import('./pages/Lectures'));
const Workshop = lazy(() => import('./pages/Workshop'));
const PracticeRoom = lazy(() => import('./practice/PracticeRoom'));
const ExamRoom = lazy(() => import('./exam/ExamRoom'));
const Mistakes = lazy(() => import('./pages/Mistakes'));
const Arcade = lazy(() => import('./arcade/ArcadePage'));
const TutorDrawer = lazy(() => import('./tutor/TutorDrawer'));

const pages = [
  { id: '', label: '驾驶舱', title: '学习驾驶舱', Component: Dashboard },
  { id: 'lectures', label: '讲义馆', title: '有图有文讲义馆', Component: Lectures },
  { id: 'workshop', label: '英语工坊', title: '词汇与长难句工坊', Component: Workshop },
  { id: 'practice', label: '闯关刷题', title: '闯关刷题室', Component: PracticeRoom },
  { id: 'exam', label: '计时模考', title: '全真计时模考室', Component: ExamRoom },
  { id: 'mistakes', label: '错题本', title: '错题本与本地数据', Component: Mistakes },
  { id: 'arcade', label: '副本闯关', title: '副本闯关', Component: Arcade },
] as const;

function subscribeToRoute(update: () => void) {
  window.addEventListener('hashchange', update);
  return () => window.removeEventListener('hashchange', update);
}

function currentRoute() { return window.location.hash; }

function decodePath(path: string) {
  try { return decodeURIComponent(path); }
  catch { return path; }
}

function ThemeIcon({ dark }: { dark: boolean }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
    {dark
      ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>
      : <path d="M20.7 14.4A9 9 0 0 1 9.6 3.3 9 9 0 1 0 20.7 14.4Z" />}
  </svg>;
}

function BookIcon() {
  return <svg viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14 7C10.8 4.9 7.3 4.6 3 5.6v15.7c4.4-1.3 7.9-.9 11 1.3 3.1-2.2 6.6-2.6 11-1.3V5.6c-4.3-1-7.8-.7-11 1.4Zm0 0v15.6M6.5 10c1.6-.1 3 .1 4.5.8M6.5 14c1.6-.1 3 .1 4.5.8m6-4c1.5-.7 2.9-.9 4.5-.8M17 14.8c1.5-.7 2.9-.9 4.5-.8" />
  </svg>;
}

function AskTeacherButton({ arcade, index }: { arcade: boolean; index: StudyIndex }) {
  const { context, openTutor, open, closeTutor } = useTutor();
  const wasArcade = useRef(false);
  useLayoutEffect(() => {
    if (arcade || wasArcade.current) closeTutor();
    wasArcade.current = arcade;
  }, [arcade, context.route, closeTutor]);

  async function ask() {
    if (arcade) {
      const route = window.location.hash;
      if (!await openArcadeHeaderTutor(route) || route !== window.location.hash || readArcadeExam(index)) return;
    }
    openTutor();
  }
  return <button type="button" className="shell-tutor-button" onClick={() => void ask()}
    disabled={context.examLocked} title={context.examLocked ? '模考中已锁定' : undefined}
    aria-expanded={open} aria-controls={open ? 'tutor-drawer' : undefined}>问老师</button>;
}

function TutorPanel() {
  const { open } = useTutor();
  return open && <Suspense fallback={null}><TutorDrawer /></Suspense>;
}

function StudyRoom({ index }: { index: StudyIndex }) {
  const hash = useSyncExternalStore(subscribeToRoute, currentRoute);
  const { progress, update, storageError, prepareImport, restore } = useProgress(index);
  const [path, query] = hash.replace(/^#\/?/u, '').split('?');
  const [pageId = '', ...segments] = path.split('/').filter(Boolean).map(decodePath);
  const selectedPage = pages.find(page => page.id === pageId);
  const { Component } = selectedPage ?? pages[0];
  const rawLine = new URLSearchParams(query).get('line');
  if (pageId === 'lectures' && rawLine && /^l?\d+$/iu.test(rawLine)) segments.push(rawLine);
  const dark = progress.settings.theme === 'dark';
  const paper = pageId === 'exam' ? findTimedCollection(index, segments[0]) : undefined;
  const liveCsPaper = Object.values(progress.attempts).some(attempt => attempt.owner.startsWith('cs.') &&
    compatibleFullPack(index.packId, attempt.packId) && attempt.deadlineAt !== null && attempt.status === 'in-progress');
  const arcade = pageId === 'arcade';
  const arcadeExam = arcade ? findArcadeExam(index, progress) ?? readArcadeExam(index) : undefined;
  const examLocked = Boolean(arcadeExam) || liveCsPaper ||
    Boolean(paper && timedAttemptForRoute(progress, paper, index.packId, segments[1], index.previousPackId)?.status === 'in-progress');

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', dark ? '#181E1C' : '#F6F0E3');
  }, [dark]);
  useEffect(() => {
    document.title = selectedPage ? `${selectedPage.title} · 考研自习室` : '找不到这一页 · 考研自习室';
    window.scrollTo(0, 0);
  }, [selectedPage]);

  const props: PageProps = { index, progress, update, segments, storageError, prepareImport, restore };
  return <TutorProvider index={index} progress={progress} route={hash || '#/'}
    pageTitle={selectedPage?.title ?? '找不到这一页'} examLocked={examLocked}>
    <a className="skip-link button" href="#main-content" onClick={event => {
      event.preventDefault();
      document.getElementById('main-content')?.focus();
    }}>跳到正文</a>
    <header className="shell-header">
      <div className="shell-bar">
        <a className="brand" href="#/"><BookIcon />考研自习室</a>
        <nav className="shell-nav" aria-label="学习模块">
          {pages.map(page => <a href={`#/${page.id}`} key={page.id}
            aria-current={pageId === page.id ? 'page' : undefined}>{page.label}</a>)}
        </nav>
        <div className="shell-actions">
          <AskTeacherButton arcade={arcade} index={index} />
          <button type="button" className="theme-button" aria-label={dark ? '切换浅色主题' : '切换深色主题'}
            title={dark ? '切换浅色主题' : '切换深色主题'} onClick={() => void update(draft => {
              draft.settings.theme = draft.settings.theme === 'dark' ? 'light' : 'dark';
            })}><ThemeIcon dark={dark} /></button>
        </div>
      </div>
    </header>
    <main id="main-content" className={`page-shell page-${pageId || 'home'}`} tabIndex={-1}>
      {!arcadeExam && storageError && pageId !== 'mistakes' && <aside className="status-message storage-warning" role="alert">
        {storageError} <a href="#/mistakes/data">去导出当前存档</a>
      </aside>}
      {arcadeExam ? <section className="empty-state">
        <h1>计时模考进行中</h1>
        <a className="button button-primary" href={arcadeExam.href}>回到考场</a>
      </section> : selectedPage ? <Suspense fallback={<p role="status">正在打开{selectedPage.title}…</p>}>
        <Component {...props} />
      </Suspense> : <section className="empty-state">
        <h1>找不到这一页</h1><a className="button" href="#/">回学习驾驶舱</a>
      </section>}
    </main>
    <TutorPanel />
  </TutorProvider>;
}

export default function App() {
  const { data: index, error, retry } = usePack<StudyIndex>('index');
  if (index) return <StudyRoom index={index} />;
  return <main className="page-shell" id="main-content">
    <h1>考研自习室</h1>
    {error ? <div className="empty-state" role="alert"><p>{error}</p><button type="button" onClick={retry}>重试</button></div>
      : <p role="status">正在打开教材目录…</p>}
  </main>;
}
