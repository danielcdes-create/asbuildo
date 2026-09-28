/**
 * js/domain/floorPlanLayout.js — planta 2D à escala (retângulo exato para
 * 4 paredes; "L" por melhor ajuste para 6 — achado "elevar o projeto" do
 * PLANO-MELHORIAS-FUTURAS.md, item 2).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFloorPlanLayout,
  fitLShape,
  listUnpositionedOpenings,
} from '../js/domain/floorPlanLayout.js';
import { generateFloorPlanSvg } from '../js/domain/floorPlanView.js';
import { createSession, recordTripleMeasure, markMeasureAbsent } from '../js/domain/session.js';
import { setSurveyQuantity } from '../js/domain/sessionScope.js';
import { getMeasureSteps } from '../js/domain/guide.js';

/**
 * @param {number} n
 */
function sessionWithWalls(n) {
  let s = createSession({ profileId: 'generic' });
  if (n !== 4) s = setSurveyQuantity(s, 'wall', n);
  return s;
}

/**
 * @param {import('../js/domain/session.js').Session} session
 * @param {number[]} lengthsMm
 */
function withWallLengths(session, lengthsMm) {
  let s = session;
  for (let i = 0; i < lengthsMm.length; i++) {
    s = recordTripleMeasure(
      s,
      `wall_${i + 1}_length`,
      lengthsMm[i],
      lengthsMm[i],
      lengthsMm[i]
    ).session;
  }
  return s;
}

describe('buildFloorPlanLayout — retângulo (4 paredes)', () => {
  it('paredes opostas iguais: retângulo exato, sem aproximação', () => {
    const s = withWallLengths(sessionWithWalls(4), [4000, 3000, 4000, 3000]);
    const layout = buildFloorPlanLayout(s);
    assert.equal(layout.ok, true);
    assert.equal(layout.shape, 'rectangle');
    assert.equal(layout.approximate, false);
    assert.equal(layout.fitErrorMm, 0);
    assert.deepEqual(layout.points, [
      { x: 0, y: 0 },
      { x: 4000, y: 0 },
      { x: 4000, y: 3000 },
      { x: 0, y: 3000 },
    ]);
    // P1 = parede da entrada, andando CCW: leste, depois norte, oeste, sul.
    assert.deepEqual(layout.walls[0].from, { x: 0, y: 0 });
    assert.deepEqual(layout.walls[0].to, { x: 4000, y: 0 });
    assert.deepEqual(layout.walls[1].to, { x: 4000, y: 3000 });
  });

  it('paredes opostas com pequena diferença acima do limiar: não fecha retângulo', () => {
    const s = withWallLengths(sessionWithWalls(4), [4000, 3000, 4010, 2990]);
    const layout = buildFloorPlanLayout(s);
    assert.equal(layout.ok, true);
    assert.equal(layout.fitErrorMm, 20);
    assert.notEqual(layout.shape, 'rectangle');
    assert.notEqual(layout.closed, true);
    assert.equal(layout.nudgePro, true);
    assert.equal(layout.walls[0].mm, 4000);
    assert.equal(layout.walls[2].mm, 4010);
  });

  it('trapézio 4000/3000/3500/2800: fitErrorMm 700, polilinha, nudgePro', () => {
    const s = withWallLengths(sessionWithWalls(4), [4000, 3000, 3500, 2800]);
    const layout = buildFloorPlanLayout(s);
    assert.equal(layout.ok, true);
    assert.equal(layout.fitErrorMm, 700);
    assert.notEqual(layout.shape, 'rectangle');
    assert.notEqual(layout.closed, true);
    assert.equal(layout.nudgePro, true);
  });

  it('opostos com Δ soma no limiar ainda fecham retângulo pela média', () => {
    const s = withWallLengths(sessionWithWalls(4), [4000, 3000, 4005, 2995]);
    const layout = buildFloorPlanLayout(s);
    assert.equal(layout.ok, true);
    assert.equal(layout.shape, 'rectangle');
    assert.equal(layout.closed, true);
    assert.equal(layout.fitErrorMm, 10);
    assert.equal(layout.approximate, true);
    assert.equal(layout.nudgePro, false);
    assert.equal(layout.points[1].x, 4002.5);
    assert.equal(layout.points[2].y, 2997.5);
  });

  it('só uma parede do par medida: polilinha parcial, sem copiar o oposto', () => {
    let s = sessionWithWalls(4);
    s = recordTripleMeasure(s, 'wall_1_length', 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, 'wall_2_length', 3000, 3000, 3000).session;
    const layout = buildFloorPlanLayout(s);
    assert.equal(layout.ok, true);
    assert.equal(layout.shape, 'polyline');
    assert.notEqual(layout.closed, true);
    assert.notEqual(layout.shape, 'rectangle');
    assert.deepEqual(
      layout.walls.map((w) => w.n),
      [1, 2]
    );
    assert.equal(layout.walls[0].mm, 4000);
    assert.equal(layout.walls[1].mm, 3000);
    assert.equal(
      layout.walls.some((w) => w.mm === 4000 && w.n === 3),
      false
    );
  });

  it('só um eixo medido: desenha a parede, sem fechar retângulo inventado', () => {
    let s = sessionWithWalls(4);
    s = recordTripleMeasure(s, 'wall_1_length', 4000, 4000, 4000).session;
    const layout = buildFloorPlanLayout(s);
    assert.equal(layout.ok, true);
    assert.equal(layout.shape, 'polyline');
    assert.equal(layout.closed, false);
    assert.equal(layout.walls.length, 1);
    assert.equal(layout.walls[0].mm, 4000);
    assert.doesNotMatch(layout.reason || '', /opostas/i);
  });

  it('parede N/A conta como ausente, não como zero nem como o oposto', () => {
    let s = withWallLengths(sessionWithWalls(4), [4000, 3000, 4000, 3000]);
    s = markMeasureAbsent(s, 'wall_3_length');
    const layout = buildFloorPlanLayout(s);
    assert.equal(layout.ok, true);
    assert.notEqual(layout.shape, 'rectangle');
    assert.equal(layout.closed, false);
    assert.equal(
      layout.walls.some((w) => w.id === 'wall_3_length'),
      false
    );
    assert.equal(layout.walls.find((w) => w.n === 1).mm, 4000);
    assert.equal(
      layout.walls.some((w) => w.mm === 0),
      false
    );
  });
});

describe('buildFloorPlanLayout — "L" (6 paredes)', () => {
  it('6 medidas consistentes: encontra a rotação certa, fecha com erro zero', () => {
    // Retângulo 4000×3000 com recorte 1500×1000 no canto (W,H-h)→(W-w,H-h).
    const lens = [4000, 2000, 1500, 1000, 2500, 3000];
    const s = withWallLengths(sessionWithWalls(6), lens);
    const layout = buildFloorPlanLayout(s);
    assert.equal(layout.ok, true);
    assert.equal(layout.shape, 'l-shape');
    assert.equal(layout.approximate, true);
    assert.equal(layout.fitErrorMm, 0);
    assert.deepEqual(layout.points, [
      { x: 0, y: 0 },
      { x: 4000, y: 0 },
      { x: 4000, y: 2000 },
      { x: 2500, y: 2000 },
      { x: 2500, y: 3000 },
      { x: 0, y: 3000 },
    ]);
    // Cada segmento mantém o id/n da parede original, mesmo após a rotação.
    assert.deepEqual(
      layout.walls.map((w) => w.n),
      [1, 2, 3, 4, 5, 6]
    );
    assert.deepEqual(
      layout.walls.map((w) => w.id),
      [
        'wall_1_length',
        'wall_2_length',
        'wall_3_length',
        'wall_4_length',
        'wall_5_length',
        'wall_6_length',
      ]
    );
  });

  it('encontra o "L" mesmo quando a numeração começa em outro ponto do canto (rotação != 0)', () => {
    // Mesmo "L" do teste anterior, mas as 6 medidas rotacionadas 2 posições —
    // o entry wall (P1) não precisa ser um dos lados "primários" do L.
    const base = [4000, 2000, 1500, 1000, 2500, 3000];
    const rotated = [...base.slice(4), ...base.slice(0, 4)]; // [2500,3000,4000,2000,1500,1000]
    const s = withWallLengths(sessionWithWalls(6), rotated);
    const layout = buildFloorPlanLayout(s);
    assert.equal(layout.ok, true);
    assert.equal(layout.fitErrorMm, 0);
    // Formato fecha e é o mesmo "L", só desenhado a partir de outro vértice.
    assert.equal(layout.boundsMm.width, 4000);
    assert.equal(layout.boundsMm.height, 3000);
  });

  it('falta 1 de 6 paredes: desenha as 5 medidas, sem fabricar o lado ausente', () => {
    let s = sessionWithWalls(6);
    s = withWallLengths(s, [4000, 2000, 1500, 1000, 2500]); // só 5 das 6
    const layout = buildFloorPlanLayout(s);
    assert.equal(layout.ok, true);
    assert.equal(layout.shape, 'polyline');
    assert.equal(layout.walls.length, 5);
  });

  it('6 paredes iguais: não fecha "L", mas desenha a polilinha medida', () => {
    const s = withWallLengths(sessionWithWalls(6), [1000, 1000, 1000, 1000, 1000, 1000]);
    const layout = buildFloorPlanLayout(s);
    assert.equal(layout.ok, true);
    assert.equal(layout.shape, 'polyline');
    assert.equal(layout.walls.length, 6);
  });
});

describe('buildFloorPlanLayout — polilinha parcial', () => {
  it('3 paredes medidas: desenha os 3 trechos a 90°', () => {
    const s = withWallLengths(sessionWithWalls(3), [2000, 2000, 2000]);
    const layout = buildFloorPlanLayout(s);
    assert.equal(layout.ok, true);
    assert.equal(layout.shape, 'polyline');
    assert.equal(layout.wallCount, 3);
    assert.equal(layout.walls.length, 3);
  });

  it('5 paredes medidas: desenha os 5 trechos', () => {
    const s = withWallLengths(sessionWithWalls(5), [2000, 2000, 2000, 2000, 2000]);
    const layout = buildFloorPlanLayout(s);
    assert.equal(layout.ok, true);
    assert.equal(layout.walls.length, 5);
  });

  it('sessão vazia (0 paredes medidas, perfil default 4): ok:false sem lançar', () => {
    const s = createSession({ profileId: 'generic' });
    assert.doesNotThrow(() => buildFloorPlanLayout(s));
    assert.equal(buildFloorPlanLayout(s).ok, false);
  });
});

describe('fitLShape (função pura)', () => {
  it('rejeita array com tamanho errado', () => {
    assert.equal(fitLShape([1, 2, 3]), null);
  });

  it('rejeita comprimento não-positivo', () => {
    assert.equal(fitLShape([1000, 1000, 1000, 1000, 1000, 0]), null);
  });

  it('acha a rotação de menor erro entre várias possíveis', () => {
    const fit = fitLShape([4000, 2000, 1500, 1000, 2500, 3000]);
    assert.ok(fit);
    assert.equal(fit.rotation, 0);
    assert.equal(fit.fitErrorMm, 0);
  });
});

describe('listUnpositionedOpenings', () => {
  it('lista porta/janela/pilar com as-built, ignora N/A e sem medida', () => {
    let s = withWallLengths(sessionWithWalls(4), [4000, 3000, 4000, 3000]);
    s = setSurveyQuantity(s, 'door', 1);
    s = recordTripleMeasure(s, 'door_1_width', 800, 800, 800).session;
    s = setSurveyQuantity(s, 'window', 1);
    s = markMeasureAbsent(s, 'window_1_width'); // N/A: não deve aparecer
    const steps = getMeasureSteps(s.surveyScope);
    const openings = listUnpositionedOpenings(s, steps);
    assert.equal(openings.length, 1);
    assert.equal(openings[0].id, 'door_1_width');
    assert.equal(openings[0].mm, 800);
  });

  it('sem módulos de abertura: lista vazia', () => {
    const s = withWallLengths(sessionWithWalls(4), [4000, 3000, 4000, 3000]);
    const steps = getMeasureSteps(s.surveyScope);
    assert.deepEqual(listUnpositionedOpenings(s, steps), []);
  });
});

describe('generateFloorPlanSvg', () => {
  it('planta disponível: SVG contém rótulos das 4 paredes e nota de recusa de retângulo', () => {
    const s = withWallLengths(sessionWithWalls(4), [4000, 3000, 4010, 2990]);
    const layout = buildFloorPlanLayout(s);
    const svg = generateFloorPlanSvg(layout, []);
    assert.match(svg, /<svg/);
    assert.match(svg, /P1/);
    assert.match(svg, /P4/);
    assert.match(svg, /Não fecha retângulo/i);
    assert.match(svg, /Profissional/);
    assert.match(svg, />Piso</);
  });

  it('planta indisponível: SVG de placeholder com o motivo, sem lançar', () => {
    const layout = buildFloorPlanLayout(createSession({ profileId: 'generic' }));
    const svg = generateFloorPlanSvg(layout, []);
    assert.match(svg, /<svg/);
    assert.match(svg, /comprimento de planta/i);
    assert.doesNotMatch(svg, /<(polygon|path|line)\b/);
  });

  it('1 parede medida: SVG com linha, sem a frase de paredes opostas', () => {
    let s = sessionWithWalls(4);
    s = recordTripleMeasure(s, 'wall_1_length', 4000, 4000, 4000).session;
    const svg = generateFloorPlanSvg(buildFloorPlanLayout(s), []);
    assert.match(svg, /<(polygon|path|line)\b/);
    assert.doesNotMatch(svg, /Faltam paredes opostas/);
  });

  it('elementos não posicionados aparecem como texto, não como forma extra', () => {
    const s = withWallLengths(sessionWithWalls(4), [4000, 3000, 4000, 3000]);
    const layout = buildFloorPlanLayout(s);
    const svg = generateFloorPlanSvg(layout, [
      { id: 'door_1_width', title: 'Porta 1', mm: 800, notes: '' },
    ]);
    assert.match(svg, /Porta 1/);
    assert.match(svg, /Não posicionados/);
  });
});
