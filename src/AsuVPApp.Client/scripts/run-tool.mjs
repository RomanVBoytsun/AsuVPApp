import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';

const clientRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const projectRoot = path.resolve(clientRoot, '../..');
const task = process.argv[2];
if (!['build', 'dev', 'test'].includes(task)) throw new Error('Expected build, dev or test.');
let drive;
let safeRoot = clientRoot;

// Vite treats # in a filesystem path as a URL fragment. A process-local SUBST
// alias exposes the same files with a safe path; no source copies are made.
if (process.platform === 'win32' && projectRoot.includes('#')) {
  for (const letter of 'ZYXWVUTSRQPONMLKJIHGFED') {
    if (existsSync(letter + ':/')) continue;
    try {
      execFileSync('subst.exe', [letter + ':', projectRoot], { stdio: 'pipe', windowsHide: true });
      drive = letter + ':';
      safeRoot = path.join(drive + '/', path.relative(projectRoot, clientRoot));
      break;
    } catch { /* An occupied or unavailable drive is left alone. */ }
  }
  if (!drive) throw new Error('No free drive letter for the temporary Vite path alias.');
}
function run(entry, args) {
  const result = spawnSync(process.execPath,
    ['--preserve-symlinks', '--preserve-symlinks-main', path.join(safeRoot, 'node_modules', entry), ...args],
    { cwd: safeRoot, stdio: 'inherit', windowsHide: true });
  if (result.error) throw result.error;
  return result.status ?? 1;
}
let status = 1;
try {
  if (task === 'build') {
    status = run('typescript/bin/tsc', ['-b']);
    if (status === 0) status = run('vite/bin/vite.js', ['build']);
  } else if (task === 'dev') status = run('vite/bin/vite.js', []);
  else status = run('vitest/vitest.mjs', ['run']);
} finally {
  if (drive) execFileSync('subst.exe', [drive, '/D'], { stdio: 'pipe', windowsHide: true });
}
process.exitCode = status;