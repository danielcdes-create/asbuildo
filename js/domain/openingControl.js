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

/**
 * @typedef {object} ReferenceGrid
 * @property {string} id
 * @property {string|null} projectId
 * @property {'niche'|'wall'} subject
 * @property {number[]} distancesMm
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
  const measure = session?.measures?.[id];
  if (!measure || measure.notApplicable || measure.status === 'absent' || measure.needsRecollect)
    return null;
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
  return {
    width: reduceStations(WIDTH_STATIONS, read),
    height: reduceStations(HEIGHT_STATIONS, read),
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
 * Pico a pico das distâncias gravadas. Não ajusta plano.
 * @param {Array<number|null|undefined>} distancesMm
 */
export function flatnessFromDistances(distancesMm) {
  /** @type {number[]} */
  const values = [];
  for (const n of distancesMm || []) {
    if (typeof n === 'number' && Number.isFinite(n)) values.push(n);
  }
  if (!values.length) return null;
  const minMm = Math.min(...values);
  const maxMm = Math.max(...values);
  return {
    distancesMm: values,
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
 * @param {{ id?: string, projectId?: string|null, subject?: string, distancesMm: Array<number|null|undefined> }} input
 */
export function recordReferenceGrid(session, input) {
  const published = flatnessFromDistances(input.distancesMm);
  if (!published) return { ok: false, session, reason: 'sem_distancias', grid: null };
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
  return { ok: true, session: { ...session, referenceGrids }, grid: referenceGrids.at(-1) };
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
 */
export function recordPipeRun(session, input) {
  const id = input.id && input.id.trim() ? input.id.trim() : `pipe_${Date.now()}`;
  const pipeRuns = normalizePipeRuns([
    ...(session.pipeRuns || []).filter((row) => row.id !== id),
    { id, projectId: input.projectId || null, points: input.points },
  ]);
  const run = pipeRuns.find((row) => row.id === id) || null;
  if (!run) return { ok: false, session, reason: 'trajetoria_curta', run: null };
  return { ok: true, session: { ...session, pipeRuns }, run };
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
  if (!(oa > 0 && ob > 0 && ab > 0))
    return { ok: false, reason: 'comprimentos_invalidos', degrees: null };
  const cos = (oa * oa + ob * ob - ab * ab) / (2 * oa * ob);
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
  return {
    mounting,
    widthMm: base == null ? null : roundMm(base + (left || 0) + (right || 0)),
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
      };
      continue;
    }
    const recorded = recordReferenceGrid(next, {
      id,
      projectId: project.id,
      subject: project.kind === 'wall' ? 'wall' : 'niche',
      distancesMm: distances,
    });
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
    for (let n = 1; n <= 3; n++) {
      const xMm = projectStationAsBuilt(session, project, `pipe_pt_${n}_x`);
      const yMm = projectStationAsBuilt(session, project, `pipe_pt_${n}_y`);
      if (xMm == null || yMm == null) continue;
      /** @type {PipePoint} */
      const point = { xMm, yMm };
      const occupiedWidthMm = projectStationAsBuilt(session, project, `pipe_pt_${n}_width`);
      const occupiedDepthMm = projectStationAsBuilt(session, project, `pipe_pt_${n}_depth`);
      if (occupiedWidthMm != null) point.occupiedWidthMm = occupiedWidthMm;
      if (occupiedDepthMm != null) point.occupiedDepthMm = occupiedDepthMm;
      points.push(point);
    }
    const id = `pipe_${project.id}`;
    if (points.length < 2) {
      next = { ...next, pipeRuns: (next.pipeRuns || []).filter((row) => row.id !== id) };
      continue;
    }
    const recorded = recordPipeRun(next, { id, projectId: project.id, points });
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
