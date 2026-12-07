import { hash } from './source.mjs';
import { requireAt } from './markdown.mjs';

const fragmentKinds = {
  thematicBreak: 'rule', blockquote: 'quote', tableRow: 'cell', tableCell: 'cell',
  inlineMath: 'math', text: 'inline', html: 'inline',
};

export function createRecords() {
  const fragments = new Map();
  const records = new Map();

  function fragment(source, start, end, kind = 'source', phase = 'reader', html) {
    requireAt(start >= 0 && end >= start && end <= source.raw.length, source, Math.max(start, 0), '片段区间无效');
    const id = source.id + '/' + phase + '.' + kind + '.' + start + '.' + end;
    const existing = fragments.get(id);
    if (existing) {
      if (html !== undefined && existing.html !== html) throw new Error('同一个原文片段生成了不同内容 ' + id);
      return id;
    }
    fragments.set(id, { id, doc: source.id, start, end, kind, phase, html: html ?? source.renderRange(start, end) });
    return id;
  }

  function nodeFragment(source, node, phase, renderAnchors = false) {
    const kind = fragmentKinds[node.type] ?? node.type;
    return fragment(source, node.position.start.offset, node.position.end.offset, kind, phase,
      source.renderNode(node, renderAnchors));
  }

  function document(source) {
    const tiles = [];
    let cursor = 0;
    for (const node of source.root.children) {
      const { start, end } = node.position;
      if (cursor < start.offset) tiles.push(fragment(source, cursor, start.offset, 'gap', 'reader', ''));
      tiles.push(nodeFragment(source, node, 'reader', true));
      cursor = end.offset;
    }
    if (cursor < source.raw.length) tiles.push(fragment(source, cursor, source.raw.length, 'gap', 'reader', ''));
    return { id: source.id, path: source.path, sha256: source.sha256, raw: source.raw, tiles };
  }

  function record(id, kind, scope, fields = {}, refs = {}, extra = {}) {
    if (records.has(id)) throw new Error('教学记录 ID 重复 ' + id);
    const result = { id, kind, scope, fields, refs, ...extra };
    records.set(id, result);
    return result;
  }

  function validate(documents) {
    const docs = new Map(documents.map(doc => [doc.id, doc]));
    for (const [id, part] of fragments) {
      const doc = docs.get(part.doc);
      if (!doc || part.end > doc.raw.length || part.start > part.end) throw new Error('片段越界 ' + id);
    }
    for (const doc of documents) {
      let cursor = 0;
      const bytes = [];
      for (const id of doc.tiles) {
        const part = fragments.get(id);
        if (part.doc !== doc.id || part.start !== cursor) throw new Error(doc.path + '：顶层片段没有无缝覆盖原稿');
        bytes.push(doc.raw.slice(part.start, part.end));
        cursor = part.end;
      }
      if (cursor !== doc.raw.length || hash(Buffer.from(bytes.join(''), 'utf8')) !== doc.sha256) {
        throw new Error(doc.path + '：片段拼接后的字节与原稿不符');
      }
    }
    for (const record of records.values()) {
      for (const id of Object.values(record.fields).flat()) {
        if (!fragments.has(id)) throw new Error(record.id + '：原文引用不存在 ' + id);
      }
      for (const id of Object.values(record.refs).flat()) {
        if (!records.has(id)) throw new Error(record.id + '：教学引用不存在 ' + id);
      }
      if (record.kind === 'question') {
        if (record.refs.owner?.length !== 1 || !record.fields.prompt?.length || !record.fields.answer?.length
            || !record.refs.remediate?.length) throw new Error(record.id + '：缺题面、答案、归属或补课链接');
        if (record.grade.method === 'letter' && !record.fields.optA?.length && !record.refs.bank?.length) {
          throw new Error(record.id + '：找不到选项');
        }
        if (record.refs.remediate.some(id => records.get(id)?.kind !== 'lesson')) {
          throw new Error(record.id + '：补课链接未指向课节');
        }
        for (const criterion of record.grade.criteria) {
          if (!fragments.has(criterion.textRef) || Math.max(...criterion.allowed2) !== criterion.max2) {
            throw new Error(record.id + '：采分项无原文或分值不符');
          }
        }
      }
    }
  }

  return { fragments, records, fragment, nodeFragment, document, record, validate };
}
