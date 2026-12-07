import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { appRoot, exactInventory, hash, loadSources, manifest, readDocuments, sourceRoot } from './content/source.mjs';

async function runPython(executable, args, env, retryWindowsCleanup = false) {
  const stdio = retryWindowsCleanup ? ['ignore', 'inherit', 'pipe'] : 'inherit';
  for (let attempt = 0; ; attempt++) {
    const result = spawnSync(executable, args, { cwd: sourceRoot, stdio, env });
    if (result.error) throw result.error;
    if (result.stderr?.length) process.stderr.write(result.stderr);
    if (result.status === 0) return;
    // Windows can keep the compiled C fixture open briefly after it exits.
    const temporaryExeLocked = retryWindowsCleanup && /\[WinError 32\].*verify408_algorithm_.*exercise\.exe/u.test(result.stderr.toString());
    if (!temporaryExeLocked || attempt === 2) throw new Error(args.at(-1) + ' 退出码 ' + (result.status ?? result.signal));
    console.log('RETRY verify_408_pack.py: Windows still holds the temporary MSVC executable');
    await delay(250 * (attempt + 1));
  }
}

try {
  exactInventory();
  const { documents, legacySetHash, packId } = readDocuments(loadSources());
  const csCount = documents.filter(doc => doc.scope === 'cs').length;
  console.log(`PASS ${documents.length} Markdown documents (${documents.length - csCount} math/English + ${csCount} 408), ${documents.reduce((n, doc) => n + Buffer.byteLength(doc.raw), 0)} bytes`);
  console.log(`PASS original 32-document source set SHA-256 ${legacySetHash}`);
  console.log(`PASS source set SHA-256 ${packId}`);
  for (const { path, sha256 } of manifest.validators) {
    const digest = hash(readFileSync(resolve(sourceRoot, path)));
    if (digest !== sha256) throw new Error(`${path}：SHA-256 不符 ${digest}`);
    console.log(`PASS ${path} SHA-256 ${digest}`);
  }
  const python = process.env.PACK_PYTHON || 'python';
  const scratch = resolve(appRoot, 'generated/source-check');
  mkdirSync(scratch, { recursive: true });
  const env = { ...process.env, TMP: scratch, TEMP: scratch, TMPDIR: scratch };
  await runPython(python, ['-B', '-c', 'import sys, sympy; print("Python {} / SymPy {} ({})".format(sys.version.split()[0], sympy.__version__, sys.executable))'], env);
  for (const { path } of manifest.validators) {
    const retryWindowsCleanup = process.platform === 'win32' && path === 'scripts/verify_408_pack.py';
    await runPython(python, ['-B', resolve(sourceRoot, path)], env, retryWindowsCleanup);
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
