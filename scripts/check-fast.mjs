/**
 * Gate local rápido em paralelo (sem enfraquecer nenhuma verificação):
 * roda simultaneamente `pwa:check`, `lint` (com `.eslintcache`), `format:check`
 * (com `.cache/prettier`), `tsc` incremental (`jsconfig.json` + `jsconfig.check.json`)
 * e `unittest` Python, eliminando a fila serial de processos no desenvolvimento local.
 */
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const nodeBin = process.execPath;
const eslintBin = join(ROOT, 'node_modules', 'eslint', 'bin', 'eslint.js');
const prettierBin = join(ROOT, 'node_modules', 'prettier', 'bin', 'prettier.cjs');
const tscBin = join(ROOT, 'node_modules', 'typescript', 'lib', 'tsc.js');
const pythonCmd = process.platform === 'win32' ? 'python' : 'python3';

/** @type {{ name: string, cmd: string, args: string[] }[]} */
const GATES = [
  {
    name: 'pwa:check',
    cmd: nodeBin,
    args: ['scripts/build-pwa.mjs', '--check'],
  },
  {
    name: 'lint (eslint --cache)',
    cmd: nodeBin,
    args: [
      eslintBin,
      '--cache',
      '--cache-location',
      '.eslintcache',
      'js',
      'scripts',
      'test',
      'sw.js',
      '--max-warnings',
      '0',
    ],
  },
  {
    name: 'format:check (prettier --cache)',
    cmd: nodeBin,
    args: [
      prettierBin,
      '--cache',
      '--cache-location',
      '.cache/prettier',
      '--check',
      'js/**/*.js',
      'scripts/**/*.mjs',
      'test/**/*.js',
      'sw.js',
      '*.json',
      'eslint.config.js',
    ],
  },
  {
    name: 'typecheck:domain+ui',
    cmd: nodeBin,
    args: [tscBin, '-p', 'jsconfig.json', '--noEmit'],
  },
  {
    name: 'typecheck:checkJs',
    cmd: nodeBin,
    args: [tscBin, '-p', 'jsconfig.check.json', '--noEmit'],
  },
  {
    name: 'test:py',
    cmd: pythonCmd,
    args: ['-m', 'unittest', 'discover', '-s', 'test/python', '-p', 'test_*.py'],
  },
];

/**
 * @param {{ name: string, cmd: string, args: string[] }} gate
 * @returns {Promise<{ name: string, code: number, ms: number, output: string }>}
 */
function runGate(gate) {
  const started = performance.now();
  return new Promise((resolve) => {
    const child = spawn(gate.cmd, gate.args, {
      cwd: ROOT,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
    });
    /** @type {Buffer[]} */
    const chunks = [];
    child.stdout.on('data', (d) => chunks.push(Buffer.from(d)));
    child.stderr.on('data', (d) => chunks.push(Buffer.from(d)));
    child.on('error', (err) => {
      resolve({
        name: gate.name,
        code: 1,
        ms: Math.round(performance.now() - started),
        output: err.message,
      });
    });
    child.on('close', (code) => {
      resolve({
        name: gate.name,
        code: code ?? 1,
        ms: Math.round(performance.now() - started),
        output: Buffer.concat(chunks).toString('utf8').trim(),
      });
    });
  });
}

const totalStart = performance.now();
const results = await Promise.all(GATES.map(runGate));
const totalSec = ((performance.now() - totalStart) / 1000).toFixed(2);

let failed = 0;
for (const r of results) {
  const status = r.code === 0 ? 'OK' : 'FAIL';
  console.log(
    `[check:fast] ${status.padEnd(4)} | ${(r.ms / 1000).toFixed(2).padStart(6)}s | ${r.name}`
  );
  if (r.code !== 0) {
    failed += 1;
    if (r.output) console.error(r.output);
  }
}

if (failed > 0) {
  console.error(`[check:fast] FALHOU (${failed}/${results.length} gates) em ${totalSec}s`);
  process.exit(1);
}
console.log(`[check:fast] TODOS OS ${results.length} GATES OK em ${totalSec}s`);
