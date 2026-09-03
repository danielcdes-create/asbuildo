/**
 * Home / Ajustes / troca de cômodo usam o mesmo autosave de Próxima.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('prepareLeaveMeasure no caminho Home / Ajustes / cômodo', () => {
  it('openHomeView e openSettingsPanel chamam prepareLeaveMeasure', () => {
    const shell = readFileSync(join(root, 'js/app/shell/domShell.js'), 'utf8');
    assert.match(shell, /function openHomeView\(\) \{\s*if \(api\.prepareLeaveMeasure/);
    assert.match(shell, /function openSettingsPanel\(\) \{\s*if \(api\.prepareLeaveMeasure/);
  });

  it('openHomeView confere sync em silêncio (token já no aparelho, PC e WebAPK)', () => {
    const shell = readFileSync(join(root, 'js/app/shell/domShell.js'), 'utf8');
    assert.match(shell, /void api\.onSyncStatus\?\.\(\{\s*quiet:\s*true\s*\}\)/);
  });

  it('abrir/criar cômodo chama prepareLeaveMeasure', () => {
    const ui = readFileSync(join(root, 'js/app/shell/libraryUi.js'), 'utf8');
    assert.match(ui, /function openLibrarySession\(id\) \{\s*if \(api\.prepareLeaveMeasure/);
    assert.match(
      ui,
      /if \(api\.prepareLeaveMeasure\?\.\(\)\.blocked\) return \{ ok: false, reason: 'autosave_blocked' \}/
    );
  });

  it('guideHandlers exporta prepareLeaveMeasure e autoSaveCurrentMeasureIfNeeded', () => {
    const handlers = readFileSync(join(root, 'js/app/shell/guideHandlers.js'), 'utf8');
    assert.match(handlers, /function prepareLeaveMeasure\(\)/);
    assert.match(handlers, /autoSaveCurrentMeasureIfNeeded,/);
    assert.match(handlers, /prepareLeaveMeasure,/);
  });
});
