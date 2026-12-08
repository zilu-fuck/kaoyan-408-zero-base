import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { standaloneLessonLabel } from './lesson-groups';
import type { LessonBlock, LessonGroup } from './lesson-groups';
import { observeWideMath } from './math-layout';

type SourceHtmlProps = {
  html?: string;
  className?: string;
  lang?: string;
  inline?: boolean;
  quote?: string;
  activeQuestion?: string;
  onQuestion?: (id: string) => void;
};

function sameQuestion(marker: string, question: string) {
  return marker === question || question.endsWith(`.q${marker.toLowerCase().replace(/^q/, '')}`);
}

function annotateQuote(content: DocumentFragment, quote: string) {
  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
  const spans: { node: Text; start: number; end: number }[] = [];
  const chars: string[] = [];
  const offsets: number[] = [];
  let cursor = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    const start = cursor;
    for (const letter of text.data) {
      if (!/\s/u.test(letter) || chars.at(-1) !== ' ') {
        chars.push(/\s/u.test(letter) ? ' ' : letter);
        for (let index = 0; index < letter.length; index += 1) offsets.push(cursor + index);
      }
      cursor += letter.length;
    }
    spans.push({ node: text, start, end: cursor });
  }

  const snippet = quote.trim().replace(/^[“"‘']|[”"’']$/gu, '').replace(/\s+/gu, ' ');
  if (!snippet) return;
  const start = chars.join('').indexOf(snippet);
  if (start < 0) return;
  const from = offsets[start];
  const to = offsets[start + snippet.length - 1] + 1;

  for (const span of spans) {
    if (span.end <= from || span.start >= to) continue;
    const first = Math.max(from - span.start, 0);
    const last = Math.min(to - span.start, span.node.length);
    const selected = span.node.splitText(first);
    selected.splitText(last - first);
    const mark = document.createElement('mark');
    selected.replaceWith(mark);
    mark.append(selected);
  }
}

function prepareHtml(html: string, quote?: string, activeQuestion?: string) {
  const marked = html.replace(/【(仅英[一二]|仅数一|英一\/英二通用|数一\/数二通用)】/gu, '<span class="curriculum-label">【$1】</span>');
  if (!quote && !activeQuestion && !marked.includes('<table') && !marked.includes('<pre')) return marked;
  const template = document.createElement('template');
  template.innerHTML = marked;

  for (const table of template.content.querySelectorAll('table')) {
    if (table.parentElement?.matches('.table-scroll,.table-wrap,.source-table')) continue;
    const wrap = document.createElement('div');
    wrap.className = 'table-scroll';
    wrap.tabIndex = 0;
    wrap.setAttribute('role', 'region');
    wrap.setAttribute('aria-label', '表格，可横向滚动');
    table.replaceWith(wrap);
    wrap.append(table);
  }
  for (const pre of template.content.querySelectorAll('pre')) {
    pre.tabIndex = 0;
  }
  if (quote) annotateQuote(template.content, quote);
  if (activeQuestion) {
    for (const element of template.content.querySelectorAll<HTMLElement>('[data-question]')) {
      if (element.dataset.question && sameQuestion(element.dataset.question, activeQuestion)) {
        element.classList.add('active');
        element.setAttribute('aria-current', 'true');
      }
    }
  }
  return template.innerHTML;
}

/** Render only the source compiler's escaped HTML and KaTeX output. */
export function SourceHtml({ html = '', className, lang, inline, quote, activeQuestion, onQuestion }: SourceHtmlProps) {
  const rendered = useMemo(() => prepareHtml(html, quote, activeQuestion), [html, quote, activeQuestion]);
  const root = useRef<HTMLElement | null>(null);
  const capture = useCallback((element: HTMLElement | null) => { root.current = element; }, []);
  useLayoutEffect(() => {
    if (root.current && rendered.includes('class="katex"')) return observeWideMath(root.current);
  }, [rendered, inline]);
  if (!rendered) return null;
  const Tag = inline ? 'span' : 'div';
  function followQuestion(event: MouseEvent<HTMLElement>) {
    const target = event.target;
    if (!(target instanceof Element) || !onQuestion) return;
    const id = target.closest<HTMLElement>('[data-question]')?.dataset.question;
    if (!id) return;
    event.preventDefault();
    onQuestion(id);
  }
  return <Tag ref={capture} className={['source-html', className].filter(Boolean).join(' ')} lang={lang}
    onClick={onQuestion ? followQuestion : undefined} dangerouslySetInnerHTML={{ __html: rendered }} />;
}

export type SourceParagraph = { id: string; label: string; html: string };
export type SourcePassage = { id: string; title: string; html: string; paragraphs: SourceParagraph[] };
type Translation = { id: string; paragraphs: { id: string; label: string; en: string; zh: string }[] };
type Location = { paragraph: string; quote?: string; html?: string };

type PassageProps = {
  passage: SourcePassage;
  translation?: Translation;
  location?: Location;
  activeQuestion?: string;
  onQuestion?: (id: string) => void;
};

function isParagraph(paragraph: { id: string; label: string }, reference?: string) {
  if (!reference) return false;
  return paragraph.id === reference || paragraph.label.toLowerCase() === reference.toLowerCase() ||
    paragraph.id.endsWith(`.${reference.toLowerCase()}`);
}

export function PassageReader({ passage, translation, location, activeQuestion, onQuestion }: PassageProps) {
  const target = useRef<HTMLDivElement>(null);
  const section = useRef<HTMLElement>(null);
  const located = passage.paragraphs.find(paragraph => isParagraph(paragraph, location?.paragraph));
  const label = located?.label.match(/^P(\d+)$/iu)?.[1];

  function locate() {
    const element = target.current;
    if (!element) return;
    element.focus({ preventScroll: true });
    element.scrollIntoView({ block: 'center' });
  }

  useEffect(() => {
    const active = section.current?.querySelector<HTMLElement>('[data-question].active');
    if (!active) return;
    active.closest('.reading-paragraph')?.classList.add('active-question');
    return () => active.closest('.reading-paragraph')?.classList.remove('active-question');
  }, [activeQuestion, passage.id]);

  return <section className="reading-passage" ref={section} aria-label={passage.title || '阅读材料'}>
    {passage.title && <h2>{passage.title}</h2>}
    {located && <button type="button" className="reading-location no-print" onClick={locate}>
      {label ? `回原文第 ${label} 段` : `回原文 ${located.label}`}
    </button>}
    <SourceHtml html={passage.html} lang="en" activeQuestion={activeQuestion} onQuestion={onQuestion} />
    {passage.paragraphs.map(paragraph => {
      const selected = located?.id === paragraph.id;
      const pair = translation?.paragraphs.find(item => item.id === paragraph.id || isParagraph(item, paragraph.label));
      return <div key={paragraph.id} id={paragraph.id} ref={selected ? target : undefined}
        tabIndex={selected ? -1 : undefined} className={`reading-paragraph${selected ? ' active' : ''}`}>
        <span className="paragraph-number">{paragraph.label}</span>
        <div className="parallel-text">
          <SourceHtml html={paragraph.html} lang="en" quote={selected ? location?.quote : undefined}
            activeQuestion={activeQuestion} onQuestion={onQuestion} />
          {pair && <div className="translation-text">
            {pair.en && pair.en !== paragraph.html && <SourceHtml html={pair.en} lang="en" />}
            <SourceHtml html={pair.zh} />
          </div>}
        </div>
      </div>;
    })}
    <SourceHtml html={location?.html} className="muted reading-note" />
  </section>;
}

export function ReadingModeControl({ full, onChange }: { full: boolean; onChange: (full: boolean) => void }) {
  return <div className="reading-mode no-print" role="group" aria-label="讲义阅读方式">
    <button type="button" aria-pressed={!full} onClick={() => onChange(false)}>一步步学</button>
    <button type="button" aria-pressed={full} onClick={() => onChange(true)}>全文展开</button>
  </div>;
}

function examSummary(html: string) {
  const template = document.createElement('template');
  template.innerHTML = html;
  template.content.querySelectorAll('.katex-html, annotation').forEach(node => node.remove());
  const text = (template.content.textContent ?? '').replace(/^\s*【[^】]+】/u, '').trim();
  return text.match(/^.*?[。！？]/u)?.[0] ?? text;
}

function groupId(index: number) { return `lesson-group-${index + 1}`; }

function revealLabel(groups: LessonGroup[], index: number) {
  const group = groups[index];
  switch (group.kind) {
    case 'steps': return index === 0 ? '看操作步骤' : `下一步：${group.label}`;
    case 'question': return '看例题题目';
    case 'example': return '看例题';
    case 'solution': {
      const number = groups.slice(0, index + 1).filter(item => item.kind === 'solution').length;
      return number === 1 ? '一步步看解答' : `看解答第 ${number} 步：${group.label}`;
    }
    case 'pitfalls': return '看避坑红线';
  }
}

function LessonReveal({ group, index, title, hidden, nativeFind, children }: {
  group: LessonGroup; index: number; title?: string; hidden: boolean; nativeFind: boolean; children: ReactNode;
}) {
  // React types the hidden attribute as a boolean, so preserve its third HTML state through the ref.
  const applyHidden = useCallback((element: HTMLDivElement | null) => {
    if (hidden) element?.setAttribute('hidden', nativeFind ? 'until-found' : '');
    else element?.removeAttribute('hidden');
  }, [hidden, nativeFind]);
  const step = group.kind === 'steps' ? 'steps' : 'example';
  return <div ref={applyHidden} id={groupId(index)} className={`lesson-reveal step-${step}`} data-lesson-group={group.kind}
    data-reveal-through={index + 1} tabIndex={-1} aria-label={group.label}>
    <div className="card step-card">
      {title && <h2>{title}</h2>}
      {children}
    </div>
  </div>;
}

export function FourStepLesson({ intro, exam, examHtml, brief, visuals, groups, revealed, full, nativeFind,
  renderBlock, onAdvance, onExpand }: {
  intro?: ReactNode; exam: ReactNode; examHtml: string; brief: ReactNode; visuals?: ReactNode;
  groups: LessonGroup[]; revealed: number; full: boolean; nativeFind: boolean;
  renderBlock: (block: LessonBlock) => ReactNode; onAdvance: (count: number) => void; onExpand: () => void;
}) {
  const summary = useMemo(() => examSummary(examHtml), [examHtml]);
  const firstExample = groups.findIndex(group => group.kind !== 'steps');
  const next = groups[revealed];
  const controls = !full && groups.length > 0 && <div className="lesson-progress no-print">
    <small role="status">已展开 {revealed} / {groups.length} 步</small>
    <div className="cluster">
      {next && <button type="button" className="button-primary" aria-expanded={false} aria-controls={groupId(revealed)}
        onClick={() => onAdvance(revealed + 1)}>{revealLabel(groups, revealed)} →</button>}
      {revealed > 0 && <button type="button" aria-expanded={true} aria-controls={groupId(revealed - 1)}
        onClick={() => onAdvance(revealed - 1)}>收起上一步</button>}
      {next && <button type="button" onClick={onExpand}>展开本节全部</button>}
    </div>
  </div>;
  return <div className="four-steps">
    <details className="lesson-exam step-examWeight" open={full}>
      <summary title="展开考情说明"><strong>考情</strong><span>{summary}</span></summary>
      <div className="lesson-exam-details">{exam}</div>
    </details>
    {intro}
    <section className="card step-card step-brief" id="lesson-brief" tabIndex={-1}>
      <h2>一句话先读懂</h2>{brief}
    </section>
    {revealed === 0 && controls}
    {visuals}
    <div className="lesson-sequence">
      {groups.map((group, index) => {
        const title = group.kind === 'steps' && index === 0 ? '公式与步骤'
          : index === firstExample ? '例题与避坑'
          : group.kind === 'pitfalls' && standaloneLessonLabel(group.blocks[0].html) !== '避坑' ? '避坑' : undefined;
        return <LessonReveal key={`${group.kind}-${group.blocks[0].line}`} group={group} index={index} title={title}
          hidden={!full && index >= revealed} nativeFind={nativeFind}>{group.blocks.map(renderBlock)}</LessonReveal>;
      })}
    </div>
    {revealed > 0 && controls}
  </div>;
}
