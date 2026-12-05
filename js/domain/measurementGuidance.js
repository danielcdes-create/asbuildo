// @ts-check
/**
 * Versioned teaching catalog. Keys describe the field's geometry and object;
 * repeated instances use the same geometry with their own station or origin.
 */
import { resolveCanonicalMeasureId } from './measureIds.js';
import { spatialFamilyForMeasureId } from './sampleStrategy.js';

export const GUIDANCE_VERSION = 2;

// Each entry enumerates the dimensional fields actually offered for the object.
/** @type {Record<string, Record<string, string>>} */
const ELEMENT_FIELDS = {
  wall: { length: 'span' },
  door: {
    body_depth: 'depth',
    width: 'width',
    height: 'height',
    to_corner: 'left-offset',
    thickness: 'reveal',
    diagonal_1: 'diagonal-1',
    diagonal_2: 'diagonal-2',
  },
  window: {
    body_depth: 'depth',
    sill_height: 'floor-base',
    opening_height: 'height',
    width: 'width',
    to_corner: 'left-offset',
    thickness: 'reveal',
    diagonal_1: 'diagonal-1',
    diagonal_2: 'diagonal-2',
    top_gap: 'top-gap',
  },
  pillar: {
    width: 'width',
    depth: 'depth',
    to_wall_a: 'left-gap-plan',
    to_wall_b: 'right-gap-plan',
    clearance: 'side-clearance',
  },
  ceiling_drop: {
    height_useful: 'floor-bottom',
    drop_depth: 'drop',
    plan_length: 'plan-length',
    plan_width: 'plan-width',
  },
  counter: {
    length: 'width',
    depth: 'wall-front',
    height: 'floor-top',
    body_depth: 'depth',
    slab_thickness: 'slab-thickness',
  },
  fridge: { width: 'width', depth: 'depth', height: 'floor-top' },
  stove: { width: 'width' },
  sink: { outer: 'width', height: 'floor-top', body_depth: 'depth', body_height: 'body-drop' },
  outlet: {
    position_x: 'left-center',
    height: 'floor-center',
    plate_width: 'width',
    plate_height: 'height',
    plate_depth: 'wall-front',
  },
  switch: {
    position_x: 'left-center',
    height: 'floor-center',
    plate_width: 'width',
    plate_height: 'height',
    plate_depth: 'wall-front',
  },
  panel: { width: 'width', height: 'height', height_npa: 'floor-base' },
  baseboard: { height: 'floor-top', thickness: 'wall-front' },
  floor_level: { h1: 'level-a', h2: 'level-b', L: 'level-run' },
  wall_plumb: { delta_x: 'plumb', height: 'plumb-height' },
  curtain: {
    body_depth: 'depth',
    opening_width: 'width',
    opening_height: 'height',
    drop_height: 'floor-end',
    track_height: 'floor-fixing',
    side_left: 'left-gap',
    side_right: 'right-gap',
    depth_clearance: 'front-clearance',
  },
  niche: {
    body_depth: 'depth',
    width: 'width',
    height: 'height',
    depth: 'inner-depth',
    floor_height: 'floor-base',
  },
  cabinet_run: {
    width_top: 'width-high',
    width_mid: 'width-mid',
    width_bottom: 'width-low',
    height_left: 'floor-top-left',
    height_right: 'floor-top-right',
    depth_clear: 'front-clearance',
    diagonal_1: 'diagonal-1',
    diagonal_2: 'diagonal-2',
  },
  beam: { width: 'width', drop: 'drop', to_wall: 'wall-gap' },
  cornice: { projection: 'wall-front', drop: 'drop' },
  threshold: { height: 'floor-top', width: 'width', depth: 'reveal' },
  ac_unit: {
    width: 'width',
    depth: 'wall-front',
    height_npa: 'floor-base',
    clearance_top: 'top-gap',
  },
  shaft: { width: 'width', depth: 'wall-front', to_corner: 'left-offset' },
  appliance_column: {
    width: 'width',
    depth: 'inner-depth',
    height: 'floor-top',
    oven_base_h: 'floor-base',
    outlet_h: 'floor-center',
  },
  washer: { width: 'width', depth: 'inner-depth', height: 'floor-top' },
  hood: { width: 'width', depth: 'wall-front', base_h: 'floor-base' },
  railing: { length: 'width', height: 'floor-top', thickness: 'depth' },
  stair: { width: 'width', depth: 'inner-depth', height_low: 'floor-bottom' },
  shower_box: { width: 'width', depth: 'wall-front', height: 'floor-top' },
  table: {
    length: 'plan-length-round',
    width: 'plan-width',
    height: 'floor-top',
    clearance: 'side-clearance',
  },
  rug: {
    length: 'plan-length-round',
    width: 'plan-width',
    thickness: 'floor-top',
    wall_offset: 'wall-gap',
  },
};

/** @type {Record<string, string>} */
const FOCUSED_FIELDS = {
  diagonal_a: 'diagonal-1',
  diagonal_b: 'diagonal-2',
  plumb: 'plumb',
  baseboard_height: 'floor-top',
  baseboard_depth: 'wall-front',
  clearance_front: 'front-clearance',
  support_level: 'support-level',
  surface_regularity: 'straightedge',
  rail_height: 'floor-fixing',
  clearance: 'front-clearance',
  retraction_left: 'left-gap',
  retraction_right: 'right-gap',
  electrical_position: 'left-center',
  electrical_height: 'floor-center',
  electrical_plate: 'width',
  electrical_plate_height: 'height',
  electrical_function: 'identify',
  x: 'left-offset',
  y: 'floor-base',
  width: 'width',
  height: 'height',
  projection: 'wall-front',
  depth: 'wall-front',
};

/** @type {Record<string, string>} */
const SINK_FIELDS = {
  wall_x: 'left-offset',
  x: 'stone-x',
  y: 'floor-base',
  z: 'wall-back-signed',
  width: 'width',
  height: 'height',
  depth: 'depth',
  thickness: 'slab-thickness',
  top_left: 'floor-top-left',
  top_center: 'floor-top-center',
  top_right: 'floor-top-right',
  underside: 'floor-bottom',
  inner_width: 'inner-width',
  inner_depth: 'inner-depth',
  inner_height: 'inner-height',
  cutout_width: 'cutout-width',
  cutout_depth: 'cutout-depth',
  drain_diameter: 'diameter',
  hole_diameter: 'diameter',
  diameter: 'diameter',
  arm_horizontal: 'depth',
  arm_vertical: 'height',
  section_width: 'section-width',
  section_thickness: 'section-thickness',
};

/** @typedef {{object: string, geometry: string, station?: number, reference?: string, anchor?: string}} VisualField */
/** @typedef {{id: string, kind: string, guidanceKey?: string, guidanceVariant?: string, guidanceAnchor?: string, sinkComponentKind?: string, sinkFieldKey?: string}} GuidanceStep */

/** @param {string} object @param {string} geometry @param {Partial<VisualField>} [options] @returns {VisualField|null} */
function field(object, geometry, options = {}) {
  return geometry ? { object, geometry, ...options } : null;
}

/** @param {string} key @param {string} object @param {string} mounting */
function focused(key, object, mounting) {
  const station = key.match(
    /^(width|height|depth|lining_height|stone_underside|recess_length|recess_width|recess_depth)_([123])$/
  );
  const treatment = object === 'curtain' || object === 'blind';
  if (station) {
    const family = station[1];
    const position = Number(station[2]);
    /** @type {Record<string, string>} */
    const geometries = {
      width: treatment && mounting !== 'inside' ? 'mount-width' : 'width',
      height:
        object === 'wall' || (treatment && mounting !== 'inside') ? 'ceiling-height' : 'height',
      depth: treatment ? 'mount-depth' : 'inner-depth',
      lining_height: 'floor-bottom',
      stone_underside: 'floor-bottom',
      recess_length: 'recess-length',
      recess_width: 'recess-width',
      recess_depth: 'recess-drop',
    };
    if (
      treatment &&
      (!mounting || mounting === 'unknown') &&
      (family === 'width' || family === 'height')
    ) {
      return field(object, 'mount-choice-' + family, { station: position, reference: 'unknown' });
    }
    return field(
      family.startsWith('recess') || family === 'lining_height'
        ? 'ceiling_drop'
        : family === 'stone_underside'
          ? 'stone'
          : object,
      geometries[family],
      { station: position, reference: mounting }
    );
  }
  const grid = key.match(/^flatness_([1-9])$/);
  if (grid) return field(object, 'grid-gap', { station: Number(grid[1]) });
  const back = key.match(/^back_depth_(lower|upper)_(left|center|right)$/);
  if (back)
    return field(object, 'back-depth', {
      station: ['left', 'center', 'right'].indexOf(back[2]) + 1,
      reference: back[1],
    });
  const feature = key.match(
    /^(opening_\d+|obstacle_\d+|pipe_pt_[123]|bowl|trap|pipe|support)_(x|y|width|height|projection|depth)$/
  );
  if (feature) {
    const target = feature[1].replace(/_\d+$/, '');
    const axis = feature[2];
    return field(
      target,
      target === 'pipe_pt' && axis === 'x'
        ? 'left-center'
        : target === 'pipe_pt' && axis === 'y'
          ? 'floor-center'
          : target === 'opening' && axis === 'projection'
            ? 'swing-projection'
            : FOCUSED_FIELDS[axis],
      { station: target === 'pipe_pt' ? Number(feature[1].at(-1)) : undefined }
    );
  }
  const semantic = key.replace(/^electrical_\d+_/, 'electrical_');
  const target = semantic.startsWith('electrical_')
    ? 'outlet'
    : key.startsWith('baseboard_')
      ? 'baseboard'
      : object;
  return field(target, FOCUSED_FIELDS[semantic]);
}

/** @param {GuidanceStep} step @param {'int'|'ext'} [face] */
export function measurementGuidance(step, face = 'int') {
  if (step.kind !== 'measure') return null;
  const id = resolveCanonicalMeasureId(step.id);
  const [source, object, key] = (step.guidanceKey || '').split('/');
  /** @type {VisualField|null} */
  let visual = null;
  if (step.sinkFieldKey && step.sinkComponentKind) {
    const local = step.sinkFieldKey;
    const axis = local.match(/^(?:center|drain|hole)_([xyz])$/)?.[1];
    const geometry =
      axis === 'x'
        ? 'stone-center-x'
        : axis === 'y'
          ? 'floor-center'
          : axis === 'z'
            ? 'wall-center-signed'
            : SINK_FIELDS[local];
    const target = local.startsWith('drain_')
      ? 'drain'
      : local.startsWith('hole_')
        ? 'hole'
        : step.sinkComponentKind;
    visual = field(target, geometry, { reference: local });
  } else if (source === 'focused') {
    visual = focused(key, object, step.guidanceVariant || '');
  } else if (source === 'position') {
    visual = field(object, 'position-' + key, {
      reference: step.guidanceVariant,
      anchor: step.guidanceAnchor,
    });
  } else if (source === 'element') {
    const corner = object === 'ceiling_drop' ? key.match(/^underside_corner_([1-4])$/) : null;
    visual = corner
      ? field(object, 'underside-corner', { station: Number(corner[1]) })
      : field(object, ELEMENT_FIELDS[object]?.[key], { reference: step.guidanceVariant });
  } else if (source === 'pro') {
    const station = Number(step.guidanceVariant);
    visual = field(object, key, { reference: step.guidanceVariant, station: station || undefined });
  } else {
    const element = id.match(/^([a-z_]+)_(\d+)_(.+)$/);
    if (element) {
      const [, type, , dimension] = element;
      const underside = /^underside_corner_([1-4])$/.exec(dimension);
      visual =
        underside && type === 'ceiling_drop'
          ? field(type, 'underside-corner', { station: Number(underside[1]) })
          : field(type, ELEMENT_FIELDS[type]?.[dimension]);
    } else if (/^custom_\d+$/.test(id)) {
      visual = field('custom', 'custom');
    } else if (/^width_[123]$/.test(id)) {
      visual = field('room', 'room-width', { station: Number(id.at(-1)) });
    } else if (/^diagonal_[12]$/.test(id)) {
      visual = field('room', 'diagonal-' + id.at(-1));
    } else if (/^ceiling_(center|near_pillar|corner_\d+|wall_mid_\d+)$/.test(id)) {
      visual = field('room', 'ceiling-station', { reference: id.slice('ceiling_'.length) });
    }
  }
  if (visual?.object === 'appliance_column' && visual.geometry === 'floor-center')
    visual.object = 'outlet';
  return (
    visual && {
      ...visual,
      face,
      version: GUIDANCE_VERSION,
      spatialFamily: spatialFamilyForMeasureId(id),
    }
  );
}
