/**
 * DP 9 (dis_current) → mm. Valores da captura 2026-08-30 e da sessão
 * dump.py ao vivo (21:56 BRT), mais a faixa da spec Tuya cjy.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseDatapoints, fromHex } from '../js/domain/tuyaBle.js';
import {
  DIS_CURRENT_MAX_MM,
  LASER_DP,
  distanceFromDpValue,
  measureMmFromDistanceDp,
  measureReadingFromDatapoints,
  summarizeLaserDatapoints,
  isNewLaserMeasure,
  isLaserMeasureTargetActive,
} from '../js/domain/laserReading.js';

describe('distanceFromDpValue — spec 0…200000 mm', () => {
  it('2383 mm da captura Smart Life', () => {
    const r = distanceFromDpValue(2383);
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.mm, 2383);
  });

  it('8004 mm do dump.py ao vivo', () => {
    const r = distanceFromDpValue(8004);
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.mm, 8004);
  });

  it('0 mm é legal na spec (estado inicial)', () => {
    const r = distanceFromDpValue(0);
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.mm, 0);
  });

  it('teto da spec 200000 mm passa; 200001 recusa', () => {
    assert.equal(distanceFromDpValue(DIS_CURRENT_MAX_MM).ok, true);
    assert.equal(distanceFromDpValue(DIS_CURRENT_MAX_MM + 1).ok, false);
  });

  it('não-inteiro recusa', () => {
    assert.equal(distanceFromDpValue(1.5).ok, false);
    assert.equal(distanceFromDpValue('2383').ok, false);
  });
});

describe('measureMmFromDistanceDp — r1/r2/r3', () => {
  it('recusa 0 mm (ainda não mediu)', () => {
    const r = measureMmFromDistanceDp(0);
    assert.equal(r.ok, false);
    assert.match(r.reason, /sem medida/i);
  });

  it('aceita 2047 mm (primeiro MEASURE do dump.py)', () => {
    const r = measureMmFromDistanceDp(2047);
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.mm, 2047);
  });
});

describe('summarize / measureReading a partir dos hex da captura', () => {
  it('lote inicial: DP 8=118, DP 9=0, DP 10=OFF', () => {
    const points = [
      ...parseDatapoints(fromHex('08040176')),
      ...parseDatapoints(fromHex('09020400000000')),
      ...parseDatapoints(fromHex('0a010100')),
    ];
    const s = summarizeLaserDatapoints(points);
    assert.equal(s.unitRaw, 0x76);
    assert.equal(s.distanceMm, 0);
    assert.equal(s.laserOn, false);
    assert.equal(measureReadingFromDatapoints(points).ok, false);
  });

  it('MEASURE 12:35:47: laser ON + 2383 mm preenche o campo', () => {
    const points = [
      ...parseDatapoints(fromHex('0a010101')),
      ...parseDatapoints(fromHex('0902040000094f')),
    ];
    const s = summarizeLaserDatapoints(points);
    assert.equal(s.laserOn, true);
    assert.equal(s.distanceMm, 2383);
    const reading = measureReadingFromDatapoints(points);
    assert.equal(reading.ok, true);
    if (reading.ok) assert.equal(reading.mm, 2383);
  });

  it('ids batem com LASER_DP', () => {
    assert.equal(LASER_DP.UNIT, 8);
    assert.equal(LASER_DP.DISTANCE, 9);
    assert.equal(LASER_DP.LASER, 10);
  });

  it('lote sem DP 9 não mede', () => {
    const r = measureReadingFromDatapoints(parseDatapoints(fromHex('0a010101')));
    assert.equal(r.ok, false);
    assert.match(r.reason, /DP 9/i);
  });
});

describe('isNewLaserMeasure — ignora eco do mesmo DP 9', () => {
  it('primeiro mm passa; repetir o mesmo recusa; valor novo passa', () => {
    assert.equal(isNewLaserMeasure(null, 2383), true);
    assert.equal(isNewLaserMeasure(2383, 2383), false);
    assert.equal(isNewLaserMeasure(2383, 1804), true);
    assert.equal(isNewLaserMeasure(undefined, Number.NaN), false);
  });
});

describe('isLaserMeasureTargetActive — menu Lista/Pro', () => {
  it('wizard com form visível é alvo', () => {
    assert.equal(
      isLaserMeasureTargetActive({
        freeListMenuShowing: false,
        guideStepViewHidden: false,
        measureFormHidden: false,
      }),
      true
    );
  });

  it('menu lista/pro não é alvo mesmo se #measure-form não tem hidden', () => {
    assert.equal(
      isLaserMeasureTargetActive({
        freeListMenuShowing: true,
        guideStepViewHidden: true,
        measureFormHidden: false,
      }),
      false
    );
  });
});
