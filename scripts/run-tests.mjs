/**
 * Orquestrador determinístico de suítes `node:test` (unitárias vs. Playwright E2E)
 * com balanceamento LPT (Longest-Processing-Time) para sharding paralelo no CI.
 *
 * Garantia formal: a união disjunta de `--shard=1/N ... --shard=N/N` cobre 100%
 * dos arquivos de teste do modo selecionado, sem omissões nem duplicatas.
 */
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Pesos empíricos (segundos medidos no CI) das suítes E2E mais longas para
 * balanceamento LPT uniforme entre shards paralelos.
 * @type {Record<string, number>}
 */
export const E2E_SUITE_WEIGHTS_SEC = Object.freeze({
  'test/rust-server-e2e.test.js': 20,
  'test/pro-guide-flow.test.js': 104,
  'test/recovery-pwa-lease-2026-10-06.test.js': 85,
  'test/guide-flow-fluidity.test.js': 85,
  'test/recovery-ui-2026-10-06.test.js': 47,
  'test/recovery-ui-implementation-2026-10-06.test.js': 38,
  'test/wall-position-browser.test.js': 34,
  'test/i18n-screens.test.js': 27,
  'test/ux-navigation-browser.test.js': 26,
  'test/a11y-mobile-field.test.js': 24,
  'test/dialog-keyboard-browser.test.js': 23,
  'test/project-records-hierarchy-browser.test.js': 21,
  'test/pro-elevation-feedback-browser.test.js': 21,
  'test/a11y-lightbox-e2e.test.js': 20,
  'test/adversarial-audit-browser.test.js': 17,
  'test/aud-waves-browser-e2e.test.js': 16,
  'test/pwa-offline.test.js': 15,
  'test/pro-journey-browser.test.js': 13,
  'test/library-accessibility-browser.test.js': 13,
  'test/sink-collection-browser.test.js': 23,
  'test/scope-funnel.test.js': 12,
  'test/library-hierarchy-clarity-browser.test.js': 11,
  'test/capture-mode-flow.test.js': 20,
  'test/photo-completion-browser.test.js': 11,
  'test/collection-navigation-browser.test.js': 11,
  'test/intake-first-run.test.js': 10,
  'test/shared-elements-browser.test.js': 10,
  'test/laser-adapter-browser.test.js': 9,
  'test/help-browser.test.js': 9,
  'test/navigation-scroll-top-browser.test.js': 15,
  'test/measurement-photo-browser.test.js': 8,
  'test/measurement-photo-editor-ui.test.js': 8,
  'test/survey-projects-browser.test.js': 8,
  'test/field-photo-guidance-browser.test.js': 7,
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
  const src = readFileSync(filePath, 'utf8');
  return /\bfrom\s+['"]playwright['"]/.test(src);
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

  // Validação interna de completude: união exata sem perda ou duplicação
  const union = new Set(buckets.flatMap((b) => b.items));
  if (union.size !== files.length) {
    throw new Error(`Shard partition invariant violated: ${union.size} !== ${files.length}`);
  }

  return buckets[shardIndex - 1].items.sort((a, b) => a.localeCompare(b));
}

function parseArgValue(prefix) {
  const arg = process.argv.find((a) => a.startsWith(`${prefix}=`));
  return arg ? arg.slice(prefix.length + 1) : null;
}

function main() {
  const modeRaw = parseArgValue('--mode') || 'all';
  if (!['all', 'unit', 'e2e'].includes(modeRaw)) {
    console.error(`[run-tests] modo inválido: ${modeRaw}`);
    process.exit(1);
  }
  const mode = /** @type {'all' | 'unit' | 'e2e'} */ (modeRaw);
  const excludeRustE2e = process.argv.includes('--exclude-rust-e2e');
  const listOnly = process.argv.includes('--list');
  const shardSpec = parseArgValue('--shard');

  const allSelected = selectTests({ mode, excludeRustE2e });
  let targetFiles = allSelected;
  if (shardSpec) {
    const m = /^(\d+)\/(\d+)$/.exec(shardSpec);
    if (!m) {
      console.error(`[run-tests] formato --shard inválido (use K/N): ${shardSpec}`);
      process.exit(1);
    }
    targetFiles = shardFilesLpt(allSelected, Number(m[1]), Number(m[2]));
  }

  if (listOnly) {
    console.log(
      JSON.stringify(
        { mode, shard: shardSpec, count: targetFiles.length, files: targetFiles },
        null,
        2
      )
    );
    return;
  }

  if (targetFiles.length === 0) {
    console.log(
      `[run-tests] nenhum arquivo selecionado para mode=${mode} shard=${shardSpec || '1/1'}`
    );
    return;
  }

  const cpus = availableParallelism();
  const defaultConcurrency =
    mode === 'unit'
      ? Math.min(8, Math.max(4, cpus))
      : mode === 'e2e'
        ? Math.min(3, Math.max(2, Math.floor(cpus / 2) || 2))
        : 2;
  const concurrency = Math.max(
    1,
    Number(parseArgValue('--concurrency') || process.env.ASBUILDO_TEST_CONCURRENCY) ||
      defaultConcurrency
  );

  const nodeOpts = process.env.NODE_OPTIONS || '';
  const tunedNodeOpts = nodeOpts.includes('--max-old-space-size')
    ? nodeOpts
    : `${nodeOpts} --max-old-space-size=3072`.trim();

  console.log(
    `[run-tests] mode=${mode}${shardSpec ? ` shard=${shardSpec}` : ''} files=${targetFiles.length}/${allSelected.length} concurrency=${concurrency}`
  );

  const nodeArgs = [
    '--test',
    ...(mode === 'unit' ? ['--test-force-exit'] : []),
    `--test-concurrency=${concurrency}`,
    ...targetFiles,
  ];

  const res = spawnSync(process.execPath, nodeArgs, {
    cwd: ROOT,
    stdio: 'inherit',
    shell: false,
    env: {
      ...process.env,
      NODE_OPTIONS: tunedNodeOpts,
    },
  });
  process.exit(res.status ?? 1);
}

const isMain =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  main();
}
