/**
 * Amostragem espacial (3 pontos distintos) vs repetição no mesmo lugar.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  sampleModeForMeasureId,
  spatialFamilyForMeasureId,
  spatialNeedsRecollect,
  SAMPLE_SPATIAL,
  SAMPLE_REPEAT,
} from '../js/domain/sampleStrategy.js';
import { finalizeTriple } from '../js/domain/consensus.js';
import { createSession, recordTripleMeasure, setGuideViewMode } from '../js/domain/session.js';
import { adjacentCollectableMeasureId, measureStepsForSession } from '../js/app/sessionHelpers.js';
import { PRO_GLOBAL_CEILING_HEIGHT_ID, addProWall } from '../js/domain/proSequence.js';

describe('sampleModeForMeasureId', () => {
  it('pé-direito e corridas lineares são espaciais', () => {
    assert.equal(sampleModeForMeasureId('pro_ceiling_height_default'), SAMPLE_SPATIAL);
    assert.equal(sampleModeForMeasureId('ceiling_center'), SAMPLE_SPATIAL);
    assert.equal(sampleModeForMeasureId('ceiling_corner_1'), SAMPLE_SPATIAL);
    assert.equal(sampleModeForMeasureId('wall_1_length'), SAMPLE_SPATIAL);
    assert.equal(sampleModeForMeasureId('pro_wall_2_length'), SAMPLE_SPATIAL);
    assert.equal(sampleModeForMeasureId('door_1_width'), SAMPLE_SPATIAL);
    assert.equal(sampleModeForMeasureId('width_1'), SAMPLE_SPATIAL);
    assert.equal(spatialFamilyForMeasureId('pro_ceiling_height_default'), 'ceiling');
    assert.equal(spatialFamilyForMeasureId('wall_1_length'), 'wall-length');
    assert.equal(spatialFamilyForMeasureId('door_1_width'), 'opening-width');
  });

  it('offsets, espessuras e tomadas continuam repeat', () => {
    assert.equal(sampleModeForMeasureId('outlet_1_height'), SAMPLE_REPEAT);
    assert.equal(sampleModeForMeasureId('door_1_to_corner'), SAMPLE_REPEAT);
    assert.equal(sampleModeForMeasureId('baseboard_1_thickness'), SAMPLE_REPEAT);
    assert.equal(sampleModeForMeasureId('pro_wall_1_plumb_delta_x'), SAMPLE_REPEAT);
    for (const suffix of ['start', 'end', 'depth', 'projection']) {
      assert.equal(sampleModeForMeasureId('pro_wall_1_ceiling_drop_' + suffix), SAMPLE_REPEAT);
      assert.equal(spatialFamilyForMeasureId('pro_wall_1_ceiling_drop_' + suffix), null);
    }
    assert.equal(spatialFamilyForMeasureId('outlet_1_height'), null);
  });
});

describe('finalizeTriple spatial', () => {
  it('variação normal de pé-direito (3 pontos) NÃO pede recoleta', () => {
    const r = finalizeTriple(2680, 2710, 2740, 5, undefined, { sampleMode: SAMPLE_SPATIAL });
    assert.equal(r.ok, true);
    assert.equal(r.needsRecollect, false);
    assert.equal(r.variationExpected, true);
    assert.equal(r.safeMm, 2680);
    assert.ok(r.asBuiltMm != null);
    assert.ok(r.spreadMm > 5);
  });

  it('ponto isolado absurdo (viga/furo) ainda pede recoleta', () => {
    const r = finalizeTriple(2700, 2702, 2550, 5, undefined, { sampleMode: SAMPLE_SPATIAL });
    assert.equal(r.ok, false);
    assert.equal(r.needsRecollect, true);
    assert.match(r.reason, /isolado|viga|furo/i);
  });

  it('repeat continua pedindo recoleta no spread curto', () => {
    const r = finalizeTriple(1100, 1110, 1095, 5);
    assert.equal(r.ok, false);
    assert.equal(r.needsRecollect, true);
  });

  it('spatialNeedsRecollect ignora outlier pequeno', () => {
    assert.equal(
      spatialNeedsRecollect({ usedMedianForOutlier: true, spreadMm: 12, medianMm: 2700 }, 5),
      false
    );
    assert.equal(
      spatialNeedsRecollect({ usedMedianForOutlier: true, spreadMm: 150, medianMm: 2700 }, 5),
      true
    );
    assert.equal(
      spatialNeedsRecollect({ usedMedianForOutlier: false, spreadMm: 150, medianMm: 2700 }, 5),
      false
    );
  });
});

describe('recordTripleMeasure honra o modo da medida', () => {
  it('pé-direito com 30 mm de variação grava as-built e seguro, sem recoleta', () => {
    const s = createSession();
    const { session, result } = recordTripleMeasure(
      s,
      'pro_ceiling_height_default',
      2680,
      2710,
      2740
    );
    assert.equal(result.ok, true);
    const e = session.measures.pro_ceiling_height_default;
    assert.equal(e.status, 'ok');
    assert.equal(e.needsRecollect, false);
    assert.equal(e.sampleMode, SAMPLE_SPATIAL);
    assert.equal(e.safeMm, 2680);
  });

  it('tomada (repeat) com o mesmo spread continua recoleta', () => {
    const s = createSession();
    const { result, session } = recordTripleMeasure(s, 'outlet_1_height', 1100, 1130, 1095);
    assert.equal(result.ok, false);
    assert.equal(session.measures.outlet_1_height.needsRecollect, true);
  });
});

describe('adjacentCollectableMeasureId', () => {
  it('no Pro, pé-direito padrão aponta para a próxima medida da lista', () => {
    let s = createSession({ profileId: 'essential' });
    s = setGuideViewMode(s, 'pro');
    s = addProWall(s).session;
    const ids = measureStepsForSession(s).map((st) => st.id);
    assert.ok(ids.includes(PRO_GLOBAL_CEILING_HEIGHT_ID));
    const fromCeiling = adjacentCollectableMeasureId(s, PRO_GLOBAL_CEILING_HEIGHT_ID, 1);
    assert.ok(fromCeiling);
    assert.notEqual(fromCeiling, PRO_GLOBAL_CEILING_HEIGHT_ID);
    const back = adjacentCollectableMeasureId(s, fromCeiling, -1);
    assert.equal(back, PRO_GLOBAL_CEILING_HEIGHT_ID);
    assert.equal(adjacentCollectableMeasureId(s, ids[ids.length - 1], 1), null);
  });
});
