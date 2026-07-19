import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MEASURE_ID_ALIASES,
  migrateMeasureIds,
  isCustomMeasureId,
  customMeasureIds,
} from '../js/domain/measureIds.js';
import {
  createSession,
  hydrateSession,
  recordTripleMeasure,
  displayMeasureTitle,
  exportSummaryText,
} from '../js/domain/session.js';
import { getMeasureSteps } from '../js/domain/guide.js';
import { isStepActive, createSurveyScope } from '../js/domain/profiles.js';

describe('renomeação de IDs legados', () => {
  it('aliases cobrem as larguras antigas', () => {
    assert.equal(MEASURE_ID_ALIASES.width_near_fridge, 'width_zone_1');
    assert.equal(MEASURE_ID_ALIASES.width_near_stove, 'width_zone_2');
    assert.equal(MEASURE_ID_ALIASES.width_near_sink, 'width_zone_3');
  });

  it('migrateMeasureIds move dados do storage antigo', () => {
    const m = migrateMeasureIds({
      width_near_fridge: { id: 'width_near_fridge', asBuiltMm: 3000, notes: 'z1' },
      wall_A_length: { id: 'wall_A_length', asBuiltMm: 4000 },
    });
    assert.equal(m.width_near_fridge, undefined);
    assert.equal(m.width_zone_1.asBuiltMm, 3000);
    assert.equal(m.width_zone_1.id, 'width_zone_1');
    assert.equal(m.wall_A_length.asBuiltMm, 4000);
  });

  it('hydrateSession aplica migração de IDs', () => {
    const h = hydrateSession({
      id: 'old',
      stage: 'review',
      measures: {
        width_near_sink: { id: 'width_near_sink', asBuiltMm: 2500, status: 'ok' },
      },
      surveyScope: { profileId: 'generic', modules: { core: true } },
    });
    assert.ok(h.measures.width_zone_3);
    assert.equal(h.measures.width_near_sink, undefined);
  });
});

describe('medidas extras (custom)', () => {
  it('IDs custom_1..5 e módulo extras ativo no generic', () => {
    const ids = customMeasureIds();
    assert.deepEqual(ids, ['custom_1', 'custom_2', 'custom_3', 'custom_4', 'custom_5']);
    const scope = createSurveyScope('generic');
    assert.equal(scope.modules.extras, true);
    assert.equal(isStepActive('custom_1', scope), true);
    assert.equal(isCustomMeasureId('custom_3'), true);
    assert.equal(isCustomMeasureId('wall_A_length'), false);
  });

  it('recordTripleMeasure grava customLabel no export', () => {
    let s = createSession({ profileId: 'generic' });
    s = recordTripleMeasure(
      s,
      'custom_1',
      1000,
      1000,
      1000,
      'ok',
      'Vão do nicho sob a escada'
    ).session;
    assert.equal(s.measures.custom_1.customLabel, 'Vão do nicho sob a escada');
    assert.equal(s.measures.custom_1.asBuiltMm, 1000);
    const title = displayMeasureTitle(
      { id: 'custom_1', title: 'Medida extra 1' },
      s.measures.custom_1
    );
    assert.equal(title, 'Vão do nicho sob a escada');
    const text = exportSummaryText(s, getMeasureSteps(s.surveyScope));
    assert.match(text, /Vão do nicho sob a escada/);
    assert.match(text, /custom_1/);
  });
});

describe('parse de unidade via ProjectSettings (unit, não só defaultUnit)', () => {
  it('parseUserLinear com { unit: cm } interpreta número nu em cm', async () => {
    const { parseUserLinear } = await import('../js/domain/units.js');
    const r = parseUserLinear('300', { unit: 'cm', locale: 'pt-BR' });
    assert.equal(r.ok, true);
    assert.equal(r.mm, 3000);
  });

  it('addSlope usa unidade do projeto para L', async () => {
    const { addSlope, listCeilingHeights } = await import('../js/domain/session.js');
    let s = createSession({
      profileId: 'generic',
      settings: { unit: 'cm', toleranceMm: 5, locale: 'pt-BR' },
    });
    s = {
      ...s,
      settings: { ...s.settings, unit: 'cm' },
      toleranceMm: 5,
    };
    s = recordTripleMeasure(s, 'ceiling_corner_1', '270', '270', '270').session;
    s = recordTripleMeasure(s, 'ceiling_corner_2', '268', '268', '268').session;
    const pts = listCeilingHeights(s, getMeasureSteps(s.surveyScope));
    assert.ok(pts.length >= 2);
    const as = addSlope(s, {
      point1Id: pts[0].id,
      point2Id: pts[1].id,
      point1Label: 'A',
      point2Label: 'B',
      h1Mm: pts[0].heightMm,
      h2Mm: pts[1].heightMm,
      lengthMm: '300',
      directionNote: 'teste',
    });
    assert.equal(as.ok, true);
    assert.equal(as.entry.lengthMm, 3000);
  });
});
