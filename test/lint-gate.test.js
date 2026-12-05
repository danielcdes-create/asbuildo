/**
 * QA-03: prova que eslint detecta no-undef e tipos inválidos (checkJs).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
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

  it('100% dos módulos ESM em js/**/*.js e sw.js declaram // @ts-check', () => {
    /** @param {string} dir @returns {string[]} */
    function walkJs(dir) {
      /** @type {string[]} */
      const out = [];
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walkJs(full));
        else if (entry.isFile() && entry.name.endsWith('.js')) out.push(full);
      }
      return out;
    }
    const files = [...walkJs(join(root, 'js')), join(root, 'sw.js')];
    const missing = files
      .filter((f) => {
        const firstLine = readFileSync(f, 'utf8').split(/\r?\n/, 1)[0]?.trim();
        return firstLine !== '// @ts-check';
      })
      .map((f) => f.slice(root.length + 1));
    assert.ok(files.length >= 170, `esperava >=170 módulos ESM, encontrou ${files.length}`);
    assert.deepEqual(missing, [], `arquivos sem // @ts-check: ${missing.join(', ')}`);
  });
});
