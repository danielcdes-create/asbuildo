import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSession,
  hasWidePhoto,
  hasBasicDescription,
  canAccessMeasureGuide,
  setWidePhoto,
  setBasicDescription,
  advanceFromIntake,
  getMeasureStepsIfAllowed,
  recordTripleMeasure,
  goToReview,
  exportSummaryText,
} from '../js/domain/session.js';
import { getAllSteps, getMeasureSteps } from '../js/domain/guide.js';

const FAKE_PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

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
    assert.match(r.error, /foto ampla|descrição/i);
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
    assert.match(adv.error, /descrição/i);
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
    assert.match(adv.error, /foto/i);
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

  it('descrição só com espaços não conta', () => {
    let s = createSession();
    s = setWidePhoto(s, FAKE_PHOTO);
    s = setBasicDescription(s, '   ');
    assert.equal(canAccessMeasureGuide(s), false);
  });
});

describe('recordTripleMeasure na sessão', () => {
  it('grava final quando spread ok e marca recoleta quando não', () => {
    let s = createSession({ toleranceMm: 2 });
    s = setWidePhoto(s, FAKE_PHOTO);
    s = setBasicDescription(s, 'Teste');
    const ok = recordTripleMeasure(s, 'wall_A_length', 2000, 2001, 1999);
    assert.equal(ok.result.ok, true);
    assert.equal(ok.session.measures.wall_A_length.finalMm, 2000);
    assert.equal(ok.session.measures.wall_A_length.needsRecollect, false);

    const bad = recordTripleMeasure(ok.session, 'wall_B_length', 1000, 1020, 1010);
    assert.equal(bad.result.ok, false);
    assert.equal(bad.session.measures.wall_B_length.finalMm, null);
    assert.equal(bad.session.measures.wall_B_length.needsRecollect, true);
  });

  it('exportSummaryText lista finais e recoletas', () => {
    let s = createSession();
    s = setWidePhoto(s, FAKE_PHOTO);
    s = setBasicDescription(s, 'Cozinha de teste');
    s = recordTripleMeasure(s, 'wall_A_length', 3000, 3000, 3000).session;
    s = goToReview(s);
    const text = exportSummaryText(s, getMeasureSteps());
    assert.match(text, /wall_A_length/);
    assert.match(text, /3000 mm/);
    assert.match(text, /ASBUILDO/);
  });
});
