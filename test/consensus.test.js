import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  finalizeTriple,
  parseReadingMm,
  DEFAULT_TOLERANCE_MM,
  formatMm,
} from '../js/domain/consensus.js';

describe('finalizeTriple — consenso de 3 leituras', () => {
  it('três valores próximos → valor final = mediana', () => {
    const r = finalizeTriple(1000, 1001, 999, 2);
    assert.equal(r.ok, true);
    assert.equal(r.needsRecollect, false);
    assert.equal(r.finalMm, 1000);
    assert.equal(r.spreadMm, 2);
    assert.equal(r.toleranceMm, 2);
  });

  it('mediana com valores assimétricos dentro da tolerância', () => {
    const r = finalizeTriple(500, 501, 500, DEFAULT_TOLERANCE_MM);
    assert.equal(r.ok, true);
    assert.equal(r.finalMm, 500);
  });

  it('spread acima da tolerância → recoleta, sem inventar média', () => {
    const r = finalizeTriple(1000, 1010, 1005, 2);
    assert.equal(r.ok, false);
    assert.equal(r.needsRecollect, true);
    assert.equal(r.finalMm, null);
    assert.ok(r.spreadMm > 2);
    assert.match(r.reason, /recoleta|tolerância|Refaça/i);
  });

  it('ordem das 3 entradas não altera o final (mediana)', () => {
    const a = finalizeTriple(1200, 1198, 1199, 5);
    const b = finalizeTriple(1199, 1200, 1198, 5);
    const c = finalizeTriple(1198, 1199, 1200, 5);
    assert.equal(a.ok, true);
    assert.equal(a.finalMm, b.finalMm);
    assert.equal(b.finalMm, c.finalMm);
    assert.equal(a.finalMm, 1199);
  });

  it('aceita strings com vírgula decimal', () => {
    const r = finalizeTriple('800,0', '800,5', '799,5', 2);
    assert.equal(r.ok, true);
    assert.equal(r.finalMm, 800);
  });

  it('leituras inválidas → recoleta', () => {
    const r = finalizeTriple('', 10, 10, 2);
    assert.equal(r.ok, false);
    assert.equal(r.needsRecollect, true);
    assert.equal(r.finalMm, null);
  });

  it('spread exatamente na tolerância é aceito', () => {
    const r = finalizeTriple(100, 102, 101, 2);
    assert.equal(r.ok, true);
    assert.equal(r.finalMm, 101);
    assert.equal(r.spreadMm, 2);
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
