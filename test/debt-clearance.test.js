/**
 * Dívida média/baixa: multi-aba, cota, pé-direito escalado, XSS final-box, smoke.
 */
import { describe, it } from 'node:test';
import { readAppWiringSource } from './helpers/appWiringSource.js';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  saveSessionToLibrary,
  loadSessionById,
  setActiveSessionId,
  shouldReconcileStorageKey,
  reconcileLibraryFromStorage,
  stripSessionPhoto,
  isQuotaExceededError,
  messageAfterPhotoPersist,
  LIBRARY_KEY,
  sessionStorageKey,
} from '../js/domain/sessionLibrary.js';
import { STORAGE_KEY } from '../js/domain/sessionFile.js';
import {
  createSession,
  recordTripleMeasure,
  setBasicDescription,
  setWidePhoto,
} from '../js/domain/session.js';
import {
  createSurveyScope,
  setQuantity,
  isStepActive,
  wallQuantity,
  ceilingCornerCount,
} from '../js/domain/profiles.js';
import { getMeasureSteps } from '../js/domain/guide.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function mockStorage() {
  /** @type {Record<string, string>} */
  const map = {};
  return {
    getItem: (k) => (k in map ? map[k] : null),
    setItem: (k, v) => {
      map[k] = String(v);
    },
    removeItem: (k) => {
      delete map[k];
    },
    key: (i) => Object.keys(map)[i] ?? null,
    get length() {
      return Object.keys(map).length;
    },
  };
}

/** Storage que estoura na primeira gravação com foto e aceita sem foto. */
function quotaAwareStorage() {
  /** @type {Record<string, string>} */
  const map = {};
  return {
    getItem: (k) => (k in map ? map[k] : null),
    setItem: (k, v) => {
      const s = String(v);
      // Simula cota: recusa payloads grandes com widePhotoDataUrl
      if (s.includes('widePhotoDataUrl') && s.includes('data:image') && s.length > 500) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      map[k] = s;
    },
    removeItem: (k) => {
      delete map[k];
    },
    key: (i) => Object.keys(map)[i] ?? null,
    get length() {
      return Object.keys(map).length;
    },
  };
}

const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);
const FAKE_PHOTO =
  'data:image/png;base64,' +
  Buffer.concat(Array.from({ length: 5 }, () => PNG_BYTES)).toString('base64');

describe('multi-aba / reconcile storage', () => {
  it('shouldReconcileStorageKey cobre library e sessões', () => {
    assert.equal(shouldReconcileStorageKey(LIBRARY_KEY), true);
    assert.equal(shouldReconcileStorageKey(STORAGE_KEY), true);
    assert.equal(shouldReconcileStorageKey(sessionStorageKey('x')), true);
    assert.equal(shouldReconcileStorageKey(null), true);
    assert.equal(shouldReconcileStorageKey('unrelated'), false);
  });

  it('duas sessões independentes; reconcile em “outra aba” recarrega corpos', () => {
    const store = mockStorage();
    let a = setBasicDescription(createSession(), 'Aba A');
    a = recordTripleMeasure(a, 'wall_1_length', 3000, 3000, 3000).session;
    saveSessionToLibrary(a, store);

    let b = setBasicDescription(createSession(), 'Aba B');
    b = recordTripleMeasure(b, 'door_1_width', 800, 800, 800).session;
    saveSessionToLibrary(b, store);

    // Tab 1 still on A: reconcile keeps A body when currentSessionId=A
    setActiveSessionId(b.id, store); // “outra aba” mudou active
    const rec = reconcileLibraryFromStorage(
      { local: store, session: mockStorage() },
      { currentSessionId: a.id }
    );
    assert.equal(rec.session.id, a.id);
    assert.equal(rec.session.measures.wall_1_length.asBuiltMm, 3000);
    // B still loadable
    assert.equal(loadSessionById(b.id, store).measures.door_1_width.asBuiltMm, 800);
  });
});

describe('quota / photo fallback', () => {
  it('isQuotaExceededError reconhece name', () => {
    assert.equal(isQuotaExceededError({ name: 'QuotaExceededError' }), true);
    assert.equal(isQuotaExceededError(new Error('x')), false);
  });

  it('stripSessionPhoto remove data URL e preserva id', () => {
    let s = createSession();
    s = setWidePhoto(s, FAKE_PHOTO, 'p.png');
    const t = stripSessionPhoto(s);
    assert.equal(t.widePhotoDataUrl, null);
    assert.equal(t.id, s.id);
    assert.match(t.widePhotoName, /removida|limite/i);
  });

  it('writeSessionBody em cota cheia grava sem foto; medidas intactas', () => {
    const store = quotaAwareStorage();
    let s = setBasicDescription(createSession(), 'Quota test');
    s = setWidePhoto(s, FAKE_PHOTO, 'big.png');
    s = recordTripleMeasure(s, 'width_1', 2500, 2500, 2500).session;

    const r = saveSessionToLibrary(s, store);
    assert.equal(r.ok, true);
    assert.ok(r.warning);
    assert.equal(r.session.widePhotoDataUrl, null);
    assert.equal(r.session.measures.width_1.asBuiltMm, 2500);
    const loaded = loadSessionById(s.id, store);
    assert.equal(loaded.measures.width_1.asBuiltMm, 2500);
    assert.equal(loaded.widePhotoDataUrl, null);
  });

  it('messageAfterPhotoPersist não força success se cota stripou foto', () => {
    const afterQuota = messageAfterPhotoPersist(
      {
        ok: true,
        warning: 'Espaço do navegador limitado: a foto foi removida',
        photoStripped: true,
      },
      { hasPhoto: false, compressWarning: 'otimizada 40%' }
    );
    assert.equal(afterQuota.kind, 'warn');
    assert.match(afterQuota.text, /foto|armazenamento|removid/i);
    assert.doesNotMatch(afterQuota.text, /^Foto registrada/i);

    const okSave = messageAfterPhotoPersist(
      { ok: true },
      { hasPhoto: true, compressWarning: 'Foto otimizada (~40% menor)' }
    );
    assert.equal(okSave.kind, 'success');
    assert.match(okSave.text, /otimizada|registrada/i);

    const failSave = messageAfterPhotoPersist(
      { ok: false, error: 'Espaço cheio' },
      { hasPhoto: false }
    );
    assert.equal(failSave.kind, 'error');
    assert.match(failSave.text, /Espaço cheio|Falha/i);

    const enDefault = messageAfterPhotoPersist({ ok: true }, { hasPhoto: true, locale: 'en-US' });
    assert.equal(enDefault.kind, 'success');
    assert.match(enDefault.text, /Photo saved|optimized/i);

    const enFail = messageAfterPhotoPersist({ ok: false }, { locale: 'en-US' });
    assert.equal(enFail.kind, 'error');
    assert.match(enFail.text, /Failed to save/i);
  });
});

describe('pé-direito escala com paredes', () => {
  it('wall=4 → 4 cantos e 4 mids; wall=6 → 6 cantos e 6 mids', () => {
    let scope = createSurveyScope('generic');
    assert.equal(wallQuantity(scope), 4);
    assert.equal(ceilingCornerCount(scope), 4);
    assert.equal(isStepActive('ceiling_corner_4', scope), true);
    assert.equal(isStepActive('ceiling_corner_5', scope), false);
    assert.equal(isStepActive('ceiling_wall_mid_4', scope), true);
    assert.equal(isStepActive('ceiling_wall_mid_5', scope), false);

    scope = setQuantity(scope, 'wall', 6);
    assert.equal(ceilingCornerCount(scope), 6);
    assert.equal(isStepActive('ceiling_corner_5', scope), true);
    assert.equal(isStepActive('ceiling_corner_6', scope), true);
    assert.equal(isStepActive('ceiling_wall_mid_6', scope), true);

    const steps = getMeasureSteps(scope).map((s) => s.id);
    assert.ok(steps.includes('ceiling_corner_6'));
    assert.ok(steps.includes('ceiling_wall_mid_5'));
    assert.ok(!steps.includes('ceiling_wall_mid_A')); // canônico numérico
  });
});

describe('XSS final-box formatTripleStats', () => {
  it('guideHandlers escapa formatTripleStats no final-box', () => {
    const guideHandlers = readFileSync(join(root, 'js/app/shell/guideFinalReading.js'), 'utf8');
    assert.match(guideHandlers, /escapeHtml\(\s*formatTripleStats\s*\(/);
    assert.doesNotMatch(guideHandlers, /Estatísticas:<\/strong>\s*\$\{formatTripleStats\(/);
  });
});

describe('shell estrutural da app (sem Playwright)', () => {
  it('index.html expõe library UI e wiring essencial', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    assert.match(html, /id="library-list"/);
    assert.match(html, /id="btn-new-environment"/);
    assert.match(html, /id="storage-quota-banner"/);
    assert.match(html, /id="perimeter-panel"/);
    assert.match(html, /id="recovery-center"/);
    assert.match(html, /id="btn-reindex-library"/);
    assert.match(html, /id="sync-lan-panel"/);
    assert.match(html, /id="btn-sync-push"/);
    assert.match(html, /id="btn-sync-pull-merge"/);
    assert.ok(existsSync(join(root, 'js/app.js')));
    const appSrc = readAppWiringSource(root);
    assert.match(appSrc, /messageAfterPhotoPersist/);
    assert.match(appSrc, /hasPhoto:\s*listWidePhotos|listWidePhotos/);
    assert.match(appSrc, /addWidePhoto|listWidePhotos|MAX_WIDE_PHOTOS/);
    assert.match(appSrc, /from ['"][./]*ui\/infoTips\.js['"]/);
    assert.match(appSrc, /mergeImportedSession|pushSessionSnapshot/);
    assert.match(appSrc, /renderRecoveryCenter/);
    assert.match(appSrc, /createScopeControls|createPhotoGalleries|createLibraryUi/);
    assert.match(appSrc, /createReviewUi|createGuideHandlers|createAiHandlers/);
  });
});
