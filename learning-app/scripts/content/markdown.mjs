import { posix } from 'node:path';
import katex from 'katex';
import { unified } from 'unified';
import parse from 'remark-parse';
import gfm from 'remark-gfm';
import math from 'remark-math';
import { formatHandwrittenTex } from './handwritten-tex.mjs';
import { manifest } from './source.mjs';

const parser = unified().use(parse).use(gfm).use(math);
const documentByPath = new Map(manifest.documents.map(document => [document.path, document.id]));
const scriptPaths = new Set(manifest.validators.map(({ path }) => path));
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escape = (value) => String(value).replace(/[&<>"']/g, char => entities[char]);
export const textOf = node => node.value ?? node.children?.map(textOf).join('') ?? '';

export function searchTextOf(node) {
  if (node.type === 'math' || node.type === 'inlineMath') return '$' + node.value.trim() + '$';
  if (node.type === 'html' || node.type === 'definition') return '';
  if (node.type === 'break') return ' ';
  if (node.type === 'image' || node.type === 'imageReference') return node.alt ?? '';
  return node.value ?? node.children?.map(searchTextOf).join(node.type === 'tableRow' ? ' · ' : '') ?? '';
}

export function searchTextBlocks(raw) {
  function blocks(node) {
    if (node.type === 'table') return node.children.slice(1).map(searchTextOf);
    if (['root', 'list', 'listItem', 'blockquote'].includes(node.type)) return node.children.flatMap(blocks);
    return [searchTextOf(node)];
  }
  return blocks(parser.parse(raw)).map(value => value.replace(/\s+/gu, ' ').trim()).filter(Boolean);
}

export function requireAt(ok, source, offset, explanation) {
  if (!ok) throw new Error(source.path + ':' + source.lineAt(offset) + '：' + explanation);
}

function renderMath(value, displayMode, source, offset, mathCache) {
  const cacheKey = (displayMode ? 'display:' : 'inline:') + value;
  if (mathCache.has(cacheKey)) return mathCache.get(cacheKey);
  try {
    const tex = formatHandwrittenTex(value, { displayMode });
    const rendered = katex.renderToString(tex, {
      displayMode, throwOnError: true, trust: false, strict: 'ignore', output: 'htmlAndMathml',
    });
    // The offline tutor and other source consumers read the original TeX from the annotation.
    const output = tex === value ? rendered : rendered.replace(
      /(<annotation encoding="application\/x-tex">)[^<]*(<\/annotation>)/u,
      (_, start, end) => start + escape(value) + end,
    );
    mathCache.set(cacheKey, output);
    return output;
  } catch (error) {
    requireAt(false, source, offset, 'KaTeX 无法读出公式 ' + value + '。' + error.message);
  }
}

function localLink(url, source, offset, csLectureLinks) {
  if (/^[a-z][\w+.-]*:|^[\\/]/i.test(url)) return;
  const [encoded, fragment] = url.split('#', 2);
  const path = encoded ? posix.normalize(posix.join(posix.dirname(source.path), decodeURIComponent(encoded))) : source.path;
  const doc = documentByPath.get(path);
  if (doc) {
    const targets = csLectureLinks.get(doc);
    const lesson = fragment && targets?.get(decodeURIComponent(fragment));
    requireAt(!fragment || !targets || Boolean(lesson), source, offset, '408 讲义锚点无效 ' + url);
    if (lesson) return { lesson, href: '#/lectures/' + doc + '/' + lesson.id };
    return { href: '#/lectures/source/' + doc + (fragment ? '?anchor=' + encodeURIComponent(fragment) : '') };
  }
  if (scriptPaths.has(path)) return { href: './data/source/' + posix.basename(path) };
  requireAt(false, source, offset, '无法解析相对链接 ' + url);
}

function blockAttributes(source, offset) {
  return ' id="l' + source.lineAt(offset) + '" data-line="' + source.lineAt(offset) + '"';
}

function renderNode(node, source, base, mathCache, anchors = false) {
  const offset = base + (node.position?.start.offset ?? 0);
  const linked = anchors ? blockAttributes(source, offset) : '';
  const children = () => node.children?.map(child => renderNode(child, source, base, mathCache)).join('') ?? '';
  switch (node.type) {
    case 'text': return escape(node.value);
    case 'inlineCode': return '<code>' + escape(node.value) + '</code>';
    case 'inlineMath':
    case 'math': {
      const display = node.type === 'math';
      const value = renderMath(node.value, display, source, offset, mathCache);
      return display ? '<div class="math-scroll"' + linked + '>' + value + '</div>' : value;
    }
    case 'heading': {
      const tag = 'h' + node.depth;
      return '<' + tag + linked + '>' + children() + '</' + tag + '>';
    }
    case 'paragraph': return '<p' + linked + '>' + children() + '</p>';
    case 'strong': return '<strong>' + children() + '</strong>';
    case 'emphasis': return '<em>' + children() + '</em>';
    case 'delete': return '<del>' + children() + '</del>';
    case 'break': return '<br>';
    case 'thematicBreak': return '<hr' + linked + '>';
    case 'blockquote': return '<blockquote' + linked + '>' + children() + '</blockquote>';
    case 'code': {
      const language = source.scope === 'cs' && ['c', 'text'].includes(node.lang) ? ' class="language-' + node.lang + '"' : '';
      return '<pre' + linked + '><code' + language + '>' + escape(node.value) + '</code></pre>';
    }
    case 'list': {
      const tag = node.ordered ? 'ol' : 'ul';
      const start = node.ordered && node.start !== 1 ? ' start="' + node.start + '"' : '';
      return '<' + tag + linked + start + '>' + children() + '</' + tag + '>';
    }
    case 'listItem': return '<li>' + children() + '</li>';
    case 'table': {
      const rows = node.children.map((row, index) => {
        const attr = anchors && index ? blockAttributes(source, base + row.position.start.offset) : '';
        return '<tr' + attr + '>' + row.children.map((cell, column) => {
          const tag = index === 0 ? 'th' : 'td';
          const align = node.align?.[column];
          const cellAlign = align ? ' class="align-' + align + '"' : '';
          return '<' + tag + cellAlign + (index === 0 ? ' scope="col"' : '') + '>'
            + renderNode(cell, source, base, mathCache) + '</' + tag + '>';
        }).join('') + '</tr>';
      });
      return '<div class="table-scroll"' + linked + ' role="region" aria-label="原文表格" tabindex="0"><table><thead>'
        + rows[0] + '</thead><tbody>' + rows.slice(1).join('') + '</tbody></table></div>';
    }
    case 'tableCell': return children();
    case 'link': {
      const href = /^(?:https?:\/\/|mailto:)/i.test(node.url) ? node.url : source.localLink(node.url, offset)?.href;
      if (!href) return children();
      const external = /^https?:\/\//i.test(href);
      return '<a href="' + escape(href) + '"' + (external ? ' target="_blank" rel="noopener noreferrer"' : '') + '>'
        + children() + '</a>';
    }
    case 'html': return /^<\/?u>$/i.test(node.value) ? node.value.toLowerCase() : escape(node.value);
    case 'definition': return '';
    default: return children() || escape(node.value ?? '');
  }
}

function buildLines(raw) {
  const lines = [];
  const pattern = /([^\r\n]*)(\r\n|\n|\r|$)/g;
  for (const match of raw.matchAll(pattern)) {
    if (!match[0]) break;
    lines.push({ number: lines.length + 1, start: match.index, end: match.index + match[1].length, text: match[1] });
  }
  return lines;
}

export function sourceModel(document, mathCache, csLectureLinks = new Map()) {
  const { raw } = document;
  const lines = buildLines(raw);
  const root = parser.parse(raw);
  const source = {
    ...document, lines, root,
    localLink(url, offset) {
      return localLink(url, source, offset, csLectureLinks);
    },
    lineAt(offset) {
      let first = 0;
      let last = lines.length;
      while (first < last) {
        const middle = Math.floor((first + last) / 2);
        if (lines[middle].start <= offset) first = middle + 1;
        else last = middle;
      }
      return Math.max(first, 1);
    },
    offsetAt(line) {
      if (line === lines.length + 1) return raw.length;
      if (!lines[line - 1]) throw new Error(document.path + '：找不到第 ' + line + ' 行');
      return lines[line - 1].start;
    },
    renderNodes(nodes, anchors = false) {
      return nodes.map(node => renderNode(node, source, 0, mathCache, anchors)).join('');
    },
    renderNode(node, anchors = false) {
      return renderNode(node, source, 0, mathCache, anchors);
    },
    renderRange(start, end, anchors = false) {
      if (start >= end || !raw.slice(start, end).trim()) return '';
      const ast = parser.parse(raw.slice(start, end));
      return ast.children.map(node => renderNode(node, source, start, mathCache, anchors)).join('');
    },
    renderText(text, offset = 0) {
      return parser.parse(text).children.map(node => renderNode(node, source, offset, mathCache)).join('');
    },
    orderedSteps(start, end) {
      const tree = parser.parse(raw.slice(start, end));
      return tree.children.filter(node => node.type === 'list' && node.ordered)
        .flatMap(list => list.children.map((item, index) =>
          '<ol start="' + (list.start + index) + '">' + renderNode(item, source, start, mathCache) + '</ol>'));
    },
  };
  source.headings = root.children.filter(node => node.type === 'heading').map(node => ({
    node, depth: node.depth, title: textOf(node),
    start: node.position.start.offset, end: node.position.end.offset,
    line: node.position.start.line,
  }));
  source.title = source.headings[0]?.title ?? document.path;
  return source;
}

export function headingSections(source, callback) {
  return source.headings.filter(callback).map(heading => ({
    ...heading,
    until: source.headings.find(next => next.start > heading.start && next.depth <= heading.depth)?.start ?? source.raw.length,
  }));
}

export function sourceRange(source, start, end) {
  const text = source.raw.slice(start, end);
  const lead = text.length - text.trimStart().length;
  return { start: start + lead, end: Math.max(start + lead, start + text.trimEnd().length) };
}

export function lineMatches(source, pattern, start = 0, end = source.raw.length) {
  return source.lines.filter(line => line.start >= start && line.start < end).flatMap(line => {
    const match = line.text.match(pattern);
    return match ? [{ ...line, match }] : [];
  });
}

function backslashEscapes(text, index) {
  let end = index;
  while (end && text[end - 1] === '\\') end--;
  return (index - end) % 2 !== 0;
}

export function renderFormulas(source, mathCache) {
  const formulas = [];
  const fences = source.root.children.filter(node => node.type === 'code');
  let open = null;
  for (const { text, start, end } of source.lines) {
    if (fences.some(fence => start >= fence.position.start.offset && start < fence.position.end.offset)) continue;
    if (text.trim() === '$$') {
      if (!open) {
        open = { start: start + text.indexOf('$$'), contentStart: end };
      } else {
        const raw = source.raw.slice(open.contentStart, start).trim();
        formulas.push({ start: open.start, end: end, raw, display: true,
          html: renderMath(raw, true, source, open.start, mathCache) });
        open = null;
      }
      continue;
    }
    if (open) continue;
    const dollars = [...text.matchAll(/\$/g)].map(match => match.index).filter(index => !backslashEscapes(text, index));
    requireAt(dollars.length % 2 === 0, source, start, '行内公式的美元符号没有成对');
    for (let i = 0; i < dollars.length; i += 2) {
      const begin = dollars[i];
      const stop = dollars[i + 1];
      const raw = text.slice(begin + 1, stop);
      requireAt(Boolean(raw.trim()), source, start + begin, '空公式');
      formulas.push({ start: start + begin, end: start + stop + 1, raw, display: false,
        html: renderMath(raw, false, source, start + begin, mathCache) });
    }
  }
  requireAt(!open, source, open?.start ?? 0, '独立公式没有关闭');
  checkMathNodes(source, formulas);
  return formulas;
}

function checkMathNodes(source, formulas) {
  const found = new Map();
  function visit(node) {
    if (node.type === 'math' || node.type === 'inlineMath') found.set(node.position.start.offset, node);
    node.children?.forEach(visit);
  }
  visit(source.root);
  const normal = text => text.replace(/\r\n?/g, '\n').trim();
  for (const formula of formulas) {
    const node = found.get(formula.start);
    requireAt(node?.position.end.offset === formula.end && (node.type === 'math') === formula.display
      && normal(node.value) === normal(formula.raw), source, formula.start, 'Markdown 中的公式与原稿区间不符');
    found.delete(formula.start);
  }
  const unrecognized = found.keys().next();
  requireAt(unrecognized.done, source, unrecognized.value ?? 0, 'Markdown 识别了不符合原稿公式规则的内容');
}
