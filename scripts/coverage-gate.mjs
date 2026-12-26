/**
 * QA-01: coverage gate obrigatório com c8 (sem fallback por contagem de testes).
 *
 * Uso: node scripts/coverage-gate.mjs
 * Env: ASBUILDO_COVERAGE_LINES (default 85)
 *      ASBUILDO_COVERAGE_BRANCHES (default 65)
 *      ASBUILDO_COVERAGE_FUNCTIONS (default 80)
 *
 * Achado médio #12 da auditoria 2026-07-25: o gate acima só olha a MÉDIA
 * agregada de js/domain/**, então um módulo individual de risco (ex.:
 * xaiClient.js chegou a 39% branch) pode ficar muito abaixo sem que o gate
 * perceba, escondido atrás da média dos demais arquivos. Os limiares por
 * arquivo abaixo são deliberadamente mais permissivos que a média — o
 * objetivo não é replicar o mesmo padrão de qualidade por arquivo, e sim
 * pegar o caso extremo de um módulo praticamente sem cobertura de erro.
 * Env: ASBUILDO_COVERAGE_PERFILE_LINES (default 50)
 *      ASBUILDO_COVERAGE_PERFILE_BRANCHES (default 35)
 *      ASBUILDO_COVERAGE_PERFILE_FUNCTIONS (default 40)
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

/** @typedef {{ lines: number, branches: number, functions: number }} CoverageThresholds */

export const DEFAULT_THRESHOLDS = Object.freeze({
  lines: 85,
  branches: 65,
  functions: 80,
});

/** Limiares por arquivo — mais permissivos que a média (ver comentário no topo). */
export const DEFAULT_PER_FILE_THRESHOLDS = Object.freeze({
  lines: 50,
  branches: 35,
  functions: 40,
});

/**
 * @param {string} [projectRoot]
 * @returns {string | null}
 */
export function resolveC8Bin(projectRoot = root) {
  try {
    const pkgPath = require.resolve('c8/package.json', { paths: [projectRoot] });
    const bin = join(dirname(pkgPath), 'bin', 'c8.js');
    return existsSync(bin) ? bin : null;
  } catch {
    return null;
  }
}

export function resolveThresholds(overrides = {}) {
  return {
    lines: Number(
      overrides.lines ?? process.env.ASBUILDO_COVERAGE_LINES ?? DEFAULT_THRESHOLDS.lines
    ),
    branches: Number(
      overrides.branches ?? process.env.ASBUILDO_COVERAGE_BRANCHES ?? DEFAULT_THRESHOLDS.branches
    ),
    functions: Number(
      overrides.functions ?? process.env.ASBUILDO_COVERAGE_FUNCTIONS ?? DEFAULT_THRESHOLDS.functions
    ),
  };
}

export function resolvePerFileThresholds(overrides = {}) {
  return {
    lines: Number(
      overrides.lines ??
        process.env.ASBUILDO_COVERAGE_PERFILE_LINES ??
        DEFAULT_PER_FILE_THRESHOLDS.lines
    ),
    branches: Number(
      overrides.branches ??
        process.env.ASBUILDO_COVERAGE_PERFILE_BRANCHES ??
        DEFAULT_PER_FILE_THRESHOLDS.branches
    ),
    functions: Number(
      overrides.functions ??
        process.env.ASBUILDO_COVERAGE_PERFILE_FUNCTIONS ??
        DEFAULT_PER_FILE_THRESHOLDS.functions
    ),
  };
}

/**
 * Extrai a tabela por arquivo do reporter `text` do c8 (linhas tipo
 * " nome.js | 71.42 | 68.18 | 60 | 71.42 | ...").
 * @param {string} report
 * @returns {{ file: string, lines: number, branches: number, functions: number }[]}
 */
export function parsePerFileCoverage(report) {
  /** @type {{ file: string, lines: number, branches: number, functions: number }[]} */
  const out = [];
  const rowRe =
    /^\s+([\w.-]+\.(?:m?js|c?js))\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|/gm;
  let m;
  while ((m = rowRe.exec(report))) {
    out.push({
      file: m[1],
      // colunas do c8: % Stmts | % Branch | % Funcs | % Lines
      branches: Number(m[3]),
      functions: Number(m[4]),
      lines: Number(m[5]),
    });
  }
  return out;
}

/**
 * @param {string} report
 * @param {CoverageThresholds} perFileThresholds
 * @returns {{ file: string, lines: number, branches: number, functions: number }[]}
 */
export function findFilesBelowPerFileFloor(report, perFileThresholds) {
  return parsePerFileCoverage(report).filter(
    (f) =>
      f.lines < perFileThresholds.lines ||
      f.branches < perFileThresholds.branches ||
      f.functions < perFileThresholds.functions
  );
}

/**
 * @param {string} dir
 * @returns {string[]}
 */
export function collectTestFiles(dir) {
  /** @type {string[]} */
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectTestFiles(full));
    else if (entry.name.endsWith('.test.js')) out.push(full);
  }
  return out;
}

/**
 * Filtra as suítes executadas em Node para cobertura V8 de `js/domain/**`
 * (exclui suítes Playwright de navegador, cuja execução ocorre no Chromium
 * fora do processo V8 do `c8` e já roda integralmente em `npm test`, além de
 * `coverage-gate.test.js` que dispara subprocesso recursivo).
 * @param {string} dir
 * @returns {string[]}
 */
export function collectDomainCoverageTestFiles(dir) {
  return collectTestFiles(dir).filter((f) => {
    if (f.endsWith('coverage-gate.test.js')) return false;
    const src = readFileSync(f, 'utf8');
    return !/\bfrom\s+['"]playwright['"]/.test(src);
  });
}

/**
 * @param {{
 *   projectRoot?: string,
 *   c8Bin?: string | null,
 *   thresholds?: Partial<CoverageThresholds>,
 *   testGlob?: string,
 * }} [opts]
 * @returns {{ ok: boolean, reason?: string, report?: string, thresholds?: CoverageThresholds }}
 */
export function runCoverageGate(opts = {}) {
  const projectRoot = opts.projectRoot || root;
  const c8Bin = opts.c8Bin === undefined ? resolveC8Bin(projectRoot) : opts.c8Bin;
  const thresholds = resolveThresholds(opts.thresholds || {});
  const perFileThresholds = resolvePerFileThresholds(opts.perFileThresholds || {});

  if (!c8Bin) {
    return { ok: false, reason: 'c8-missing', thresholds };
  }

  const domainDir = join(projectRoot, 'js', 'domain');
  const domainFiles = readdirSync(domainDir).filter((f) => f.endsWith('.js'));
  const testDir = join(projectRoot, 'test');
  const testFiles = collectDomainCoverageTestFiles(testDir);

  const REQUIRED_DOMAIN = [
    'session.js',
    'consensus.js',
    'geometryHints.js',
    'perimeter.js',
    'storageQuota.js',
    'plumb.js',
    'profiles.js',
  ];
  for (const f of REQUIRED_DOMAIN) {
    if (!existsSync(join(domainDir, f))) {
      return { ok: false, reason: `missing-domain:${f}`, thresholds };
    }
  }
  if (domainFiles.length < 20) {
    return { ok: false, reason: `domain-count:${domainFiles.length}`, thresholds };
  }
  if (testFiles.length < 30) {
    return { ok: false, reason: `test-count:${testFiles.length}`, thresholds };
  }

  const testArgs =
    Array.isArray(opts.testFiles) && opts.testFiles.length
      ? opts.testFiles
      : testFiles.map((f) => relative(projectRoot, f).split('\\').join('/'));

  const concurrency = Math.max(
    1,
    Number(process.env.ASBUILDO_COVERAGE_CONCURRENCY) ||
      Math.min(6, Math.max(4, availableParallelism()))
  );
  const runnerScript = join(projectRoot, 'scripts', 'run-tests.mjs');
  const fullScope =
    opts.scope === 'all' ||
    process.env.ASBUILDO_COVERAGE_SCOPE === 'all' ||
    process.argv.includes('--scope=all');
  const includeArgs = fullScope
    ? ['--include=js/domain/**', '--include=js/app/**', '--include=js/ui/**']
    : ['--include=js/domain/**'];
  const args = [
    c8Bin,
    '--reporter=text-summary',
    '--reporter=text',
    ...includeArgs,
    process.execPath,
    runnerScript,
    '--mode=unit-pool',
    `--concurrency=${concurrency}`,
    ...testArgs,
  ];

  const nodeOpts = process.env.NODE_OPTIONS || '';
  const tunedNodeOpts = nodeOpts.includes('--max-old-space-size')
    ? nodeOpts
    : `${nodeOpts} --max-old-space-size=3072`.trim();

  const r = spawnSync(process.execPath, args, {
    cwd: projectRoot,
    encoding: 'utf8',
    shell: false,
    env: {
      ...process.env,
      NODE_OPTIONS: tunedNodeOpts,
    },
    timeout: Number(process.env.ASBUILDO_COVERAGE_TIMEOUT_MS) || 1800000,
    maxBuffer: 32 * 1024 * 1024,
  });

  const report = `${r.stdout || ''}${r.stderr || ''}`;
  if (r.error || r.signal)
    return {
      ok: false,
      reason:
        r.error?.code === 'ETIMEDOUT'
          ? 'coverage-timeout'
          : `coverage-execution:${r.error?.code || r.signal}`,
      report,
      thresholds,
    };
  if (fullScope && r.status === 0) {
    const layers = summarizeLayerCoverage(report);
    const domain = layers['js/domain'];
    if (!domain) return { ok: false, reason: 'missing-domain-summary', report, thresholds };
    const domainRows = [];
    let inDomain = false;
    for (const line of report.split('\n')) {
      const label = line.split('|')[0].trim().replace(/\\/g, '/');
      if (/^(?:js\/)?(?:app|domain|ui)(?:\/|$)/.test(label) && !label.endsWith('.js'))
        inDomain = /^(?:js\/)?domain(?:\/|$)/.test(label);
      if (inDomain && /\b\.js\s*\|/.test(line)) domainRows.push(line);
    }
    const domainReport = [
      `Lines : ${domain.lines}%`,
      `Branches : ${domain.branches}%`,
      `Functions : ${domain.functions}%`,
      ...domainRows,
    ].join('\n');
    return {
      ...evaluateCoverageReport(domainReport, r.status, thresholds, perFileThresholds),
      report,
    };
  }
  return evaluateCoverageReport(report, r.status, thresholds, perFileThresholds);
}

/**
 * Avalia um relatório `text`/`text-summary` do c8 já capturado contra os
 * limiares agregados e por arquivo. Extraído de runCoverageGate para ser
 * testável sem precisar rodar um `node --test` real (aninhar `node --test`
 * dentro de outro processo `node --test` é detectado pelo próprio Node como
 * execução recursiva e as chamadas são silenciosamente puladas — não dá pra
 * testar esta parte via subprocesso real de dentro da própria suíte).
 * @param {string} report
 * @param {number|null} exitStatus
 * @param {CoverageThresholds} thresholds
 * @param {CoverageThresholds} perFileThresholds
 * @returns {{ ok: boolean, reason?: string, report: string, thresholds: CoverageThresholds, perFileThresholds: CoverageThresholds, belowFloor?: ReturnType<typeof findFilesBelowPerFileFloor>, testsExitCode?: number|null }}
 */
export function evaluateCoverageReport(report, exitStatus, thresholds, perFileThresholds) {
  const linesMatch = report.match(/Lines\s+:\s+([\d.]+)%/i);
  const branchesMatch = report.match(/Branches\s+:\s+([\d.]+)%/i);
  const functionsMatch = report.match(/Functions\s+:\s+([\d.]+)%/i);
  const linesPct = linesMatch ? Number(linesMatch[1]) : NaN;
  const branchesPct = branchesMatch ? Number(branchesMatch[1]) : NaN;
  const functionsPct = functionsMatch ? Number(functionsMatch[1]) : NaN;
  const unknownSummary = /Unknown%|\(\s*0\/0\s*\)/.test(report);

  if (exitStatus != null && exitStatus !== 0) {
    return {
      ok: false,
      reason: `c8-exit:${exitStatus}`,
      report,
      thresholds,
      perFileThresholds,
      testsExitCode: exitStatus,
    };
  }

  if (![linesPct, branchesPct, functionsPct].every(Number.isFinite))
    return {
      ok: false,
      reason: 'missing-coverage-summary',
      report,
      thresholds,
      perFileThresholds,
      testsExitCode: exitStatus,
    };

  if (
    unknownSummary ||
    !Number.isFinite(linesPct) ||
    !Number.isFinite(branchesPct) ||
    !Number.isFinite(functionsPct) ||
    linesPct < thresholds.lines ||
    branchesPct < thresholds.branches ||
    functionsPct < thresholds.functions
  ) {
    return {
      ok: false,
      reason: unknownSummary
        ? 'empty-coverage'
        : `below-threshold:lines=${linesPct} branches=${branchesPct} functions=${functionsPct}`,
      report,
      thresholds,
      perFileThresholds,
    };
  }

  const belowFloor = findFilesBelowPerFileFloor(report, perFileThresholds);
  if (belowFloor.length) {
    const detail = belowFloor
      .map((f) => `${f.file}(lines=${f.lines},branches=${f.branches},functions=${f.functions})`)
      .join(', ');
    return {
      ok: false,
      reason: `per-file-below-floor:${detail}`,
      report,
      thresholds,
      perFileThresholds,
      belowFloor,
    };
  }

  return { ok: true, report, thresholds, perFileThresholds, testsExitCode: exitStatus };
}

function writeScratch(report, mode) {
  const scratch = process.env.ASBUILDO_SCRATCH || process.env.SCRATCH;
  if (!scratch) return;
  try {
    mkdirSync(scratch, { recursive: true });
    writeFileSync(join(scratch, 'wave2-coverage.txt'), `${report}\nmode=${mode}\n`, 'utf8');
    console.log(`[coverage-gate] wrote ${join(scratch, 'wave2-coverage.txt')}`);
  } catch (e) {
    console.warn('[coverage-gate] could not write scratch', e.message);
  }
}

/**
 * Resume informativamente as camadas `js/domain`, `js/ui` e `js/app` em um
 * relatório `--scope=all` do c8 (linhas de diretório tipo ` js/ui | 42.1 | ...`).
 * @param {string} report
 * @returns {Record<string, { statements: number, branches: number, functions: number, lines: number }>}
 */
export function summarizeLayerCoverage(report) {
  /** @type {Record<string, { statements: number, branches: number, functions: number, lines: number }>} */
  const out = {};
  const dirRe =
    /^\s*((?:js[\\/])?(?:domain|ui|app)(?:[\\/][\w.-]+)?)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|/gm;
  let m;
  while ((m = dirRe.exec(report))) {
    const name = m[1].replace(/\\/g, '/');
    out[name.startsWith('js/') ? name : `js/${name}`] = {
      statements: Number(m[2]),
      branches: Number(m[3]),
      functions: Number(m[4]),
      lines: Number(m[5]),
    };
  }
  return out;
}

function countJsFilesRecursive(dir) {
  if (!existsSync(dir)) return 0;
  let count = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) count += countJsFilesRecursive(full);
    else if (entry.name.endsWith('.js')) count += 1;
  }
  return count;
}

function main() {
  const domainDir = join(root, 'js', 'domain');
  const uiDir = join(root, 'js', 'ui');
  const appDir = join(root, 'js', 'app');
  const testDir = join(root, 'test');
  console.log(
    `[coverage-gate] domain modules: ${readdirSync(domainDir).filter((f) => f.endsWith('.js')).length}`
  );
  console.log(
    `[coverage-gate] ui/app modules (informational; E2E via Playwright, V8 via --scope=all): ui=${countJsFilesRecursive(uiDir)} app=${countJsFilesRecursive(appDir)}`
  );
  console.log(`[coverage-gate] test files: ${collectTestFiles(testDir).length}`);

  const c8Bin = resolveC8Bin(root);
  if (!c8Bin) {
    console.error(
      '[coverage-gate] FAIL: c8 não instalado (devDependency obrigatória). Rode npm install.'
    );
    process.exit(1);
  }

  const thresholds = resolveThresholds();
  const perFileThresholds = resolvePerFileThresholds();
  console.log(
    `[coverage-gate] thresholds: lines≥${thresholds.lines}% branches≥${thresholds.branches}% functions≥${thresholds.functions}%`
  );
  console.log(
    `[coverage-gate] per-file floor: lines≥${perFileThresholds.lines}% branches≥${perFileThresholds.branches}% functions≥${perFileThresholds.functions}%`
  );

  const envTests = process.env.ASBUILDO_COVERAGE_TEST_FILES;
  const testFiles = envTests
    ? envTests
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : undefined;

  const result = runCoverageGate({
    c8Bin,
    thresholds,
    ...(testFiles?.length ? { testFiles } : {}),
  });
  if (result.report) {
    console.log(result.report);
    const layers = summarizeLayerCoverage(result.report);
    const layerKeys = Object.keys(layers);
    if (layerKeys.length > 0) {
      console.log(
        `[coverage-gate] layer summary: ${layerKeys
          .map((k) => `${k}(lines=${layers[k].lines}%,branches=${layers[k].branches}%)`)
          .join(' | ')}`
      );
    }
  }

  if (!result.ok) {
    console.error(`[coverage-gate] FAIL (${result.reason})`);
    writeScratch(result.report || '', 'fail');
    process.exitCode = 1;
    return;
  }

  console.log(
    `[coverage-gate] OK c8 domain lines≥${thresholds.lines}% branches≥${thresholds.branches}% functions≥${thresholds.functions}%`
  );
  writeScratch(result.report || '', 'c8');
}

const isMain =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  main();
}
