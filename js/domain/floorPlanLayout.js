// @ts-check
/**
 * Planta 2D à escala, calculada a partir do as-built já coletado (não é CAD
 * editável — só visualização gerada). Reusa `perimeter.listWallSlots` para os
 * comprimentos de parede em vez de reimplementar a leitura do storage.
 *
 * Suporta duas topologias, as únicas com forma reconstruível sem inventar
 * dado que o app não coleta (ângulo/orientação de parede):
 *   - **4 paredes → retângulo** só se os quatro `mm` são finitos e
 *     |P1−P3|+|P2−P4| ≤ max(10, toleranceMm). N/A, nunca medido ou
 *     as-built anulado não herda o lado oposto (`s.mm ?? width` não publica
 *     comprimento). Acima do limiar: polilinha 90° + `nudgePro`.
 *   - **6 paredes → "L".** Comprimento de parede sozinho não fixa o formato —
 *     o app nunca perguntou "esse canto é reentrante?". A forma é reconstruída
 *     por melhor ajuste entre as 6 rotações possíveis de onde fica o único
 *     canto reentrante (ver `fitLShape`); sempre marcada `approximate: true`.
 *
 * Com comprimentos medidos (1 parede, recorte, 3/5 lados), desenha a
 * polilinha as-built a 90° (convenção do catálogo) — não inventa o lado
 * que falta nem fecha um retângulo sem os dois eixos. Parede medida sem
 * antecessor desenhado não parte da origem da parede 1, salvo quando a
 * cadeia já formou um canto fora dessa origem (parede 3 ausente depois
 * das paredes 1 e 2). Empty só quando
 * nenhum comprimento de planta existe no projeto ativo. Projetos
 * focados (nicho/parede/pia/cortina/persiana) usam o envelope L×P.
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
import { activeSurveyProject, isFocusedProject, projectMeasureId } from './surveyProjects.js';
import {
  publishableMeasure,
  withPublicationMeasures,
  measureConflictFor,
} from './measureAvailability.js';
import {
  BACK_DEPTH_PLACES,
  DEPTH_STATIONS,
  HEIGHT_STATIONS,
  WIDTH_STATIONS,
  limitingMeasuredMm,
} from './openingControl.js';

/** Empty da planta: nenhum comprimento de planta medido no projeto ativo. */
export const PLAN_EMPTY_REASON = 'Nenhum comprimento de planta medido para este projeto.';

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
 * @typedef {{ ok: false, reason: string, wallCount: number, fitErrorMm?: number, nudgePro?: boolean }
 *   | {
 *       ok: true,
 *       shape: 'rectangle'|'l-shape'|'polyline'|'envelope',
 *       closed?: boolean,
 *       approximate: boolean,
 *       fitErrorMm: number|null,
 *       nudgePro?: boolean,
 *       wallCount: number,
 *       points: PlanPoint[],
 *       walls: PlanWallSegment[],
 *       boundsMm: PlanBounds,
 *     }} FloorPlanLayout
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
 * Leitura as-built utilizável (ignora N/A, ausente e recoleta).
 * @param {import('./session.js').Session|null|undefined} session
 * @param {string} id
 * @returns {number|null}
 */
export function asBuiltMmOf(session, id) {
  const measure = publishableMeasure(session, id);
  if (!measure) return null;
  if (measure.notApplicable || measure.status === 'absent' || measure.needsRecollect) return null;
  return measure.asBuiltMm != null && Number.isFinite(measure.asBuiltMm) ? measure.asBuiltMm : null;
}

/**
 * Chaves válidas de profundidade em planta por tipologia (§14).
 * IMPORTANTE: projeção de rodapé (`baseboard_depth`) é dimensão de obstáculo em Z,
 * NUNCA profundidade do ambiente ou envelope de planta da parede!
 * @param {string} kind
 */
function envelopeDepthKeys(kind) {
  if (kind === 'curtain') {
    return ['clearance', 'recess_depth_1', 'recess_depth_2', 'recess_depth_3'];
  }
  if (kind === 'wall') return [];
  return ['depth_1', 'depth_2', 'depth_3'];
}

/**
 * Envelope L×P×A do projeto ativo. Cada eixo é o mínimo das estações medidas,
 * ou null. Estação ausente não vira zero nem cópia da primeira média.
 * Para parede sobreposta (`placement === 'overlay'`), profundidades legadas não
 * classificadas como cavidade não geram envelope falso em planta (§14).
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {{
 *   kind: string,
 *   label: string,
 *   lengthMm: number|null,
 *   depthMm: number|null,
 *   heightMm: number|null,
 * }}
 */
export function resolveProjectEnvelope(session) {
  const project = session != null ? activeSurveyProject(session) : null;
  if (project && project.kind !== 'room') {
    const heightMm =
      limitingMeasuredMm(
        session,
        project,
        HEIGHT_STATIONS.map((row) => row.field)
      ) ??
      limitingMeasuredMm(session, project, [
        'lining_height_1',
        'lining_height_2',
        'lining_height_3',
      ]) ??
      limitingMeasuredMm(session, project, [
        'stone_underside_1',
        'stone_underside_2',
        'stone_underside_3',
      ]);
    const interv = /** @type {{ placement?: string }|null|undefined} */ (project.intervention);
    const placement = interv?.placement || 'unknown';
    const isOverlayWall = project.kind === 'wall' && placement === 'overlay';
    const backDepth = isOverlayWall
      ? null
      : limitingMeasuredMm(
          session,
          project,
          BACK_DEPTH_PLACES.map((row) => row.field)
        );
    const depthStations = isOverlayWall
      ? null
      : limitingMeasuredMm(
          session,
          project,
          DEPTH_STATIONS.map((row) => row.field)
        );
    const legacyDepth = limitingMeasuredMm(session, project, envelopeDepthKeys(project.kind));
    const depthMm =
      project.kind === 'wall'
        ? backDepth
        : backDepth != null && depthStations != null
          ? Math.min(backDepth, depthStations)
          : (backDepth ?? depthStations ?? legacyDepth);
    return {
      kind: project.kind,
      label: project.name,
      lengthMm: limitingMeasuredMm(
        session,
        project,
        WIDTH_STATIONS.map((row) => row.field)
      ),
      heightMm,
      depthMm,
    };
  }
  const slots = listWallSlots(session);
  const measured = slots.filter((s) => s.mm != null);
  const widthPair = averageOf(slots[0]?.mm ?? null, slots[2]?.mm ?? null);
  // Profundidade do cômodo é só parede 2 ou 4. Parede 3 e width_1 não ocupam o eixo Z.
  const depthPair = averageOf(slots[1]?.mm ?? null, slots[3]?.mm ?? null);
  return {
    kind: 'room',
    label: 'Ambiente',
    lengthMm: widthPair ?? measured[0]?.mm ?? null,
    depthMm: depthPair,
    heightMm: null,
  };
}

/**
 * @param {ReturnType<typeof resolveProjectEnvelope>} env
 * @returns {FloorPlanLayout}
 */
function buildEnvelopePlanLayout(env) {
  const lengthMm = env.lengthMm;
  const depthMm = env.depthMm;
  if (lengthMm == null && depthMm == null) {
    return { ok: false, reason: PLAN_EMPTY_REASON, wallCount: 0 };
  }
  if (lengthMm != null && depthMm != null) {
    const points = [
      { x: 0, y: 0 },
      { x: lengthMm, y: 0 },
      { x: lengthMm, y: depthMm },
      { x: 0, y: depthMm },
    ];
    const wallsInOrder = [
      { id: 'envelope_length', n: 1, mm: lengthMm },
      { id: 'envelope_depth', n: 2, mm: depthMm },
      { id: 'envelope_length_back', n: 3, mm: lengthMm },
      { id: 'envelope_depth_back', n: 4, mm: depthMm },
    ];
    return {
      ok: true,
      shape: 'envelope',
      closed: true,
      approximate: false,
      fitErrorMm: 0,
      wallCount: 2,
      points,
      walls: buildWallSegments(wallsInOrder, points),
      boundsMm: computeBounds(points),
    };
  }
  const mm = /** @type {number} */ (lengthMm ?? depthMm);
  const vertical = lengthMm == null;
  const points = vertical
    ? [
        { x: 0, y: 0 },
        { x: 0, y: mm },
      ]
    : [
        { x: 0, y: 0 },
        { x: mm, y: 0 },
      ];
  const walls = [
    {
      id: vertical ? 'envelope_depth' : 'envelope_length',
      n: 1,
      mm,
      from: points[0],
      to: points[1],
      midpoint: { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 },
    },
  ];
  return {
    ok: true,
    shape: 'polyline',
    closed: false,
    approximate: false,
    fitErrorMm: 0,
    wallCount: 1,
    points,
    walls,
    boundsMm: computeBounds(points),
  };
}

/**
 * O rumo, se saísse da origem, cairia na mesma reta de uma parede já desenhada
 * que passa por (0, 0). É o caso das opostas 1 e 3.
 * @param {number} dx
 * @param {number} dy
 * @param {PlanWallSegment} wall
 */
function repeatsOriginAxis(dx, dy, wall) {
  const sdx = wall.to.x - wall.from.x;
  const sdy = wall.to.y - wall.from.y;
  if (Math.abs(dx * sdy - dy * sdx) > 1e-4) return false;
  return Math.abs(wall.from.x * sdy - wall.from.y * sdx) < 1e-4;
}

/**
 * O segmento passa por (0, 0). A parede 1, desenhada a partir da origem, sim.
 * Um trecho seguinte, que já saiu desse ponto, não.
 * @param {PlanWallSegment} wall
 */
function passesThroughOrigin(wall) {
  const cross = wall.from.x * wall.to.y - wall.from.y * wall.to.x;
  if (Math.abs(cross) > 1e-4) return false;
  if (Math.abs(wall.from.x) < 1e-4 && Math.abs(wall.from.y) < 1e-4) return true;
  if (Math.abs(wall.to.x) < 1e-4 && Math.abs(wall.to.y) < 1e-4) return true;
  return wall.from.x * wall.to.x + wall.from.y * wall.to.y < 0;
}

/**
 * Paredes medidas a 90° (convenção do catálogo). Não inventa lados ausentes.
 * @param {{ id: string, n: number, mm: number|null }[]} slots
 * @returns {FloorPlanLayout}
 */
function buildPartialWallLayout(slots) {
  const measured = slots.filter((s) => s.mm != null);
  if (!measured.length) {
    return { ok: false, reason: PLAN_EMPTY_REASON, wallCount: slots.length };
  }
  /** @type {Map<number, PlanWallSegment>} */
  const byN = new Map();
  /** @type {PlanWallSegment[]} */
  const walls = [];
  /** @type {PlanPoint[]} */
  const points = [];
  let placed = false;
  let chainBroken = false;
  for (const slot of measured) {
    const heading = ((slot.n - 1) * 90) % 360;
    const prev = byN.get(slot.n - 1);
    const detached = placed && slot.n > 1 && !prev;
    const { dx, dy } = headingVector(heading);
    const mm = /** @type {number} */ (slot.mm);
    if (detached) {
      chainBroken = true;
      // Sem antecessor desenhado e na mesma reta da origem: a LINE não sai.
      if (walls.some((wall) => repeatsOriginAxis(dx, dy, wall))) continue;
      // Sem canto fora da origem, a parede solta não fecha a junta em (0, 0).
      if (!walls.some((wall) => !passesThroughOrigin(wall))) continue;
    }
    const from = prev && !detached ? prev.to : { x: 0, y: 0 };
    const to = { x: from.x + dx * mm, y: from.y + dy * mm };
    /** @type {PlanWallSegment} */
    const seg = {
      id: slot.id,
      n: slot.n,
      mm,
      from,
      to,
      midpoint: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 },
    };
    byN.set(slot.n, seg);
    walls.push(seg);
    points.push(from, to);
    placed = true;
  }
  return {
    ok: true,
    shape: 'polyline',
    closed: false,
    approximate: true,
    // Cadeia partida não declara ajuste 0. null não é um milímetro medido.
    fitErrorMm: chainBroken ? null : 0,
    wallCount: slots.length,
    points,
    walls,
    boundsMm: computeBounds(points),
  };
}

/**
 * Planta à escala do ambiente, a partir do as-built já coletado.
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {FloorPlanLayout}
 */
export function buildFloorPlanLayout(session) {
  session = withPublicationMeasures(session);
  if (session != null && isFocusedProject(session)) {
    const project = activeSurveyProject(session);
    const envelopeFields = [...WIDTH_STATIONS, ...DEPTH_STATIONS, ...BACK_DEPTH_PLACES];
    if (
      envelopeFields.some(({ field }) =>
        measureConflictFor(session, projectMeasureId(project, field))
      )
    )
      return {
        ok: false,
        reason: 'Conflito nas medidas do envelope; resolva as versões antes de publicar a planta.',
        wallCount: 0,
      };
    const env = resolveProjectEnvelope(session);
    return buildEnvelopePlanLayout(env);
  }
  const slots = listWallSlots(session);
  const wallCount = slots.length;

  if (wallCount === 4) {
    const [s1, s2, s3, s4] = slots;
    const fourFinite = [s1, s2, s3, s4].every(
      (slot) => typeof slot.mm === 'number' && Number.isFinite(slot.mm)
    );
    if (fourFinite && s1.mm != null && s2.mm != null && s3.mm != null && s4.mm != null) {
      const d13 = Math.abs(s1.mm - s3.mm);
      const d24 = Math.abs(s2.mm - s4.mm);
      const fitErrorMm = Math.round((d13 + d24) * 10) / 10;
      const maxFit = lShapeMaxFitErrorMm(session);
      if (fitErrorMm > maxFit) {
        const partial = buildPartialWallLayout(slots);
        if (!partial.ok) return { ...partial, fitErrorMm, nudgePro: true };
        return { ...partial, fitErrorMm, nudgePro: true, approximate: true };
      }
      const width = (s1.mm + s3.mm) / 2;
      const depth = (s2.mm + s4.mm) / 2;
      const points = walkPolygon([width, depth, width, depth], -1);
      const wallsInOrder = [
        { id: s1.id, n: 1, mm: s1.mm },
        { id: s2.id, n: 2, mm: s2.mm },
        { id: s3.id, n: 3, mm: s3.mm },
        { id: s4.id, n: 4, mm: s4.mm },
      ];
      return {
        ok: true,
        shape: 'rectangle',
        closed: true,
        approximate: s1.mm !== s3.mm || s2.mm !== s4.mm,
        fitErrorMm,
        nudgePro: false,
        wallCount,
        points,
        walls: buildWallSegments(wallsInOrder, points),
        boundsMm: computeBounds(points),
      };
    }
  }

  if (wallCount === 6) {
    const raw = slots.map((s) => s.mm);
    if (raw.every((mm) => mm != null)) {
      const fit = fitLShape(/** @type {number[]} */ (raw));
      const maxFit = lShapeMaxFitErrorMm(session);
      if (fit && fit.fitErrorMm <= maxFit) {
        const points = walkPolygon(fit.lengths, 2);
        const wallsInOrder = fit.lengths.map((mm, i) => {
          const originalIndex = (fit.rotation + i) % 6;
          const slot = slots[originalIndex];
          return { id: slot.id, n: slot.n, mm: /** @type {number} */ (slot.mm) };
        });
        return {
          ok: true,
          shape: 'l-shape',
          closed: true,
          approximate: true,
          fitErrorMm: fit.fitErrorMm,
          wallCount,
          points,
          walls: buildWallSegments(wallsInOrder, points),
          boundsMm: computeBounds(points),
        };
      }
      if (fit) {
        const partial = buildPartialWallLayout(slots);
        if (!partial.ok) return { ...partial, fitErrorMm: fit.fitErrorMm, nudgePro: true };
        return {
          ...partial,
          fitErrorMm: fit.fitErrorMm,
          nudgePro: true,
          approximate: true,
        };
      }
    }
  }

  return buildPartialWallLayout(slots);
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
  const steps = Array.isArray(measureSteps) ? measureSteps : [];
  /** @type {{ id: string, title: string, mm: number, notes: string }[]} */
  const out = [];
  for (const step of steps) {
    if (!/^(door|window|pillar)_\d+_width$/.test(step?.id || '')) continue;
    const entry = publishableMeasure(session, step.id);
    if (!entry || entry.asBuiltMm == null || !Number.isFinite(entry.asBuiltMm)) continue;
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
  const steps = Array.isArray(measureSteps) ? measureSteps : [];
  /** @type {{ id: string, title: string, mm: number, wallN: number, offsetMm: number|null, kind: string }[]} */
  const out = [];
  for (const step of steps) {
    const m = /^(door|window|pillar)_(\d+)_width$/.exec(step?.id || '');
    if (!m) continue;
    const entry = publishableMeasure(session, step.id);
    if (!entry || entry.asBuiltMm == null || !Number.isFinite(entry.asBuiltMm)) continue;
    const wallN = wallNumberFromHostId(entry.hostWallId);
    if (!wallN) continue;
    const n = m[2];
    const kind = m[1];
    const offsetId = kind === 'pillar' ? `pillar_${n}_to_wall_a` : `${kind}_${n}_to_corner`;
    const offset = publishableMeasure(session, offsetId)?.asBuiltMm;
    out.push({
      id: step.id,
      title: displayMeasureTitle(step, entry),
      mm: entry.asBuiltMm,
      wallN,
      offsetMm: typeof offset === 'number' && Number.isFinite(offset) ? offset : null,
      kind,
    });
  }
  return out;
}
