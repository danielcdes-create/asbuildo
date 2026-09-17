import { drawingColor } from '../js/domain/drawingPalette.js';
/**
 * js/domain/proPlanView.js — SVG da planta horizontal do Modo Profissional.
 * Densidade de teste no padrão de test/floor-plan-layout.test.js's bloco
 * generateFloorPlanSvg.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, recordTripleMeasure } from '../js/domain/session.js';
import {
  addProWall,
  addProOpening,
  setProWallTurn,
  closeProSequence,
  finishProSequenceOpen,
  walkProSequence,
} from '../js/domain/proSequence.js';
import { generateProFloorPlanSvg } from '../js/domain/proPlanView.js';

/**
 * @param {import('../js/domain/session.js').Session} session
 * @param {number[]} lengthsMm
 */
function withProWalls(session, lengthsMm) {
  let s = session;
  const ids = [];
  for (const mm of lengthsMm) {
    const r = addProWall(s);
    s = r.session;
    s = recordTripleMeasure(s, r.item.lengthMeasureId, mm, mm, mm).session;
    ids.push(r.item.id);
  }
  return { session: s, wallIds: ids };
}

describe('generateProFloorPlanSvg', () => {
  it('sem paredes: croqui de partida (origem na entrada, não um retângulo vazio)', () => {
    const svg = generateProFloorPlanSvg(walkProSequence(createSession({ profileId: 'essential' })));
    assert.match(svg, /<svg/);
    assert.match(svg, /Comece pela Parede 1/);
    assert.match(svg, /ENTRADA/);
    assert.match(svg, /anti-horário/i);
  });

  it('retângulo 4 paredes: polígono com 4+1 vértices (o ponto final ilustra o fechamento), rótulos P1..P4', () => {
    const { session } = withProWalls(
      createSession({ profileId: 'essential' }),
      [4000, 3000, 4000, 3000]
    );
    const svg = generateProFloorPlanSvg(walkProSequence(session));
    assert.match(svg, /<polygon/);
    const pointsMatch = svg.match(/points="([^"]+)"/);
    assert.ok(pointsMatch);
    // walkProSequence acrescenta o ponto final (from[0..N-1] + to[N-1]) —
    // N+1 vértices, não N — pra que o próprio <polygon> já sugira
    // visualmente onde o percurso terminou, mesmo sem fechar de fato.
    const n = pointsMatch[1].trim().split(/\s+/).length;
    assert.equal(n, 5);
    for (const label of ['P1', 'P2', 'P3', 'P4']) assert.match(svg, new RegExp(label));
  });

  it('N-gono livre (N=7): 7+1 vértices, sem aviso de auto-interseção', () => {
    const specs = Array.from({ length: 7 }, () => 4000 / 2);
    const { session } = withProWalls(createSession({ profileId: 'essential' }), specs);
    // ângulos default (90°) não fecham um heptágono, mas isso não impede o
    // desenho — só o fechamento explícito reportaria o gap.
    const svg = generateProFloorPlanSvg(walkProSequence(session));
    const pointsMatch = svg.match(/points="([^"]+)"/);
    assert.ok(pointsMatch);
    assert.equal(pointsMatch[1].trim().split(/\s+/).length, 8);
  });

  it('ambiente aberto em U: vão tracejado, sem fantasma da próxima parede', () => {
    let { session } = withProWalls(createSession({ profileId: 'essential' }), [4000, 3000, 4000]);
    session = finishProSequenceOpen(session);
    const svg = generateProFloorPlanSvg(walkProSequence(session));
    assert.match(svg, /Ambiente aberto/i);
    assert.match(svg, /pfp-open-span/);
    assert.match(svg, />vão</);
    assert.doesNotMatch(svg, /class="pfp-ghost-next"/);
    assert.doesNotMatch(svg, /P\d\?/);
    assert.doesNotMatch(svg, /ainda não fechado/i);
  });

  it('1 parede medida: desenha somente o trecho confirmado', () => {
    const { session } = withProWalls(createSession({ profileId: 'essential' }), [4000]);
    const svg = generateProFloorPlanSvg(walkProSequence(session));
    assert.match(svg, /<polygon/);
    assert.match(svg, /P1/);
    assert.doesNotMatch(svg, /P2\?/);
    assert.doesNotMatch(svg, /pfp-ghost-next/);
  });

  it('em andamento: não insiste em fechar o perímetro', () => {
    const { session } = withProWalls(
      createSession({ profileId: 'essential' }),
      [4000, 3000, 4000, 3000]
    );
    const svg = generateProFloorPlanSvg(walkProSequence(session));
    assert.doesNotMatch(svg, /ainda não fechado/i);
    assert.doesNotMatch(svg, /Ambiente aberto/i);
    assert.doesNotMatch(svg, /P\d\?|pfp-ghost-next/);
  });

  it('fechado com gap grande: mostra o desvio em mm, linha tracejada de gap', () => {
    let { session } = withProWalls(
      createSession({ profileId: 'essential' }),
      [4000, 3000, 3500, 3000]
    );
    session = closeProSequence(session);
    const svg = generateProFloorPlanSvg(walkProSequence(session));
    assert.match(svg, /desvio de/i);
    assert.match(svg, /pfp-gap/);
  });

  it('fechado com gap dentro da tolerância: sem callout de desvio', () => {
    let { session } = withProWalls(
      createSession({ profileId: 'essential' }),
      [4000, 3000, 4000, 3000]
    );
    session = closeProSequence(session);
    const svg = generateProFloorPlanSvg(walkProSequence(session));
    assert.doesNotMatch(svg, /desvio de/i);
    assert.doesNotMatch(svg, /ainda não fechado/i);
    assert.doesNotMatch(svg, /Ambiente aberto/i);
  });

  it('auto-interseção: aviso explícito no lugar do polígono', () => {
    const sqrt200 = Math.sqrt(200);
    let s = createSession({ profileId: 'essential' });
    const specs = [
      { mm: sqrt200, turnDeg: 135, turnDirection: 'right' },
      { mm: 10, turnDeg: 135, turnDirection: 'right' },
      { mm: sqrt200, turnDeg: 135, turnDirection: 'left' },
      { mm: 10 },
    ];
    for (const spec of specs) {
      const r = addProWall(s);
      s = r.session;
      s = setProWallTurn(
        s,
        r.item.id,
        spec.turnDeg ?? r.item.turnDeg,
        spec.turnDirection ?? r.item.turnDirection
      );
      s = recordTripleMeasure(s, r.item.lengthMeasureId, spec.mm, spec.mm, spec.mm).session;
    }
    const svg = generateProFloorPlanSvg(walkProSequence(s));
    assert.match(svg, /se cruza/i);
    assert.doesNotMatch(svg, /<polygon/);
  });

  it('parede sem leitura: mostra contagem de faltantes, ainda desenha o resto', () => {
    let { session } = withProWalls(createSession({ profileId: 'essential' }), [4000, 3000]);
    session = addProWall(session).session; // 3ª sem leitura
    const svg = generateProFloorPlanSvg(walkProSequence(session));
    assert.match(svg, /sem leitura/i);
    assert.match(svg, /<polygon/);
  });

  it('abertura posicionada SEM largura ainda: marca fixa perpendicular (fallback), sem inventar tamanho', () => {
    const built = withProWalls(createSession({ profileId: 'essential' }), [4000, 3000, 4000, 3000]);
    let session = built.session;
    const op = addProOpening(session, 'door', built.wallIds[0]);
    session = op.session;
    session = recordTripleMeasure(session, op.item.offsetMeasureId, 1000, 1000, 1000).session;
    const svg = generateProFloorPlanSvg(walkProSequence(session));
    assert.match(svg, new RegExp('stroke="' + drawingColor('door') + '"')); // cor de porta
    assert.match(svg, /Porta/);
    assert.match(svg, /stroke-width="3"/);
    assert.match(svg, /largura ainda não medida/);
  });

  it('abertura posicionada COM largura: marca proporcional ao comprimento real, não mais o traço fixo', () => {
    const built = withProWalls(createSession({ profileId: 'essential' }), [4000, 3000, 4000, 3000]);
    let session = built.session;
    const op = addProOpening(session, 'door', built.wallIds[0]);
    session = op.session;
    session = recordTripleMeasure(session, op.item.offsetMeasureId, 1000, 1000, 1000).session;
    session = recordTripleMeasure(session, op.item.dimMeasureIds.width, 800, 800, 800).session;
    const svg = generateProFloorPlanSvg(walkProSequence(session));
    assert.match(svg, new RegExp('stroke="' + drawingColor('door') + '"'));
    assert.match(svg, /stroke-width="5"/); // achado P2-3: proporcional, não mais o traço perpendicular fixo
    assert.doesNotMatch(svg, /largura ainda não medida/);
    assert.match(svg, /800 mm/); // título com a largura real
  });

  it('duas aberturas com larguras diferentes desenham segmentos de comprimento SVG diferentes (não mais idênticos)', () => {
    const built = withProWalls(createSession({ profileId: 'essential' }), [8000, 4000, 8000, 4000]);
    let session = built.session;
    const narrow = addProOpening(session, 'door', built.wallIds[0]);
    session = narrow.session;
    session = recordTripleMeasure(session, narrow.item.offsetMeasureId, 200, 200, 200).session;
    session = recordTripleMeasure(session, narrow.item.dimMeasureIds.width, 800, 800, 800).session;
    const wide = addProOpening(session, 'door', built.wallIds[0]);
    session = wide.session;
    session = recordTripleMeasure(session, wide.item.offsetMeasureId, 3000, 3000, 3000).session;
    session = recordTripleMeasure(session, wide.item.dimMeasureIds.width, 2400, 2400, 2400).session;
    const svg = generateProFloorPlanSvg(walkProSequence(session));
    const doorLines = [
      ...svg.matchAll(new RegExp('<line[^>]*stroke="' + drawingColor('door') + '"[^>]*>', 'g')),
    ];
    assert.equal(doorLines.length, 2);
    const lengths = doorLines.map((m) => {
      const x1 = Number(m[0].match(/x1="([\d.]+)"/)[1]);
      const x2 = Number(m[0].match(/x2="([\d.]+)"/)[1]);
      return Math.abs(x2 - x1);
    });
    assert.notEqual(Math.round(lengths[0]), Math.round(lengths[1]));
  });

  it('buraco no meio do percurso: rodapé avisa que o desenho está DESLOCADO, não só "prévia parcial"', () => {
    // 3 paredes com leitura, a 2ª (meio) sem leitura — hasInteriorGap.
    let s = createSession({ profileId: 'essential' });
    const w1 = addProWall(s);
    s = recordTripleMeasure(w1.session, w1.item.lengthMeasureId, 4000, 4000, 4000).session;
    s = addProWall(s).session; // 2ª sem leitura — buraco no meio
    const w3 = addProWall(s);
    s = recordTripleMeasure(w3.session, w3.item.lengthMeasureId, 3000, 3000, 3000).session;
    const svg = generateProFloorPlanSvg(walkProSequence(s));
    assert.match(svg, /desenho está deslocado/i);
    assert.doesNotMatch(svg, /prévia parcial/i);
  });

  it("tema 'sun': paleta clara (fundo branco) em vez da paleta escura padrão", () => {
    const { session } = withProWalls(
      createSession({ profileId: 'essential' }),
      [4000, 3000, 4000, 3000]
    );
    const dark = generateProFloorPlanSvg(walkProSequence(session));
    assert.match(dark, /#1a2332/);
    const sun = generateProFloorPlanSvg(walkProSequence(session), { theme: 'sun' });
    assert.match(sun, /#ffffff/);
    assert.doesNotMatch(sun, /#1a2332/);
  });
});
