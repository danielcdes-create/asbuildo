// @ts-check
import { WALL_FRONT_CONVENTION, WALL_FRONT_HELP } from './wallFrame.js';
import { AXIS_CONVENTION } from './coordinateAxes.js';
/** Local wall coordinates: X follows the wall, Z points into the room, Y rises from finished floor. */
/** @typedef {'x'|'y'|'z'} PositionAxis */
/** @typedef {{reference:string,anchor:'min'|'center'|'max',measureId:string}} AxisPosition */
/** @typedef {{axisConvention?:string,horizontalConvention?:string,referenceMigrated?:boolean,x:AxisPosition,y:AxisPosition,z:AxisPosition}} WallPosition */
/** @type {Record<string, {label:string, point:boolean}>} */
export const WALL_TECHNICAL_TYPES = {
  electrical_panel: { label: 'Painel elétrico', point: false },
  outlet: { label: 'Tomada', point: true },
  switch: { label: 'Interruptor', point: true },
  shaft: { label: 'Shaft', point: false },
  gas_valve: { label: 'Registro de gás', point: true },
  water_valve: { label: 'Registro de água', point: true },
  water_tap: { label: 'Torneira de água', point: true },
  water_point: { label: 'Ponto de água', point: true },
  gas_point: { label: 'Ponto de gás', point: true },
  drain: { label: 'Saída de esgoto', point: true },
  other: { label: 'Outro elemento', point: false },
};
/** @type {PositionAxis[]} */
export const POSITION_AXIS_ORDER = ['x', 'y', 'z'];
export const POSITION_AXIS_LABELS = { x: 'Horizontal (X)', y: 'Altura (Y)', z: 'Profundidade (Z)' };
export const POSITION_REFERENCES = {
  x: { start: 'Canto esquerdo da parede', end: 'Canto direito da parede' },
  y: { floor: 'Piso acabado', ceiling: 'Teto alto desta parede' },
  z: { front: 'Face da parede → ambiente', behind: 'Face da parede → embutido' },
};
export const POSITION_ANCHORS = {
  x: { min: 'Borda esquerda', center: 'Centro', max: 'Borda direita' },
  y: { min: 'Base do elemento', center: 'Centro', max: 'Topo do elemento' },
  z: {
    min: 'Face traseira do elemento',
    center: 'Centro da profundidade',
    max: 'Face frontal do elemento',
  },
};
/** @param {string} prefix @param {boolean} [point] @returns {WallPosition} */
export function createWallPosition(prefix, point = false) {
  return {
    horizontalConvention: WALL_FRONT_CONVENTION,
    axisConvention: AXIS_CONVENTION,
    x: { reference: 'start', anchor: point ? 'center' : 'min', measureId: prefix + '_position_x' },
    y: { reference: 'floor', anchor: point ? 'center' : 'min', measureId: prefix + '_position_y' },
    z: { reference: 'front', anchor: 'min', measureId: prefix + '_position_z' },
  };
}
/** @param {unknown} raw @returns {WallPosition|null} */
export function normalizeWallPosition(raw) {
  if (!raw || typeof raw !== 'object') return null;
  let rec = /** @type {WallPosition} */ (raw);
  if (rec.axisConvention && rec.axisConvention !== AXIS_CONVENTION) return null;
  if (
    !rec.axisConvention &&
    (rec.y?.reference === 'front' || rec.y?.reference === 'behind') &&
    (rec.z?.reference === 'floor' || rec.z?.reference === 'ceiling')
  ) {
    if (
      typeof rec.y.measureId !== 'string' ||
      typeof rec.z.measureId !== 'string' ||
      !rec.y.measureId.endsWith('_position_y') ||
      !rec.z.measureId.endsWith('_position_z')
    )
      return null;
    rec = {
      ...rec,
      y: { ...rec.z, measureId: rec.z.measureId.replace(/_position_z$/, '_position_y') },
      z: { ...rec.y, measureId: rec.y.measureId.replace(/_position_y$/, '_position_z') },
    };
  }
  for (const axis of POSITION_AXIS_ORDER) {
    const c = rec[axis];
    if (
      !c ||
      !Object.hasOwn(POSITION_REFERENCES[axis], c.reference) ||
      !Object.hasOwn(POSITION_ANCHORS[axis], c.anchor) ||
      typeof c.measureId !== 'string' ||
      !/^pro_[a-z0-9_]+_position_[xyz]$/.test(c.measureId) ||
      !c.measureId.endsWith('_position_' + axis)
    )
      return null;
  }
  return {
    axisConvention: AXIS_CONVENTION,
    horizontalConvention: rec.horizontalConvention,
    referenceMigrated: Boolean(rec.referenceMigrated),
    x: { ...rec.x },
    y: { ...rec.y },
    z: { ...rec.z },
  };
}
/** @param {WallPosition|null|undefined} position */
export function wallPositionIds(position) {
  return position ? POSITION_AXIS_ORDER.map((axis) => position[axis].measureId) : [];
}
import { isActiveMeasure } from './measureAvailability.js';
/** @param {Record<string,any>} measures @param {string|null|undefined} id @returns {number|null} */
export function positionMm(measures, id) {
  const entry = id && measures ? measures[id] : null;
  return !isActiveMeasure(entry) || !Number.isFinite(entry?.asBuiltMm) ? null : entry.asBuiltMm;
}
/**
 * @param {string} label
 * @param {WallPosition|null|undefined} position
 * @param {{ point?: boolean, object?: string }} [opts]
 * @returns {import('./guide.js').GuideStep[]}
 */
export function wallPositionSteps(label, position, opts = {}) {
  const isPoint = opts.point === true;
  return position
    ? POSITION_AXIS_ORDER.map((axis) => {
        const config = position[axis];
        const reference = POSITION_REFERENCES[axis][config.reference];
        const anchor = POSITION_ANCHORS[axis][config.anchor];
        const optionalZ = isPoint && axis === 'z';
        return {
          id: config.measureId,
          guidanceKey: `position/${opts.object || 'other'}/${axis}`,
          guidanceVariant: config.reference,
          guidanceAnchor: config.anchor,
          section: 'A. Posição na parede',
          kind: 'measure',
          unit: 'mm',
          required: !optionalZ,
          ...(optionalZ
            ? {
                countsInProgress: false,
                emptyIsAttention: false,
                collectionTier: 'bonus',
                resolvedRequirement: 'bonus',
              }
            : {}),
          title: label + ' — ' + POSITION_AXIS_LABELS[axis],
          why:
            'Referência: ' +
            reference +
            '. Alvo: ' +
            anchor +
            '. ' +
            WALL_FRONT_HELP +
            ' As distâncias à outra borda são calculadas.',
          how:
            'Meça de ' +
            reference.toLowerCase() +
            ' até ' +
            anchor.toLowerCase() +
            '. ' +
            (axis === 'y'
              ? 'Use a vertical; teto significa o teto alto, antes de qualquer rebaixo.'
              : axis === 'z'
                ? 'Meça perpendicularmente à parede. Informe 0 se esta face encosta na parede; para embutidos, selecione a referência correspondente e informe uma distância positiva.'
                : 'Use a horizontal da parede vista de frente pelo interior do ambiente: esquerda → direita. O início do percurso não define esta origem.') +
            ' Repita a leitura do mesmo alvo 3 vezes.',
          toolTip: 'Trena ou laser. Não misture borda e centro nas 3 leituras.',
        };
      })
    : [];
}
/** @typedef {{width:number|null,height:number|null,depth:number|null}} BoxSize */
/** Resolves references without rewriting measured distances when the wall changes.
 * @param {WallPosition} position @param {BoxSize} size
 * @param {{length:number|null,height:number|null}} wall @param {Record<string,any>} measures
 */
export function resolveWallPosition(position, size, wall, measures) {
  const factor = { min: 0, center: 0.5, max: 1 };
  /** @type {Record<PositionAxis,number|null>} */
  const target = { x: null, y: null, z: null };
  /** @type {Record<PositionAxis,number|null>} */
  const base = { x: null, y: null, z: null };
  /** @type {string[]} */ const missing = [];
  /** @type {string[]} */ const issues = [];
  const extent = { x: size.width, y: size.height, z: size.depth };
  for (const axis of POSITION_AXIS_ORDER) {
    const c = position[axis];
    const mm = positionMm(measures, c.measureId);
    if (mm == null) {
      missing.push(POSITION_AXIS_LABELS[axis]);
      continue;
    }
    if (mm < 0) {
      issues.push(
        POSITION_AXIS_LABELS[axis] + ': informe distância positiva e escolha o lado da referência.'
      );
      continue;
    }
    let t = mm;
    if (axis === 'x' && c.reference === 'end') {
      if (wall.length == null) {
        missing.push('comprimento da parede para usar o canto final');
        continue;
      }
      t = wall.length - mm;
    }
    if (axis === 'y' && c.reference === 'ceiling') {
      if (wall.height == null) {
        missing.push('pé-direito do teto alto');
        continue;
      }
      t = wall.height - mm;
    }
    if (axis === 'z' && c.reference === 'behind') t = -mm;
    target[axis] = t;
    const f = factor[c.anchor];
    base[axis] = f === 0 ? t : extent[axis] == null ? null : t - f * extent[axis];
  }
  if (target.x != null && (target.x < 0 || (wall.length != null && target.x > wall.length)))
    issues.push('Referência horizontal fora da parede.');
  if (target.y != null && (target.y < 0 || (wall.height != null && target.y > wall.height)))
    issues.push('Referência vertical fora do piso/teto.');
  if (
    base.x != null &&
    size.width != null &&
    (base.x < 0 || (wall.length != null && base.x + size.width > wall.length))
  )
    issues.push('O elemento ultrapassa o canto da parede.');
  if (
    base.y != null &&
    size.height != null &&
    (base.y < 0 || (wall.height != null && base.y + size.height > wall.height))
  )
    issues.push('O elemento ultrapassa o piso ou o teto.');
  for (const [label, value] of Object.entries(size))
    if (value != null && value <= 0) issues.push('Dimensão inválida: ' + label + '.');
  return { target, base, size, missing, issues };
}
/** @param {import('./proSequence.js').ProOpeningItem} item @param {Record<string,any>} measures @returns {BoxSize} */
export function openingBoxSize(item, measures) {
  const dims = item.dimMeasureIds;
  const read = (...keys) => {
    for (const key of keys) {
      const mm = positionMm(measures, dims[key]);
      if (mm != null) return mm;
    }
    return null;
  };
  return {
    width: read('width', 'opening_width', 'outer', 'length'),
    height:
      item.typeId === 'window'
        ? read('opening_height')
        : item.typeId === 'sink'
          ? read('body_height')
          : item.typeId === 'counter'
            ? read('slab_thickness')
            : item.typeId === 'curtain'
              ? read('drop_height')
              : read('height'),
    depth: read('body_depth', 'depth'),
  };
}
/** @param {import('./proSequence.js').ProWallItem} wall @param {'ceilingDrop'|'baseboard'} detail @param {Record<string,any>} measures @returns {BoxSize} */
export function wallDetailBoxSize(wall, detail, measures) {
  const d = wall[detail];
  const start = positionMm(measures, d?.startMeasureId);
  const end = positionMm(measures, d?.endMeasureId);
  return {
    width: start != null && end != null ? end - start : null,
    height:
      detail === 'ceilingDrop'
        ? positionMm(measures, wall.ceilingDrop?.depthMeasureId)
        : positionMm(measures, wall.baseboard?.heightMeasureId),
    depth:
      detail === 'ceilingDrop'
        ? positionMm(measures, wall.ceilingDrop?.projectionMeasureId)
        : positionMm(measures, wall.baseboard?.thicknessMeasureId),
  };
}

/** Convert legacy height-Z positions atomically, keeping readings, photos and active field.
 * Run before hydration and before merging two stored sessions so old IDs cannot collide with new axes.
 * @template {Partial<import('./session.js').Session>} T
 * @param {T} session @returns {T} */
export function migrateWallPositionAxes(session) {
  if (!Array.isArray(session.proSequence)) return session;
  const renamed = new Map();
  let changed = false;
  const proSequence = session.proSequence.map((item) => {
    if (!item || typeof item !== 'object') return item;
    const migrateSubject = (subject) => {
      const old = subject?.position3d;
      if (!old || old.axisConvention === AXIS_CONVENTION) return subject;
      const position3d = normalizeWallPosition(old);
      if (!position3d) return subject;
      changed = true;
      if (old.y?.reference === 'front' || old.y?.reference === 'behind') {
        renamed.set(old.y.measureId, position3d.z.measureId);
        renamed.set(old.z.measureId, position3d.y.measureId);
      }
      return { ...subject, position3d };
    };
    if (item.kind === 'opening') return migrateSubject(item);
    return {
      ...item,
      ceilingDrop: migrateSubject(item.ceilingDrop),
      baseboard: migrateSubject(item.baseboard),
    };
  });
  if (!changed) return session;
  const measures = Object.fromEntries(
    Object.entries(session.measures || {}).map(([id, entry]) => {
      const target = renamed.get(id) || id;
      return [target, target === id ? entry : { ...entry, id: target }];
    })
  );
  return {
    ...session,
    proSequence,
    measures,
    currentStepId: renamed.get(session.currentStepId) || session.currentStepId,
  };
}
