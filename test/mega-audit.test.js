/**
 * Garante que a mega-auditoria shipped (scripts/mega-audit.mjs) passa.
 * Drive real: spawn do script, não reimplementação.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('mega-audit.mjs (exaustiva)', () => {
  it('exit 0 e MEGA AUDIT OK', () => {
    const r = spawnSync(process.execPath, ['scripts/mega-audit.mjs'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 60000,
    });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /MEGA AUDIT OK/);
    assert.match(r.stdout, /FAIL=0/);
  });
});
