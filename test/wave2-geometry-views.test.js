/**
 * Wave 2: D-P6 views · D-G2/G3/G5 · D-C1/C2 · domain path real
 */
import { describe, it } from 'node:test';
import { readAppWiringSource } from './helpers/appWiringSource.js';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  suggestHorizontalLFromWalls,
  listWallAsBuiltForSuggest,
  formatRoomBox,
  deriveRoomExtents,
  previewFloorPairLevelness,
  parseFloorLevelPairN,
} from '../js/domain/geometryHints.js';
import { computeFloorLevelness } from '../js/domain/plumb.js';
import { formatWorkUnitInput, parseUserLinear, fromMm } from '../js/domain/units.js';
import {
  createSession,
  recordTripleMeasure,
  setSurveyModule,
  setSurveyQuantity,
  setSessionSettings,
} from '../js/domain/session.js';
import { GUIDE_STEP_IMAGES, getStepImage } from '../js/domain/guideImages.js';
import { GLOSSARY_ENTRIES, buildGlossaryHtml } from '../js/ui/glossary.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('D-G2 suggest L from wall as-built', () => {
  it('não inventa L sem parede medida', () => {
    const s = createSession({ profileId: 'essential' });
    const r = suggestHorizontalLFromWalls(s);
    assert.equal(r.ok, false);
    assert.equal(r.primaryMm, null);
    assert.equal(r.suggestions.length, 0);
  });

  it('sugere mm real da parede com as-built', () => {
    let s = createSession({ profileId: 'essential' });
    s = recordTripleMeasure(s, 'wall_1_length', 4120, 4120, 4120).session;
    s = recordTripleMeasure(s, 'wall_2_length', 3010, 3010, 3010).session;
    const walls = listWallAsBuiltForSuggest(s);
    assert.equal(walls.length, 2);
    const r = suggestHorizontalLFromWalls(s);
    assert.equal(r.ok, true);
    assert.equal(r.primaryMm, 4120);
    assert.equal(r.primaryWallId, 'wall_1_length');
    assert.ok(r.suggestions.some((x) => x.mm === 3010));
  });

  it('preferWallN escolhe parede do par', () => {
    let s = createSession({ profileId: 'essential' });
    s = recordTripleMeasure(s, 'wall_1_length', 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, 'wall_2_length', 3100, 3100, 3100).session;
    const r = suggestHorizontalLFromWalls(s, { preferWallN: 2 });
    assert.equal(r.primaryMm, 3100);
    assert.equal(r.primaryWallId, 'wall_2_length');
  });

  it('formatWorkUnitInput: cm/m não deixa raw mm no input (bug skeptic)', () => {
    assert.equal(formatWorkUnitInput(4120, { unit: 'mm' }), '4120');
    assert.equal(formatWorkUnitInput(4120, { unit: 'cm' }), '412');
    assert.equal(fromMm(4120, 'm'), 4.12);
    assert.equal(formatWorkUnitInput(4120, { unit: 'm', locale: 'en-US' }), '4.12');
    assert.equal(formatWorkUnitInput(4120, { unit: 'm', locale: 'pt-BR' }), '4,12');
    // round-trip: valor no input com defaultUnit=cm → mm canônico
    const parsedCm = parseUserLinear(formatWorkUnitInput(4120, { unit: 'cm' }), {
      defaultUnit: 'cm',
      locale: 'pt-BR',
    });
    assert.equal(parsedCm.ok, true);
    assert.equal(parsedCm.mm, 4120);
    const parsedM = parseUserLinear(formatWorkUnitInput(4120, { unit: 'm', locale: 'pt-BR' }), {
      defaultUnit: 'm',
      locale: 'pt-BR',
    });
    assert.equal(parsedM.ok, true);
    assert.equal(parsedM.mm, 4120);
  });

  it('suggest-L + recordTripleMeasure em cm preserva as-built (path real)', () => {
    let s = createSession({ profileId: 'essential' });
    // grava parede em mm (default), depois troca unidade de trabalho
    s = recordTripleMeasure(s, 'wall_1_length', 4120, 4120, 4120).session;
    assert.equal(s.measures.wall_1_length.asBuiltMm, 4120);
    s = setSessionSettings(s, { unit: 'cm', locale: 'pt-BR' });
    assert.equal(s.settings.unit, 'cm');
    const sug = suggestHorizontalLFromWalls(s);
    assert.equal(sug.primaryMm, 4120);
    // o que o botão grava em r1 (unidade de trabalho = cm)
    const work = formatWorkUnitInput(sug.primaryMm, {
      unit: s.settings.unit,
      locale: s.settings.locale,
    });
    assert.equal(work, '412');
    // NÃO raw '4120' (que viraria 41200 mm se parseado como cm)
    assert.notEqual(work, '4120');
    // save path real: 3 leituras na unidade cm → as-built 4120 mm
    const rec = recordTripleMeasure(s, 'floor_level_1_L', work, work, work);
    assert.equal(rec.result.ok, true, rec.result.reason);
    assert.equal(rec.session.measures.floor_level_1_L.asBuiltMm, 4120);
    // prova do bug antigo: raw String(mm) com unit=cm multiplica errado
    const bug = recordTripleMeasure(s, 'floor_level_1_L', '4120', '4120', '4120');
    assert.equal(bug.session.measures.floor_level_1_L.asBuiltMm, 41200);
  });

  it('UI sources usam formatWorkUnitInput (não String(mm) cru)', () => {
    const guide = readFileSync(join(root, 'js/ui/guideView.js'), 'utf8');
    const review = readFileSync(join(root, 'js/ui/reviewView.js'), 'utf8');
    assert.match(guide, /formatWorkUnitInput/);
    assert.match(review, /formatWorkUnitInput/);
    // regressão: não preencher r1/slope-L com String(mm) cru
    assert.doesNotMatch(guide, /r1\.value\s*=\s*String\(\s*mm\s*\)/);
    assert.doesNotMatch(review, /slopeL\.value\s*=\s*String\(\s*mm\s*\)/);
  });
});

describe('D-G3 room C×L box roomDimOrder', () => {
  it('CL vs LC inverte compact', () => {
    let s = createSession({ profileId: 'essential' });
    // 4 walls rectangle 5000 x 3000
    s = recordTripleMeasure(s, 'wall_1_length', 5000, 5000, 5000).session;
    s = recordTripleMeasure(s, 'wall_2_length', 3000, 3000, 3000).session;
    s = recordTripleMeasure(s, 'wall_3_length', 5000, 5000, 5000).session;
    s = recordTripleMeasure(s, 'wall_4_length', 3000, 3000, 3000).session;
    const ext = deriveRoomExtents(s);
    assert.equal(ext.complete, true);
    assert.equal(ext.lengthMm, 5000);
    assert.equal(ext.widthMm, 3000);

    const cl = formatRoomBox(s, { roomDimOrder: 'CL', formatMm: (n) => `${n}` });
    assert.equal(cl.ok, true);
    assert.equal(cl.order, 'CL');
    assert.equal(cl.compact, '5000 × 3000');

    const lc = formatRoomBox(s, { roomDimOrder: 'LC', formatMm: (n) => `${n}` });
    assert.equal(lc.order, 'LC');
    assert.equal(lc.compact, '3000 × 5000');
  });

  it('usa width_1 quando presente', () => {
    let s = createSession({ profileId: 'essential' });
    s = recordTripleMeasure(s, 'wall_1_length', 4800, 4800, 4800).session;
    s = recordTripleMeasure(s, 'width_1', 2750, 2750, 2750).session;
    const ext = deriveRoomExtents(s);
    assert.equal(ext.widthMm, 2750);
    assert.equal(ext.sources.width, 'width_1');
  });

  it('não declara caixa completa ao comprimir P1/P2/P3/P5', () => {
    let s = createSession({ profileId: 'essential' });
    s = recordTripleMeasure(s, 'wall_1_length', 5000, 5000, 5000).session;
    s = recordTripleMeasure(s, 'wall_2_length', 3000, 3000, 3000).session;
    s = recordTripleMeasure(s, 'wall_3_length', 5000, 5000, 5000).session;
    s = recordTripleMeasure(s, 'wall_5_length', 4500, 4500, 4500).session;
    const ext = deriveRoomExtents(s);
    assert.equal(ext.complete, false);
    assert.equal(ext.lengthMm, 5000);
    assert.equal(ext.widthMm, null);
    assert.doesNotMatch(String(ext.sources.width || ''), /wall_5/);
  });

  it('polígono de 6 paredes não vira caixa C×L heurística', () => {
    let s = createSession({ profileId: 'generic' });
    s = setSurveyQuantity(s, 'wall', 6);
    for (let n = 1; n <= 6; n++) {
      s = recordTripleMeasure(
        s,
        `wall_${n}_length`,
        3000 + n * 10,
        3000 + n * 10,
        3000 + n * 10
      ).session;
    }
    const ext = deriveRoomExtents(s);
    assert.equal(ext.complete, false);
    assert.equal(ext.lengthMm, null);
    assert.equal(ext.widthMm, null);
  });
});

describe('D-G5 floor pair i% preview matches plumb domain', () => {
  it('parseFloorLevelPairN', () => {
    assert.equal(parseFloorLevelPairN('floor_level_2_L'), 2);
    assert.equal(parseFloorLevelPairN('wall_1_length'), null);
  });

  it('preview incompleto lista missing', () => {
    let s = createSession();
    s = setSurveyModule(s, 'floor_levelness', true);
    s = recordTripleMeasure(s, 'floor_level_1_h1', 0, 0, 0).session;
    const prev = previewFloorPairLevelness(s, 1);
    assert.equal(prev.complete, false);
    assert.ok(prev.missing.includes('h2') || prev.missing.includes('L'));
  });

  it('preview completo usa computeFloorLevelness (mesma math)', () => {
    let s = createSession();
    s = recordTripleMeasure(s, 'floor_level_1_h1', 0, 0, 0).session;
    s = recordTripleMeasure(s, 'floor_level_1_h2', 20, 20, 20).session;
    s = recordTripleMeasure(s, 'floor_level_1_L', 2000, 2000, 2000).session;
    const prev = previewFloorPairLevelness(s, 'floor_level_1_L');
    assert.equal(prev.complete, true);
    assert.ok(prev.result);
    const direct = computeFloorLevelness(0, 20, 2000);
    assert.equal(prev.result.deltaHMm, direct.deltaHMm);
    assert.equal(prev.result.percent, direct.percent);
    assert.equal(prev.result.ratioLabel, direct.ratioLabel);
    assert.match(prev.previewLine, /i = /);
  });
});

describe('D-P6 stage view modules wired', () => {
  it('app importa intake/guide/review views e delega render', () => {
    const app = readAppWiringSource(root);
    assert.match(app, /intakeView\.js['"]/);
    assert.match(app, /guideView\.js['"]/);
    assert.match(app, /reviewView\.js['"]/);
    assert.match(app, /renderIntakeStage\(/);
    assert.match(app, /renderGuideStage\(/);
    assert.match(app, /renderReviewStage\(/);
    // monólito não deve mais conter corpo inline do step-title assignment principal
    assert.ok(existsSync(join(root, 'js/ui/intakeView.js')));
    assert.ok(existsSync(join(root, 'js/ui/guideView.js')));
    assert.ok(existsSync(join(root, 'js/ui/reviewView.js')));
    const intake = readFileSync(join(root, 'js/ui/intakeView.js'), 'utf8');
    const guide = readFileSync(join(root, 'js/ui/guideView.js'), 'utf8');
    const review = readFileSync(join(root, 'js/ui/reviewView.js'), 'utf8');
    assert.match(intake, /export function renderIntakeStage/);
    assert.match(guide, /export function renderGuideStage/);
    assert.match(review, /export function renderReviewStage/);
  });

  it('HTML tem hosts de room-box, glossary, suggest-l, floor preview', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    assert.match(html, /id="room-box-intake"/);
    assert.match(html, /id="room-box-review"/);
    assert.match(html, /id="glossary-guide"/);
    assert.match(html, /id="suggest-l-panel"/);
    assert.match(html, /id="floor-pair-preview"/);
    assert.match(html, /id="suggest-l-slope"/);
  });
});

describe('D-C1 dedicated guide assets + D-C2 glossary', () => {
  it('SVGs dedicados existem e guideImages aponta para eles', () => {
    for (const name of ['floor_level.svg', 'wall_plumb.svg', 'curtain.svg']) {
      assert.ok(existsSync(join(root, 'assets/guide', name)), name);
    }
    assert.equal(getStepImage('floor_level_intro'), 'assets/guide/floor_level.svg');
    assert.equal(getStepImage('wall_plumb_intro'), 'assets/guide/wall_plumb.svg');
    assert.equal(getStepImage('curtain_intro'), 'assets/guide/curtain.svg');
    assert.equal(GUIDE_STEP_IMAGES.floor_level_1_h1, 'assets/guide/floor_level.svg');
    assert.equal(GUIDE_STEP_IMAGES.wall_plumb_1_delta_x, 'assets/guide/wall_plumb.svg');
    assert.equal(GUIDE_STEP_IMAGES.curtain_1_opening_width, 'assets/guide/curtain.svg');
    // não reusa genéricos antigos nestes intros
    assert.notEqual(GUIDE_STEP_IMAGES.floor_level_intro, 'assets/guide/ceiling_slope.svg');
    assert.notEqual(GUIDE_STEP_IMAGES.wall_plumb_intro, 'assets/guide/setup_datum.svg');
    assert.notEqual(GUIDE_STEP_IMAGES.curtain_intro, 'assets/guide/window_width.svg');
  });

  it('glossary tem NPA Int Ext Datum e HTML seguro', () => {
    assert.equal(GLOSSARY_ENTRIES.length, 4);
    assert.ok(GLOSSARY_ENTRIES.some((e) => e.term === 'NPA'));
    assert.ok(GLOSSARY_ENTRIES.some((e) => e.term === 'Int'));
    assert.ok(GLOSSARY_ENTRIES.some((e) => e.term === 'Ext'));
    assert.ok(GLOSSARY_ENTRIES.some((e) => e.term === 'Datum'));
    const html = buildGlossaryHtml();
    assert.match(html, /NPA/);
    assert.match(html, /Int/);
    assert.match(html, /Ext/);
    assert.doesNotMatch(html, /<script/i);
  });
});
