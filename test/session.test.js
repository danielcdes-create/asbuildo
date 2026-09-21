import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSession,
  hasWidePhoto,
  hasBasicDescription,
  canAccessMeasureGuide,
  canContinueSurvey,
  setWidePhoto,
  setBasicDescription,
  advanceFromIntake,
  getMeasureStepsIfAllowed,
  recordTripleMeasure,
  markMeasureAbsent,
  clearMeasureAbsent,
  isMeasureResolved,
  goToReview,
  exportSummaryText,
} from '../js/domain/session.js';
import { stripSessionPhoto } from '../js/domain/sessionLibrary.js';
import { getAllSteps, getMeasureSteps } from '../js/domain/guide.js';

const FAKE_PHOTO =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('gate foto ampla + descrição', () => {
  it('sessão nova não tem foto nem descrição e não acessa o guia', () => {
    const s = createSession();
    assert.equal(s.stage, 'intake');
    assert.equal(hasWidePhoto(s), false);
    assert.equal(hasBasicDescription(s), false);
    assert.equal(canAccessMeasureGuide(s), false);
  });

  it('bloquear passos de medição sem foto e sem descrição', () => {
    const s = createSession();
    const r = getMeasureStepsIfAllowed(s, getAllSteps());
    assert.equal(r.ok, false);
    assert.equal(r.steps.length, 0);
    assert.match(r.reason, /foto ampla|descrição/i);
  });

  it('bloquear com só foto (sem descrição)', () => {
    let s = createSession();
    s = setWidePhoto(s, FAKE_PHOTO, 'wide.jpg');
    assert.equal(hasWidePhoto(s), true);
    assert.equal(canAccessMeasureGuide(s), false);
    const r = getMeasureStepsIfAllowed(s, getAllSteps());
    assert.equal(r.ok, false);
    const adv = advanceFromIntake(s);
    assert.equal(adv.ok, false);
    assert.match(adv.reason, /cômodo|descrição|nome/i);
  });

  it('coleta geral pede o nome desta coleta', () => {
    let s = createSession();
    s = setWidePhoto(s, FAKE_PHOTO, 'ampla.png');
    s = { ...s, locationKind: 'work', roomName: '', basicDescription: '' };
    const adv = advanceFromIntake(s);
    assert.equal(adv.ok, false);
    assert.match(adv.reason, /nome desta coleta/);
    assert.doesNotMatch(adv.reason, /cômodo/);
  });

  it('bloquear com só descrição (sem foto)', () => {
    let s = createSession();
    s = setBasicDescription(s, 'Cozinha pequena com pilar e tanque sob a janela.');
    assert.equal(hasBasicDescription(s), true);
    assert.equal(canAccessMeasureGuide(s), false);
    const r = getMeasureStepsIfAllowed(s, getAllSteps());
    assert.equal(r.ok, false);
    const adv = advanceFromIntake(s);
    assert.equal(adv.ok, false);
    assert.match(adv.reason, /foto/i);
  });

  it('com foto e descrição, orientações de medida ficam disponíveis', () => {
    let s = createSession();
    s = setWidePhoto(s, FAKE_PHOTO, 'ambiente.png');
    s = setBasicDescription(
      s,
      'Cozinha/área de serviço integrada à sala, pilar branco, geladeira, fogão, bancada, tanque e janela deslizante.'
    );
    assert.equal(canAccessMeasureGuide(s), true);
    const r = getMeasureStepsIfAllowed(s, getAllSteps());
    assert.equal(r.ok, true);
    assert.ok(r.steps.length > 0);
    const adv = advanceFromIntake(s);
    assert.equal(adv.ok, true);
    assert.equal(adv.session.stage, 'guided_measure');
  });

  it('setWidePhoto rejeita URL não-data:image (alinha hasWidePhoto)', () => {
    let s = createSession();
    s = setWidePhoto(s, 'https://cdn.example/foto.jpg', 'x.jpg');
    assert.equal(s.widePhotoDataUrl, null);
    assert.equal(hasWidePhoto(s), false);
    s = setWidePhoto(s, FAKE_PHOTO, 'ok.png');
    assert.equal(hasWidePhoto(s), true);
  });

  it('canContinueSurvey após strip de cota (sem foto) se já no guia', () => {
    let s = createSession();
    s = setWidePhoto(s, FAKE_PHOTO, 'a.png');
    s = setBasicDescription(s, 'Cozinha em medição');
    s = { ...s, stage: 'guided_measure' };
    assert.equal(canAccessMeasureGuide(s), true);
    assert.equal(canContinueSurvey(s), true);
    s = stripSessionPhoto(s);
    s = { ...s, stage: 'guided_measure' };
    assert.equal(hasWidePhoto(s), false);
    assert.equal(canAccessMeasureGuide(s), false);
    assert.equal(canContinueSurvey(s), true, 'não expulsa mid-guia só por falta de foto');
    assert.equal(goToReview(s).stage, 'review');
  });

  it('descrição só com espaços não conta', () => {
    let s = createSession();
    s = setWidePhoto(s, FAKE_PHOTO);
    s = setBasicDescription(s, '   ');
    assert.equal(canAccessMeasureGuide(s), false);
  });
});

describe('recordTripleMeasure na sessão', () => {
  it('grava as-built (média) e seguro (mín); recoleta se spread alto', () => {
    let s = createSession({ toleranceMm: 5 });
    s = setWidePhoto(s, FAKE_PHOTO);
    s = setBasicDescription(s, 'Teste');
    const ok = recordTripleMeasure(s, 'wall_1_length', 2000, 2001, 1999);
    assert.equal(ok.result.ok, true);
    assert.equal(ok.session.measures.wall_1_length.asBuiltMm, 2000);
    assert.equal(ok.session.measures.wall_1_length.finalMm, 2000);
    assert.equal(ok.session.measures.wall_1_length.safeMm, 1999);
    assert.equal(ok.session.measures.wall_1_length.minMm, 1999);
    assert.equal(ok.session.measures.wall_1_length.maxMm, 2001);
    assert.equal(ok.session.measures.wall_1_length.needsRecollect, false);

    const bad = recordTripleMeasure(ok.session, 'outlet_1_height', 1000, 1020, 1010);
    assert.equal(bad.result.ok, false);
    assert.equal(bad.session.measures.outlet_1_height.finalMm, null);
    assert.equal(bad.session.measures.outlet_1_height.asBuiltMm, null);
    assert.equal(bad.session.measures.outlet_1_height.needsRecollect, true);
    // variação observada não é apagada
    assert.equal(bad.session.measures.outlet_1_height.minMm, 1000);
    assert.equal(bad.session.measures.outlet_1_height.maxMm, 1020);
  });

  it('exportSummaryText lista as-built, seguro e recoletas', () => {
    let s = createSession();
    s = setWidePhoto(s, FAKE_PHOTO);
    s = setBasicDescription(s, 'Cozinha de teste');
    s = recordTripleMeasure(s, 'wall_1_length', 3000, 3000, 3000).session;
    s = goToReview(s);
    const text = exportSummaryText(s, getMeasureSteps(s.surveyScope));
    assert.match(text, /Parede|comprimento/i);
    assert.doesNotMatch(text, /\[wall_1_length\]/);
    assert.match(text, /as-built|3000|3\.000/);
    assert.match(text, /mín|seguro/i);
    assert.match(text, /ASBUILDO/);
    assert.match(text, /mm|SI|NPA/i);
    assert.match(text, /ANTI-HORÁR|anti-horár|entrada/i);
  });

  it('markMeasureAbsent: sem número inventado; conta como resolvido', () => {
    let s = createSession();
    s = setWidePhoto(s, FAKE_PHOTO);
    s = setBasicDescription(s, 'Sem rodapé na parede C');
    // legado ou canônico → grava em baseboard_1_height
    s = markMeasureAbsent(s, 'baseboard_height', 'Parede C e atrás da geladeira: sem rodapé');
    const e = s.measures.baseboard_1_height || s.measures.baseboard_height;
    assert.ok(e);
    assert.equal(e.notApplicable, true);
    assert.equal(e.status, 'absent');
    assert.equal(e.asBuiltMm, null);
    assert.equal(e.needsRecollect, false);
    assert.equal(isMeasureResolved(e), true);
    assert.match(e.notes, /sem rodapé/i);

    const text = exportSummaryText(s, getMeasureSteps());
    assert.match(text, /Rodapé|altura/i);
    assert.doesNotMatch(text, /\[baseboard_1_height\]|\[baseboard_height\]/);
    assert.match(text, /AUSENTE|N\/A/i);

    s = clearMeasureAbsent(s, 'baseboard_height');
    assert.equal(s.measures.baseboard_1_height.status, 'pending');
    assert.match(s.measures.baseboard_1_height.notes, /sem rodapé/i);
    assert.equal(isMeasureResolved(s.measures.baseboard_1_height), false);
    assert.equal(s.measures.baseboard_height, undefined);
    assert.equal(isMeasureResolved(undefined), false);
  });
});
