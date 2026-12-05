// @ts-check
import { PLAN_REFERENCE, DIAGONAL_REFERENCE } from './coordinateAxes.js';
/**
 * Configurações globais do projeto as-built (unidades, precisão, locale, eixos).
 * Alinhado a SI / ABNT NBR 6492 / práticas de cotagem ISO 129 e BIM.
 */

import { WALL_FRONT_CONVENTION, WALL_FRONT_HELP } from './wallFrame.js';
import { AXIS_LABELS, AXIS_CONVENTION } from './coordinateAxes.js';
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
 * @property {number} designToleranceMm - |Δ| projeto vs as-built acima do qual alerta (D-P8)
 * @property {string} axisXLabel - rótulo do eixo X (padrão: Largura)
 * @property {string} axisYLabel - eixo Y (Altura)
 * @property {string} axisZLabel - eixo Z (Profundidade/afastamento)
 * @property {string} wallOriginConvention - origem local na vista frontal interna
 * @property {string} axisConvention - convenção única dos eixos espaciais
 * @property {boolean} heightsFromNPA - alturas a partir do NPA
 * @property {LinearUnit} exportUnit - unidade preferida no export CAD/BIM (default mm)
 * @property {string} conventionsNote
 * @property {number} materialThicknessMm - espessura de chapa (lista de corte / material)
 * @property {number} edgeBandMm - espessura da fita de borda (referência; totais usam m lineares)
 * @property {number} clearanceMm - folga global opcional para lista de corte (mm)
 * @property {boolean} [clearanceSpecified] - true se o usuário definiu a folga (inclusive 0)
 */

/** Espessura de chapa padrão (MDF/compensado 18 mm — comum em marcenaria). */
export const DEFAULT_MATERIAL_THICKNESS_MM = 18;
/** Fita de borda melamínica típica (~0,4 mm). */
export const DEFAULT_EDGE_BAND_MM = 0.4;
/** Folga global default (zonas já têm clearances próprias; 0 = só as da zona). */
export const DEFAULT_CLEARANCE_MM = 0;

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

const CONVENTIONS_NOTE_PT =
  'Convenções Asbuildo (SI / ABNT / ISO): armazenamento em mm; ' +
  'exibição na unidade do projeto; cotas sempre rotuladas (nunca ordem implícita); ' +
  'separador “×”; ' +
  WALL_FRONT_HELP +
  ' ' +
  PLAN_REFERENCE +
  ' ' +
  DIAGONAL_REFERENCE[1] +
  ' ' +
  DIAGONAL_REFERENCE[2] +
  ' Alturas a partir do NPA (nível do piso acabado); ' +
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
    typeof overrides.toleranceMm === 'number' &&
    Number.isFinite(overrides.toleranceMm) &&
    overrides.toleranceMm >= 0
      ? overrides.toleranceMm
      : DEFAULT_TOLERANCE_MM;
  const designToleranceMm =
    typeof overrides.designToleranceMm === 'number' &&
    Number.isFinite(overrides.designToleranceMm) &&
    overrides.designToleranceMm >= 0
      ? overrides.designToleranceMm
      : 5;
  const exportUnit = isLinearUnit(overrides.exportUnit) ? overrides.exportUnit : 'mm';
  const materialThicknessMm =
    typeof overrides.materialThicknessMm === 'number' &&
    Number.isFinite(overrides.materialThicknessMm) &&
    overrides.materialThicknessMm >= 0
      ? overrides.materialThicknessMm
      : DEFAULT_MATERIAL_THICKNESS_MM;
  const edgeBandMm =
    typeof overrides.edgeBandMm === 'number' &&
    Number.isFinite(overrides.edgeBandMm) &&
    overrides.edgeBandMm >= 0
      ? overrides.edgeBandMm
      : DEFAULT_EDGE_BAND_MM;
  const clearanceSpecified =
    typeof overrides.clearanceSpecified === 'boolean'
      ? overrides.clearanceSpecified
      : Object.prototype.hasOwnProperty.call(overrides, 'clearanceMm') &&
        overrides.clearanceMm !== undefined;
  const clearanceMm =
    typeof overrides.clearanceMm === 'number' &&
    Number.isFinite(overrides.clearanceMm) &&
    overrides.clearanceMm >= 0
      ? overrides.clearanceMm
      : DEFAULT_CLEARANCE_MM;

  return {
    unit,
    precisionMm,
    locale,
    objectDimOrder,
    roomDimOrder,
    toleranceMm,
    designToleranceMm,
    wallOriginConvention: WALL_FRONT_CONVENTION,
    axisConvention: AXIS_CONVENTION,
    axisXLabel: AXIS_LABELS.X,
    axisYLabel: AXIS_LABELS.Y,
    axisZLabel: AXIS_LABELS.Z,
    heightsFromNPA: overrides.heightsFromNPA !== false,
    exportUnit,
    conventionsNote: overrides.conventionsNote || CONVENTIONS_NOTE_PT,
    materialThicknessMm,
    edgeBandMm,
    clearanceMm,
    clearanceSpecified,
  };
}

/**
 * Mescla settings parciais preservando defaults.
 * @param {ProjectSettings} current
 * @param {Partial<ProjectSettings>} patch
 * @returns {ProjectSettings}
 */
export function updateProjectSettings(current, patch) {
  const clearanceSpecified =
    typeof patch?.clearanceSpecified === 'boolean'
      ? patch.clearanceSpecified
      : Object.prototype.hasOwnProperty.call(patch || {}, 'clearanceMm') &&
          patch.clearanceMm !== undefined
        ? true
        : Boolean(current?.clearanceSpecified);
  return createProjectSettings({ ...current, ...patch, clearanceSpecified });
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
  if (
    s.toleranceMm != null &&
    (typeof s.toleranceMm !== 'number' || !Number.isFinite(s.toleranceMm) || s.toleranceMm < 0)
  ) {
    errors.push('Tolerância de recoleta deve ser ≥ 0 mm.');
  }
  if (
    s.designToleranceMm != null &&
    (typeof s.designToleranceMm !== 'number' ||
      !Number.isFinite(s.designToleranceMm) ||
      s.designToleranceMm < 0)
  ) {
    errors.push('Tolerância de projeto vs as-built deve ser ≥ 0 mm.');
  }
  if (
    s.materialThicknessMm != null &&
    (typeof s.materialThicknessMm !== 'number' ||
      !Number.isFinite(s.materialThicknessMm) ||
      s.materialThicknessMm < 0)
  ) {
    errors.push('Espessura de material deve ser ≥ 0 mm.');
  }
  if (
    s.edgeBandMm != null &&
    (typeof s.edgeBandMm !== 'number' || !Number.isFinite(s.edgeBandMm) || s.edgeBandMm < 0)
  ) {
    errors.push('Espessura da fita de borda deve ser ≥ 0 mm.');
  }
  if (
    s.clearanceMm != null &&
    (typeof s.clearanceMm !== 'number' || !Number.isFinite(s.clearanceMm) || s.clearanceMm < 0)
  ) {
    errors.push('Folga global deve ser ≥ 0 mm.');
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
    `Agora: digite e veja em ${settings.unit} (por dentro o app guarda em mm).`,
    `Arredondamento: ${settings.precisionMm} mm.`,
    settings.locale === 'pt-BR'
      ? 'Números com vírgula (padrão BR), ex.: 2,65 m.'
      : 'Números com ponto (en-US), ex.: 2.65 m.',
    `Relatório de móveis: ${o.labelPt}.`,
    settings.heightsFromNPA
      ? 'Alturas partem do chão pronto (NPA).'
      : 'Alturas: referência customizada.',
    `Repetição no mesmo ponto: spread > ${settings.toleranceMm} mm pede recoleta. Pé-direito/parede/vão: 3 pontos distintos — variação da obra não é erro.`,
    `Alerta projeto×as-built se |Δ| > ${settings.designToleranceMm} mm.`,
    `Export CAD/BIM em ${settings.exportUnit}.`,
    `Chapa: ${settings.materialThicknessMm} mm · fita de borda: ${
      settings.locale === 'en-US'
        ? String(settings.edgeBandMm).replace(',', '.')
        : String(settings.edgeBandMm).replace('.', ',')
    } mm · folga global: ${settings.clearanceMm} mm.`,
  ].join(' ');
}

/**
 * Chip somente-leitura dos padrões (Escopo / home) — uma linha, sem campos editáveis.
 * Ex.: `mm · 1 mm · L×P×A · tol. 5 mm · chapa 18 · fita 0,4`
 * @param {Partial<ProjectSettings>|null|undefined} settings
 * @param {{ locale?: string|null }} [opts]
 * @returns {string}
 */
export function formatStandardsChip(settings, opts = {}) {
  const s = createProjectSettings(settings || {});
  const loc = opts.locale || s.locale || 'pt-BR';
  const dim =
    s.objectDimOrder === 'CLA'
      ? loc === 'en-US'
        ? 'L×W×H'
        : 'C×L×A'
      : loc === 'en-US'
        ? 'W×D×H'
        : 'L×P×A';
  const edge =
    loc === 'en-US'
      ? String(s.edgeBandMm).replace(',', '.')
      : String(s.edgeBandMm).replace('.', ',');
  const tolLabel = loc === 'en-US' ? 'tol.' : 'tol.';
  const sheetLabel = loc === 'en-US' ? 'sheet' : 'chapa';
  const bandLabel = loc === 'en-US' ? 'edge' : 'fita';
  return `${s.unit} · ${s.precisionMm} mm · ${dim} · ${tolLabel} ${s.toleranceMm} mm · ${sheetLabel} ${s.materialThicknessMm} · ${bandLabel} ${edge}`;
}
