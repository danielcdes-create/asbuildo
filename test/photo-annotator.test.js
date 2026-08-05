import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeArrowHeadPoints } from '../js/ui/photoAnnotator.js';

/**
 * Tolerância para comparações de ponto flutuante nos testes de geometria
 * abaixo (trigonometria via Math.cos/sin/atan2 introduz erro de arredondamento).
 */
const EPS = 1e-6;

/** @param {number} a @param {number} b @param {number} [eps] */
function closeTo(a, b, eps = EPS) {
  return Math.abs(a - b) <= eps;
}

describe('photoAnnotator — computeArrowHeadPoints (geometria pura)', () => {
  it('seta horizontal: asas atrás da ponta e simétricas no eixo Y', () => {
    const { wing1, wing2 } = computeArrowHeadPoints(0, 0, 100, 0);
    // Ambas as asas ficam "atrás" da ponta (x menor que 100, a linha aponta para +x).
    assert.ok(wing1.x < 100);
    assert.ok(wing2.x < 100);
    // Linha horizontal -> arrowhead simétrico acima/abaixo do eixo.
    assert.ok(closeTo(wing1.y, -wing2.y));
    assert.ok(closeTo(Math.abs(wing1.y), Math.abs(wing2.y)));
  });

  it('seta vertical: asas atrás da ponta e simétricas no eixo X', () => {
    const { wing1, wing2 } = computeArrowHeadPoints(0, 0, 0, 100);
    assert.ok(wing1.y < 100);
    assert.ok(wing2.y < 100);
    assert.ok(closeTo(wing1.x, -wing2.x));
    assert.ok(closeTo(Math.abs(wing1.x), Math.abs(wing2.x)));
  });

  it('asas ficam a headLength de distância da ponta (toX,toY)', () => {
    const headLength = 14;
    const { wing1, wing2 } = computeArrowHeadPoints(10, 20, 130, 87, headLength);
    const d1 = Math.hypot(wing1.x - 130, wing1.y - 87);
    const d2 = Math.hypot(wing2.x - 130, wing2.y - 87);
    assert.ok(closeTo(d1, headLength, 1e-9));
    assert.ok(closeTo(d2, headLength, 1e-9));
  });

  it('headLength escala a distância asa-ponta proporcionalmente', () => {
    const from = { x: 5, y: 5 };
    const to = { x: 205, y: 40 };
    const small = computeArrowHeadPoints(from.x, from.y, to.x, to.y, 14);
    const big = computeArrowHeadPoints(from.x, from.y, to.x, to.y, 28);

    const dSmall = Math.hypot(small.wing1.x - to.x, small.wing1.y - to.y);
    const dBig = Math.hypot(big.wing1.x - to.x, big.wing1.y - to.y);
    assert.ok(closeTo(dBig / dSmall, 28 / 14, 1e-9));
  });

  it('caso degenerado (from === to): não lança e retorna números finitos', () => {
    assert.doesNotThrow(() => computeArrowHeadPoints(50, 50, 50, 50));
    const { wing1, wing2 } = computeArrowHeadPoints(50, 50, 50, 50);
    for (const pt of [wing1, wing2]) {
      assert.ok(Number.isFinite(pt.x));
      assert.ok(Number.isFinite(pt.y));
    }
  });
});
