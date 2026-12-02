/**
 * Orquestrador determinístico de suítes `node:test` (unitárias vs. Playwright E2E)
 * com balanceamento LPT (Longest-Processing-Time) para sharding paralelo no CI e
 * workers persistentes `--test-isolation=none` para suítes puras de domínio/Node
 * (eliminando ~170 cold-starts de subprocessos V8 e ~700 MB de dumps JSON no `c8`).
 *
 * Garantia formal: a união disjunta de `--shard=1/N ... --shard=N/N` cobre 100%
 * dos arquivos de teste do modo selecionado, sem omissões nem duplicatas.
 */
import { spawn, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Pesos empíricos (segundos medidos no GitHub Actions) das suítes E2E e unitárias
 * mais longas para balanceamento LPT uniforme entre shards/workers paralelos.
 * @type {Record<string, number>}
 */
export const E2E_SUITE_WEIGHTS_SEC = Object.freeze({
  'test/pro-guide-flow.test.js': 170,
  'test/guide-flow-fluidity.test.js': 145,
  'test/recovery-pwa-lease-2026-10-06.test.js': 145,
  'test/recovery-ui-2026-10-06.test.js': 113,
  'test/recovery-ui-implementation-2026-10-06.test.js': 100,
  'test/dialog-keyboard-browser.test.js': 74,
  'test/a11y-mobile-field.test.js': 68,
  'test/project-records-hierarchy-browser.test.js': 58,
  'test/aud-waves-browser-e2e.test.js': 55,
  'test/a11y-lightbox-e2e.test.js': 52,
  'test/wall-position-browser.test.js': 36,
  'test/navigation-scroll-top-browser.test.js': 35,
  'test/ux-navigation-browser.test.js': 30,
  'test/i18n-screens.test.js': 28,
  'test/hierarchy-ux-browser.test.js': 25,
  'test/measurement-guidance-browser.test.js': 25,
  'test/scope-funnel.test.js': 23,
  'test/sink-collection-browser.test.js': 23,
  'test/help-browser.test.js': 23,
  'test/pro-journey-browser.test.js': 22,
  'test/pro-elevation-feedback-browser.test.js': 21,
  'test/rust-server-e2e.test.js': 20,
  'test/capture-mode-flow.test.js': 20,
  'test/pro-focused-wall-browser.test.js': 20,
  'test/adversarial-audit-browser.test.js': 17,
  'test/measurement-photo-editor-ui.test.js': 17,
  'test/drawing-palette-browser.test.js': 18,
  'test/pwa-offline.test.js': 15,
  'test/photo-completion-browser.test.js': 15,
  'test/ai-session-switch-leak.test.js': 15,
  'test/photo-overlay-calibration-browser.test.js': 14,
  'test/intake-zero-friction.test.js': 14,
  'test/field-photo-guidance-browser.test.js': 13,
  'test/library-accessibility-browser.test.js': 13,
  'test/security-privacy-e2e.test.js': 13,
  'test/photo-overlay-export.test.js': 12,
  'test/heic-photo-browser.test.js': 12,
  'test/library-hierarchy-clarity-browser.test.js': 11,
  'test/collection-navigation-browser.test.js': 11,
  'test/photo-overlay-browser.test.js': 11,
  'test/intake-scope-modes-browser.test.js': 11,
  'test/recovery-operations-2026-10-06.test.js': 11,
  'test/intake-first-run.test.js': 10,
  'test/shared-elements-browser.test.js': 10,
  'test/laser-adapter-browser.test.js': 9,
  'test/measurement-photo-browser.test.js': 8,
  'test/survey-projects-browser.test.js': 8,
  // Pesos medidos das suítes unitárias mais densas
  'test/health-endpoint.test.js': 18,
  'test/mega-audit.test.js': 8,
  'test/ci-pipeline-contracts.test.js': 8,
  'test/xaiClient.test.js': 6,
  'test/dev-server-security.test.js': 4,
});

/**
 * @param {string} dir
 * @returns {string[]}
 */
export function listAllTestFiles(dir) {
  /** @type {string[]} */
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listAllTestFiles(full));
    else if (entry.name.endsWith('.test.js')) out.push(full);
  }
  return out.sort((a, b) => a.localeCompare(b));
}

/**
 * @param {string} filePath
 * @returns {boolean}
 */
export function isPlaywrightTestFile(filePath) {
  const src = readFileSync(filePath, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
  return /\b(?:from\s+['"]playwright['"]|(?:require|import)\s*\(\s*['"]playwright['"]\s*\))/.test(
    src
  );
}

/**
 * @param {{
 *   projectRoot?: string,
 *   mode?: 'all' | 'unit' | 'e2e',
 *   excludeRustE2e?: boolean,
 * }} [opts]
 * @returns {string[]} caminhos POSIX relativos à raiz
 */
export function selectTests({ projectRoot = ROOT, mode = 'all', excludeRustE2e = false } = {}) {
  const testDir = join(projectRoot, 'test');
  const all = listAllTestFiles(testDir);
  const filtered = all.filter((full) => {
    const rel = relative(projectRoot, full).split('\\').join('/');
    if (excludeRustE2e && rel === 'test/rust-server-e2e.test.js') return false;
    if (mode === 'all') return true;
    const isPw = isPlaywrightTestFile(full);
    return mode === 'e2e' ? isPw : !isPw;
  });
  return filtered.map((full) => relative(projectRoot, full).split('\\').join('/'));
}

/**
 * Particiona `files` em `totalShards` baldes disjuntos usando LPT determinístico.
 * @param {string[]} files
 * @param {number} shardIndex 1-based (`1..totalShards`)
 * @param {number} totalShards
 * @returns {string[]}
 */
export function shardFilesLpt(files, shardIndex, totalShards) {
  if (!Number.isInteger(totalShards) || totalShards < 1) {
    throw new Error(`Invalid totalShards: ${totalShards}`);
  }
  if (!Number.isInteger(shardIndex) || shardIndex < 1 || shardIndex > totalShards) {
    throw new Error(`Invalid shardIndex: ${shardIndex}/${totalShards}`);
  }
  if (totalShards === 1) return [...files];

  const weighted = [...files]
    .map((file) => ({
      file,
      weight: E2E_SUITE_WEIGHTS_SEC[file] ?? 6,
    }))
    .sort((a, b) => b.weight - a.weight || a.file.localeCompare(b.file));

  /** @type {{ load: number, items: string[] }[]} */
  const buckets = Array.from({ length: totalShards }, () => ({ load: 0, items: [] }));
  for (const entry of weighted) {
    let minIdx = 0;
    for (let i = 1; i < buckets.length; i += 1) {
      if (buckets[i].load < buckets[minIdx].load) minIdx = i;
    }
    buckets[minIdx].items.push(entry.file);
    buckets[minIdx].load += entry.weight;
  }

  const union = new Set(buckets.flatMap((b) => b.items));
  if (union.size !== files.length) {
    throw new Error(`Shard partition invariant violated: ${union.size} !== ${files.length}`);
  }

  return buckets[shardIndex - 1].items.sort((a, b) => a.localeCompare(b));
}

/**
 * Detecta dinamicamente no binário atual do Node a flag suportada para suprimir
 * isolamento de subprocesso por arquivo (`--test-isolation=none` no Node 23/24+,
 * `--experimental-test-isolation=none` no Node 22.x, ou fallback seguro no Node 20).
 * @returns {string | null}
 */
function detectNoIsolationFlag() {
  const probe = spawnSync(process.execPath, ['--help'], { encoding: 'utf8' });
  const help = `${probe.stdout || ''}${probe.stderr || ''}`;
  if (/(?:^|\s)--test-isolation\b/m.test(help)) return '--test-isolation=none';
  if (/(?:^|\s)--experimental-test-isolation\b/m.test(help)) {
    return '--experimental-test-isolation=none';
  }
  return null;
}

/**
 * Executa `files` distribuídos em `workerCount` processos V8 paralelos quando o
 * runtime suporta `test-isolation=none` (apenas `workerCount` dumps V8 no `c8`),
 * caindo automaticamente para `node --test` concorrente padrão quando não suportado.
 * @param {string[]} files
 * @param {{ workerCount: number, projectRoot?: string, env?: NodeJS.ProcessEnv }} opts
 * @returns {Promise<{ code: number, output: string }>}
 */
export async function runIsolatedWorkerPool(
  files,
  { workerCount, projectRoot = ROOT, env = process.env }
) {
  const isoFlag = detectNoIsolationFlag();
  if (!isoFlag) {
    const res = spawnSync(
      process.execPath,
      ['--test', '--test-force-exit', `--test-concurrency=${Math.max(2, workerCount)}`, ...files],
      {
        cwd: projectRoot,
        encoding: 'utf8',
        shell: false,
        env,
        maxBuffer: 32 * 1024 * 1024,
      }
    );
    return {
      code: res.status ?? 1,
      output: `${res.stdout || ''}${res.stderr || ''}`,
    };
  }

  const actualWorkers = Math.max(1, Math.min(workerCount, files.length));
  const buckets = Array.from({ length: actualWorkers }, (_, idx) =>
    shardFilesLpt(files, idx + 1, actualWorkers)
  ).filter((b) => b.length > 0);

  const results = await Promise.all(
    buckets.map(
      (bucket) =>
        new Promise((done) => {
          const child = spawn(
            process.execPath,
            ['--test', isoFlag, '--test-force-exit', ...bucket],
            {
              cwd: projectRoot,
              shell: false,
              stdio: ['ignore', 'pipe', 'pipe'],
              env,
            }
          );
          /** @type {Buffer[]} */
          const chunks = [];
          child.stdout.on('data', (d) => chunks.push(Buffer.from(d)));
          child.stderr.on('data', (d) => chunks.push(Buffer.from(d)));
          child.on('error', (err) => {
            done({ code: 1, output: err.message });
          });
          child.on('close', (code) => {
            done({ code: code ?? 1, output: Buffer.concat(chunks).toString('utf8') });
          });
        })
    )
  );

  let exitCode = 0;
  for (const r of results) {
    if (r.code !== 0 && exitCode === 0) exitCode = r.code;
  }
  return {
    code: exitCode,
    output: results.map((r) => r.output).join('\n'),
  };
}

function parseArgValue(prefix) {
  const arg = process.argv.find((a) => a.startsWith(`${prefix}=`));
  return arg ? arg.slice(prefix.length + 1) : null;
}

async function main() {
  const modeRaw = parseArgValue('--mode') || 'all';
  if (!['all', 'unit', 'e2e', 'unit-pool'].includes(modeRaw)) {
    console.error(`[run-tests] modo inválido: ${modeRaw}`);
    process.exitCode = 1;
    return;
  }
  const excludeRustE2e = process.argv.includes('--exclude-rust-e2e');
  const listOnly = process.argv.includes('--list');
  const shardSpec = parseArgValue('--shard');
  const explicitFiles = process.argv.filter((a) => a.endsWith('.test.js'));

  const baseMode =
    modeRaw === 'unit-pool' ? 'unit' : /** @type {'all' | 'unit' | 'e2e'} */ (modeRaw);
  const allSelected = explicitFiles.length
    ? explicitFiles
    : selectTests({ mode: baseMode, excludeRustE2e });
  let targetFiles = allSelected;
  if (shardSpec) {
    const m = /^(\d+)\/(\d+)$/.exec(shardSpec);
    if (!m) {
      console.error(`[run-tests] formato --shard inválido (use K/N): ${shardSpec}`);
      process.exitCode = 1;
      return;
    }
    targetFiles = shardFilesLpt(allSelected, Number(m[1]), Number(m[2]));
  }

  if (listOnly) {
    console.log(
      JSON.stringify(
        { mode: modeRaw, shard: shardSpec, count: targetFiles.length, files: targetFiles },
        null,
        2
      )
    );
    return;
  }

  if (targetFiles.length === 0) {
    console.log(
      `[run-tests] nenhum arquivo selecionado para mode=${modeRaw} shard=${shardSpec || '1/1'}`
    );
    return;
  }

  const cpus = availableParallelism();
  const nodeOpts = process.env.NODE_OPTIONS || '';
  const tunedNodeOpts = nodeOpts.includes('--max-old-space-size')
    ? nodeOpts
    : `${nodeOpts} --max-old-space-size=3072`.trim();
  const childEnv = {
    ...process.env,
    NODE_OPTIONS: tunedNodeOpts,
  };

  if (modeRaw === 'unit' || modeRaw === 'unit-pool') {
    const workers = Math.max(
      1,
      Number(parseArgValue('--concurrency') || process.env.ASBUILDO_UNIT_WORKERS) ||
        Math.min(4, Math.max(2, cpus))
    );
    console.log(
      `[run-tests] mode=${modeRaw} files=${targetFiles.length} workers=${Math.min(workers, targetFiles.length)} (isolation=none)`
    );
    const poolRes = await runIsolatedWorkerPool(targetFiles, {
      workerCount: workers,
      projectRoot: ROOT,
      env: childEnv,
    });
    if (poolRes.code !== 0 || modeRaw === 'unit') {
      process.stdout.write(poolRes.output);
    }
    process.exitCode = poolRes.code;
    return;
  }

  const defaultConcurrency = modeRaw === 'e2e' ? 2 : 2;
  const concurrency = Math.max(
    1,
    Number(parseArgValue('--concurrency') || process.env.ASBUILDO_TEST_CONCURRENCY) ||
      defaultConcurrency
  );

  console.log(
    `[run-tests] mode=${modeRaw}${shardSpec ? ` shard=${shardSpec}` : ''} files=${targetFiles.length}/${allSelected.length} concurrency=${concurrency}`
  );

  const res = spawnSync(
    process.execPath,
    ['--test', `--test-concurrency=${concurrency}`, ...targetFiles],
    {
      cwd: ROOT,
      stdio: 'inherit',
      shell: false,
      env: childEnv,
    }
  );
  process.exitCode = res.status ?? 1;
}

const isMain =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMain) {
  main();
}
