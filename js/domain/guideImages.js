/**
 * Ilustrações de exemplo por etapa do guia (assets SVG padronizados).
 */

/** @type {Record<string, string>} */
export const GUIDE_STEP_IMAGES = {
  safety_shoes: 'assets/guide/safety_shoes.svg',
  safety_pets_ladder: 'assets/guide/safety_pets_ladder.svg',
  setup_photos: 'assets/guide/setup_photos.svg',
  setup_datum: 'assets/guide/setup_datum.svg',
  wall_A_length: 'assets/guide/wall_length.svg',
  wall_B_length: 'assets/guide/wall_length.svg',
  wall_C_length: 'assets/guide/wall_length.svg',
  width_zone_1: 'assets/guide/room_width.svg',
  width_zone_2: 'assets/guide/room_width.svg',
  width_zone_3: 'assets/guide/room_width.svg',
  pillar_width: 'assets/guide/pillar_width.svg',
  pillar_depth: 'assets/guide/pillar_depth.svg',
  pillar_to_wall_left: 'assets/guide/pillar_to_wall.svg',
  pillar_to_wall_right: 'assets/guide/pillar_to_wall.svg',
  clearance_to_room: 'assets/guide/clearance.svg',
  diagonal_1: 'assets/guide/diagonal.svg',
  diagonal_2: 'assets/guide/diagonal.svg',
  ceiling_sampling_plan: 'assets/guide/ceiling_plan.svg',
  ceiling_corner_1: 'assets/guide/ceiling_height.svg',
  ceiling_corner_2: 'assets/guide/ceiling_height.svg',
  ceiling_corner_3: 'assets/guide/ceiling_height.svg',
  ceiling_corner_4: 'assets/guide/ceiling_height.svg',
  ceiling_center: 'assets/guide/ceiling_height.svg',
  ceiling_near_pillar: 'assets/guide/ceiling_height.svg',
  ceiling_wall_mid_A: 'assets/guide/ceiling_height.svg',
  ceiling_wall_mid_B: 'assets/guide/ceiling_height.svg',
  ceiling_extremes_note: 'assets/guide/ceiling_plan.svg',
  ceiling_slope_howto: 'assets/guide/ceiling_slope.svg',
  baseboard_height: 'assets/guide/baseboard_height.svg',
  baseboard_thickness: 'assets/guide/baseboard_thickness.svg',
  baseboard_note: 'assets/guide/baseboard_note.svg',
  countertop_height: 'assets/guide/countertop_height.svg',
  tank_height: 'assets/guide/tank_height.svg',
  fridge_width: 'assets/guide/fridge_width.svg',
  fridge_depth: 'assets/guide/fridge_depth.svg',
  fridge_height: 'assets/guide/fridge_height.svg',
  stove_width: 'assets/guide/stove_width.svg',
  counter_length: 'assets/guide/counter_length.svg',
  counter_depth: 'assets/guide/counter_depth.svg',
  sink_outer: 'assets/guide/sink_outer.svg',
  outlet_height_main: 'assets/guide/outlet_height.svg',
  switch_height: 'assets/guide/switch_height.svg',
  water_point_note: 'assets/guide/water_note.svg',
  tile_note: 'assets/guide/tile_note.svg',
  esquadro_check: 'assets/guide/esquadro.svg',
  extras_intro: 'assets/guide/generic_note.svg',
  custom_1: 'assets/guide/room_width.svg',
  custom_2: 'assets/guide/room_width.svg',
  custom_3: 'assets/guide/ceiling_height.svg',
  custom_4: 'assets/guide/wall_length.svg',
  custom_5: 'assets/guide/door_width.svg',
  ceiling_drop_intro: 'assets/guide/ceiling_height.svg',
};

// Portas / janelas / rebaixos 1–3 (mesmo desenho por tipo)
for (let n = 1; n <= 3; n++) {
  GUIDE_STEP_IMAGES[`door_${n}_width`] = 'assets/guide/door_width.svg';
  GUIDE_STEP_IMAGES[`door_${n}_height`] = 'assets/guide/door_height.svg';
  GUIDE_STEP_IMAGES[`door_${n}_to_corner`] = 'assets/guide/door_to_corner.svg';
  GUIDE_STEP_IMAGES[`window_${n}_sill_height`] = 'assets/guide/window_sill.svg';
  GUIDE_STEP_IMAGES[`window_${n}_opening_height`] = 'assets/guide/window_opening_h.svg';
  GUIDE_STEP_IMAGES[`window_${n}_width`] = 'assets/guide/window_width.svg';
  GUIDE_STEP_IMAGES[`ceiling_drop_${n}_height_useful`] = 'assets/guide/ceiling_height.svg';
  GUIDE_STEP_IMAGES[`ceiling_drop_${n}_drop_depth`] = 'assets/guide/ceiling_height.svg';
}

/**
 * @param {string} stepId
 * @returns {string|null}
 */
export function getStepImage(stepId) {
  return GUIDE_STEP_IMAGES[stepId] || null;
}
