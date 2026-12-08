import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import katex from 'katex';
import type { PhrasingContent, RootContent } from 'mdast';
import remarkMath from 'remark-math';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { formatHandwrittenTex } from '../../scripts/content/handwritten-tex.mjs';
import { observeWideMath } from '../reader/math-layout';
import { safeTutorHref } from './links';
import type { TutorLink, TutorReference } from './types';

const markdown = unified().use(remarkParse).use(remarkMath).freeze();

function Formula({ value, block = false }: { value: string; block?: boolean }) {
  const target = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const element = target.current;
    if (!element) return;
    try {
      katex.render(formatHandwrittenTex(value, { displayMode: block }), element, {
        displayMode: block,
        trust: false,
        throwOnError: true,
        strict: 'ignore',
        maxExpand: 500,
        maxSize: 24,
      });
      if (!block) return observeWideMath(element);
    } catch {
      element.textContent = value;
    }
  }, [value, block]);
  const capture = (element: HTMLElement | null) => { target.current = element; };
  return block ? <div ref={capture} className="tutor-math tutor-math-block" /> : <span ref={capture} className="tutor-math" />;
}

type FollowLink = () => void;

// The Markdown parser already isolates links, code and explicit math. In ordinary
// text, only compact fractions with an unmistakable denominator enter the TeX path.
const bareFractions = /(?<![\w.\/\\])(?:[a-z][\w+.-]*:\/\/|www\.|#\/|\.{1,2}\/|\/[a-z])[^\s<>"'，。！？、；]+|(?<![\w.\/\\^{}])(?<numerator>-?(?:\d+(?:\.\d+)?|[a-z](?=\/[\[(])))\//giu;

function denominatorLength(text: string) {
  const number = /^-?\d+(?:\.\d+)?/u.exec(text);
  if (number) return number[0].length;
  if (text[0] !== '(' && text[0] !== '[') return 0;
  const closers: string[] = [];
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '(' || char === '[') closers.push(char === '(' ? ')' : ']');
    else if (char === ')' || char === ']') {
      if (char !== closers.pop()) return 0;
      if (closers.length === 0) return index + 1;
    } else if (!/[a-z\d.+*/^_·\- \t]/iu.test(char)) return 0;
  }
  return 0;
}

function textWithFractions(value: string): ReactNode {
  if (!value.includes('/')) return value;
  const parts: ReactNode[] = [];
  let copied = 0;
  for (const match of value.matchAll(bareFractions)) {
    if (!match.groups?.numerator || match.index < copied) continue;
    const start = match.index;
    const afterSlash = start + match[0].length;
    const length = denominatorLength(value.slice(afterSlash, afterSlash + 160));
    if (!length) continue;
    const end = afterSlash + length;
    if (/^(?:[\w/\\[(^{}]|\.\w|\s*(?:年|月|日|号|题|页))/u.test(value.slice(end, end + 12))) continue;
    if (/(?:日期|时间|今天|明天|昨天|考试日|date)\s*[：:]?\s*$/iu.test(value.slice(Math.max(0, start - 12), start))) continue;
    if (/^(?:19|20)\d{2}\/(?:0?[1-9]|1[0-2])$/u.test(value.slice(start, end))) continue;

    parts.push(value.slice(copied, start), <Formula key={start} value={value.slice(start, end)} />);
    copied = end;
  }
  return copied ? [...parts, value.slice(copied)] : value;
}

function phrase(node: PhrasingContent, key: number, follow?: FollowLink, allowBare = true): ReactNode {
  switch (node.type) {
    case 'text': return allowBare ? textWithFractions(node.value) : node.value;
    case 'html': return node.value;
    case 'inlineCode': return <code key={key}>{node.value}</code>;
    case 'inlineMath': return <Formula key={key} value={node.value} />;
    case 'strong': return <strong key={key}>{node.children.map((child, index) => phrase(child, index, follow, allowBare))}</strong>;
    case 'emphasis': return <em key={key}>{node.children.map((child, index) => phrase(child, index, follow, allowBare))}</em>;
    case 'break': return <br key={key} />;
    case 'link': {
      const content = node.children.map((child, index) => phrase(child, index, follow, false));
      return follow && safeTutorHref(node.url) ? <a key={key} href={node.url} onClick={follow}>{content}</a> : <span key={key}>{content}</span>;
    }
    case 'linkReference': return <span key={key}>{node.children.map((child, index) => phrase(child, index, follow, false))}</span>;
    case 'image':
    case 'imageReference': return node.alt;
    default: return null;
  }
}

function block(node: RootContent, key: number, follow: FollowLink): ReactNode {
  switch (node.type) {
    case 'paragraph': return <p key={key}>{node.children.map((child, index) => phrase(child, index, follow))}</p>;
    case 'heading': return <h3 key={key}>{node.children.map((child, index) => phrase(child, index, follow))}</h3>;
    case 'math': return <Formula key={key} value={node.value} block />;
    case 'code': return <pre key={key}><code>{node.value}</code></pre>;
    case 'blockquote': return <blockquote key={key}>{node.children.map((child, index) => block(child, index, follow))}</blockquote>;
    case 'list': {
      const items = node.children.map((item, index) => <li key={index}>
        {item.children.map((child, childIndex) => block(child, childIndex, follow))}
      </li>);
      return node.ordered ? <ol key={key} start={node.start ?? undefined}>{items}</ol> : <ul key={key}>{items}</ul>;
    }
    case 'thematicBreak': return <hr key={key} />;
    case 'html': return <p key={key}>{node.value}</p>;
    default: return null;
  }
}

export function TutorReplyInline({ reply }: { reply: string }) {
  const children = useMemo(() => markdown.parse(reply).children, [reply]);
  if (children.length !== 1 || children[0].type !== 'paragraph') return <>{reply}</>;
  return <>{children[0].children.map((node, index) => phrase(node, index))}</>;
}

export function TutorReplyView({ reply, links, references, onFollow }: {
  reply: string; links?: TutorLink[]; references?: TutorReference[]; onFollow: FollowLink;
}) {
  const content = useMemo(() => markdown.parse(reply).children, [reply]);
  const localLinks = links?.filter(link => safeTutorHref(link.href));
  const sources = references?.filter(link => safeTutorHref(link.href));
  return <div className="tutor-reply">
    {content.map((node, index) => block(node, index, onFollow))}
    {Boolean(localLinks?.length) && <nav className="tutor-reply-links" aria-label="老师推荐的学习链接">
      {localLinks?.map(link => <a key={`${link.href}/${link.label}`} href={link.href} onClick={onFollow}>
        <span><strong>{link.label}</strong>{link.description && <small>{link.description}</small>}</span>
        <span aria-hidden="true">→</span>
      </a>)}
    </nav>}
    {Boolean(sources?.length) && <nav className="tutor-references" aria-label="参考教材">
      <h3>参考教材</h3>
      {sources?.map(source => <a key={source.id} href={source.href} onClick={onFollow}>
        <span><strong>{source.title}</strong>{source.subtitle && <small>{source.subtitle}</small>}</span>
        <span aria-hidden="true">↗</span>
      </a>)}
    </nav>}
  </div>;
}
