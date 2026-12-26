// @ts-check
/** @typedef {import('./proSequence.js').ProWallItem} ProWallItem */
/** @typedef {import('./proSequence.js').ProOpeningItem} ProOpeningItem */
import { frontOffset, wallFaceFrame, routeIsCounterClockwise, headingVector } from './wallFrame.js';
import { openingBoxSize, wallDetailBoxSize, resolveWallPosition } from './wallPosition.js';
import {
  sequenceOf,
  resolveMm,
  resolveMaxMm,
  OPENING_LABEL,
  resolveWallHeightMm,
} from './proSequenceGeometrySupport.js';

// ---------------------------------------------------------------------------
// Motor geométrico — anda o polígono com os ângulos/sentidos REAIS
// coletados (generaliza floorPlanLayout.js's walkPolygon, que só sabe girar
// 90° fixo numa única reentrância, para deflexão livre por parede e N
// ilimitado — agora tem o dado, angle real, que faltava pra esse solver).
// ---------------------------------------------------------------------------

/**
 * @typedef {{ x: number, y: number }} ProPoint
 * @typedef {{ id: string, order: number, mm: number, from: ProPoint, to: ProPoint, heading: number, midpoint: ProPoint, positionKnown?:boolean, coordinateFrame?:string }} ProWallSegment
 * @typedef {{
 *   id: string, typeId: string, hostWallId: string,
 *   offsetMm: number|null, point: ProPoint|null, wallHeading: number,
 *   dimsMm: Record<string, number|null>, warning: string|null,
 *   normalHeading?: number, depthMm?: number|null, positioned3d?: boolean, point3d?: {x:number|null,y:number|null,z:number|null},
 * }} ProPositionedOpening
 * @typedef {{
 *   minX: number, minY: number, maxX: number, maxY: number, width: number, height: number,
 * }} ProBounds
 * @typedef {{
 *   ok: boolean,
 *   reason?: string,
 *   wallSegments: ProWallSegment[],
 *   openings: ProPositionedOpening[],
 *   points: ProPoint[],
 *   closeGapMm: number|null,
 *   closed: boolean,
 *   open: boolean,
 *   openGapMm: number|null,
 *   toleranceMm: number,
 *   missingWallCount: number,
 *   hasInteriorGap: boolean,
 *   unpositionedWalls: { id: string, order: number, mm: number, heading: number }[],
 *   selfIntersections: { aId: string, bId: string }[],
 *   boundsMm: ProBounds,
 *   perimeterMm: number,
 *   areaMm2: number|null,
 *   endPos: ProPoint,
 *   nextHeading: number,
 *   signedTurnDeg: number,
 *   turnSumErrorDeg: number|null,
 *   turnSumOk: boolean|null,
 *   routeIsCcw: boolean,
 * }} ProWalkResult
 */

/** Limite padrão de |início + vão + trecho final − comprimento da parede|. */
export const OPENING_WALL_RUN_MM = 15;

/**
 * Tolerância efetiva de fechamento de vão na parede-anfitriã (mínimo 15 mm, respeitando session.toleranceMm maior).
 * @param {import('./session.js').Session|null|undefined} session
 */
export function openingWallRunTolMm(session) {
  const fromSession = Number(session?.toleranceMm);
  return Math.max(OPENING_WALL_RUN_MM, Number.isFinite(fromSession) ? fromSession : 0);
}

/** | |Σ signedTurn| − 360° | acima disto, fecho Pro fechado emite finding (X06). */
export const PRO_TURN_SUM_TOL_DEG = 2;

/**
 * Rodapés opt-in por parede (não usa quantidade de cômodo).
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {{ n: number, heightMm: number|null, projectionMm: number|null, startMm: number|null, endMm: number|null }[]}
 */
export function listProWallBaseboards(session) {
  /** @type {{ n: number, heightMm: number|null, projectionMm: number|null, startMm: number|null, endMm: number|null }[]} */
  const out = [];
  for (const it of sequenceOf(session)) {
    if (it.kind !== 'wall' || !it.baseboard) continue;
    out.push({
      n: it.order,
      startMm: it.baseboard.startMeasureId ? resolveMm(session, it.baseboard.startMeasureId) : null,
      endMm: it.baseboard.endMeasureId ? resolveMm(session, it.baseboard.endMeasureId) : null,
      heightMm: resolveMaxMm(session, it.baseboard.heightMeasureId),
      projectionMm: resolveMaxMm(session, it.baseboard.thicknessMeasureId),
    });
  }
  return out;
}

/**
 * Fecha a planta da abertura na parede-anfitriã. Assim que vão e hospedeira
 * existem, recusa width > wall ou offset+width > wall além de
 * OPENING_WALL_RUN_MM. O trio completo continua a conferir a soma. Não inventa
 * o trecho que falta.
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {{
 *   label: string,
 *   hostLabel: string,
 *   offsetMm: number|null,
 *   widthMm: number,
 *   endOffsetMm: number|null,
 *   wallMm: number,
 *   sumMm: number,
 *   deltaMm: number,
 *   ok: boolean,
 * }[]}
 */
export function listOpeningWallRuns(session) {
  const sequence = sequenceOf(session);
  /** @type {Map<string, ProWallItem>} */
  const wallsById = new Map(
    /** @type {ProWallItem[]} */ (sequence.filter((it) => it.kind === 'wall')).map((w) => [w.id, w])
  );
  /** @type {{
   *   label: string,
   *   hostLabel: string,
   *   offsetMm: number|null,
   *   widthMm: number,
   *   endOffsetMm: number|null,
   *   wallMm: number,
   *   sumMm: number,
   *   deltaMm: number,
   *   ok: boolean,
   * }[]} */
  const out = [];
  const wallRunTol = openingWallRunTolMm(session);
  for (const item of sequence) {
    if (item.kind !== 'opening') continue;
    if (item.position3d) continue;
    const wall = wallsById.get(item.hostWallId);
    const widthId =
      item.dimMeasureIds?.width ||
      item.dimMeasureIds?.opening_width ||
      item.dimMeasureIds?.outer ||
      item.dimMeasureIds?.length;
    const offsetMm = resolveMm(session, item.offsetMeasureId);
    const endOffsetMm = resolveMm(session, item.endOffsetMeasureId);
    const widthMm = resolveMm(session, widthId);
    const wallMm = wall ? resolveMm(session, wall.lengthMeasureId) : null;
    pushOpeningHostRun(out, {
      label: `${OPENING_LABEL[item.typeId] || item.typeId} ${item.order}`,
      hostLabel: wall ? `Parede ${wall.order}` : 'parede-anfitriã',
      offsetMm,
      widthMm,
      endOffsetMm,
      wallMm,
      tolMm: wallRunTol,
    });
  }
  const measures = session?.measures || {};
  for (const [id, entry] of Object.entries(measures)) {
    const m = /^(door|window|pillar)_(\d+)_width$/.exec(id);
    if (!m) continue;
    const widthMm = resolveMm(session, id);
    const host = typeof entry?.hostWallId === 'string' ? entry.hostWallId : '';
    const wallMatch = host.match(/^wall_(\d+)(?:_length)?$/);
    if (!wallMatch) continue;
    const wallN = Number(wallMatch[1]);
    const wallMm = resolveMm(session, `wall_${wallN}_length`);
    const kind = m[1];
    const n = m[2];
    const offsetId = kind === 'pillar' ? `pillar_${n}_to_wall_a` : `${kind}_${n}_to_corner`;
    pushOpeningHostRun(out, {
      label: `${kind} ${n}`,
      hostLabel: `Parede ${wallN}`,
      offsetMm: resolveMm(session, offsetId),
      widthMm,
      endOffsetMm: null,
      wallMm,
      tolMm: wallRunTol,
    });
  }
  return out;
}

/**
 * @param {{
 *   label: string,
 *   hostLabel: string,
 *   offsetMm: number|null,
 *   widthMm: number,
 *   endOffsetMm: number|null,
 *   wallMm: number,
 *   sumMm: number,
 *   deltaMm: number,
 *   ok: boolean,
 * }[]} out
 * @param {{
 *   label: string,
 *   hostLabel: string,
 *   offsetMm: number|null,
 *   widthMm: number|null,
 *   endOffsetMm: number|null,
 *   wallMm: number|null,
 *   tolMm?: number,
 * }} row
 */
function pushOpeningHostRun(out, row) {
  if (row.widthMm == null || row.wallMm == null) return;
  const { widthMm, wallMm, offsetMm, endOffsetMm } = row;
  const tolMm =
    typeof row.tolMm === 'number' && Number.isFinite(row.tolMm) ? row.tolMm : OPENING_WALL_RUN_MM;
  const trio = offsetMm != null && endOffsetMm != null;
  const sumMm = trio
    ? offsetMm + widthMm + endOffsetMm
    : offsetMm != null
      ? offsetMm + widthMm
      : widthMm;
  const rawDelta = trio
    ? offsetMm + widthMm + endOffsetMm - wallMm
    : offsetMm != null
      ? offsetMm + widthMm - wallMm
      : widthMm - wallMm;
  const widthOk = widthMm - wallMm <= tolMm;
  const offsetOk = offsetMm == null || offsetMm + widthMm - wallMm <= tolMm;
  const trioOk = !trio || Math.abs(offsetMm + widthMm + endOffsetMm - wallMm) <= tolMm;
  out.push({
    label: row.label,
    hostLabel: row.hostLabel,
    offsetMm,
    widthMm,
    endOffsetMm,
    wallMm,
    sumMm,
    deltaMm: Math.round(rawDelta),
    ok: widthOk && offsetOk && trioOk,
  });
}

/**
 * @param {ProPoint} a
 * @param {ProPoint} b
 */
function distance(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** @param {ProPoint[]} points */
function computeBounds(points) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

/**
 * Área do polígono pela fórmula do laço (shoelace) — só chamado quando o
 * perímetro está de fato fechado dentro da tolerância e sem auto-
 * interseção (ver chamada em walkProSequence); área de polígono aberto ou
 * "borboleta" não tem significado físico.
 * @param {ProPoint[]} points
 * @returns {number}
 */
function shoelaceAreaMm2(points) {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

/**
 * Orientação de 3 pontos (>0 = anti-horário, <0 = horário, 0 = colinear).
 * @param {ProPoint} a
 * @param {ProPoint} b
 * @param {ProPoint} c
 */
function ccw(a, b, c) {
  return (c.y - a.y) * (b.x - a.x) - (b.y - a.y) * (c.x - a.x);
}

/**
 * Teste padrão de cruzamento entre 2 segmentos (ignora casos degenerados de
 * colinearidade/toque — não precisamos deles aqui, só pegar o caso claro de
 * "sentido de giro errado gerou uma borboleta").
 * @param {ProPoint} p1
 * @param {ProPoint} p2
 * @param {ProPoint} p3
 * @param {ProPoint} p4
 */
function segmentsIntersect(p1, p2, p3, p4) {
  const d1 = ccw(p3, p4, p1);
  const d2 = ccw(p3, p4, p2);
  const d3 = ccw(p1, p2, p3);
  const d4 = ccw(p1, p2, p4);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/**
 * Segmentos não-adjacentes que se cruzam — sinal de que um `turnDirection`
 * está errado em algum canto (o polígono virou uma "borboleta"). Segmentos
 * vizinhos (compartilham vértice por construção) nunca entram na checagem.
 * No fechamento (`prow_1` × `prow_N` com N ≥ 3), um resíduo sub-tolerância
 * no vértice inicial/final é ruído normal de laser, não giro invertido.
 * @param {ProWallSegment[]} wallSegments
 * @param {{ closed?: boolean, toleranceMm?: number }} [opts]
 * @returns {{ aId: string, bId: string }[]}
 */
export function detectSelfIntersections(wallSegments, opts = {}) {
  /** @type {{ aId: string, bId: string }[]} */
  const out = [];
  const tol =
    typeof opts.toleranceMm === 'number' &&
    Number.isFinite(opts.toleranceMm) &&
    opts.toleranceMm >= 0
      ? opts.toleranceMm
      : 0;
  for (let i = 0; i < wallSegments.length; i++) {
    for (let j = i + 2; j < wallSegments.length; j++) {
      const a = wallSegments[i];
      const b = wallSegments[j];
      if (
        opts.closed &&
        i === 0 &&
        j === wallSegments.length - 1 &&
        wallSegments.length >= 3 &&
        distance(b.to, a.from) <= tol
      ) {
        continue;
      }
      if (
        a.positionKnown !== false &&
        b.positionKnown !== false &&
        segmentsIntersect(a.from, a.to, b.from, b.to)
      ) {
        out.push({ aId: a.id, bId: b.id });
      }
    }
  }
  return out;
}

/**
 * Anda a sequência com os comprimentos + ângulos/sentidos de giro
 * coletados. Parede sem leitura ainda não avança a posição (não inventa
 * comprimento) — o segmento simplesmente não aparece no resultado, mas o
 * restante da prévia continua utilizável (`missingWallCount` sinaliza
 * quantas faltam). `ok` só reflete "há algo desenhável" (≥1 segmento
 * resolvido); fechamento incompleto, cruzamento ou gap grande de fechamento
 * são sinalizados em campos separados — quem decide como avisar
 * visualmente é a camada de renderização (js/domain/proPlanView.js).
 * @param {import('./session.js').Session} session
 * @returns {ProWalkResult}
 */
export function walkProSequence(session) {
  const sequence = sequenceOf(session);
  const walls = /** @type {ProWallItem[]} */ (sequence.filter((it) => it.kind === 'wall'));
  const openingItems = /** @type {ProOpeningItem[]} */ (
    sequence.filter((it) => it.kind === 'opening')
  );

  const wallMm = walls.map((w) => {
    const v = resolveMm(session, w.lengthMeasureId);
    return v != null && v > 0 ? v : null;
  });
  let lastResolvedIndex = -1;
  for (let i = 0; i < wallMm.length; i++) {
    if (wallMm[i] != null) lastResolvedIndex = i;
  }

  let heading = 0;
  const start = { x: 0, y: 0 };
  let pos = start;
  let absolutePositionKnown = true;
  let localPos = { x: 0, y: 0 };
  let localChain = 0;
  const unpositionedWalls = [];
  /** @type {ProWallSegment[]} */
  const wallSegments = [];
  let missingWallCount = 0;
  let hasInteriorGap = false;
  let perimeterMm = 0;
  let signedTurnDeg = 0;

  for (let i = 0; i < walls.length; i++) {
    const wall = walls[i];
    const mm = wallMm[i];
    if (mm == null) {
      missingWallCount++;
      if (i < lastResolvedIndex) hasInteriorGap = true;
      absolutePositionKnown = false;
      localPos = { x: 0, y: 0 };
      localChain++;
    } else if (absolutePositionKnown) {
      const { dx, dy } = headingVector(heading);
      const from = pos;
      const to = { x: pos.x + dx * mm, y: pos.y + dy * mm };
      wallSegments.push({
        id: wall.id,
        order: wall.order,
        mm,
        from,
        to,
        heading,
        positionKnown: true,
        coordinateFrame: 'route_start',
        midpoint: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 },
      });
      perimeterMm += mm;
      pos = to;
    } else {
      perimeterMm += mm;
      unpositionedWalls.push({ id: wall.id, order: wall.order, mm, heading });
      const { dx, dy } = headingVector(heading);
      const to = { x: localPos.x + dx * mm, y: localPos.y + dy * mm };
      wallSegments.push({
        id: wall.id,
        order: wall.order,
        mm,
        from: localPos,
        to,
        heading,
        midpoint: { x: (localPos.x + to.x) / 2, y: (localPos.y + to.y) / 2 },
        positionKnown: false,
        coordinateFrame: `unpositioned_chain_${localChain}`,
      });
      localPos = to;
    }
    // Deflexão avançada SEMPRE, mesmo sem leitura de comprimento — o ângulo
    // é dado independente do comprimento e já foi coletado. Pular isto (bug
    // corrigido aqui) fazia toda parede seguinte a um buraco no meio do
    // percurso herdar o heading errado — a prévia saía geometricamente
    // ERRADA, não só incompleta (achado P2-2 da auditoria de UX).
    const signed = (wall.turnDirection === 'right' ? -1 : 1) * (Number(wall.turnDeg) || 0);
    signedTurnDeg += signed;
    heading += signed;
  }

  const closed = Boolean(session?.proSequenceClosed);
  const open = Boolean(session?.proSequenceOpen) && !closed;
  const toleranceMm = Math.max(15, perimeterMm * 0.004);
  const closeGapMm =
    closed && missingWallCount === 0 && wallSegments.length ? distance(pos, start) : null;
  const openGapMm =
    open && missingWallCount === 0 && wallSegments.length ? distance(pos, start) : null;
  const selfIntersections = detectSelfIntersections(wallSegments, { closed, toleranceMm });

  const positionedSegments = wallSegments.filter((segment) => segment.positionKnown !== false);
  const points = positionedSegments.map((s) => s.from);
  if (positionedSegments.length) points.push(positionedSegments[positionedSegments.length - 1].to);

  // Área: polígono fechado (dentro da tolerância) OU ambiente aberto cuja
  // aresta virtual é o vão de integração (U / L / integrado). Borboleta não.
  const areaMm2 =
    missingWallCount === 0 &&
    selfIntersections.length === 0 &&
    ((closed && wallSegments.length >= 3 && closeGapMm != null && closeGapMm <= toleranceMm) ||
      (open && wallSegments.length >= 2))
      ? shoelaceAreaMm2(points)
      : null;

  /** @type {ProPositionedOpening[]} */
  const openings = [];
  const ccw = routeIsCounterClockwise(session);
  for (const op of openingItems) {
    const hostSeg = positionedSegments.find((s) => s.id === op.hostWallId);
    /** @type {Record<string, number|null>} */
    const dimsMm = {};
    for (const [dimKey, id] of Object.entries(op.dimMeasureIds))
      dimsMm[dimKey] = resolveMm(session, id);
    if (!hostSeg) {
      // Parede-anfitriã ainda sem leitura (existe na sequência, mas o
      // segmento não foi resolvido acima) — não dá pra posicionar ainda.
      openings.push({
        id: op.id,
        typeId: op.typeId,
        hostWallId: op.hostWallId,
        offsetMm: null,
        point: null,
        wallHeading: 0,
        dimsMm,
        warning: null,
      });
      continue;
    }
    const frame = wallFaceFrame(hostSeg, ccw);
    if (op.position3d) {
      const host = /** @type {ProWallItem} */ (
        sequenceOf(session).find((it) => it.id === op.hostWallId)
      );
      const size = openingBoxSize(op, session.measures);
      const box = resolveWallPosition(
        op.position3d,
        size,
        { length: hostSeg.mm, height: resolveWallHeightMm(session, host) },
        session.measures
      );
      const x = box.base.x ?? box.target.x;
      const y = box.base.z ?? box.target.z;
      const { normalHeading, along, normal } = frame;
      openings.push({
        id: op.id,
        typeId: op.typeId,
        hostWallId: op.hostWallId,
        offsetMm: x,
        point:
          x != null && y != null
            ? {
                x: frame.origin.x + along.dx * x + normal.dx * y,
                y: frame.origin.y + along.dy * x + normal.dy * y,
              }
            : null,
        wallHeading: frame.heading,
        normalHeading,
        depthMm: size.depth,
        positioned3d: true,
        point3d: { x, y: box.base.y ?? box.target.y, z: y },
        dimsMm,
        warning: box.issues.length ? box.issues.join(' ') : null,
      });
      continue;
    }
    const offsetMm = frontOffset(
      op,
      resolveMm(session, op.offsetMeasureId),
      openingBoxSize(op, session.measures).width,
      hostSeg.mm
    );
    if (offsetMm == null) {
      openings.push({
        id: op.id,
        typeId: op.typeId,
        hostWallId: op.hostWallId,
        offsetMm: null,
        point: null,
        wallHeading: hostSeg.heading,
        dimsMm,
        warning: null,
      });
      continue;
    }
    const openingWidth = openingBoxSize(op, session.measures).width;
    const wallRunTol = openingWallRunTolMm(session);
    const warning =
      offsetMm < 0
        ? 'Deslocamento negativo — confira a leitura.'
        : offsetMm > hostSeg.mm
          ? `Deslocamento (${Math.round(offsetMm)} mm) maior que a parede-anfitriã (${Math.round(hostSeg.mm)} mm) — confira.`
          : openingWidth != null &&
              Number.isFinite(openingWidth) &&
              openingWidth - hostSeg.mm > wallRunTol
            ? `Vão (${Math.round(openingWidth)} mm) maior que a parede-anfitriã (${Math.round(hostSeg.mm)} mm) — confira.`
            : openingWidth != null &&
                Number.isFinite(openingWidth) &&
                offsetMm + openingWidth - hostSeg.mm > wallRunTol
              ? `Início (${Math.round(offsetMm)} mm) + vão (${Math.round(openingWidth)} mm) ultrapassa a parede-anfitriã (${Math.round(hostSeg.mm)} mm) — confira.`
              : null;
    const clampedMm = Math.min(Math.max(offsetMm, 0), hostSeg.mm);
    const { dx, dy } = frame.along;
    const point = { x: frame.origin.x + dx * clampedMm, y: frame.origin.y + dy * clampedMm };
    openings.push({
      id: op.id,
      typeId: op.typeId,
      hostWallId: op.hostWallId,
      offsetMm,
      point,
      wallHeading: frame.heading,
      dimsMm,
      warning,
    });
  }

  for (const wall of sequenceOf(session).filter((it) => it.kind === 'wall')) {
    const segment = positionedSegments.find((seg) => seg.id === wall.id);
    if (!segment) continue;
    const frame = wallFaceFrame(segment, ccw);
    for (const detail of /** @type {const} */ (['ceilingDrop', 'baseboard'])) {
      const config = wall[detail]?.position3d;
      if (!config) continue;
      const size = wallDetailBoxSize(wall, detail, session.measures);
      const box = resolveWallPosition(
        config,
        size,
        { length: segment.mm, height: resolveWallHeightMm(session, wall) },
        session.measures
      );
      const x = box.base.x,
        y = box.base.z;
      const { normalHeading, along, normal } = frame;
      openings.push({
        id: wall.id + ':' + detail,
        typeId: detail === 'ceilingDrop' ? 'ceiling_drop' : 'baseboard',
        hostWallId: wall.id,
        offsetMm: x,
        point:
          x != null && y != null
            ? {
                x: frame.origin.x + along.dx * x + normal.dx * y,
                y: frame.origin.y + along.dy * x + normal.dy * y,
              }
            : null,
        wallHeading: frame.heading,
        normalHeading,
        depthMm: size.depth,
        positioned3d: true,
        point3d: { x, y: box.base.y, z: y },
        dimsMm: { width: size.width, depth: size.depth, height: size.height },
        warning: box.issues.length ? box.issues.join(' ') : null,
      });
    }
  }
  const footprintPoints = openings.flatMap((op) => {
    if (!op.positioned3d || !op.point) return [];
    const along = headingVector(op.wallHeading),
      normal = headingVector(op.normalHeading ?? op.wallHeading + 90);
    const w =
      op.dimsMm.width ?? op.dimsMm.opening_width ?? op.dimsMm.outer ?? op.dimsMm.length ?? 0;
    const depth = op.depthMm ?? 0;
    return [
      op.point,
      { x: op.point.x + along.dx * w, y: op.point.y + along.dy * w },
      { x: op.point.x + normal.dx * depth, y: op.point.y + normal.dy * depth },
      {
        x: op.point.x + along.dx * w + normal.dx * depth,
        y: op.point.y + along.dy * w + normal.dy * depth,
      },
    ];
  });
  const boundsMm = computeBounds([...(points.length ? points : [start]), ...footprintPoints]);
  const ok = positionedSegments.length > 0;
  const turnSumErrorDeg =
    closed && missingWallCount === 0 && wallSegments.length >= 3
      ? Math.abs(Math.abs(signedTurnDeg) - 360)
      : null;
  const turnSumOk = turnSumErrorDeg == null ? null : turnSumErrorDeg <= PRO_TURN_SUM_TOL_DEG;

  return {
    ok,
    reason: ok ? undefined : 'Nenhuma parede com leitura ainda.',
    wallSegments,
    openings,
    points,
    closeGapMm,
    closed,
    open,
    openGapMm,
    toleranceMm,
    missingWallCount,
    hasInteriorGap,
    unpositionedWalls,
    selfIntersections,
    boundsMm,
    perimeterMm,
    areaMm2,
    endPos: pos,
    nextHeading: heading,
    signedTurnDeg,
    turnSumErrorDeg,
    turnSumOk,
    routeIsCcw: ccw,
  };
}
