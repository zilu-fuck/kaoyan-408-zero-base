import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { exactInventory, hash, loadSources, manifest, readDocuments, sourceRoot } from './content/source.mjs';

function runPython(executable, args) {
  const result = spawnSync(executable, args, { cwd: sourceRoot, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${args.at(-1)} 退出码 ${result.status ?? result.signal}`);
}

try {
  exactInventory();
  const { documents, packId } = readDocuments(loadSources());
  console.log(`PASS ${documents.length} Markdown documents, ${documents.reduce((n, doc) => n + Buffer.byteLength(doc.raw), 0)} bytes`);
  console.log(`PASS source set SHA-256 ${packId}`);
  for (const { path, sha256 } of manifest.validators) {
    const digest = hash(readFileSync(resolve(sourceRoot, path)));
    if (digest !== sha256) throw new Error(`${path}：SHA-256 不符 ${digest}`);
    console.log(`PASS ${path} SHA-256 ${digest}`);
  }
  const python = process.env.PACK_PYTHON || 'python';
  runPython(python, ['-B', '-c', 'import sys, sympy; print("Python {} / SymPy {} ({})".format(sys.version.split()[0], sympy.__version__, sys.executable))']);
  for (const { path } of manifest.validators) {
    runPython(python, ['-B', resolve(sourceRoot, path)]);
    console.log(`PASS ${path} exit 0`);
  }
  readDocuments(loadSources());
  for (const { path, sha256 } of manifest.validators) {
    if (hash(readFileSync(resolve(sourceRoot, path))) !== sha256) throw new Error(`${path}：校验后 SHA-256 不符`);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
