import { useEffect, useMemo, useRef } from 'react';
import type { MouseEvent, ReactNode } from 'react';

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
  return <Tag className={['source-html', className].filter(Boolean).join(' ')} lang={lang}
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

export const stepLabels = {
  brief: '一句话先读懂',
  examWeight: '考试怎么考',
  steps: '公式与步骤',
  example: '例题与避坑',
} as const;

export type LessonStep = keyof typeof stepLabels;

export function FourStepLesson({ intro, sections }: { intro?: ReactNode; sections: Record<LessonStep, ReactNode> }) {
  const steps = Object.keys(stepLabels) as LessonStep[];
  return <div className="stack four-steps">
    {intro}
    {steps.map((step, index) => <section className={`card step-card step-${step}`} key={step}>
      <h2><span className="step-number" aria-hidden="true">{index + 1}</span>{stepLabels[step]}</h2>
      {sections[step]}
    </section>)}
  </div>;
}
