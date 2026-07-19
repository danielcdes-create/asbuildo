import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  finalizeTriple,
  parseReadingMm,
  DEFAULT_TOLERANCE_MM,
  formatMm,
  hasClearOutlier,
  computeTripleStats,
  suggestWallCeilingSamples,
  requiredCeilingPointTemplates,
  CEILING_SAMPLE_INTERVAL_MM,
  SHORT_WALL_MAX_MM,
} from '../js/domain/consensus.js';

describe('finalizeTriple — média, min/máx e outlier', () => {
  it('três valores próximos → as-built = média, seguro = mínimo', () => {
    const r = finalizeTriple(1000, 1001, 999, 5);
    assert.equal(r.ok, true);
    assert.equal(r.needsRecollect, false);
    assert.equal(r.meanMm, 1000);
    assert.equal(r.asBuiltMm, 1000);
    assert.equal(r.finalMm, 1000);
    assert.equal(r.safeMm, 999);
    assert.equal(r.minMm, 999);
    assert.equal(r.maxMm, 1001);
    assert.equal(r.spreadMm, 2);
    assert.equal(r.usedMedianForOutlier, false);
  });

  it('média aritmética com valores assimétricos (sem outlier claro)', () => {
    // gaps: 1 e 1 — sem outlier; média = 500.333… → 500.3
    const r = finalizeTriple(500, 501, 500, DEFAULT_TOLERANCE_MM);
    assert.equal(r.ok, true);
    assert.equal(r.usedMedianForOutlier, false);
    assert.equal(r.asBuiltMm, r.meanMm);
    assert.equal(r.safeMm, 500);
    assert.equal(r.minMm, 500);
    assert.equal(r.maxMm, 501);
  });

  it('outlier claro → as-built usa mediana, não a média puxada', () => {
    // 100, 101, 120: gap alto = 19, gap baixo = 1 → outlier no alto
    const r = finalizeTriple(100, 101, 120, 50, 3);
    assert.equal(r.ok, true);
    assert.equal(r.usedMedianForOutlier, true);
    assert.equal(r.medianMm, 101);
    assert.equal(r.asBuiltMm, 101);
    assert.notEqual(r.asBuiltMm, r.meanMm);
    assert.equal(r.safeMm, 100);
  });

  it('spread acima da tolerância → recoleta, mas expõe intervalo (não apaga variação)', () => {
    const r = finalizeTriple(1000, 1010, 1005, 2);
    assert.equal(r.ok, false);
    assert.equal(r.needsRecollect, true);
    assert.equal(r.finalMm, null);
    assert.equal(r.asBuiltMm, null);
    assert.ok(r.spreadMm > 2);
    assert.equal(r.minMm, 1000);
    assert.equal(r.maxMm, 1010);
    assert.match(r.reason, /recoleta|tolerância|Refaça|intervalo/i);
  });

  it('ordem das 3 entradas não altera as-built nem seguro', () => {
    const a = finalizeTriple(1200, 1198, 1199, 5);
    const b = finalizeTriple(1199, 1200, 1198, 5);
    const c = finalizeTriple(1198, 1199, 1200, 5);
    assert.equal(a.ok, true);
    assert.equal(a.asBuiltMm, b.asBuiltMm);
    assert.equal(b.asBuiltMm, c.asBuiltMm);
    assert.equal(a.safeMm, b.safeMm);
    assert.equal(a.safeMm, 1198);
    // média de 1198,1199,1200 = 1199
    assert.equal(a.asBuiltMm, 1199);
  });

  it('aceita strings com vírgula decimal', () => {
    const r = finalizeTriple('800,0', '800,5', '799,5', 5);
    assert.equal(r.ok, true);
    assert.equal(r.meanMm, 800);
    assert.equal(r.asBuiltMm, 800);
    assert.equal(r.safeMm, 799.5);
  });

  it('leituras inválidas → recoleta', () => {
    const r = finalizeTriple('', 10, 10, 5);
    assert.equal(r.ok, false);
    assert.equal(r.needsRecollect, true);
    assert.equal(r.finalMm, null);
  });

  it('spread exatamente na tolerância é aceito', () => {
    const r = finalizeTriple(100, 105, 102, 5);
    assert.equal(r.ok, true);
    assert.equal(r.spreadMm, 5);
    assert.equal(r.safeMm, 100);
    assert.equal(r.asBuiltMm, r.meanMm);
  });
});

describe('hasClearOutlier / computeTripleStats', () => {
  it('detecta outlier no extremo alto', () => {
    assert.equal(hasClearOutlier([10, 11, 25], 3), true);
  });

  it('não marca outlier quando os três estão espalhados de forma uniforme', () => {
    assert.equal(hasClearOutlier([10, 20, 30], 3), false);
  });

  it('computeTripleStats expõe min max mean median', () => {
    const s = computeTripleStats(300, 310, 302);
    assert.equal(s.minMm, 300);
    assert.equal(s.maxMm, 310);
    assert.equal(s.medianMm, 302);
    assert.equal(s.safeMm, 300);
  });
});

describe('parseReadingMm / formatMm', () => {
  it('parseReadingMm rejeita negativos e NaN', () => {
    assert.equal(parseReadingMm(-1), null);
    assert.equal(parseReadingMm('abc'), null);
    assert.equal(parseReadingMm(0), 0);
  });

  it('formatMm exibe mm e cm', () => {
    assert.match(formatMm(1500), /1500 mm/);
    assert.match(formatMm(1500), /150\.0 cm/);
  });
});

describe('suggestWallCeilingSamples — amostragem de pé-direito', () => {
  it('parede curta: extremos + ponto médio', () => {
    const r = suggestWallCeilingSamples(2000);
    assert.ok(2000 <= SHORT_WALL_MAX_MM);
    assert.deepEqual(r.positionsMm, [0, 1000, 2000]);
    assert.match(r.rule, /parede curta|médio/i);
  });

  it('parede longa: pontos a cada ~100–150 cm incluindo cantos', () => {
    const r = suggestWallCeilingSamples(5000, { intervalMm: CEILING_SAMPLE_INTERVAL_MM });
    assert.equal(r.positionsMm[0], 0);
    assert.equal(r.positionsMm[r.positionsMm.length - 1], 5000);
    assert.ok(r.positionsMm.length >= 4);
    // intervalo entre pontos internos ~ 1250
    assert.equal(r.positionsMm[1], 1250);
    assert.match(r.rule, /100–150|parede/i);
  });

  it('modo dense usa intervalo menor', () => {
    const normal = suggestWallCeilingSamples(4000, { mode: 'normal', intervalMm: 1250 });
    const dense = suggestWallCeilingSamples(4000, { mode: 'dense', intervalMm: 750 });
    assert.ok(dense.positionsMm.length > normal.positionsMm.length);
    assert.match(dense.rule, /densificado|50–100/i);
  });

  it('comprimento inválido → lista vazia', () => {
    const r = suggestWallCeilingSamples(-10);
    assert.deepEqual(r.positionsMm, []);
  });

  it('templates obrigatórios cobrem cantos, centro e pilar', () => {
    const t = requiredCeilingPointTemplates();
    const ids = t.map((x) => x.id).join(' ');
    assert.match(ids, /corner_1/);
    assert.match(ids, /corner_4/);
    assert.match(ids, /center/);
    assert.match(ids, /pillar/);
    assert.ok(t.every((x) => x.required));
  });
});
