/**
 * Configurações globais do projeto as-built (unidades, precisão, locale, eixos).
 * Alinhado a SI / ABNT NBR 6492 / práticas de cotagem ISO 129 e BIM.
 */

import { detectLocale, isLinearUnit, PRECISION_OPTIONS_MM } from './units.js';
import { DEFAULT_TOLERANCE_MM } from './consensus.js';

/**
 * @typedef {'mm'|'cm'|'m'} LinearUnit
 * @typedef {'pt-BR'|'en-US'} AppLocale
 * @typedef {'LPA'|'CLA'} ObjectDimOrder
 *   LPA = Largura × Profundidade × Altura (padrão móveis/cozinha)
 *   CLA = Comprimento × Largura × Altura
 * @typedef {'LC'|'CL'} RoomDimOrder
 *   LC = Largura × Comprimento · CL = Comprimento × Largura
 *
 * @typedef {object} ProjectSettings
 * @property {LinearUnit} unit - unidade de trabalho / exibição
 * @property {1|5|10} precisionMm - arredondamento
 * @property {AppLocale} locale
 * @property {ObjectDimOrder} objectDimOrder
 * @property {RoomDimOrder} roomDimOrder
 * @property {number} toleranceMm - spread máximo entre 3 leituras (recoleta)
 * @property {string} axisXLabel - rótulo do eixo X (padrão: Largura)
 * @property {string} axisYLabel - eixo Y (Profundidade)
 * @property {string} axisZLabel - eixo Z (Altura)
 * @property {boolean} heightsFromNPA - alturas a partir do NPA
 * @property {LinearUnit} exportUnit - unidade preferida no export CAD/BIM (default mm)
 * @property {string} conventionsNote
 */

export const OBJECT_DIM_ORDERS = {
  LPA: {
    id: 'LPA',
    labelPt: 'Largura × Profundidade × Altura (L × P × A)',
    keys: /** @type {const} */ (['width', 'depth', 'height']),
    labelsPt: ['Largura', 'Profundidade', 'Altura'],
  },
  CLA: {
    id: 'CLA',
    labelPt: 'Comprimento × Largura × Altura (C × L × A)',
    keys: /** @type {const} */ (['length', 'width', 'height']),
    labelsPt: ['Comprimento', 'Largura', 'Altura'],
  },
};

export const ROOM_DIM_ORDERS = {
  CL: {
    id: 'CL',
    labelPt: 'Comprimento × Largura (+ pé-direito separado)',
    keys: /** @type {const} */ (['length', 'width']),
  },
  LC: {
    id: 'LC',
    labelPt: 'Largura × Comprimento (+ pé-direito separado)',
    keys: /** @type {const} */ (['width', 'length']),
  },
};

export const CONVENTIONS_NOTE_PT =
  'Convenções Asbuildo (SI / ABNT / ISO): armazenamento em mm; ' +
  'exibição na unidade do projeto; cotas sempre rotuladas (nunca ordem implícita); ' +
  'separador “×”; eixos X/Y/Z explícitos; alturas a partir do NPA (nível do piso acabado); ' +
  '3 leituras com média/mín/máx; export CAD/BIM preferencialmente em mm. ' +
  'Refs.: SI/Inmetro; ABNT NBR 6492:2021; cotagem NBR 17068 / ISO 129; boas práticas BIM as-built.';

/**
 * @param {Partial<ProjectSettings>} [overrides]
 * @returns {ProjectSettings}
 */
export function createProjectSettings(overrides = {}) {
  const unit = isLinearUnit(overrides.unit) ? overrides.unit : 'mm';
  let precisionMm = overrides.precisionMm;
  if (precisionMm !== 1 && precisionMm !== 5 && precisionMm !== 10) {
    precisionMm = 1;
  }
  const locale =
    overrides.locale === 'en-US' || overrides.locale === 'pt-BR'
      ? overrides.locale
      : detectLocale();
  const objectDimOrder = overrides.objectDimOrder === 'CLA' ? 'CLA' : 'LPA';
  const roomDimOrder = overrides.roomDimOrder === 'LC' ? 'LC' : 'CL';
  const toleranceMm =
    typeof overrides.toleranceMm === 'number' && overrides.toleranceMm >= 0
      ? overrides.toleranceMm
      : DEFAULT_TOLERANCE_MM;
  const exportUnit = isLinearUnit(overrides.exportUnit) ? overrides.exportUnit : 'mm';

  return {
    unit,
    precisionMm,
    locale,
    objectDimOrder,
    roomDimOrder,
    toleranceMm,
    axisXLabel: overrides.axisXLabel || (objectDimOrder === 'CLA' ? 'Comprimento' : 'Largura'),
    axisYLabel: overrides.axisYLabel || (objectDimOrder === 'CLA' ? 'Largura' : 'Profundidade'),
    axisZLabel: overrides.axisZLabel || 'Altura',
    heightsFromNPA: overrides.heightsFromNPA !== false,
    exportUnit,
    conventionsNote: overrides.conventionsNote || CONVENTIONS_NOTE_PT,
  };
}

/**
 * Mescla settings parciais preservando defaults.
 * @param {ProjectSettings} current
 * @param {Partial<ProjectSettings>} patch
 * @returns {ProjectSettings}
 */
export function updateProjectSettings(current, patch) {
  return createProjectSettings({ ...current, ...patch });
}

/**
 * Valida settings e devolve lista de problemas.
 * @param {Partial<ProjectSettings>} s
 * @returns {string[]}
 */
export function validateProjectSettings(s) {
  const errors = [];
  if (s.unit != null && !isLinearUnit(s.unit)) {
    errors.push('Unidade de trabalho inválida (use mm, cm ou m).');
  }
  if (
    s.precisionMm != null &&
    !PRECISION_OPTIONS_MM.includes(/** @type {1|5|10} */ (s.precisionMm))
  ) {
    errors.push('Precisão inválida (use 1 mm, 5 mm ou 10 mm / 1 cm).');
  }
  if (s.locale != null && s.locale !== 'pt-BR' && s.locale !== 'en-US') {
    errors.push('Locale inválido (pt-BR ou en-US).');
  }
  if (s.toleranceMm != null && (typeof s.toleranceMm !== 'number' || s.toleranceMm < 0)) {
    errors.push('Tolerância de recoleta deve ser ≥ 0 mm.');
  }
  return errors;
}

/**
 * Texto de tooltip das convenções para a UI.
 * @param {ProjectSettings} settings
 * @returns {string}
 */
export function settingsTooltip(settings) {
  const o = OBJECT_DIM_ORDERS[settings.objectDimOrder] || OBJECT_DIM_ORDERS.LPA;
  return [
    `Unidade de trabalho: ${settings.unit}`,
    `Precisão: ${settings.precisionMm} mm`,
    `Locale: ${settings.locale}`,
    `Objetos: ${o.labelPt}`,
    `Eixos: X=${settings.axisXLabel}, Y=${settings.axisYLabel}, Z=${settings.axisZLabel}`,
    settings.heightsFromNPA ? 'Alturas a partir do NPA' : 'Alturas: referência customizada',
    `Tolerância 3 leituras: ${settings.toleranceMm} mm`,
    `Export CAD/BIM: ${settings.exportUnit}`,
  ].join(' · ');
}
