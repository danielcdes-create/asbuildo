/**
 * QA-01: prova que o gate de coverage falha sem c8 ou com cobertura retirada.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  resolveC8Bin,
  runCoverageGate,
  evaluateCoverageReport,
  DEFAULT_THRESHOLDS,
  DEFAULT_PER_FILE_THRESHOLDS,
  resolvePerFileThresholds,
  parsePerFileCoverage,
  findFilesBelowPerFileFloor,
} from '../scripts/coverage-gate.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('coverage-gate (QA-01)', () => {
  it('resolveC8Bin encontra c8 instalado', () => {
    assert.ok(resolveC8Bin());
  });

  it('falha quando c8 está ausente', () => {
    const result = runCoverageGate({ c8Bin: null });
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'c8-missing');
  });

  it('falha quando coverage crítica é retirada (suite parcial)', () => {
    const r = spawnSync(process.execPath, ['scripts/coverage-gate.mjs'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 120_000,
      env: {
        ...process.env,
        ASBUILDO_COVERAGE_TEST_FILES: 'test/lint-gate.test.js',
      },
    });
    assert.notEqual(r.status, 0, r.stderr || r.stdout);
    assert.match(`${r.stdout}${r.stderr}`, /empty-coverage|below-threshold|FAIL/i);
  });

  it('DEFAULT_THRESHOLDS exige gate real de produto', () => {
    assert.equal(DEFAULT_THRESHOLDS.lines, 85);
    assert.equal(DEFAULT_THRESHOLDS.branches, 65);
    assert.equal(DEFAULT_THRESHOLDS.functions, 80);
  });
});

// Achado médio #12 da auditoria 2026-07-25: a média agregada escondia
// módulos individuais de risco (ex.: xaiClient.js chegou a 39% branch).
const SAMPLE_REPORT = `
-------------------|---------|----------|---------|---------|
File               | % Stmts | % Branch | % Funcs | % Lines |
-------------------|---------|----------|---------|---------|
All files          |   85.78 |    68.07 |   89.62 |   85.78 |
 healthy.js        |     100 |      100 |     100 |     100 |
 aiConfig.js       |   67.34 |    66.66 |      40 |   67.34 |
 xaiClient.js      |   73.88 |    39.28 |     100 |   73.88 |
-------------------|---------|----------|---------|---------|
`;

describe('coverage-gate — checagem por arquivo (achado médio #12)', () => {
  it('DEFAULT_PER_FILE_THRESHOLDS é mais permissivo que a média agregada', () => {
    assert.ok(DEFAULT_PER_FILE_THRESHOLDS.lines < DEFAULT_THRESHOLDS.lines);
    assert.ok(DEFAULT_PER_FILE_THRESHOLDS.branches < DEFAULT_THRESHOLDS.branches);
    assert.ok(DEFAULT_PER_FILE_THRESHOLDS.functions < DEFAULT_THRESHOLDS.functions);
  });

  it('resolvePerFileThresholds usa defaults sem overrides/env', () => {
    const t = resolvePerFileThresholds();
    assert.deepEqual(t, DEFAULT_PER_FILE_THRESHOLDS);
  });

  it('parsePerFileCoverage extrai as linhas por arquivo (ignora "All files")', () => {
    const rows = parsePerFileCoverage(SAMPLE_REPORT);
    assert.equal(rows.length, 3);
    const xai = rows.find((r) => r.file === 'xaiClient.js');
    assert.ok(xai);
    assert.equal(xai.branches, 39.28);
    assert.equal(xai.functions, 100);
    assert.equal(xai.lines, 73.88);
    assert.ok(!rows.some((r) => r.file === 'files')); // "All files" não deve virar uma linha
  });

  it('findFilesBelowPerFileFloor pega o outlier que a média escondia', () => {
    // Com o floor default (branches>=35), 39.28% ainda passa — testa com um
    // floor um pouco mais estrito para simular o cenário real do achado
    // (39% escondido atrás de uma média agregada de 68%).
    const belowStrict = findFilesBelowPerFileFloor(SAMPLE_REPORT, {
      lines: 50,
      branches: 45,
      functions: 40,
    });
    assert.ok(belowStrict.some((f) => f.file === 'xaiClient.js'));
    assert.ok(!belowStrict.some((f) => f.file === 'healthy.js'));

    const belowDefault = findFilesBelowPerFileFloor(SAMPLE_REPORT, DEFAULT_PER_FILE_THRESHOLDS);
    // aiConfig.js: functions=40% empata exatamente no floor default (40) —
    // não deve ser marcado como abaixo (só falha estritamente abaixo).
    assert.ok(!belowDefault.some((f) => f.file === 'aiConfig.js'));
  });

  it('evaluateCoverageReport: agregado ok mas per-file abaixo do floor → falha per-file-below-floor', () => {
    // Relatório sintético com resumo agregado saudável (não é isso que deve
    // falhar) mas um floor por arquivo propositalmente inatingível — prova
    // que a checagem por arquivo roda de fato DEPOIS do agregado passar.
    const report = `${SAMPLE_REPORT}
=============================== Coverage summary ===============================
Statements   : 90.00% ( 100/111 )
Branches     : 90.00% ( 100/111 )
Functions    : 90.00% ( 100/111 )
Lines        : 90.00% ( 100/111 )
================================================================================
`;
    const result = evaluateCoverageReport(report, 0, DEFAULT_THRESHOLDS, {
      lines: 0,
      branches: 0,
      functions: 101,
    });
    assert.equal(result.ok, false);
    assert.match(result.reason, /^per-file-below-floor:/);
    assert.ok(Array.isArray(result.belowFloor) && result.belowFloor.length > 0);
  });

  it('evaluateCoverageReport: agregado e per-file ok → passa', () => {
    const report = `${SAMPLE_REPORT}
=============================== Coverage summary ===============================
Statements   : 90.00% ( 100/111 )
Branches     : 90.00% ( 100/111 )
Functions    : 90.00% ( 100/111 )
Lines        : 90.00% ( 100/111 )
================================================================================
`;
    const result = evaluateCoverageReport(report, 0, DEFAULT_THRESHOLDS, {
      lines: 0,
      branches: 0,
      functions: 0,
    });
    assert.equal(result.ok, true);
  });

  it('evaluateCoverageReport: testes falharam (exit≠0) mesmo com % alto → falha', () => {
    const report = `${SAMPLE_REPORT}
=============================== Coverage summary ===============================
Statements   : 90.00% ( 100/111 )
Branches     : 90.00% ( 100/111 )
Functions    : 90.00% ( 100/111 )
Lines        : 90.00% ( 100/111 )
================================================================================
`;
    const result = evaluateCoverageReport(report, 1, DEFAULT_THRESHOLDS, {
      lines: 0,
      branches: 0,
      functions: 0,
    });
    assert.equal(result.ok, false);
    assert.match(result.reason, /^c8-exit:1$/);
    assert.equal(result.testsExitCode, 1);
  });
});
