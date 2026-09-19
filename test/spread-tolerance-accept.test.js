/**
 * F2 (PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE.md): tolerância de spread
 * ciente do instrumento (trena dispersa mais que laser) + válvula de escape
 * "Aceitar assim mesmo" para o ponto preso em recoleta.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolveSpreadToleranceMm, DEFAULT_TOLERANCE_MM } from '../js/domain/consensus.js';
import { createSession, recordTripleMeasure, acceptSpreadMeasure } from '../js/domain/session.js';
import { exportMeasuresCsv, exportHumanReport } from '../js/domain/export.js';

describe('resolveSpreadToleranceMm — tolerância por instrumento', () => {
  it('trena: max(base×3, 15) — base 5 → 15; base 10 → 30', () => {
    assert.equal(resolveSpreadToleranceMm(5, 'tape'), 15);
    assert.equal(resolveSpreadToleranceMm(10, 'tape'), 30);
    // base×3 abaixo do piso de 15 → vale o piso
    assert.equal(resolveSpreadToleranceMm(2, 'tape'), 15);
  });

  it('laser (d9) e instrumento desconhecido/null: base intocada', () => {
    assert.equal(resolveSpreadToleranceMm(5, 'd9'), 5);
    assert.equal(resolveSpreadToleranceMm(5, null), 5);
    assert.equal(resolveSpreadToleranceMm(5, undefined), 5);
    assert.equal(resolveSpreadToleranceMm(5, 'outra_coisa'), 5);
  });

  it('base inválida cai no DEFAULT_TOLERANCE_MM', () => {
    assert.equal(resolveSpreadToleranceMm(null, null), DEFAULT_TOLERANCE_MM);
    assert.equal(resolveSpreadToleranceMm(-1, null), DEFAULT_TOLERANCE_MM);
    assert.equal(resolveSpreadToleranceMm(NaN, 'tape'), Math.max(DEFAULT_TOLERANCE_MM * 3, 15));
  });
});

describe('recordTripleMeasure — instrumento afeta a tolerância de spread', () => {
  const READINGS = [1100, 1110, 1095]; // spread 15 mm — altura de tomada na trena

  it('trena: spread 15 dentro da tolerância efetiva (15) → OK', () => {
    const s = createSession();
    const { session, result } = recordTripleMeasure(
      s,
      'outlet_1_height',
      ...READINGS,
      '',
      undefined,
      {
        instrument: 'tape',
      }
    );
    assert.equal(result.ok, true);
    const e = session.measures.outlet_1_height;
    assert.equal(e.status, 'ok');
    assert.equal(e.instrument, 'tape');
    assert.ok(e.asBuiltMm != null);
  });

  it('laser (d9): mesmas leituras excedem a base (5) → recoleta, como sempre', () => {
    const s = createSession();
    const { session, result } = recordTripleMeasure(
      s,
      'outlet_1_height',
      ...READINGS,
      '',
      undefined,
      {
        instrument: 'd9',
      }
    );
    assert.equal(result.ok, false);
    assert.equal(session.measures.outlet_1_height.status, 'recollect');
  });

  it('sem instrumento: comportamento atual preservado (base)', () => {
    const s = createSession();
    const { result } = recordTripleMeasure(s, 'outlet_1_height', ...READINGS);
    assert.equal(result.ok, false);
  });

  it('instrumento herdado do registro anterior (prev) também conta', () => {
    let s = createSession();
    // 1º save marca o instrumento (leituras boas para não travar)
    s = recordTripleMeasure(s, 'outlet_1_height', 1100, 1101, 1100, '', undefined, {
      instrument: 'tape',
    }).session;
    // 2º save sem opts.instrument: herda 'tape' → tolerância 15
    const { result } = recordTripleMeasure(s, 'outlet_1_height', 1100, 1110, 1095);
    assert.equal(result.ok, true);
  });
});

describe('acceptSpreadMeasure — válvula de escape do spread', () => {
  function recollectSession() {
    const s = createSession();
    return recordTripleMeasure(s, 'outlet_1_height', 1100, 1130, 1095).session; // spread 35
  }

  it('aceita: mediana vira as-built, mínimo vira seguro, flag registrada', () => {
    const s = recollectSession();
    const r = acceptSpreadMeasure(s, 'outlet_1_height');
    assert.equal(r.ok, true);
    const e = r.session.measures.outlet_1_height;
    assert.equal(e.status, 'ok');
    assert.equal(e.needsRecollect, false);
    assert.equal(e.spreadAccepted, true);
    assert.equal(e.asBuiltMm, 1100); // mediana de 1095/1100/1130
    assert.equal(e.safeMm, 1095); // mínimo
    assert.equal(e.finalMm, 1100);
  });

  it('recoleta posterior com spread ok limpa a flag', () => {
    const s = recollectSession();
    const accepted = acceptSpreadMeasure(s, 'outlet_1_height');
    assert.equal(accepted.ok, true);
    const { session } = recordTripleMeasure(accepted.session, 'outlet_1_height', 1100, 1101, 1099);
    const e = session.measures.outlet_1_height;
    assert.equal(e.spreadAccepted, false);
    assert.equal(e.status, 'ok');
  });

  it('ponto que não está em recoleta → not_recollect, sessão intacta', () => {
    const s = createSession();
    const ok = recordTripleMeasure(s, 'outlet_1_height', 1100, 1101, 1100).session;
    const r = acceptSpreadMeasure(ok, 'outlet_1_height');
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'not_recollect');
    assert.equal(r.session, ok);
  });

  it('leitura inválida não apaga o instrumento do ponto (tolerância sobrevive à recoleta)', () => {
    let s = createSession();
    s = recordTripleMeasure(s, 'outlet_1_height', 1100, 1101, 1100, '', undefined, {
      instrument: 'tape',
    }).session;
    const kept = s.measures.outlet_1_height;
    const { session } = recordTripleMeasure(s, 'outlet_1_height', 1100, '', 1100);
    assert.equal(session.measures.outlet_1_height.status, 'ok');
    assert.equal(session.measures.outlet_1_height.asBuiltMm, kept.asBuiltMm);
    assert.equal(session.measures.outlet_1_height.instrument, 'tape');
  });

  it('recoleta sem leituras válidas (parse falhou) → no_readings', () => {
    const s = createSession();
    const bad = recordTripleMeasure(s, 'outlet_1_height', 'abc', '', null).session;
    assert.equal(bad.measures.outlet_1_height, undefined);
    const r = acceptSpreadMeasure(bad, 'outlet_1_height');
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'not_recollect');
  });

  it('exports carregam a ressalva: CSV com spread_accepted=1 e relatório com ATENÇÃO', () => {
    const s = recollectSession();
    const r = acceptSpreadMeasure(s, 'outlet_1_height');
    assert.equal(r.ok, true);
    const steps = [{ id: 'outlet_1_height', title: 'Tomada 1 — altura', kind: 'measure' }];
    const csv = exportMeasuresCsv(r.session, steps);
    assert.match(csv, /spread_accepted/);
    const row = csv.split('\n').find((l) => l.startsWith('outlet_1_height'));
    assert.ok(row, 'linha do outlet_1_height no CSV');
    const columns = csv.split('\n')[0].split(',');
    assert.equal(row.split(',')[columns.indexOf('spread_accepted')], '1');
    const report = exportHumanReport(r.session, steps);
    assert.match(
      report,
      /EXCEÇÃO \(regra de repetição permanece fail, não pass\): amplitude 35 mm/
    );
  });
});
