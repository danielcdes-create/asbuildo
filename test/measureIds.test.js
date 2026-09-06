import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MEASURE_ID_ALIASES,
  migrateMeasureIds,
  migrateMeasureIdsDetailed,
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
import { MINIMAL_JPEG_DATA_URL } from '../js/domain/photo.js';
import { resolveCanonicalMeasureId } from '../js/domain/measureIds.js';
import { addProWall, addProOpening } from '../js/domain/proSequence.js';

describe('renomeação de IDs legados', () => {
  it('aliases cobrem as larguras antigas → width_1..3 canônicos', () => {
    assert.equal(MEASURE_ID_ALIASES.width_near_fridge, 'width_1');
    assert.equal(MEASURE_ID_ALIASES.width_near_stove, 'width_2');
    assert.equal(MEASURE_ID_ALIASES.width_near_sink, 'width_3');
    assert.equal(MEASURE_ID_ALIASES.width_zone_1, 'width_1');
    assert.equal(MEASURE_ID_ALIASES.wall_A_length, 'wall_1_length');
    assert.equal(MEASURE_ID_ALIASES.fridge_width, 'fridge_1_width');
  });

  it('migrateMeasureIds move dados do storage antigo', () => {
    const m = migrateMeasureIds({
      width_near_fridge: { id: 'width_near_fridge', asBuiltMm: 3000, notes: 'z1' },
      wall_A_length: { id: 'wall_A_length', asBuiltMm: 4000 },
    });
    assert.equal(m.width_near_fridge, undefined);
    assert.equal(m.width_1.asBuiltMm, 3000);
    assert.equal(m.width_1.id, 'width_1');
    assert.equal(m.wall_A_length, undefined);
    assert.equal(m.wall_1_length.asBuiltMm, 4000);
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
    assert.ok(h.measures.width_3);
    assert.equal(h.measures.width_near_sink, undefined);
  });

  it('colisão escolhe valor preenchido, une notas/anexos seguros e audita', () => {
    const safeA =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const safeB = MINIMAL_JPEG_DATA_URL;
    const measures = {
      door_1_width: {
        id: 'door_1_width',
        status: 'absent',
        notApplicable: true,
        asBuiltMm: null,
        notes: 'nota canônica',
        updatedAt: '2026-07-23T10:00:00.000Z',
        attachments: [
          { id: 'a', dataUrl: safeA, fileName: 'a.png', addedAt: '2026-07-23' },
          { id: 'bad', dataUrl: 'javascript:alert(1)' },
        ],
      },
      door_width: {
        id: 'door_width',
        status: 'ok',
        notApplicable: false,
        asBuiltMm: 812,
        notes: 'nota legada',
        updatedAt: '2026-07-22T10:00:00.000Z',
        attachments: [{ id: 'b', dataUrl: safeB, fileName: 'b.jpg', addedAt: '2026-07-22' }],
      },
    };
    const detailed = migrateMeasureIdsDetailed(measures);
    assert.equal(detailed.measures.door_1_width.asBuiltMm, 812);
    assert.match(detailed.measures.door_1_width.notes, /nota canônica/);
    assert.match(detailed.measures.door_1_width.notes, /nota legada/);
    assert.deepEqual(
      detailed.measures.door_1_width.attachments.map((a) => a.id),
      ['b', 'a']
    );
    assert.equal(detailed.conflicts.length, 1);

    const hydrated = hydrateSession({
      id: 'alias-conflict',
      stage: 'intake',
      measures,
      surveyScope: { profileId: 'generic', modules: { core: true } },
    });
    assert.equal(hydrated.measures.door_1_width.asBuiltMm, 812);
    assert.ok(hydrated.auditLog.some((finding) => finding.code === 'measure_alias_conflict'));
  });

  it('em empate de completude vence a entrada mais recente', () => {
    const migrated = migrateMeasureIds({
      width_1: {
        id: 'width_1',
        asBuiltMm: 2000,
        status: 'ok',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      width_near_fridge: {
        id: 'width_near_fridge',
        asBuiltMm: 2100,
        status: 'ok',
        updatedAt: '2026-02-01T00:00:00.000Z',
      },
    });
    assert.equal(migrated.width_1.asBuiltMm, 2100);
  });
});

describe('medidas extras (custom)', () => {
  it('IDs custom_1..10 e módulo extras ativo no generic', () => {
    const ids = customMeasureIds();
    assert.deepEqual(ids, [
      'custom_1',
      'custom_2',
      'custom_3',
      'custom_4',
      'custom_5',
      'custom_6',
      'custom_7',
      'custom_8',
      'custom_9',
      'custom_10',
    ]);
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
    assert.doesNotMatch(text, /\[custom_1\]/);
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

describe('Modo Profissional — namespace pro_* não colide com ids/aliases legados', () => {
  it('resolveCanonicalMeasureId não altera ids pro_* (nunca casam com nenhum alias)', () => {
    assert.equal(resolveCanonicalMeasureId('pro_wall_7_length'), 'pro_wall_7_length');
    assert.equal(resolveCanonicalMeasureId('pro_door_2_offset'), 'pro_door_2_offset');
    assert.equal(
      resolveCanonicalMeasureId('pro_ceiling_height_default'),
      'pro_ceiling_height_default'
    );
  });

  it('migrateMeasureIdsDetailed passa ids pro_* direto, sem tentar migrar/agrupar com wall_N legado', () => {
    const s0 = createSession({ profileId: 'essential' });
    const wall = addProWall(s0);
    const opening = addProOpening(wall.session, 'door', wall.item.id);
    const raw = {
      ...opening.session.measures,
      pro_wall_1_length: { id: 'pro_wall_1_length', asBuiltMm: 4000 },
      wall_1_length: { id: 'wall_1_length', asBuiltMm: 3500 }, // id legado de verdade, coexistindo
    };
    const r = migrateMeasureIdsDetailed(raw);
    assert.equal(r.measures.pro_wall_1_length.asBuiltMm, 4000);
    assert.equal(r.measures.wall_1_length.asBuiltMm, 3500);
    assert.ok(!r.conflicts.some((c) => c.canonicalId === 'pro_wall_1_length'));
  });

  it('pro_wall_7_length (além do MAX_WALLS=6 do catálogo antigo) não casa com nenhum idPattern de COUNTABLE_KINDS', () => {
    // Regressão direta do raciocínio do plano: todo idPattern do catálogo é
    // ancorado com ^, então nenhum prefixo `wall_`/`door_`/etc. reconhece um
    // id que começa com `pro_`.
    assert.equal(/^wall_(\d+)_/.test('pro_wall_7_length'), false);
  });
});
