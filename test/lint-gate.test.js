/**
 * QA-03: prova que eslint detecta no-undef e tipos inválidos (checkJs).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ESLint } from 'eslint';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('lint gate (QA-03)', () => {
  it('eslint detecta no-undef em fixture deliberada', async () => {
    const eslint = new ESLint({
      overrideConfig: [
        {
          files: ['**/*.js'],
          languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'module',
            globals: { console: 'readonly' },
          },
          rules: { 'no-undef': 'error' },
        },
      ],
      ignore: false,
    });
    const results = await eslint.lintText('void totallyUndefinedSymbolForLintGate();', {
      filePath: 'lint-gate-probe.js',
    });
    assert.ok(
      results[0]?.messages.some((m) => m.ruleId === 'no-undef'),
      `esperava no-undef na fixture, got: ${JSON.stringify(results[0]?.messages)}`
    );
  });

  it('tsc checkJs rejeita tipo inválido em fixture deliberada', () => {
    const fixture = join(root, 'test/fixtures/lint-bad-type.js');
    const r = spawnSync(
      process.execPath,
      [
        join(root, 'node_modules/typescript/lib/tsc.js'),
        '--noEmit',
        '--allowJs',
        '--checkJs',
        '--target',
        'ES2022',
        '--module',
        'ESNext',
        '--moduleResolution',
        'bundler',
        '--lib',
        'ES2022',
        fixture,
      ],
      { encoding: 'utf8', cwd: root }
    );
    assert.notEqual(r.status, 0, 'esperava erro de tipo na fixture');
    assert.match(`${r.stdout}${r.stderr}`, /error TS/i);
  });
});
