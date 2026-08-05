/**
 * Auditoria estática / consistência (shipped modules).
 */
import { describe, it } from 'node:test';
import { readAppWiringSource } from './helpers/appWiringSource.js';
import assert from 'node:assert/strict';
import { GUIDE_STEPS, getMeasureSteps } from '../js/domain/guide.js';
import {
  createSurveyScope,
  isStepActive,
  STEP_MODULES,
  parseCountableStep,
  MODULE_IDS,
  PROFILES,
} from '../js/domain/profiles.js';
import { faceAppliesToMeasure, defaultFaceForMeasure } from '../js/domain/intExt.js';
import { LIBRARY_KEY, SESSION_PREFIX, sessionStorageKey } from '../js/domain/sessionLibrary.js';
import { SESSION_FILE_FORMAT, STORAGE_KEY } from '../js/domain/sessionFile.js';
import { PHOTO_MAX_EDGE, PHOTO_MAX_DATA_URL_CHARS } from '../js/domain/photo.js';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('auditoria estática goal P0', () => {
  it('ids de step únicos e STEP_MODULES completo', () => {
    const seen = new Set();
    for (const s of GUIDE_STEPS) {
      assert.ok(!seen.has(s.id), `duplicado ${s.id}`);
      seen.add(s.id);
      assert.ok(STEP_MODULES[s.id], `sem módulo ${s.id}`);
    }
  });

  it('app.js usa library + compressão de foto (wiring estrutural)', () => {
    const app = readAppWiringSource(root);
    assert.match(app, /readAndCompressImageFile/);
    assert.match(app, /saveSessionToLibrary/);
    assert.match(app, /bootstrapLibrary/);
    assert.match(app, /renderLibraryPanel/);
    assert.match(app, /btn-new-environment/);
  });

  it('index.html expõe #library-list e botões de biblioteca', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    assert.match(html, /id="library-list"/);
    assert.match(html, /id="btn-new-environment"/);
    assert.match(html, /id="panel-home"/);
    assert.match(html, /otimizada/i);
  });

  it('README menciona biblioteca e otimização de foto', () => {
    const md = readFileSync(join(root, 'README.md'), 'utf8');
    assert.match(md, /Biblioteca de ambientes|Biblioteca multi-cômodo|asbuildo_library/i);
    assert.match(md, /comprimida|otimizada|redimension/i);
  });

  it('chaves de storage coerentes', () => {
    assert.equal(LIBRARY_KEY, 'asbuildo_library_v1');
    assert.equal(SESSION_PREFIX, 'asbuildo_sess_');
    assert.equal(sessionStorageKey('abc'), 'asbuildo_sess_abc');
    assert.equal(STORAGE_KEY, 'asbuildo_session_v1');
    assert.equal(SESSION_FILE_FORMAT, 'asbuildo-session-v1');
    assert.ok(PHOTO_MAX_EDGE >= 800);
    assert.ok(PHOTO_MAX_DATA_URL_CHARS >= 100_000);
  });

  it('generic: wall default 4; floor/plumb on; fridge off', () => {
    const scope = createSurveyScope('generic');
    assert.equal(scope.quantities.wall, 4);
    assert.equal(isStepActive('wall_4_length', scope), true);
    assert.equal(isStepActive('wall_5_length', scope), false);
    assert.equal(isStepActive('floor_level_1_h1', scope), true);
    assert.equal(isStepActive('wall_plumb_1_delta_x', scope), true);
    assert.equal(isStepActive('fridge_1_width', scope), false);
  });

  it('face aplica a planta; não a pé-direito', () => {
    assert.equal(faceAppliesToMeasure('wall_1_length'), true);
    assert.equal(defaultFaceForMeasure('wall_1_length'), 'int');
    assert.equal(faceAppliesToMeasure('ceiling_corner_1'), false);
  });

  it('todos os perfis referenciam MODULE_IDS válidos', () => {
    for (const [pid, p] of Object.entries(PROFILES)) {
      for (const m of p.modules) {
        assert.ok(MODULE_IDS.includes(m), `${pid} → ${m}`);
      }
      assert.ok(getMeasureSteps(createSurveyScope(pid)).length >= 5, pid);
    }
  });

  it('parseCountableStep não confunde wall e wall_plumb', () => {
    const p = parseCountableStep('wall_plumb_2_delta_x');
    assert.equal(p.kind, 'wall_plumb');
    assert.equal(p.instance, 2);
    const w = parseCountableStep('wall_2_length');
    assert.equal(w.kind, 'wall');
  });

  it('módulos de domínio da P0 existem em disco', () => {
    for (const f of [
      'js/domain/sessionLibrary.js',
      'js/domain/photo.js',
      'js/domain/sessionFile.js',
    ]) {
      assert.ok(existsSync(join(root, f)), f);
    }
  });
});
