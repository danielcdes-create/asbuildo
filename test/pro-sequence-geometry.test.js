/**
 * js/domain/proSequence.js — motor geométrico do Modo Profissional
 * (walkProSequence/detectSelfIntersections): anda o polígono com os
 * comprimentos + ângulos/sentidos de giro REAIS coletados, N ilimitado —
 * generaliza floorPlanLayout.js's walkPolygon (90° fixo, só retângulo/L).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSession,
  recordTripleMeasure,
  markMeasureAbsent,
  hydrateSession,
  runSessionAudit,
} from '../js/domain/session.js';
import {
  addProWall,
  addProOpening,
  setProWallTurn,
  closeProSequence,
  finishProSequenceOpen,
  walkProSequence,
  detectSelfIntersections,
  turnFromInteriorAngle,
  interiorAngleFromTurn,
  PRO_TURN_SUM_TOL_DEG,
} from '../js/domain/proSequence.js';

/**
 * @param {import('../js/domain/session.js').Session} session
 * @param {{ mm: number, turnDeg?: number, turnDirection?: 'left'|'right' }[]} specs
 */
function withProWalls(session, specs) {
  let s = session;
  const wallIds = [];
  for (const spec of specs) {
    const r = addProWall(s);
    s = r.session;
    if (spec.turnDeg != null || spec.turnDirection != null) {
      s = setProWallTurn(
        s,
        r.item.id,
        spec.turnDeg ?? r.item.turnDeg,
        spec.turnDirection ?? r.item.turnDirection
      );
    }
    s = recordTripleMeasure(s, r.item.lengthMeasureId, spec.mm, spec.mm, spec.mm).session;
    wallIds.push(r.item.id);
  }
  return { session: s, wallIds };
}

describe('walkProSequence — retângulo simples (4 paredes, 90° à esquerda)', () => {
  it('fecha com gap ≈ 0 quando fechado explicitamente', () => {
    let { session: s } = withProWalls(createSession({ profileId: 'essential' }), [
      { mm: 4000 },
      { mm: 3000 },
      { mm: 4000 },
      { mm: 3000 },
    ]);
    s = closeProSequence(s);
    const r = walkProSequence(s);
    assert.equal(r.ok, true);
    assert.equal(r.wallSegments.length, 4);
    assert.equal(r.closed, true);
    assert.ok(r.closeGapMm != null && r.closeGapMm < 1);
    assert.equal(r.selfIntersections.length, 0);
    assert.deepEqual(r.wallSegments[0].from, { x: 0, y: 0 });
    assert.deepEqual(r.wallSegments[0].to, { x: 4000, y: 0 });
    assert.deepEqual(r.wallSegments[1].to, { x: 4000, y: 3000 });
  });

  it('não fechado explicitamente: closeGapMm é null mesmo se a forma fecha geometricamente', () => {
    const { session: s } = withProWalls(createSession({ profileId: 'essential' }), [
      { mm: 4000 },
      { mm: 3000 },
      { mm: 4000 },
      { mm: 3000 },
    ]);
    const r = walkProSequence(s);
    assert.equal(r.closed, false);
    assert.equal(r.closeGapMm, null);
    assert.equal(r.ok, true); // ainda desenhável — só não é "fechamento confirmado"
  });
});

describe('walkProSequence — ambiente aberto (U / integrado)', () => {
  it('3 paredes em U: finishProSequenceOpen marca open, vão = lado que faltaria, área pelo vão virtual', () => {
    let { session: s } = withProWalls(createSession({ profileId: 'essential' }), [
      { mm: 4000 },
      { mm: 3000 },
      { mm: 4000 },
    ]);
    s = finishProSequenceOpen(s);
    const r = walkProSequence(s);
    assert.equal(r.open, true);
    assert.equal(r.closed, false);
    assert.equal(r.closeGapMm, null);
    assert.ok(r.openGapMm != null && Math.abs(r.openGapMm - 3000) < 1);
    assert.ok(r.areaMm2 != null && Math.abs(r.areaMm2 - 12_000_000) < 1);
  });

  it('finishProSequenceOpen e closeProSequence são mutuamente exclusivos', () => {
    let s = createSession({ profileId: 'essential' });
    s = finishProSequenceOpen(s);
    assert.equal(s.proSequenceOpen, true);
    assert.equal(s.proSequenceClosed, false);
    s = closeProSequence(s);
    assert.equal(s.proSequenceClosed, true);
    assert.equal(s.proSequenceOpen, false);
  });
});

describe('walkProSequence — N-gono regular (ângulo livre, N ilimitado)', () => {
  for (const n of [7, 9, 12]) {
    it(`N=${n}: lados iguais + giro 360/${n}° fecha dentro da tolerância`, () => {
      const turnDeg = 360 / n;
      const specs = Array.from({ length: n }, () => ({
        mm: 3000,
        turnDeg,
        turnDirection: /** @type {const} */ ('left'),
      }));
      let { session: s } = withProWalls(createSession({ profileId: 'essential' }), specs);
      s = closeProSequence(s);
      const r = walkProSequence(s);
      assert.equal(r.ok, true);
      assert.equal(r.wallSegments.length, n);
      assert.equal(r.selfIntersections.length, 0);
      assert.ok(r.closeGapMm != null, `N=${n} deveria ter closeGapMm calculado`);
      assert.ok(
        r.closeGapMm < r.toleranceMm,
        `N=${n}: gap ${r.closeGapMm} deveria ficar sob a tolerância ${r.toleranceMm}`
      );
      assert.ok(
        r.closeGapMm < 1,
        `N=${n}: polígono regular deveria fechar quase exatamente (gap=${r.closeGapMm})`
      );
    });
  }

  it('sem teto de paredes: 15 paredes é aceito e caminhado normalmente', () => {
    const specs = Array.from({ length: 15 }, () => ({
      mm: 2000,
      turnDeg: 24,
      turnDirection: /** @type {const} */ ('left'),
    }));
    const { session: s } = withProWalls(createSession({ profileId: 'essential' }), specs);
    const r = walkProSequence(s);
    assert.equal(r.wallSegments.length, 15);
  });
});

describe('walkProSequence — dados parciais/ausentes', () => {
  it('sem nenhuma parede inserida: ok:false com motivo claro', () => {
    const s = createSession({ profileId: 'essential' });
    const r = walkProSequence(s);
    assert.equal(r.ok, false);
    assert.match(r.reason, /nenhuma parede/i);
    assert.equal(r.wallSegments.length, 0);
    assert.deepEqual(r.endPos, { x: 0, y: 0 });
    assert.equal(r.nextHeading, 0);
  });

  it('1 parede 90° esquerda: endPos no fim do segmento e nextHeading aponta para o próximo trecho', () => {
    const { session: s } = withProWalls(createSession({ profileId: 'essential' }), [{ mm: 4000 }]);
    const r = walkProSequence(s);
    assert.equal(r.ok, true);
    assert.deepEqual(r.endPos, { x: 4000, y: 0 });
    assert.equal(r.nextHeading, 90);
  });

  it('uma parede sem leitura ainda: aparece na contagem de faltantes, resto continua desenhável', () => {
    const { session: base } = withProWalls(createSession({ profileId: 'essential' }), [
      { mm: 4000 },
      { mm: 3000 },
    ]);
    // 3ª parede inserida mas SEM leitura ainda.
    const r3 = addProWall(base);
    const r = walkProSequence(r3.session);
    assert.equal(r.ok, true);
    assert.equal(r.wallSegments.length, 2);
    assert.equal(r.missingWallCount, 1);
  });

  it('parede marcada N/A não contribui segmento (não inventa comprimento)', () => {
    let { session: s } = withProWalls(createSession({ profileId: 'essential' }), [{ mm: 4000 }]);
    const r2 = addProWall(s);
    s = markMeasureAbsent(r2.session, r2.item.lengthMeasureId);
    const r = walkProSequence(s);
    assert.equal(r.wallSegments.length, 1);
    assert.equal(r.missingWallCount, 1);
  });

  it('closed=true mas com parede faltando: closeGapMm continua null (não estima fechamento incompleto)', () => {
    let { session: s } = withProWalls(createSession({ profileId: 'essential' }), [
      { mm: 4000 },
      { mm: 3000 },
    ]);
    s = addProWall(s).session; // 3ª sem leitura
    s = closeProSequence(s);
    const r = walkProSequence(s);
    assert.equal(r.missingWallCount, 1);
    assert.equal(r.closeGapMm, null);
  });
});

describe('walkProSequence — ângulos de borda (0°, perto de 180°)', () => {
  it('turnDeg=0: segmento reto, sem giro, sem crash', () => {
    const { session: s } = withProWalls(createSession({ profileId: 'essential' }), [
      { mm: 2000, turnDeg: 0 },
      { mm: 1000 },
    ]);
    const r = walkProSequence(s);
    assert.equal(r.ok, true);
    // Colinear: segundo segmento continua no mesmo heading do primeiro.
    assert.equal(r.wallSegments[0].heading, r.wallSegments[1].heading);
    assert.deepEqual(r.wallSegments[1].from, r.wallSegments[0].to);
  });

  it('turnDeg=180: reversão total, permitido, sem crash', () => {
    const { session: s } = withProWalls(createSession({ profileId: 'essential' }), [
      { mm: 2000, turnDeg: 180 },
      { mm: 1000 },
    ]);
    const r = walkProSequence(s);
    assert.equal(r.ok, true);
    assert.equal(r.wallSegments.length, 2);
  });
});

describe('walkProSequence — projeção de abertura na parede-anfitriã', () => {
  it('offset 0: ponto cai exatamente no canto esquerdo da vista frontal', () => {
    let { session: s } = withProWalls(createSession({ profileId: 'essential' }), [{ mm: 4000 }]);
    const wallId = s.proSequence[0].id;
    const op = addProOpening(s, 'door', wallId);
    s = op.session;
    s = recordTripleMeasure(s, op.item.offsetMeasureId, 0, 0, 0).session;
    const r = walkProSequence(s);
    const opening = r.openings.find((o) => o.id === op.item.id);
    assert.deepEqual(opening.point, { x: 4000, y: 0 });
    assert.equal(opening.warning, null);
  });

  it('offset = comprimento da parede: ponto cai no canto direito da vista frontal, sem aviso', () => {
    let { session: s } = withProWalls(createSession({ profileId: 'essential' }), [{ mm: 4000 }]);
    const wallId = s.proSequence[0].id;
    const op = addProOpening(s, 'window', wallId);
    s = op.session;
    s = recordTripleMeasure(s, op.item.offsetMeasureId, 4000, 4000, 4000).session;
    const r = walkProSequence(s);
    const opening = r.openings.find((o) => o.id === op.item.id);
    assert.deepEqual(opening.point, { x: 0, y: 0 });
    assert.equal(opening.warning, null);
  });

  it('offset > comprimento da parede: sinalizado com aviso, nunca clampado em silêncio', () => {
    let { session: s } = withProWalls(createSession({ profileId: 'essential' }), [{ mm: 4000 }]);
    const wallId = s.proSequence[0].id;
    const op = addProOpening(s, 'door', wallId);
    s = op.session;
    s = recordTripleMeasure(s, op.item.offsetMeasureId, 5000, 5000, 5000).session;
    const r = walkProSequence(s);
    const opening = r.openings.find((o) => o.id === op.item.id);
    assert.equal(opening.offsetMm, 5000); // valor bruto preservado
    assert.ok(opening.warning); // mas sinalizado
    assert.deepEqual(opening.point, { x: 0, y: 0 }); // ponto desenhado é clampado ao fim da parede
  });

  it('parede-anfitriã ainda sem leitura: abertura não é posicionada (point:null)', () => {
    let s = createSession({ profileId: 'essential' });
    const wall = addProWall(s);
    s = wall.session; // sem leitura
    const op = addProOpening(s, 'door', wall.item.id);
    s = op.session;
    const r = walkProSequence(s);
    const opening = r.openings.find((o) => o.id === op.item.id);
    assert.equal(opening.point, null);
  });
});

describe('detectSelfIntersections', () => {
  it('sem cruzamento: array vazio', () => {
    const segs = [
      { id: 'a', from: { x: 0, y: 0 }, to: { x: 10, y: 0 } },
      { id: 'b', from: { x: 10, y: 0 }, to: { x: 10, y: 10 } },
      { id: 'c', from: { x: 10, y: 10 }, to: { x: 0, y: 10 } },
      { id: 'd', from: { x: 0, y: 10 }, to: { x: 0, y: 0 } },
    ];
    assert.deepEqual(detectSelfIntersections(segs), []);
  });

  it('bowtie clássico (diagonais de um quadrado): detecta o cruzamento não-adjacente', () => {
    // A(0,0) C(10,10) B(10,0) D(0,10) — ordem A,C,B,D cruza as diagonais.
    const segs = [
      { id: 'AC', from: { x: 0, y: 0 }, to: { x: 10, y: 10 } },
      { id: 'CB', from: { x: 10, y: 10 }, to: { x: 10, y: 0 } },
      { id: 'BD', from: { x: 10, y: 0 }, to: { x: 0, y: 10 } },
      { id: 'DA', from: { x: 0, y: 10 }, to: { x: 0, y: 0 } },
    ];
    const found = detectSelfIntersections(segs);
    assert.equal(found.length, 1);
    assert.equal(found[0].aId, 'AC');
    assert.equal(found[0].bId, 'BD');
  });

  it('walkProSequence propaga a auto-interseção quando um turnDirection está errado', () => {
    const sqrt200 = Math.sqrt(200);
    const { session: s } = withProWalls(createSession({ profileId: 'essential' }), [
      { mm: sqrt200, turnDeg: 135, turnDirection: 'right' },
      { mm: 10, turnDeg: 135, turnDirection: 'right' },
      { mm: sqrt200, turnDeg: 135, turnDirection: 'left' },
      { mm: 10 },
    ]);
    const r = walkProSequence(s);
    assert.ok(r.selfIntersections.length >= 1);
  });
});

describe('walkProSequence — buraco no meio do percurso (hasInteriorGap)', () => {
  it('parede sem leitura só na CAUDA (última): hasInteriorGap false — é só "prévia parcial"', () => {
    const { session: s } = withProWalls(createSession({ profileId: 'essential' }), [
      { mm: 4000 },
      { mm: 3000 },
    ]);
    const withGap = addProWall(s).session; // 3ª sem leitura, no fim
    const r = walkProSequence(withGap);
    assert.equal(r.missingWallCount, 1);
    assert.equal(r.hasInteriorGap, false);
  });

  it('parede sem leitura NO MEIO: hasInteriorGap true, e o heading das paredes seguintes ainda avança pelo giro da parede faltante', () => {
    // 4 paredes, giro padrão 90° esquerda em todas — a 2ª fica sem leitura.
    let s = createSession({ profileId: 'essential' });
    const w1 = addProWall(s);
    s = recordTripleMeasure(w1.session, w1.item.lengthMeasureId, 4000, 4000, 4000).session;
    const w2 = addProWall(s);
    s = w2.session; // 2ª SEM leitura — buraco no meio
    const w3 = addProWall(s);
    s = recordTripleMeasure(w3.session, w3.item.lengthMeasureId, 3000, 3000, 3000).session;
    const w4 = addProWall(s);
    s = recordTripleMeasure(w4.session, w4.item.lengthMeasureId, 4000, 4000, 4000).session;

    const r = walkProSequence(s);
    assert.equal(r.missingWallCount, 1);
    assert.equal(r.hasInteriorGap, true);
    const seg1 = r.wallSegments.find((seg) => seg.id === w1.item.id);
    const seg3 = r.wallSegments.find((seg) => seg.id === w3.item.id);
    const seg4 = r.wallSegments.find((seg) => seg.id === w4.item.id);
    // Achado P2-2 da auditoria de UX: antes da correção, o heading da 3ª
    // parede herdava o heading da 1ª (0°) por pular a deflexão da 2ª junto
    // com o comprimento faltante. Corrigido: a 2ª ainda gira 90°, mesmo sem
    // comprimento — a 3ª sai a 180° (não 90°), a 4ª a 270°.
    assert.equal(seg1.heading, 0);
    assert.equal(seg3.heading, 180);
    assert.equal(seg4.heading, 270);
  });
});

describe('walkProSequence — perímetro e área', () => {
  it('retângulo fechado dentro da tolerância: perimeterMm e areaMm2 corretos', () => {
    let { session: s } = withProWalls(createSession({ profileId: 'essential' }), [
      { mm: 4000 },
      { mm: 3000 },
      { mm: 4000 },
      { mm: 3000 },
    ]);
    s = closeProSequence(s);
    const r = walkProSequence(s);
    assert.equal(r.perimeterMm, 14000);
    assert.ok(r.areaMm2 != null);
    assert.ok(
      Math.abs(r.areaMm2 - 12_000_000) < 1,
      `área esperada ≈12.000.000 mm², veio ${r.areaMm2}`
    );
  });

  it('perímetro NÃO fechado: areaMm2 é null (nunca estima área de polígono aberto)', () => {
    const { session: s } = withProWalls(createSession({ profileId: 'essential' }), [
      { mm: 4000 },
      { mm: 3000 },
      { mm: 4000 },
      { mm: 3000 },
    ]);
    const r = walkProSequence(s);
    assert.equal(r.perimeterMm, 14000); // perímetro é só soma de comprimento, não depende de estar fechado
    assert.equal(r.areaMm2, null);
  });

  it('fechado mas com gap FORA da tolerância: areaMm2 é null', () => {
    let { session: s } = withProWalls(createSession({ profileId: 'essential' }), [
      { mm: 4000 },
      { mm: 3000 },
      { mm: 3500 }, // devia ser 4000 — gap grande de propósito
      { mm: 3000 },
    ]);
    s = closeProSequence(s);
    const r = walkProSequence(s);
    assert.ok(r.closeGapMm != null && r.closeGapMm > r.toleranceMm);
    assert.equal(r.areaMm2, null);
  });

  it('com auto-interseção: areaMm2 é null (mesmo se "fechado")', () => {
    const sqrt200 = Math.sqrt(200);
    let { session: s } = withProWalls(createSession({ profileId: 'essential' }), [
      { mm: sqrt200, turnDeg: 135, turnDirection: 'right' },
      { mm: 10, turnDeg: 135, turnDirection: 'right' },
      { mm: sqrt200, turnDeg: 135, turnDirection: 'left' },
      { mm: 10 },
    ]);
    s = closeProSequence(s);
    const r = walkProSequence(s);
    assert.ok(r.selfIntersections.length >= 1);
    assert.equal(r.areaMm2, null);
  });
});

describe('X06 — soma angular no fecho Pro', () => {
  it('retângulo CCW fechado: Σ turn ≈ 360°, sem finding angular, gap linear intacto', () => {
    let { session: s } = withProWalls(createSession({ profileId: 'essential' }), [
      { mm: 4000 },
      { mm: 3000 },
      { mm: 4000 },
      { mm: 3000 },
    ]);
    s = closeProSequence(s);
    const r = walkProSequence(s);
    assert.equal(r.closed, true);
    assert.ok(r.closeGapMm != null && r.closeGapMm < 1);
    assert.ok(r.areaMm2 != null);
    assert.ok(Math.abs(r.signedTurnDeg - 360) <= PRO_TURN_SUM_TOL_DEG);
    assert.equal(r.turnSumOk, true);
    const audit = runSessionAudit(s);
    assert.equal(
      audit.findings.some((f) => f.code === 'pro_turn_sum'),
      false
    );
  });

  it('cantos que se compensam: fecha linearmente mas emite finding angular; não inventa mm', () => {
    const { session: opened, wallIds } = withProWalls(createSession({ profileId: 'essential' }), [
      { mm: 4000 },
      { mm: 3000 },
      { mm: 4000 },
      { mm: 3000, turnDeg: 0 },
    ]);
    const s = closeProSequence(opened);
    const r = walkProSequence(s);
    assert.equal(r.closed, true);
    assert.ok(r.closeGapMm != null && r.closeGapMm <= r.toleranceMm);
    assert.ok(r.areaMm2 != null, 'fecho linear continua a publicar área');
    assert.ok(r.turnSumErrorDeg != null && r.turnSumErrorDeg > PRO_TURN_SUM_TOL_DEG);
    assert.equal(r.turnSumOk, false);
    const before = wallIds.map((id) => {
      const wall = s.proSequence.find((it) => it.id === id);
      return s.measures[wall.lengthMeasureId].asBuiltMm;
    });
    const audit = runSessionAudit(s);
    assert.ok(audit.findings.some((f) => f.code === 'pro_turn_sum'));
    const after = wallIds.map((id) => {
      const wall = audit.session.proSequence.find((it) => it.id === id);
      return audit.session.measures[wall.lengthMeasureId].asBuiltMm;
    });
    assert.deepEqual(after, before);
    assert.ok(
      walkProSequence(audit.session).closeGapMm <= walkProSequence(audit.session).toleranceMm
    );
  });
});

describe('X15 — hydrate dedup de parede Pro duplicada', () => {
  it('duas paredes com o mesmo id/order: uma por ordem, finding, medidas intactas', () => {
    let s = createSession({ profileId: 'essential' });
    s = { ...s, guideViewMode: 'pro' };
    const first = addProWall(s);
    s = first.session;
    s = recordTripleMeasure(s, first.item.lengthMeasureId, 4000, 4000, 4000).session;
    const second = addProWall(s);
    s = second.session;
    s = recordTripleMeasure(s, second.item.lengthMeasureId, 3100, 3100, 3100).session;
    const idA = first.item.lengthMeasureId;
    const idB = second.item.lengthMeasureId;
    assert.notEqual(idA, idB);
    s = {
      ...s,
      proSequence: s.proSequence.map((it, i) =>
        i === 1 && it.kind === 'wall' ? { ...it, id: first.item.id, order: first.item.order } : it
      ),
    };
    const h = hydrateSession(s);
    const walls = h.proSequence.filter((it) => it.kind === 'wall');
    assert.equal(walls.length, 2);
    assert.equal(new Set(walls.map((w) => w.order)).size, 2);
    assert.equal(new Set(walls.map((w) => w.id)).size, 2);
    assert.ok(h.auditLog.some((f) => f.code === 'duplicate_pro_wall_order'));
    assert.equal(h.measures[idA].asBuiltMm, 4000);
    assert.equal(h.measures[idB].asBuiltMm, 3100);
  });
});

describe('turnFromInteriorAngle / interiorAngleFromTurn — ida e volta', () => {
  const cases = [
    { interior: 90, turnDeg: 90, turnDirection: 'left' },
    { interior: 135, turnDeg: 45, turnDirection: 'left' },
    { interior: 180, turnDeg: 0, turnDirection: 'left' },
    { interior: 270, turnDeg: 90, turnDirection: 'right' },
  ];
  for (const c of cases) {
    it(`ângulo interno ${c.interior}° ↔ turnDeg ${c.turnDeg}° / ${c.turnDirection}`, () => {
      const forward = turnFromInteriorAngle(c.interior);
      assert.equal(forward.turnDeg, c.turnDeg);
      assert.equal(forward.turnDirection, c.turnDirection);
      const back = interiorAngleFromTurn(c.turnDeg, c.turnDirection);
      assert.equal(back, c.interior);
    });
  }

  it('clampa ângulo interno fora de [1,359] em vez de produzir turnDeg inválido', () => {
    const low = turnFromInteriorAngle(0);
    assert.ok(low.turnDeg >= 0 && low.turnDeg <= 180);
    const high = turnFromInteriorAngle(400);
    assert.ok(high.turnDeg >= 0 && high.turnDeg <= 180);
  });
});
