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
  const READINGS = [3200, 3210, 3195]; // spread 15 mm — parede de 3,2 m na trena

  it('trena: spread 15 dentro da tolerância efetiva (15) → OK', () => {
    const s = createSession();
    const { session, result } = recordTripleMeasure(
      s,
      'wall_1_length',
      ...READINGS,
      '',
      undefined,
      {
        instrument: 'tape',
      }
    );
    assert.equal(result.ok, true);
    const e = session.measures.wall_1_length;
    assert.equal(e.status, 'ok');
    assert.equal(e.instrument, 'tape');
    assert.ok(e.asBuiltMm != null);
  });

  it('laser (d9): mesmas leituras excedem a base (5) → recoleta, como sempre', () => {
    const s = createSession();
    const { session, result } = recordTripleMeasure(
      s,
      'wall_1_length',
      ...READINGS,
      '',
      undefined,
      {
        instrument: 'd9',
      }
    );
    assert.equal(result.ok, false);
    assert.equal(session.measures.wall_1_length.status, 'recollect');
  });

  it('sem instrumento: comportamento atual preservado (base)', () => {
    const s = createSession();
    const { result } = recordTripleMeasure(s, 'wall_1_length', ...READINGS);
    assert.equal(result.ok, false);
  });

  it('instrumento herdado do registro anterior (prev) também conta', () => {
    let s = createSession();
    // 1º save marca o instrumento (leituras boas para não travar)
    s = recordTripleMeasure(s, 'wall_1_length', 3200, 3201, 3200, '', undefined, {
      instrument: 'tape',
    }).session;
    // 2º save sem opts.instrument: herda 'tape' → tolerância 15
    const { result } = recordTripleMeasure(s, 'wall_1_length', 3200, 3210, 3195);
    assert.equal(result.ok, true);
  });
});

describe('acceptSpreadMeasure — válvula de escape do spread', () => {
  function recollectSession() {
    const s = createSession();
    return recordTripleMeasure(s, 'wall_1_length', 3200, 3230, 3195).session; // spread 35
  }

  it('aceita: mediana vira as-built, mínimo vira seguro, flag registrada', () => {
    const s = recollectSession();
    const r = acceptSpreadMeasure(s, 'wall_1_length');
    assert.equal(r.ok, true);
    const e = r.session.measures.wall_1_length;
    assert.equal(e.status, 'ok');
    assert.equal(e.needsRecollect, false);
    assert.equal(e.spreadAccepted, true);
    assert.equal(e.asBuiltMm, 3200); // mediana de 3195/3200/3230
    assert.equal(e.safeMm, 3195); // mínimo
    assert.equal(e.finalMm, 3200);
  });

  it('recoleta posterior com spread ok limpa a flag', () => {
    const s = recollectSession();
    const accepted = acceptSpreadMeasure(s, 'wall_1_length');
    assert.equal(accepted.ok, true);
    const { session } = recordTripleMeasure(accepted.session, 'wall_1_length', 3200, 3201, 3199);
    const e = session.measures.wall_1_length;
    assert.equal(e.spreadAccepted, false);
    assert.equal(e.status, 'ok');
  });

  it('ponto que não está em recoleta → not_recollect, sessão intacta', () => {
    const s = createSession();
    const ok = recordTripleMeasure(s, 'wall_1_length', 3200, 3201, 3200).session;
    const r = acceptSpreadMeasure(ok, 'wall_1_length');
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'not_recollect');
    assert.equal(r.session, ok);
  });

  it('leitura inválida não apaga o instrumento do ponto (tolerância sobrevive à recoleta)', () => {
    let s = createSession();
    s = recordTripleMeasure(s, 'wall_1_length', 3000, 3001, 3000, '', undefined, {
      instrument: 'tape',
    }).session;
    const kept = s.measures.wall_1_length;
    const { session } = recordTripleMeasure(s, 'wall_1_length', 3000, '', 3000);
    assert.equal(session.measures.wall_1_length.status, 'ok');
    assert.equal(session.measures.wall_1_length.asBuiltMm, kept.asBuiltMm);
    assert.equal(session.measures.wall_1_length.instrument, 'tape');
  });

  it('recoleta sem leituras válidas (parse falhou) → no_readings', () => {
    const s = createSession();
    const bad = recordTripleMeasure(s, 'wall_1_length', 'abc', '', null).session;
    assert.equal(bad.measures.wall_1_length.status, 'recollect');
    const r = acceptSpreadMeasure(bad, 'wall_1_length');
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'no_readings');
  });

  it('exports carregam a ressalva: CSV com spread_accepted=1 e relatório com ATENÇÃO', () => {
    const s = recollectSession();
    const r = acceptSpreadMeasure(s, 'wall_1_length');
    assert.equal(r.ok, true);
    const steps = [{ id: 'wall_1_length', title: 'Parede 1 — comprimento', kind: 'measure' }];
    const csv = exportMeasuresCsv(r.session, steps);
    assert.match(csv, /spread_accepted/);
    const row = csv.split('\n').find((l) => l.startsWith('wall_1_length'));
    assert.ok(row, 'linha do wall_1_length no CSV');
    assert.match(row, /,1$/);
    const report = exportHumanReport(r.session, steps);
    assert.match(report, /ATENÇÃO: spread de 35 mm aceito/);
  });
});
