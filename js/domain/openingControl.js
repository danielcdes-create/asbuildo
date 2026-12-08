// @ts-check
/**
 * Síntese do vão focado, grade de planicidade, trajetória de tubulação,
 * ângulo por três comprimentos e cota crítica de cortina/persiana.
 * Repetição de uma estação continua na medida; isto só reduz estações já gravadas.
 */
import { roundMm } from './consensus.js';
import { roundDegrees } from './slope.js';
import { projectMeasureId } from './surveyProjects.js';
import { WALL_TECHNICAL_TYPES } from './wallPosition.js';
import { publishableMeasure } from './measureAvailability.js';
import { invalidateFrozenDocument } from './documentState.js';

/**
 * @typedef {object} ReferenceGrid
 * @property {string} id
 * @property {string|null} projectId
 * @property {'niche'|'wall'} subject
 * @property {Array<number|null>} distancesMm
 * @property {number} minMm
 * @property {number} maxMm
 * @property {number} peakToPeakMm
 */
/**
 * @typedef {object} PipePoint
 * @property {number} xMm
 * @property {number} yMm
 * @property {number} [zMm]
 * @property {number} [occupiedWidthMm]
 * @property {number} [occupiedDepthMm]
 */
/**
 * @typedef {object} PipeRun
 * @property {string} id
 * @property {string|null} projectId
 * @property {PipePoint[]} points
 * @property {number} segmentCount
 * @property {number|null} occupiedWidthMm
 * @property {number|null} occupiedDepthMm
 * @property {'obstacle_extent'} geometricRole
 */
/** @typedef {{ field: string, name: string }} StationPlace */
/** @typedef {{ field: string, name: string, asBuiltMm: number }} MeasuredStation */
/** @typedef {{ stations: MeasuredStation[], minMm: number, maxMm: number, variationMm: number, minStation: string } | null} StationReduction */

export const WIDTH_STATIONS = /** @type {const} */ ([
  { field: 'width_1', name: 'baixo' },
  { field: 'width_2', name: 'meio' },
  { field: 'width_3', name: 'alto' },
]);
export const HEIGHT_STATIONS = /** @type {const} */ ([
  { field: 'height_1', name: 'esquerda' },
  { field: 'height_2', name: 'centro' },
  { field: 'height_3', name: 'direita' },
]);
export const LINING_HEIGHT_STATIONS = /** @type {const} */ ([
  { field: 'lining_height_1', name: 'esquerda' },
  { field: 'lining_height_2', name: 'centro' },
  { field: 'lining_height_3', name: 'direita' },
]);
export const STONE_UNDERSIDE_STATIONS = /** @type {const} */ ([
  { field: 'stone_underside_1', name: 'esquerda' },
  { field: 'stone_underside_2', name: 'centro' },
  { field: 'stone_underside_3', name: 'direita' },
]);
export const DEPTH_STATIONS = /** @type {const} */ ([
  { field: 'depth_1', name: 'esquerda' },
  { field: 'depth_2', name: 'centro' },
  { field: 'depth_3', name: 'direita' },
]);
/** Fundo do corpo: inferior/superior × esquerda, centro, direita. */
export const BACK_DEPTH_PLACES = /** @type {const} */ ([
  { field: 'back_depth_lower_left', name: 'inferior esquerda' },
  { field: 'back_depth_lower_center', name: 'inferior centro' },
  { field: 'back_depth_lower_right', name: 'inferior direita' },
  { field: 'back_depth_upper_left', name: 'superior esquerda' },
  { field: 'back_depth_upper_center', name: 'superior centro' },
  { field: 'back_depth_upper_right', name: 'superior direita' },
]);

export const SERVICE_TYPES = /** @type {const} */ ([
  'energia',
  'rede',
  'coaxial',
  'hdmi',
  'ar-condicionado',
]);

/**
 * @param {string|null|undefined} raw
 * @returns {(typeof SERVICE_TYPES)[number]|null}
 */
export function normalizeServiceType(raw) {
  const text = String(raw || '')
    .trim()
    .toLowerCase();
  for (const service of SERVICE_TYPES) if (service === text) return service;
  return null;
}

/**
 * @param {import('./session.js').Session|null|undefined} session
 * @param {string} id
 * @returns {number|null}
 */
function asBuiltOf(session, id) {
  const measure = publishableMeasure(session, id);
  if (!measure) return null;
  return typeof measure.asBuiltMm === 'number' && Number.isFinite(measure.asBuiltMm)
    ? measure.asBuiltMm
    : null;
}

/**
 * As-built da estação, sem fundir as três leituras dela com as outras estações.
 * @param {import('./session.js').Session|null|undefined} session
 * @param {{ id: string }|null|undefined} project
 * @param {string} field
 */
export function projectStationAsBuilt(session, project, field) {
  if (!project?.id) return null;
  return asBuiltOf(session, projectMeasureId(project, field));
}

/**
 * @param {readonly StationPlace[]} places
 * @param {(field: string) => number|null} read
 * @returns {StationReduction}
 */
export function reduceStations(places, read) {
  /** @type {MeasuredStation[]} */
  const stations = [];
  for (const place of places) {
    const asBuiltMm = read(place.field);
    if (asBuiltMm == null) continue;
    stations.push({ field: place.field, name: place.name, asBuiltMm });
  }
  if (!stations.length) return null;
  let min = stations[0];
  let max = stations[0];
  for (const station of stations) {
    if (station.asBuiltMm < min.asBuiltMm) min = station;
    if (station.asBuiltMm > max.asBuiltMm) max = station;
  }
  return {
    stations,
    minMm: min.asBuiltMm,
    maxMm: max.asBuiltMm,
    variationMm: roundMm(max.asBuiltMm - min.asBuiltMm),
    minStation: min.name,
  };
}

/**
 * @param {import('./session.js').Session|null|undefined} session
 * @param {{ id: string }|null|undefined} project
 */
export function synthesizeProjectAxes(session, project) {
  const read = (field) => projectStationAsBuilt(session, project, field);
  const verticalCandidates = /** @type {NonNullable<StationReduction>[]} */ (
    [
      reduceStations(HEIGHT_STATIONS, read),
      reduceStations(LINING_HEIGHT_STATIONS, read),
      reduceStations(STONE_UNDERSIDE_STATIONS, read),
    ].filter((ax) => ax != null && typeof ax.minMm === 'number' && Number.isFinite(ax.minMm))
  );
  /** @type {StationReduction} */
  let height = null;
  for (const ax of verticalCandidates) {
    if (!height || ax.minMm < height.minMm) height = ax;
  }
  return {
    width: reduceStations(WIDTH_STATIONS, read),
    height,
    depth: reduceStations(DEPTH_STATIONS, read),
    backDepth: reduceStations(BACK_DEPTH_PLACES, read),
  };
}

/**
 * Menor as-built entre campos medidos. Campo ausente não entra como zero.
 * @param {import('./session.js').Session|null|undefined} session
 * @param {{ id: string }} project
 * @param {readonly string[]} fields
 * @returns {number|null}
 */
export function limitingMeasuredMm(session, project, fields) {
  const places = fields.map((field) => ({ field, name: field }));
  return (
    reduceStations(places, (field) => projectStationAsBuilt(session, project, field))?.minMm ?? null
  );
}

/**
 * Plano z = ax + by + c nas células medidas da grade 3×3.
 * O índice 0 é a célula 1 (linha 1, coluna 1). Coluna = x, linha = y.
 * Célula ausente fica de fora. Menos de três pontos, ou pontos colineares,
 * não publicam plano nem coeficientes. Não é o prumo da parede.
 * @param {Array<number|null|undefined>} distancesMm
 * @returns {null|{
 *   a: number,
 *   b: number,
 *   c: number,
 *   residualsMm: number[],
 *   maxAboveMm: number,
 *   maxBelowMm: number,
 *   peakToPeakMm: number,
 *   pointCount: number,
 * }}
 */
export function fitReferencePlane(distancesMm) {
  /** @type {{ x: number, y: number, z: number }[]} */
  const points = [];
  const slots = Array.isArray(distancesMm) ? distancesMm : [];
  const limit = Math.min(slots.length, 9);
  for (let i = 0; i < limit; i++) {
    const z = slots[i];
    if (typeof z !== 'number' || !Number.isFinite(z)) continue;
    const cell = i + 1;
    points.push({ x: ((cell - 1) % 3) + 1, y: Math.ceil(cell / 3), z });
  }
  if (points.length < 3) return null;
  let sxx = 0;
  let sxy = 0;
  let sx = 0;
  let syy = 0;
  let sy = 0;
  let sxz = 0;
  let syz = 0;
  let sz = 0;
  for (const point of points) {
    sxx += point.x * point.x;
    sxy += point.x * point.y;
    sx += point.x;
    syy += point.y * point.y;
    sy += point.y;
    sxz += point.x * point.z;
    syz += point.y * point.z;
    sz += point.z;
  }
  const solved = solvePlane3(
    [
      [sxx, sxy, sx],
      [sxy, syy, sy],
      [sx, sy, points.length],
    ],
    [sxz, syz, sz]
  );
  if (!solved) return null;
  const [a, b, c] = solved;
  const residualsMm = points.map((point) => roundMm(point.z - (a * point.x + b * point.y + c)));
  const maxResidual = Math.max(...residualsMm);
  const minResidual = Math.min(...residualsMm);
  return {
    a,
    b,
    c,
    residualsMm,
    maxAboveMm: roundMm(Math.max(0, maxResidual)),
    maxBelowMm: roundMm(Math.max(0, -minResidual)),
    peakToPeakMm: roundMm(maxResidual - minResidual),
    pointCount: points.length,
  };
}

/**
 * @param {number[][]} matrix
 * @param {number[]} vector
 * @returns {number[]|null}
 */
function solvePlane3(matrix, vector) {
  const rows = matrix.map((row, index) => [...row, vector[index]]);
  for (let col = 0; col < 3; col++) {
    let pivot = col;
    for (let row = col + 1; row < 3; row++) {
      if (Math.abs(rows[row][col]) > Math.abs(rows[pivot][col])) pivot = row;
    }
    if (Math.abs(rows[pivot][col]) < 1e-9) return null;
    if (pivot !== col) {
      const swap = rows[col];
      rows[col] = rows[pivot];
      rows[pivot] = swap;
    }
    const scale = rows[col][col];
    for (let k = col; k < 4; k++) rows[col][k] /= scale;
    for (let row = 0; row < 3; row++) {
      if (row === col) continue;
      const factor = rows[row][col];
      for (let k = col; k < 4; k++) rows[row][k] -= factor * rows[col][k];
    }
  }
  return [rows[0][3], rows[1][3], rows[2][3]];
}

/**
 * @typedef {object} ReferencePlane
 * @property {string} gridId
 * @property {number} a
 * @property {number} b
 * @property {number} c
 * @property {number[]} residualsMm
 * @property {number} maxAboveMm
 * @property {number} maxBelowMm
 * @property {number} peakToPeakMm
 * @property {number} pointCount
 */

/**
 * @param {unknown} raw
 * @param {ReferenceGrid[]} [grids]
 * @returns {ReferencePlane[]}
 */
export function normalizeReferencePlanes(raw, grids = []) {
  if (!Array.isArray(raw)) return [];
  const ids = new Set(grids.map((grid) => grid.id));
  /** @type {ReferencePlane[]} */
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = /** @type {Record<string, unknown>} */ (item);
    const gridId = typeof rec.gridId === 'string' ? rec.gridId.trim() : '';
    if (!gridId || !ids.has(gridId)) continue;
    const a = rec.a;
    const b = rec.b;
    const c = rec.c;
    if (
      typeof a !== 'number' ||
      typeof b !== 'number' ||
      typeof c !== 'number' ||
      !Number.isFinite(a) ||
      !Number.isFinite(b) ||
      !Number.isFinite(c)
    )
      continue;
    const residualsMm = Array.isArray(rec.residualsMm)
      ? rec.residualsMm
          .filter((n) => typeof n === 'number' && Number.isFinite(n))
          .map((n) => roundMm(/** @type {number} */ (n)))
      : [];
    if (residualsMm.length < 3) continue;
    const maxResidual = Math.max(...residualsMm);
    const minResidual = Math.min(...residualsMm);
    out.push({
      gridId,
      a,
      b,
      c,
      residualsMm,
      maxAboveMm: roundMm(Math.max(0, maxResidual)),
      maxBelowMm: roundMm(Math.max(0, -minResidual)),
      peakToPeakMm: roundMm(maxResidual - minResidual),
      pointCount: residualsMm.length,
    });
  }
  return out;
}

/**
 * @param {unknown[]|null|undefined} base
 * @param {unknown[]|null|undefined} other
 * @param {ReferenceGrid[]} [grids]
 */
export function unionReferencePlanes(base, other, grids = []) {
  /** @type {Map<string, unknown>} */
  const map = new Map();
  for (const row of [...(base || []), ...(other || [])]) {
    if (!row || typeof row !== 'object') continue;
    const gridId = /** @type {{ gridId?: unknown }} */ (row).gridId;
    if (typeof gridId === 'string') map.set(gridId, row);
  }
  return normalizeReferencePlanes([...map.values()], grids);
}

/**
 * @param {ReferencePlane[]|null|undefined} planes
 * @param {string} gridId
 * @param {ReturnType<typeof fitReferencePlane>} plane
 * @param {ReferenceGrid[]} grids
 */
function replaceReferencePlane(planes, gridId, plane, grids) {
  const rest = (planes || []).filter((row) => row.gridId !== gridId);
  if (!plane) return normalizeReferencePlanes(rest, grids);
  return normalizeReferencePlanes([...rest, { gridId, ...plane }], grids);
}

/**
 * Mínimo e máximo dos cantos medidos. Ausente não vira zero.
 * @param {Array<number|null|undefined>} heightsMm
 * @returns {null|{ minMm: number, maxMm: number, count: number, heightsMm: number[] }}
 */
export function reduceSoffitCorners(heightsMm) {
  /** @type {number[]} */
  const measured = [];
  for (const height of heightsMm || []) {
    if (typeof height === 'number' && Number.isFinite(height)) measured.push(height);
  }
  if (!measured.length) return null;
  return {
    minMm: Math.min(...measured),
    maxMm: Math.max(...measured),
    count: measured.length,
    heightsMm: measured,
  };
}

/**
 * @param {import('./session.js').Session|null|undefined} session
 * @param {string} id
 * @returns {number|null}
 */
function cornerHeightMm(session, id) {
  const measure = publishableMeasure(session, id);
  if (!measure) return null;
  const adopted =
    typeof measure.adoptedValueMm === 'number' && Number.isFinite(measure.adoptedValueMm)
      ? measure.adoptedValueMm
      : measure.asBuiltMm;
  return typeof adopted === 'number' && Number.isFinite(adopted) ? adopted : null;
}

/**
 * Cada rebaixo publica o próprio intervalo. A altura única já existente não entra.
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {{ id: string, label: string, minMm: number, maxMm: number, count: number, heightsMm: number[] }[]}
 */
export function listSoffitCornerRanges(session) {
  /** @type {Map<string, { label: string, ids: (string|null)[] }>} */
  const groups = new Map();
  /**
   * @param {string} id
   * @param {string} label
   * @returns {{ label: string, ids: (string|null)[] }}
   */
  const ensure = (id, label) => {
    const existing = groups.get(id);
    if (existing) return existing;
    const created = { label, ids: /** @type {(string|null)[]} */ ([null, null, null, null]) };
    groups.set(id, created);
    return created;
  };
  /** @type {Set<string>} */
  const ownedByWall = new Set();
  for (const item of Array.isArray(session?.proSequence) ? session.proSequence : []) {
    if (!item || item.kind !== 'wall' || !item.ceilingDrop) continue;
    const stored = item.ceilingDrop.undersideCornerMeasureIds;
    if (!Array.isArray(stored)) continue;
    const group = ensure(
      `pro_wall_${item.order}_ceiling_drop`,
      `Rebaixo Parede ${item.order} — cantos da face inferior`
    );
    stored.forEach((id, index) => {
      if (typeof id !== 'string' || !id || index > 3) return;
      ownedByWall.add(id);
      group.ids[index] = id;
    });
  }
  for (const measureId of Object.keys(session?.measures || {})) {
    if (ownedByWall.has(measureId)) continue;
    const catalog = measureId.match(/^ceiling_drop_(\d+)_underside_corner_([1-4])$/);
    const pro = measureId.match(/^pro_wall_(\d+)_ceiling_drop_underside_corner_([1-4])$/);
    const group = catalog
      ? ensure(`ceiling_drop_${catalog[1]}`, `Rebaixo ${catalog[1]} — cantos da face inferior`)
      : pro
        ? ensure(
            `pro_wall_${pro[1]}_ceiling_drop`,
            `Rebaixo Parede ${pro[1]} — cantos da face inferior`
          )
        : null;
    const corner = catalog?.[2] || pro?.[2];
    if (group && corner) group.ids[Number(corner) - 1] = measureId;
  }
  /** @type {ReturnType<typeof listSoffitCornerRanges>} */
  const out = [];
  for (const [id, group] of groups) {
    const reduced = reduceSoffitCorners(
      group.ids.map((measureId) => cornerHeightMm(session, measureId || ''))
    );
    if (!reduced) continue;
    out.push({ id, label: group.label, ...reduced });
  }
  return out;
}

/**
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {string[]}
 */
export function formatSoffitCornerLines(session) {
  return listSoffitCornerRanges(session).map(
    (row) =>
      `${row.label}: mínimo ${row.minMm} mm, máximo ${row.maxMm} mm, ${row.count} cantos medidos.`
  );
}

/**
 * Pico a pico das distâncias gravadas. Não grava coeficientes do plano.
 * @param {Array<number|null|undefined>} distancesMm
 */
export function flatnessFromDistances(distancesMm) {
  /** @type {number[]} */
  const values = [];
  /** @type {Array<number|null>} */
  const slots = [];
  const raw = Array.isArray(distancesMm) ? distancesMm.slice(0, 9) : [];
  for (const n of raw) {
    if (typeof n === 'number' && Number.isFinite(n)) {
      values.push(n);
      slots.push(n);
    } else {
      slots.push(null);
    }
  }
  while (slots.length > 0 && slots[slots.length - 1] === null) {
    slots.pop();
  }
  if (!values.length) return null;
  const minMm = Math.min(...values);
  const maxMm = Math.max(...values);
  return {
    distancesMm: slots,
    minMm,
    maxMm,
    peakToPeakMm: roundMm(maxMm - minMm),
  };
}

/**
 * @param {unknown} raw
 * @returns {ReferenceGrid[]}
 */
export function normalizeReferenceGrids(raw) {
  if (!Array.isArray(raw)) return [];
  /** @type {ReferenceGrid[]} */
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = /** @type {Record<string, unknown>} */ (item);
    const published = flatnessFromDistances(
      /** @type {number[]} */ (Array.isArray(rec.distancesMm) ? rec.distancesMm : [])
    );
    if (!published) continue;
    const id =
      typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `grid_${out.length + 1}`;
    out.push({
      id,
      projectId: typeof rec.projectId === 'string' ? rec.projectId : null,
      subject: rec.subject === 'wall' ? 'wall' : 'niche',
      distancesMm: published.distancesMm,
      minMm: published.minMm,
      maxMm: published.maxMm,
      peakToPeakMm: published.peakToPeakMm,
    });
  }
  return out;
}

/**
 * @param {import('./session.js').Session} session
/**
 * @param {import('./session.js').Session} session
 * @param {{ id?: string, projectId?: string|null, subject?: string, distancesMm: Array<number|null|undefined> }} input
 * @param {{ preserveFrozen?: boolean }} [opts]
 */
export function recordReferenceGrid(session, input, opts = {}) {
  const published = flatnessFromDistances(input.distancesMm);
  if (!published) return { ok: false, session, reason: 'sem_distancias', grid: null, plane: null };
  const id = input.id && input.id.trim() ? input.id.trim() : `grid_${Date.now()}`;
  const grid = {
    id,
    projectId: input.projectId || null,
    subject: input.subject === 'wall' ? 'wall' : 'niche',
    distancesMm: published.distancesMm,
    minMm: published.minMm,
    maxMm: published.maxMm,
    peakToPeakMm: published.peakToPeakMm,
  };
  const referenceGrids = normalizeReferenceGrids([
    ...(session.referenceGrids || []).filter((row) => row.id !== id),
    grid,
  ]);
  const fitted = fitReferencePlane(input.distancesMm);
  const referencePlanes = replaceReferencePlane(
    session.referencePlanes,
    id,
    fitted,
    referenceGrids
  );
  const changed =
    JSON.stringify(referenceGrids) !== JSON.stringify(session.referenceGrids || []) ||
    JSON.stringify(referencePlanes) !== JSON.stringify(session.referencePlanes || []);
  const withGrids = { ...session, referenceGrids, referencePlanes };
  const nextSession =
    opts.preserveFrozen === true || !changed
      ? withGrids
      : invalidateFrozenDocument(
          withGrids,
          'reference_grid',
          grid.projectId ? { projectId: grid.projectId } : { invalidateAllProjects: true }
        );
  return {
    ok: true,
    session: nextSession,
    grid: referenceGrids.at(-1),
    plane: referencePlanes.find((row) => row.gridId === id) || null,
  };
}

/**
 * @param {unknown} point
 * @returns {PipePoint|null}
 */
function normalizePipePoint(point) {
  if (!point || typeof point !== 'object') return null;
  const rec = /** @type {Record<string, unknown>} */ (point);
  const xMm = typeof rec.xMm === 'number' && Number.isFinite(rec.xMm) ? rec.xMm : null;
  const yMm = typeof rec.yMm === 'number' && Number.isFinite(rec.yMm) ? rec.yMm : null;
  if (xMm == null || yMm == null) return null;
  /** @type {PipePoint} */
  const out = { xMm, yMm };
  if (typeof rec.zMm === 'number' && Number.isFinite(rec.zMm)) out.zMm = rec.zMm;
  if (typeof rec.occupiedWidthMm === 'number' && Number.isFinite(rec.occupiedWidthMm))
    out.occupiedWidthMm = rec.occupiedWidthMm;
  if (typeof rec.occupiedDepthMm === 'number' && Number.isFinite(rec.occupiedDepthMm))
    out.occupiedDepthMm = rec.occupiedDepthMm;
  return out;
}

/**
 * Trajetória: um ponto por mudança de direção. Ocupação usa o máximo.
 * @param {unknown} raw
 * @returns {PipeRun[]}
 */
export function normalizePipeRuns(raw) {
  if (!Array.isArray(raw)) return [];
  /** @type {PipeRun[]} */
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = /** @type {Record<string, unknown>} */ (item);
    /** @type {PipePoint[]} */
    const points = [];
    for (const rawPoint of Array.isArray(rec.points) ? rec.points : []) {
      const point = normalizePipePoint(rawPoint);
      if (point) points.push(point);
    }
    if (points.length < 2) continue;
    const widths = points.map((p) => p.occupiedWidthMm).filter((n) => typeof n === 'number');
    const depths = points.map((p) => p.occupiedDepthMm).filter((n) => typeof n === 'number');
    out.push({
      id: typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `pipe_${out.length + 1}`,
      projectId: typeof rec.projectId === 'string' ? rec.projectId : null,
      points,
      segmentCount: points.length - 1,
      occupiedWidthMm: widths.length ? Math.max(...widths) : null,
      occupiedDepthMm: depths.length ? Math.max(...depths) : null,
      geometricRole: 'obstacle_extent',
    });
  }
  return out;
}

/**
 * @param {import('./session.js').Session} session
 * @param {{ id?: string, projectId?: string|null, points: object[] }} input
 * @param {{ preserveFrozen?: boolean }} [opts]
 */
export function recordPipeRun(session, input, opts = {}) {
  const id = input.id && input.id.trim() ? input.id.trim() : `pipe_${Date.now()}`;
  const pipeRuns = normalizePipeRuns([
    ...(session.pipeRuns || []).filter((row) => row.id !== id),
    { id, projectId: input.projectId || null, points: input.points },
  ]);
  const run = pipeRuns.find((row) => row.id === id) || null;
  if (!run) return { ok: false, session, reason: 'trajetoria_curta', run: null };
  const changed = JSON.stringify(pipeRuns) !== JSON.stringify(session.pipeRuns || []);
  const withRuns = { ...session, pipeRuns };
  const nextSession =
    opts.preserveFrozen === true || !changed
      ? withRuns
      : invalidateFrozenDocument(
          withRuns,
          'pipe_run',
          run.projectId ? { projectId: run.projectId } : { invalidateAllProjects: true }
        );
  return { ok: true, session: nextSession, run };
}

/**
 * @param {unknown[]|null|undefined} base
 * @param {unknown[]|null|undefined} other
 */
export function unionReferenceGrids(base, other) {
  /** @type {Map<string, ReferenceGrid>} */
  const map = new Map();
  for (const row of normalizeReferenceGrids([...(base || []), ...(other || [])]))
    map.set(row.id, row);
  return [...map.values()];
}

/**
 * @param {unknown[]|null|undefined} base
 * @param {unknown[]|null|undefined} other
 */
export function unionPipeRuns(base, other) {
  /** @type {Map<string, PipeRun>} */
  const map = new Map();
  for (const row of [...normalizePipeRuns(base), ...normalizePipeRuns(other)]) {
    const prev = map.get(row.id);
    if (!prev || row.points.length >= prev.points.length) map.set(row.id, row);
  }
  return [...map.values()];
}

/**
 * Lei dos cossenos no vértice O, com lados OA, OB e AB.
 * @param {number} oaMm
 * @param {number} obMm
 * @param {number} abMm
 */
export function cornerAngleFromLengths(oaMm, obMm, abMm) {
  const oa = Number(oaMm);
  const ob = Number(obMm);
  const ab = Number(abMm);
  if (
    ![oa, ob, ab].every((n) => Number.isFinite(n) && n > 0) ||
    oa + ob <= ab ||
    oa + ab <= ob ||
    ob + ab <= oa
  )
    return { ok: false, reason: 'comprimentos_invalidos', degrees: null };
  const scale = Math.max(oa, ob, ab);
  const a = oa / scale,
    b = ob / scale,
    c = ab / scale;
  const cos = (a * a + b * b - c * c) / (2 * a * b);
  const clamped = Math.min(1, Math.max(-1, cos));
  return {
    ok: true,
    degrees: roundDegrees(Math.acos(clamped) * (180 / Math.PI)),
    oaMm: oa,
    obMm: ob,
    abMm: ab,
    shortcut: null,
  };
}

/** 3-4-5 é o mesmo cosseno, com pernas maiores na mesma proporção. */
export function cornerAngleFrom345(legScale = 1) {
  const scale = Number(legScale);
  if (!(scale > 0))
    return { ok: false, reason: 'escala_invalida', degrees: null, shortcut: '3-4-5' };
  const angle = cornerAngleFromLengths(3 * scale, 4 * scale, 5 * scale);
  return { ...angle, shortcut: '3-4-5' };
}

/**
 * Cota crítica de cortina/persiana conforme a montagem. `unknown` não escolhe lado.
 * @param {import('./session.js').Session|null|undefined} session
 * @param {{ id: string, kind: string, mounting?: string }} project
 */
export function criticalTreatmentSize(session, project) {
  const mounting = project?.mounting || 'unknown';
  const axes = synthesizeProjectAxes(session, project);
  if (mounting === 'unknown') {
    return { mounting, widthMm: null, heightMm: null, reason: 'mounting_unknown' };
  }
  if (mounting === 'inside') {
    return {
      mounting,
      widthMm: axes.width?.minMm ?? null,
      heightMm: axes.height?.minMm ?? null,
      reason: null,
    };
  }
  const base = axes.width?.minMm ?? null;
  const left = projectStationAsBuilt(session, project, 'retraction_left');
  const right = projectStationAsBuilt(session, project, 'retraction_right');
  const leftReady = typeof left === 'number' && Number.isFinite(left);
  const rightReady = typeof right === 'number' && Number.isFinite(right);
  return {
    mounting,
    widthMm: base == null || !leftReady || !rightReady ? null : roundMm(base + left + right),
    heightMm: axes.height?.minMm ?? null,
    retractionLeftMm: left,
    retractionRightMm: right,
    reason: null,
  };
}

/**
 * A coleta do guia grava leituras; isto reduz grade, trajetória, canto e serviço.
 * @param {import('./session.js').Session} session
 * @returns {import('./session.js').Session}
 */
export function applyFieldControls(session) {
  if (!session || typeof session !== 'object') return session;
  return applyServiceFromMeasures(
    applyCornersFromMeasures(applyPipeRunsFromMeasures(applyFlatnessFromMeasures(session)))
  );
}

/**
 * @param {import('./session.js').Session} session
 */
function applyFlatnessFromMeasures(session) {
  let next = session;
  for (const project of session.surveyProjects || []) {
    if (!project || (project.kind !== 'niche' && project.kind !== 'wall')) continue;
    /** @type {Array<number|null>} */
    const distances = [];
    let any = false;
    for (let cell = 1; cell <= 9; cell++) {
      const mm = projectStationAsBuilt(session, project, `flatness_${cell}`);
      distances.push(mm);
      if (mm != null) any = true;
    }
    const id = `flatness_${project.id}`;
    if (!any) {
      next = {
        ...next,
        referenceGrids: (next.referenceGrids || []).filter((row) => row.id !== id),
        referencePlanes: (next.referencePlanes || []).filter((row) => row.gridId !== id),
      };
      continue;
    }
    const recorded = recordReferenceGrid(
      next,
      {
        id,
        projectId: project.id,
        subject: project.kind === 'wall' ? 'wall' : 'niche',
        distancesMm: distances,
      },
      { preserveFrozen: true }
    );
    if (recorded.ok && recorded.session) next = recorded.session;
  }
  return next;
}

/**
 * @param {import('./session.js').Session} session
 */
function applyPipeRunsFromMeasures(session) {
  let next = session;
  for (const project of session.surveyProjects || []) {
    if (!project || project.kind !== 'sink') continue;
    /** @type {PipePoint[]} */
    const points = [];
    let missingObservedPoint = false;
    let gap = false;
    for (let n = 1; n <= 3; n++) {
      const xMm = projectStationAsBuilt(session, project, `pipe_pt_${n}_x`);
      const yMm = projectStationAsBuilt(session, project, `pipe_pt_${n}_y`);
      if (xMm == null || yMm == null) {
        gap = true;
        if (
          session.measures?.[projectMeasureId(project, `pipe_pt_${n}_x`)] ||
          session.measures?.[projectMeasureId(project, `pipe_pt_${n}_y`)]
        )
          missingObservedPoint = true;
        continue;
      }
      if (gap) missingObservedPoint = true;
      /** @type {PipePoint} */
      const point = { xMm, yMm };
      const occupiedExtent = (field) => {
        const entry = publishableMeasure(session, projectMeasureId(project, field));
        if (!entry) return null;
        const observations = [entry.reading1, entry.reading2, entry.reading3].filter(
          (value) => typeof value === 'number' && Number.isFinite(value)
        );
        return observations.length ? Math.max(...observations) : (entry.maxMm ?? entry.asBuiltMm);
      };
      const occupiedWidthMm = occupiedExtent(`pipe_pt_${n}_width`);
      const occupiedDepthMm = occupiedExtent(`pipe_pt_${n}_depth`);
      if (occupiedWidthMm != null) point.occupiedWidthMm = occupiedWidthMm;
      if (occupiedDepthMm != null) point.occupiedDepthMm = occupiedDepthMm;
      points.push(point);
    }
    const id = `pipe_${project.id}`;
    if (points.length < 2 || missingObservedPoint) {
      next = { ...next, pipeRuns: (next.pipeRuns || []).filter((row) => row.id !== id) };
      continue;
    }
    const recorded = recordPipeRun(
      next,
      { id, projectId: project.id, points },
      { preserveFrozen: true }
    );
    if (recorded.ok && recorded.session) next = recorded.session;
  }
  return next;
}

/**
 * @param {import('./session.js').Session} session
 * @param {string} id
 */
function proAsBuilt(session, id) {
  return asBuiltOf(session, id);
}

/**
 * @param {import('./session.js').Session} session
 */
function applyCornersFromMeasures(session) {
  if (!Array.isArray(session.proSequence)) return session;
  const proSequence = session.proSequence.map((item) => {
    if (!item || item.kind !== 'wall') return item;
    const prefix = `pro_wall_${item.order}_corner_`;
    const oaMm = proAsBuilt(session, `${prefix}oa`);
    const obMm = proAsBuilt(session, `${prefix}ob`);
    const abMm = proAsBuilt(session, `${prefix}ab`);
    if (oaMm == null || obMm == null || abMm == null) return item;
    const angle = cornerAngleFromLengths(oaMm, obMm, abMm);
    if (!angle.ok) return item;
    return {
      ...item,
      cornerLengths: {
        oaMm: angle.oaMm,
        obMm: angle.obMm,
        abMm: angle.abMm,
        degrees: angle.degrees,
        shortcut: null,
      },
    };
  });
  return { ...session, proSequence };
}

/**
 * @param {import('./session.js').Session} session
 */
function applyServiceFromMeasures(session) {
  if (!Array.isArray(session.proSequence)) return session;
  const proSequence = session.proSequence.map((item) => {
    if (!item || item.kind !== 'opening' || !WALL_TECHNICAL_TYPES[item.typeId]?.point) return item;
    const notes = session.measures?.[`pro_${item.typeId}_${item.order}_service`]?.notes;
    const serviceType = normalizeServiceType(notes);
    if (!serviceType) return item;
    return { ...item, serviceType };
  });
  return { ...session, proSequence };
}
