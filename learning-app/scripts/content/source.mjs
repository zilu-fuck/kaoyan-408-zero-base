import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, relative, sep } from 'node:path';

export const appRoot = fileURLToPath(new URL('../../', import.meta.url));
export const sourceRoot = resolve(appRoot, '..');
export const manifest = JSON.parse(readFileSync(resolve(appRoot, 'content/manifest.json'), 'utf8'));
export const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

export function loadSources() {
  return new Map(manifest.documents.map(({ id, path }) => [id, readFileSync(resolve(sourceRoot, path))]));
}

export function exactInventory() {
  const expected = manifest.documents.map(doc => doc.path).sort();
  const directories = readdirSync(sourceRoot, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && /^0[1-9]-/.test(entry.name));
  const actual = readdirSync(sourceRoot, { withFileTypes: true })
    .filter(entry => entry.isFile() && /^(?:README|00-.+)\.md$/i.test(entry.name))
    .map(entry => entry.name);
  function findMarkdown(folder) {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const full = resolve(folder, entry.name);
      if (entry.isDirectory()) findMarkdown(full);
      else if (/\.md$/i.test(entry.name)) actual.push(relative(sourceRoot, full).split(sep).join('/'));
    }
  }
  directories.forEach(dir => findMarkdown(resolve(sourceRoot, dir.name)));
  if (JSON.stringify(actual.sort()) !== JSON.stringify(expected)) {
    const missing = expected.filter(path => !actual.includes(path));
    const extra = actual.filter(path => !expected.includes(path));
    throw new Error(`原稿路径集合与清单不符（缺少 ${missing.join('、') || '无'}，多出 ${extra.join('、') || '无'}）`);
  }
}

export function sourceSetHash(documents) {
  const set = createHash('sha256');
  const sorted = documents.toSorted((a, b) => Buffer.compare(Buffer.from(a.path), Buffer.from(b.path)));
  for (const { path, sha256 } of sorted) {
    set.update(path, 'utf8').update(Buffer.from([0])).update(Buffer.from(sha256, 'hex'));
  }
  return set.digest('hex');
}

export function readDocuments(input, checkHashes = true) {
  if (input.size !== manifest.documents.length) throw new Error(`原稿必须恰好包含 ${manifest.documents.length} 份`);
  const documents = manifest.documents.map(item => {
    const value = input.get(item.id);
    if (value === undefined) throw new Error(`${item.path}：缺少原稿`);
    const bytes = typeof value === 'string' ? Buffer.from(value, 'utf8') : value;
    let raw;
    try {
      // Markdown is hashed and compiled as UTF-8 with LF line endings.
      // Only CRLF is canonicalized; all other bytes still affect integrity.
      raw = decoder.decode(bytes).replace(/\r\n/g, '\n');
    } catch (error) {
      throw new Error(`${item.path}：原稿并非有效的 UTF-8`, { cause: error });
    }
    const sha256 = hash(raw);
    if (checkHashes && sha256 !== item.sha256) throw new Error(`${item.path}：SHA-256 不符 ${sha256}`);
    return { ...item, raw, sha256 };
  });
  const legacySetHash = sourceSetHash(documents.filter(doc => doc.scope !== 'cs'));
  if (checkHashes && legacySetHash !== manifest.previousPackId) throw new Error(`原数英集合 SHA-256 不符 ${legacySetHash}`);
  const packId = sourceSetHash(documents);
  if (checkHashes && packId !== manifest.packId) throw new Error(`原稿集合 SHA-256 不符 ${packId}`);
  return { documents, legacySetHash, packId };
}
