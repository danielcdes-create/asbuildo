// @ts-check
/**
 * Planta 2D à escala, calculada a partir do as-built já coletado (não é CAD
 * editável — só visualização gerada). Reusa `perimeter.listWallSlots` para os
 * comprimentos de parede em vez de reimplementar a leitura do storage.
 *
 * Suporta duas topologias, as únicas com forma reconstruível sem inventar
 * dado que o app não coleta (ângulo/orientação de parede):
 *   - **4 paredes → retângulo.** Determinado por completo pelos comprimentos.
 *   - **6 paredes → "L".** Comprimento de parede sozinho não fixa o formato —
 *     o app nunca perguntou "esse canto é reentrante?". A forma é reconstruída
 *     por melhor ajuste entre as 6 rotações possíveis de onde fica o único
 *     canto reentrante (ver `fitLShape`); sempre marcada `approximate: true`.
 *
 * Para 1/2/3/5 paredes, ou paredes faltando, devolve `ok: false` — desenhar
 * uma forma sem base geométrica real violaria a mesma regra que
 * `perimeter.js` já segue (não reivindicar "paredes opostas" em polígonos
 * onde isso não é verificável).
 *
 * Porta/janela/pilar **não são posicionados** na planta: o guia só coleta a
 * distância até "um canto" em nota livre (`door_N_to_corner`, `pillar_N_to_wall_a/b`),
 * nunca qual parede — não há dado estruturado para posicionar com confiança.
 * `listUnpositionedOpenings` lista esses elementos como texto ao lado da
 * planta, em vez de desenhá-los na posição errada.
 */

import { listWallSlots } from './perimeter.js';
import { displayMeasureTitle } from './sessionMeasures.js';
import { wallNumberFromHostId } from './surveyDocument.js';

/** Mesma banda do fechamento de perímetro (C3). */
export const L_SHAPE_MAX_FIT_ERROR_MM = 10;

/**
 * @param {import('./session.js').Session|null|undefined} session
 */
function lShapeMaxFitErrorMm(session) {
  const fromSession = Number(session?.toleranceMm);
  return Math.max(L_SHAPE_MAX_FIT_ERROR_MM, Number.isFinite(fromSession) ? fromSession : 5);
}

/**
 * @typedef {{ x: number, y: number }} PlanPoint
 * @typedef {{ id: string, n: number, mm: number, from: PlanPoint, to: PlanPoint, midpoint: PlanPoint }} PlanWallSegment
 * @typedef {{ minX: number, minY: number, maxX: number, maxY: number, width: number, height: number }} PlanBounds
 */

/**
 * Vira 90° à esquerda (CCW) em graus.
 * @param {number} deg
 */
function turnLeft(deg) {
  return (deg + 90) % 360;
}

/**
 * Vira 90° à direita (CW) em graus.
 * @param {number} deg
 */
function turnRight(deg) {
  return (deg + 270) % 360;
}

/**
 * Vetor unitário (dx,dy) para um heading em graus (0°=leste, 90°=norte).
 * @param {number} deg
 */
export function headingVector(deg) {
  const rad = (deg * Math.PI) / 180;
  return { dx: Math.round(Math.cos(rad) * 1e6) / 1e6, dy: Math.round(Math.sin(rad) * 1e6) / 1e6 };
}

/**
 * Constrói vértices andando CCW a partir de (0,0), com um único giro à
 * direita (reentrante) depois do lado de índice `reflexAfterIndex`.
 * @param {number[]} lengths - 6 comprimentos em mm, já na rotação canônica
 * @param {number} reflexAfterIndex - índice (0..5) após o qual o giro é à direita
 * @returns {PlanPoint[]} 6 vértices, sem repetir o ponto de fechamento
 */
function walkPolygon(lengths, reflexAfterIndex) {
  /** @type {PlanPoint[]} */
  const points = [{ x: 0, y: 0 }];
  let heading = 0;
  let pos = { x: 0, y: 0 };
  for (let i = 0; i < lengths.length; i++) {
    const { dx, dy } = headingVector(heading);
    pos = { x: pos.x + dx * lengths[i], y: pos.y + dy * lengths[i] };
    if (i < lengths.length - 1) points.push(pos);
    heading = i === reflexAfterIndex ? turnRight(heading) : turnLeft(heading);
  }
  return points;
}

/**
 * Ajusta os 6 comprimentos medidos (ordem P1…P6) a um "L" — retângulo maior
 * com um recorte retangular num canto. Sem dado de ângulo, a única forma de
 * saber ONDE fica o recorte é testar as 6 rotações possíveis e escolher a
 * que fecha melhor (ver comentário do arquivo).
 *
 * Geometria de referência (recorte no canto após o lado 2, andando CCW):
 * lado0=W, lado1=(H−h), lado2=w, lado3=h, lado4=(W−w), lado5=H — logo
 * lado0 = lado2+lado4 e lado5 = lado1+lado3 têm que valer para fechar.
 *
 * @param {number[]} lengthsInOrder - wall_1_length…wall_6_length, em ordem
 * @returns {{ rotation: number, lengths: number[], fitErrorMm: number } | null}
 */
export function fitLShape(lengthsInOrder) {
  if (lengthsInOrder.length !== 6 || lengthsInOrder.some((n) => !(n > 0))) return null;
  /** @type {{ rotation: number, lengths: number[], fitErrorMm: number } | null} */
  let best = null;
  for (let r = 0; r < 6; r++) {
    const s = Array.from({ length: 6 }, (_, i) => lengthsInOrder[(r + i) % 6]);
    const derivedSide4 = s[0] - s[2];
    const derivedSide5 = s[1] + s[3];
    if (!(derivedSide4 > 0)) continue; // recorte maior que o lado inteiro: rotação inválida
    const fitErrorMm = Math.abs(derivedSide4 - s[4]) + Math.abs(derivedSide5 - s[5]);
    if (best === null || fitErrorMm < best.fitErrorMm) {
      best = {
        rotation: r,
        lengths: [s[0], s[1], s[2], s[3], derivedSide4, derivedSide5],
        fitErrorMm: Math.round(fitErrorMm * 10) / 10,
      };
    }
  }
  return best;
}

/**
 * @param {PlanPoint[]} points
 * @returns {PlanBounds}
 */
export function computeBounds(points) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

/**
 * @param {{ id: string, n: number, mm: number }[]} wallsInOrder
 * @param {PlanPoint[]} points
 * @returns {PlanWallSegment[]}
 */
function buildWallSegments(wallsInOrder, points) {
  const n = points.length;
  return wallsInOrder.map((w, i) => {
    const from = points[i];
    const to = points[(i + 1) % n];
    return {
      id: w.id,
      n: w.n,
      mm: w.mm,
      from,
      to,
      midpoint: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 },
    };
  });
}

/**
 * Planta à escala do ambiente, a partir do as-built já coletado.
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {{ ok: false, reason: string, wallCount: number, fitErrorMm?: number, nudgePro?: boolean }
 *   | {
 *       ok: true,
 *       shape: 'rectangle'|'l-shape',
 *       approximate: boolean,
 *       fitErrorMm: number,
 *       wallCount: number,
 *       points: PlanPoint[],
 *       walls: PlanWallSegment[],
 *       boundsMm: PlanBounds,
 *     }}
 */
export function buildFloorPlanLayout(session) {
  const slots = listWallSlots(session);
  const wallCount = slots.length;

  if (wallCount === 4) {
    const [s1, s2, s3, s4] = slots;
    const width = averageOf(s1.mm, s3.mm);
    const depth = averageOf(s2.mm, s4.mm);
    if (width == null || depth == null) {
      return {
        ok: false,
        reason:
          'Faltam paredes opostas suficientes para fechar o retângulo (precisa de ao menos uma medida em cada par: P1/P3 e P2/P4).',
        wallCount,
      };
    }
    const points = walkPolygon([width, depth, width, depth], -1);
    const wallsInOrder = [
      { id: s1.id, n: 1, mm: s1.mm ?? width },
      { id: s2.id, n: 2, mm: s2.mm ?? depth },
      { id: s3.id, n: 3, mm: s3.mm ?? width },
      { id: s4.id, n: 4, mm: s4.mm ?? depth },
    ];
    return {
      ok: true,
      shape: 'rectangle',
      approximate: s1.mm !== s3.mm || s2.mm !== s4.mm,
      fitErrorMm: 0,
      wallCount,
      points,
      walls: buildWallSegments(wallsInOrder, points),
      boundsMm: computeBounds(points),
    };
  }

  if (wallCount === 6) {
    const raw = slots.map((s) => s.mm);
    if (raw.some((mm) => mm == null)) {
      return {
        ok: false,
        reason: `Faltam paredes para fechar o "L" (${
          raw.filter((mm) => mm == null).length
        } de 6 ainda sem as-built).`,
        wallCount,
      };
    }
    const fit = fitLShape(/** @type {number[]} */ (raw));
    if (!fit) {
      return {
        ok: false,
        reason:
          'As 6 medidas não se encaixam num "L" simples (nenhuma rotação fecha com um recorte válido) — confira as medidas na tabela.',
        wallCount,
      };
    }
    const maxFit = lShapeMaxFitErrorMm(session);
    if (fit.fitErrorMm > maxFit) {
      return {
        ok: false,
        reason: `O "L" residual é ${fit.fitErrorMm} mm (limite ${maxFit} mm). Use o Modo Profissional para ângulos reais.`,
        wallCount,
        fitErrorMm: fit.fitErrorMm,
        nudgePro: true,
      };
    }
    const points = walkPolygon(fit.lengths, 2);
    const wallsInOrder = fit.lengths.map((mm, i) => {
      const originalIndex = (fit.rotation + i) % 6;
      const slot = slots[originalIndex];
      return { id: slot.id, n: slot.n, mm: /** @type {number} */ (slot.mm) };
    });
    return {
      ok: true,
      shape: 'l-shape',
      approximate: true,
      fitErrorMm: fit.fitErrorMm,
      wallCount,
      points,
      walls: buildWallSegments(wallsInOrder, points),
      boundsMm: computeBounds(points),
    };
  }

  return {
    ok: false,
    reason: `Planta à escala ainda só cobre 4 paredes (retângulo) ou 6 paredes ("L") — este ambiente tem ${wallCount}.`,
    wallCount,
  };
}

/**
 * @param {number|null} a
 * @param {number|null} b
 * @returns {number|null}
 */
function averageOf(a, b) {
  if (a == null && b == null) return null;
  if (a == null) return b;
  if (b == null) return a;
  return (a + b) / 2;
}

/**
 * Porta/janela/pilar com dimensão conhecida mas **sem parede associada** na
 * coleta (o guia só grava "distância até um canto" em nota livre — nunca
 * qual parede). Listados como texto ao lado da planta em vez de desenhados
 * na posição errada.
 * @param {import('./session.js').Session|null|undefined} session
 * @param {{ id: string, title?: string, kind?: string }[]} measureSteps
 * @returns {{ id: string, title: string, mm: number, notes: string }[]}
 */
export function listUnpositionedOpenings(session, measureSteps) {
  const measures = session?.measures || {};
  const steps = Array.isArray(measureSteps) ? measureSteps : [];
  /** @type {{ id: string, title: string, mm: number, notes: string }[]} */
  const out = [];
  for (const step of steps) {
    if (!/^(door|window|pillar)_\d+_width$/.test(step?.id || '')) continue;
    const entry = measures[step.id];
    if (!entry || entry.notApplicable || entry.status === 'absent') continue;
    if (entry.asBuiltMm == null || !Number.isFinite(entry.asBuiltMm)) continue;
    if (wallNumberFromHostId(entry.hostWallId)) continue;
    out.push({
      id: step.id,
      title: displayMeasureTitle(step, entry),
      mm: entry.asBuiltMm,
      notes: entry.notes || '',
    });
  }
  return out;
}

/**
 * Vãos com parede anfitriã — podem ser marcados na planta.
 * @param {import('./session.js').Session|null|undefined} session
 * @param {{ id: string, title?: string, kind?: string }[]} measureSteps
 * @returns {{ id: string, title: string, mm: number, wallN: number, offsetMm: number|null, kind: string }[]}
 */
export function listPositionedOpenings(session, measureSteps) {
  const measures = session?.measures || {};
  const steps = Array.isArray(measureSteps) ? measureSteps : [];
  /** @type {{ id: string, title: string, mm: number, wallN: number, offsetMm: number|null, kind: string }[]} */
  const out = [];
  for (const step of steps) {
    const m = /^(door|window|pillar)_(\d+)_width$/.exec(step?.id || '');
    if (!m) continue;
    const entry = measures[step.id];
    if (!entry || entry.notApplicable || entry.status === 'absent') continue;
    if (entry.asBuiltMm == null || !Number.isFinite(entry.asBuiltMm)) continue;
    const wallN = wallNumberFromHostId(entry.hostWallId);
    if (!wallN) continue;
    const n = m[2];
    const kind = m[1];
    const offsetId = kind === 'pillar' ? `pillar_${n}_to_wall_a` : `${kind}_${n}_to_corner`;
    const offset = measures[offsetId]?.asBuiltMm;
    out.push({
      id: step.id,
      title: displayMeasureTitle(step, entry),
      mm: entry.asBuiltMm,
      wallN,
      offsetMm: Number.isFinite(offset) ? offset : null,
      kind,
    });
  }
  return out;
}
