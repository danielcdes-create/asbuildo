/**
 * Pós-revisão: step resume, AI sparse merge, checklist deep-link wiring,
 * multi-tab banner, CORS, lean mirror, hasWidePhoto, pt-BR milhar, croqui CCW,
 * CSV export, CI workflow.
 */
import { describe, it } from 'node:test';
import { readAppWiringSource } from './helpers/appWiringSource.js';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  createSession,
  hydrateSession,
  setCurrentStepId,
  clampCurrentStepId,
  hasWidePhoto,
  setWidePhoto,
  setBasicDescription,
  recordTripleMeasure,
} from '../js/domain/session.js';
import {
  saveSessionToLibrary,
  loadSessionById,
  leanMirrorSession,
} from '../js/domain/sessionLibrary.js';
import { STORAGE_KEY } from '../js/domain/sessionFile.js';
import { mergeAnalysisIntoScope, normalizeScopeAnalysis } from '../js/domain/aiScope.js';
import { createSurveyScope } from '../js/domain/profiles.js';
import { normalizeDecimalString, parseUserLinear } from '../js/domain/units.js';
import {
  wallEdgesCcwFromEntry,
  polygonVertices,
  generateSurveySketchSvg,
} from '../js/domain/surveySketch.js';
import { exportMeasuresCsv, escapeCsvCell } from '../js/domain/export.js';
import { getMeasureSteps } from '../js/domain/guide.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function mockStorage() {
  /** @type {Map<string, string>} */
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => {
      m.set(String(k), String(v));
    },
    removeItem: (k) => {
      m.delete(String(k));
    },
    clear: () => m.clear(),
    get length() {
      return m.size;
    },
    key: (i) => [...m.keys()][i] ?? null,
    _map: m,
  };
}

const FAKE_PHOTO =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('currentStepId persist / clamp / hydrate', () => {
  it('createSession tem currentStepId null', () => {
    const s = createSession();
    assert.equal(s.currentStepId, null);
  });

  it('setCurrentStepId + hydrate round-trip', () => {
    let s = createSession();
    s = setBasicDescription(s, 'Cozinha teste step id');
    s = setWidePhoto(s, FAKE_PHOTO);
    s = { ...s, stage: 'guided_measure' };
    s = setCurrentStepId(s, 'wall_2_length');
    assert.equal(s.currentStepId, 'wall_2_length');

    const store = mockStorage();
    const saved = saveSessionToLibrary(s, store);
    assert.equal(saved.ok, true);
    const loaded = loadSessionById(s.id, store);
    assert.ok(loaded);
    assert.equal(loaded.currentStepId, 'wall_2_length');

    const hyd = hydrateSession(JSON.parse(JSON.stringify(loaded)));
    assert.equal(hyd.currentStepId, 'wall_2_length');
  });

  it('clampCurrentStepId zera id fora do escopo', () => {
    let s = setCurrentStepId(createSession(), 'door_2_width');
    s = clampCurrentStepId(s, [{ id: 'wall_1_length' }, { id: 'door_1_width' }]);
    assert.equal(s.currentStepId, null);
    s = setCurrentStepId(s, 'door_1_width');
    s = clampCurrentStepId(s, ['wall_1_length', 'door_1_width']);
    assert.equal(s.currentStepId, 'door_1_width');
  });
});

describe('AI merge: chave ausente ≠ absent', () => {
  it('normalize não inventa present:false para chaves omitidas', () => {
    const a = normalizeScopeAnalysis({
      elements: { door: { present: true, count: 1 } },
    });
    assert.equal(a.elements.door.present, true);
    assert.equal(a.elements.window, undefined);
    assert.equal(a.elements.fridge, undefined);
    assert.deepEqual(a.omitModules, []);
  });

  it('merge esparso (só door) não desliga módulos kitchen não citados', () => {
    const base = createSurveyScope('kitchen_service');
    assert.equal(base.modules.counter, true);
    assert.equal(base.modules.fridge, true);
    assert.equal(base.modules.sink_tank, true);
    assert.equal(base.modules.pillar, true);

    const sparse = {
      summary: 'Só vi porta',
      confidence: 0.5,
      elements: {
        door: { present: true, count: 2 },
      },
    };
    const merged = mergeAnalysisIntoScope(base, sparse);
    assert.equal(merged.modules.door, true);
    assert.equal(merged.quantities.door, 2);
    // não citados: mantêm base kitchen
    assert.equal(merged.modules.counter, true, 'counter omitted → keep base');
    assert.equal(merged.modules.fridge, true);
    assert.equal(merged.modules.sink_tank, true);
    assert.equal(merged.modules.pillar, true);
    assert.equal(merged.modules.window, true);
  });

  it('present:false explícito ainda desliga; omitModules explícito desliga', () => {
    const base = createSurveyScope('kitchen_service');
    const merged = mergeAnalysisIntoScope(base, {
      elements: {
        fridge: { present: false, count: 0 },
        stove: { present: false, count: 0 },
      },
      omitModules: ['pillar'],
    });
    assert.equal(merged.modules.fridge, false);
    assert.equal(merged.modules.stove, false);
    assert.equal(merged.modules.pillar, false);
    assert.equal(merged.modules.counter, true, 'counter not mentioned stays on');
  });

  it('door:{count:2} sem present NÃO forceOff (Boolean(undefined) bug)', () => {
    const base = createSurveyScope('kitchen_service');
    assert.equal(base.modules.door, true);
    const merged = mergeAnalysisIntoScope(base, {
      elements: { door: { count: 2 } },
    });
    assert.equal(merged.modules.door, true);
    assert.equal(merged.quantities.door, 2);
    assert.equal(merged.modules.counter, true);
    assert.equal(merged.modules.fridge, true);
  });
});

describe('hasWidePhoto exige data:image', () => {
  it('string não-imagem não passa o gate', () => {
    let s = createSession();
    s = { ...s, widePhotoDataUrl: 'https://example.com/photo.jpg' };
    assert.equal(hasWidePhoto(s), false);
    s = { ...s, widePhotoDataUrl: 'blob:http://localhost/x' };
    assert.equal(hasWidePhoto(s), false);
    s = { ...s, widePhotoDataUrl: 'not-a-photo' };
    assert.equal(hasWidePhoto(s), false);
    s = setWidePhoto(s, FAKE_PHOTO);
    assert.equal(hasWidePhoto(s), true);
  });
});

describe('pt-BR milhar com ponto', () => {
  it('2.650 e 1.234,56 sob pt-BR', () => {
    assert.equal(normalizeDecimalString('2.650', 'pt-BR'), '2650');
    assert.equal(normalizeDecimalString('1.234,56', 'pt-BR'), '1234.56');
    assert.equal(normalizeDecimalString('1.234.567', 'pt-BR'), '1234567');
    // 1–2 dígitos após ponto: decimal (digitação mista)
    assert.equal(normalizeDecimalString('2.65', 'pt-BR'), '2.65');

    const a = parseUserLinear('2.650', { defaultUnit: 'mm', locale: 'pt-BR' });
    assert.equal(a.ok, true);
    assert.equal(a.mm, 2650);

    const b = parseUserLinear('1.234,5 cm', { defaultUnit: 'mm', locale: 'pt-BR' });
    assert.equal(b.ok, true);
    assert.equal(b.mm, 12345);
  });
});

describe('croqui CCW na planta (norte em cima)', () => {
  it('P1 entrada (baixo); P2 leste (direita); ordem anti-horária', () => {
    const n = 4;
    const cx = 160;
    const cy = 142;
    const verts = polygonVertices(n, cx, cy, 96, 84);
    const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    let entry = 0;
    let maxY = -Infinity;
    for (let i = 0; i < n; i++) {
      const m = mid(verts[i], verts[(i + 1) % n]);
      if (m.y > maxY) {
        maxY = m.y;
        entry = i;
      }
    }
    const order = wallEdgesCcwFromEntry(n, entry);
    assert.equal(order[0], entry, 'P1 = entry edge');
    const midOf = (edge) => mid(verts[edge], verts[(edge + 1) % n]);
    const p1 = midOf(order[0]);
    const p2 = midOf(order[1]);
    const p3 = midOf(order[2]);
    // P1 mais baixo (maior y SVG); P2 mais à direita que P1; P3 mais alto que P1
    assert.ok(p1.y >= p2.y - 1 && p1.y >= p3.y - 1, 'entrada embaixo');
    assert.ok(p2.x > p1.x, 'P2 a leste (direita) em planta CCW');
    assert.ok(p3.y < p1.y, 'P3 em cima');

    const svg = generateSurveySketchSvg(createSurveyScope('essential'));
    assert.match(svg, /anti-hor/);
    assert.match(svg, />P1</);
  });
});

describe('lean mirror STORAGE_KEY sem foto/anexos', () => {
  it('leanMirrorSession zera foto e attachments; save grava espelho enxuto', () => {
    let s = createSession();
    s = setBasicDescription(s, 'Mirror lean');
    s = setWidePhoto(s, FAKE_PHOTO, 'w.png');
    s = {
      ...s,
      measures: {
        setup_photos: {
          id: 'setup_photos',
          reading1: null,
          reading2: null,
          reading3: null,
          minMm: null,
          maxMm: null,
          meanMm: null,
          medianMm: null,
          asBuiltMm: null,
          safeMm: null,
          finalMm: null,
          spreadMm: null,
          usedMedianForOutlier: false,
          needsRecollect: false,
          notApplicable: false,
          status: 'pending',
          notes: 'n',
          customLabel: null,
          face: null,
          attachments: [
            { id: 'a1', dataUrl: FAKE_PHOTO, fileName: 'c.jpg', addedAt: new Date().toISOString() },
          ],
        },
      },
    };
    s = recordTripleMeasure(s, 'wall_1_length', 3000, 3000, 3000).session;

    const lean = leanMirrorSession(s);
    assert.equal(lean.widePhotoDataUrl, null);
    assert.deepEqual(lean.measures.setup_photos.attachments, []);
    assert.equal(lean.measures.wall_1_length.asBuiltMm, 3000);

    const store = mockStorage();
    const r = saveSessionToLibrary(s, store);
    assert.equal(r.ok, true);
    // corpo completo no id
    const full = loadSessionById(s.id, store);
    assert.equal(full.widePhotoDataUrl, FAKE_PHOTO);
    assert.equal(full.measures.wall_1_length.asBuiltMm, 3000);
    // espelho enxuto
    const mirrorRaw = store.getItem(STORAGE_KEY);
    assert.ok(mirrorRaw);
    const mirror = JSON.parse(mirrorRaw);
    assert.equal(mirror.widePhotoDataUrl, null);
    assert.equal(mirror.measures.wall_1_length.asBuiltMm, 3000);
    if (mirror.measures.setup_photos) {
      assert.deepEqual(mirror.measures.setup_photos.attachments || [], []);
    }
  });
});

describe('export CSV (D-P4)', () => {
  it('exportMeasuresCsv tem header e linhas com ids/valores', () => {
    let s = createSession();
    s = setBasicDescription(s, 'CSV room');
    s = setWidePhoto(s, FAKE_PHOTO);
    s = recordTripleMeasure(s, 'wall_1_length', 3010, 3000, 2990).session;
    const steps = getMeasureSteps(s.surveyScope);
    const csv = exportMeasuresCsv(s, steps);
    assert.match(csv, /^id,title,status,design_mm,as_built_mm/m);
    assert.match(csv, /wall_1_length/);
    assert.match(csv, /3000|as_built/);
    assert.ok(csv.split('\n').length > 3);
  });

  it('escapeCsvCell prefixa fórmula Excel', () => {
    assert.equal(escapeCsvCell('=1+1'), "'=1+1");
    assert.equal(escapeCsvCell('+2+3'), "'+2+3");
    assert.equal(escapeCsvCell('@SUM(A1)'), "'@SUM(A1)");
    assert.equal(escapeCsvCell('parede ok'), 'parede ok');
    const quoted = escapeCsvCell('=cmd,x');
    assert.match(quoted, /^"'=cmd,x"$/);
  });

  it('exportMeasuresCsv não emite fórmula crua em notes', () => {
    let s = createSession();
    s = setBasicDescription(s, 'CSV room');
    s = setWidePhoto(s, FAKE_PHOTO);
    s = recordTripleMeasure(s, 'wall_1_length', 3000, 3000, 3000, '=1+1').session;
    const steps = getMeasureSteps(s.surveyScope);
    const csv = exportMeasuresCsv(s, steps);
    assert.ok(csv.includes("'=1+1"), csv);
    assert.equal(
      csv.split(/\r?\n/).some((line) => line.split(',').includes('=1+1')),
      false
    );
  });
});

describe('UI wiring + CI (static)', () => {
  it('app restaura currentStepId, checklist deep-link, multi-tab banner, CSV', () => {
    const app = readAppWiringSource(root);
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    assert.match(app, /setCurrentStepId|currentStepId/);
    assert.match(app, /restoreStepIndexFromSession/);
    assert.match(app, /openGuideAtStepId/);
    assert.match(app, /checklist-go|data-step-id/);
    assert.match(app, /showMultiTabBanner|multi-tab-banner/);
    assert.match(app, /exportMeasuresCsv/);
    assert.match(app, /exportDxfR12/);
    assert.match(html, /id="multi-tab-banner"/);
    assert.match(html, /value="csv"/);
    assert.match(html, /value="dxf"/);
    assert.match(html, /id="design-mm"/);
    assert.match(html, /data-step-id|checklist|O que falta/i);
  });

  it('guia: sair ao início + N/A compacto ao lado', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    const app = readAppWiringSource(root);
    const css = readFileSync(join(root, 'css/styles.css'), 'utf8');
    assert.match(html, /id="btn-back-intake"/);
    assert.match(html, /Voltar ao início/);
    assert.match(html, /class="guide-nav"/);
    assert.match(html, /measure-na-row/);
    assert.match(html, /id="btn-clear-na"/);
    assert.match(html, /Desfazer N\/A/);
    assert.doesNotMatch(html, /Desfazer N\/A \(quero medir\)/);
    assert.match(app, /btn-back-intake/);
    assert.match(app, /stage:\s*['"]intake['"]/);
    assert.match(css, /\.measure-na-row/);
    assert.match(css, /\.btn-clear-na/);
    assert.match(css, /\.guide-nav-exit|\.btn-exit-guide/);
  });

  it('proxy é loopback-only e usa sessão HttpOnly', () => {
    const srv = readFileSync(join(root, 'scripts/dev-server.mjs'), 'utf8');
    assert.doesNotMatch(srv, /Access-Control-Allow-Origin['"]\s*,\s*['"]\*['"]/);
    assert.match(srv, /localhost|127\.0\.0\.1/);
    assert.match(srv, /HttpOnly/);
    assert.match(srv, /SameSite=Strict/);
    assert.match(srv, /BODY_TOO_LARGE|AI_BODY_MAX_BYTES/);
    assert.doesNotMatch(srv, /ASBUILDO_AI_TOKEN|X-Asbuildo-Token/);
  });

  it('GUIA-DE-CAMPO §2 é ritual único (oficina vs visita), não kit de 5 passos', () => {
    const guia = readFileSync(join(root, 'docs/GUIA-DE-CAMPO.md'), 'utf8');
    assert.match(guia, /## 2\. Ritual de campo/);
    assert.match(guia, /Uma vez na oficina/);
    assert.match(guia, /Toda visita/);
    assert.match(guia, /WebAPK/);
    assert.match(guia, /atalho \*\*Asbuildo\*\*/);
    assert.doesNotMatch(guia, /cole o mesmo token \(ver §3\.6\)/);
  });

  it('GitHub Actions CI roda test + audit (D-E1)', () => {
    const wfDir = join(root, '.github/workflows');
    assert.ok(existsSync(wfDir), 'workflows dir');
    const all = readdirSync(wfDir).filter((f) => /\.ya?ml$/i.test(f));
    assert.ok(all.length >= 1, 'at least one workflow');
    const body = all.map((f) => readFileSync(join(wfDir, f), 'utf8')).join('\n');
    assert.match(body, /npm test|npm run test/);
    assert.match(body, /npm run audit/);
  });
});
