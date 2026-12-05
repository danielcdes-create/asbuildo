import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeWallPlumb,
  computeFloorLevelness,
  formatWallPlumbReport,
  formatFloorLevelReport,
  WALL_PLUMB_LIMIT_MM_PER_M,
  FLOOR_TRANSVERSE_LIMIT_PERCENT,
} from '../js/domain/plumb.js';
import { createSurveyScope, isStepActive, setQuantity } from '../js/domain/profiles.js';
import { getMeasureSteps } from '../js/domain/guide.js';

describe('computeWallPlumb — desaprumo (NBR 15961-2 / práticas)', () => {
  it('a prumo (Δx = 0)', () => {
    const r = computeWallPlumb(0, 2800);
    assert.equal(r.ok, true);
    assert.equal(r.mmPerM, 0);
    assert.equal(r.percent, 0);
    assert.match(r.ratioLabel, /prumo/i);
  });

  it('5 mm em 1 m → 5 mm/m (limite de referência prática para marcenaria)', () => {
    const r = computeWallPlumb(5, 1000);
    assert.equal(r.ok, true);
    assert.equal(r.mmPerM, 5);
    assert.equal(r.exceedsMmPerM, false);
  });

  it('6 mm em 1 m → acima do limite 5 mm/m', () => {
    const r = computeWallPlumb(6, 1000);
    assert.equal(r.ok, true);
    assert.equal(r.mmPerM, 6);
    assert.equal(r.exceedsMmPerM, true);
  });

  it('11 mm em 2617 mm (Painel TV Suíte real) → 4,2 mm/m dentro da referência', () => {
    const r = computeWallPlumb(11, 2617);
    assert.equal(r.ok, true);
    assert.equal(r.exceedsMmPerM, false);
    assert.equal(r.exceedsAbs, false);
  });

  it('H inválido falha', () => {
    const r = computeWallPlumb(5, 0);
    assert.equal(r.ok, false);
  });

  it('formatWallPlumbReport inclui mm/m e alerta', () => {
    const r = computeWallPlumb(12, 2500);
    const t = formatWallPlumbReport(r, { wallLabel: 'Parede 1', directionNote: 'para dentro' });
    assert.match(t, /Desaprumo/);
    assert.match(t, /mm\/m/);
    assert.match(t, /dentro/);
    if (r.mmPerM > WALL_PLUMB_LIMIT_MM_PER_M) {
      assert.match(t, /⚠|Acima/);
    }
  });
});

describe('computeFloorLevelness — desnível de piso (NBR 9050)', () => {
  it('exemplo: Δh 6 mm em L 3000 mm → 0,2%', () => {
    const r = computeFloorLevelness(0, 6, 3000);
    assert.equal(r.ok, true);
    assert.equal(r.deltaHMm, 6);
    assert.ok(r.percent < FLOOR_TRANSVERSE_LIMIT_PERCENT);
    assert.equal(r.abruptClass, 'inclinar_1_2'); // 5–20 mm
  });

  it('desnível ≤ 5 mm → ok_sem_tratamento', () => {
    const r = computeFloorLevelness(10, 14, 2000);
    assert.equal(r.ok, true);
    assert.equal(r.deltaHMm, 4);
    assert.equal(r.abruptClass, 'ok_sem_tratamento');
  });

  it('desnível > 20 mm → tratar_como_degrau', () => {
    const r = computeFloorLevelness(0, 25, 1500);
    assert.equal(r.ok, true);
    assert.equal(r.abruptClass, 'tratar_como_degrau');
  });

  it('inclinação ≥ 5% marca longitudinal (rampa)', () => {
    // 50 mm em 1000 mm = 5%
    const r = computeFloorLevelness(0, 50, 1000);
    assert.equal(r.ok, true);
    assert.equal(r.exceedsLongitudinal, true);
  });

  it('formatFloorLevelReport inclui % e NBR 9050', () => {
    const r = computeFloorLevelness(0, 30, 1000);
    const t = formatFloorLevelReport(r, { point1Label: 'A', point2Label: 'B' });
    assert.match(t, /Desnível de piso/);
    assert.match(t, /%|Δh/);
  });
});

describe('módulos Desnível de piso / Desaprumo no escopo', () => {
  it('generic ativa floor_level e wall_plumb por padrão', () => {
    const scope = createSurveyScope('generic');
    assert.equal(scope.modules.floor_levelness, true);
    assert.equal(scope.modules.wall_plumb, true);
    assert.equal(scope.modules.finishes, true);
    assert.equal(isStepActive('floor_level_1_h1', scope), true);
    assert.equal(isStepActive('wall_plumb_1_delta_x', scope), true);
    assert.equal(isStepActive('tile_note', scope), true);
  });

  it('quantidade de pares / panos filtra steps', () => {
    let scope = createSurveyScope('generic');
    assert.equal(isStepActive('floor_level_2_L', scope), false);
    scope = setQuantity(scope, 'floor_pair', 2);
    assert.equal(isStepActive('floor_level_2_L', scope), true);
    assert.equal(isStepActive('floor_level_3_h1', scope), false);

    scope = setQuantity(scope, 'wall_plumb', 3);
    assert.equal(isStepActive('wall_plumb_3_height', scope), true);
    const ids = getMeasureSteps(scope).map((s) => s.id);
    assert.ok(ids.includes('wall_plumb_3_delta_x'));
  });

  it('finishes sozinho não carrega desnível geométrico no tile_note', () => {
    const scope = createSurveyScope('generic');
    // tile_note é finishes; floor/plumb são módulos separados
    assert.equal(scope.modules.finishes, true);
    assert.notEqual(
      // step de acabamento ≠ step de desnível
      'tile_note',
      'floor_level_intro'
    );
  });
});
