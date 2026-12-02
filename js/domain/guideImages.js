// @ts-check
/**
 * Ilustrações por etapa (SVG em assets/guide).
 *
 * As entradas dos 13 tipos de elemento (door, window, pillar, ceiling_drop,
 * counter, fridge, stove, sink, mep [outlet/switch], baseboard, floor_level,
 * wall_plumb, curtain) vêm de js/domain/elementCatalog.js's buildImageMap()
 * — fonte única de dados por tipo, com o resto do catálogo (steps,
 * MEASURE_ROLES, COUNTABLE_KINDS, ELEMENT_TO_MODULE/QTY). As entradas
 * abaixo (bloco estático + loops) ficam só para ids que NÃO pertencem ao
 * sistema de catálogo de elementos: setup/segurança, diagonais, teto
 * genérico (amostragem/canto/meio de parede), parede/largura do cômodo e
 * extras/custom.
 */
import { buildImageMap } from './elementCatalog.js';

/** @type {Record<string, string>} */
export const GUIDE_STEP_IMAGES = {
  safety_shoes: 'assets/guide/safety_shoes.svg',
  safety_pets_ladder: 'assets/guide/safety_pets_ladder.svg',
  setup_photos: 'assets/guide/setup_photos.svg',
  setup_survey_convention: 'assets/guide/setup_datum.svg',
  setup_datum: 'assets/guide/setup_datum.svg',
  diagonal_1: 'assets/guide/diagonal.svg',
  diagonal_2: 'assets/guide/diagonal.svg',
  ceiling_sampling_plan: 'assets/guide/ceiling_plan.svg',
  ceiling_center: 'assets/guide/ceiling_height.svg',
  ceiling_near_pillar: 'assets/guide/ceiling_height.svg',
  ceiling_extremes_note: 'assets/guide/ceiling_plan.svg',
  ceiling_slope_howto: 'assets/guide/ceiling_slope.svg',
  tile_note: 'assets/guide/tile_note.svg',
  esquadro_check: 'assets/guide/esquadro.svg',
  extras_intro: 'assets/guide/generic_note.svg',
  custom_1: 'assets/guide/room_width.svg',
  custom_2: 'assets/guide/room_width.svg',
  custom_3: 'assets/guide/ceiling_height.svg',
  custom_4: 'assets/guide/wall_length.svg',
  custom_5: 'assets/guide/door_width.svg',
  custom_6: 'assets/guide/room_width.svg',
  custom_7: 'assets/guide/ceiling_height.svg',
  custom_8: 'assets/guide/wall_length.svg',
  custom_9: 'assets/guide/door_width.svg',
  custom_10: 'assets/guide/generic_note.svg',
  ...buildImageMap(),
};

for (let n = 1; n <= 6; n++) {
  GUIDE_STEP_IMAGES[`wall_${n}_length`] = 'assets/guide/wall_length.svg';
  GUIDE_STEP_IMAGES[`ceiling_corner_${n}`] = 'assets/guide/ceiling_height.svg';
  GUIDE_STEP_IMAGES[`ceiling_wall_mid_${n}`] = 'assets/guide/ceiling_height.svg';
}
for (let n = 1; n <= 3; n++) {
  GUIDE_STEP_IMAGES[`width_${n}`] = 'assets/guide/room_width.svg';
}

export function getStepImage(stepId) {
  if (GUIDE_STEP_IMAGES[stepId]) return GUIDE_STEP_IMAGES[stepId];
  if (/^pro_wall_\d+_baseboard_height$/.test(stepId)) {
    return 'assets/guide/baseboard_height.svg';
  }
  if (/^pro_wall_\d+_baseboard_thickness$/.test(stepId)) {
    return 'assets/guide/baseboard_thickness.svg';
  }
  if (/^pro_(door|window|niche|curtain|sink|counter)_\d+_end_offset$/.test(stepId)) {
    return 'assets/guide/opening_end_offset.svg';
  }
  if (/^pro_(door|window|niche|curtain|sink|counter)_\d+_offset$/.test(stepId)) {
    return 'assets/guide/door_to_corner.svg';
  }
  return null;
}
