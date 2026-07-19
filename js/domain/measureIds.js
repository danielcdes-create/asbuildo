/**
 * IDs canônicos de medidas + aliases de migração (storage antigo).
 */

/** Aliases legados → ID atual (renomeação definitiva). */
export const MEASURE_ID_ALIASES = {
  width_near_fridge: 'width_zone_1',
  width_near_stove: 'width_zone_2',
  width_near_sink: 'width_zone_3',
};

/**
 * Migra chaves de measures de sessões antigas.
 * @param {Record<string, { id?: string }>} measures
 * @returns {Record<string, object>}
 */
export function migrateMeasureIds(measures) {
  if (!measures || typeof measures !== 'object') return {};
  /** @type {Record<string, object>} */
  const out = { ...measures };
  for (const [oldId, newId] of Object.entries(MEASURE_ID_ALIASES)) {
    if (out[oldId] == null) continue;
    if (out[newId] == null) {
      out[newId] = { ...out[oldId], id: newId };
    }
    delete out[oldId];
  }
  return out;
}

/**
 * IDs de medidas extras livres (não pré-definidas no catálogo de ambiente).
 * @param {string} id
 * @returns {boolean}
 */
export function isCustomMeasureId(id) {
  return typeof id === 'string' && /^custom_\d+$/.test(id);
}

/** Quantidade de slots extras no guia. */
export const CUSTOM_MEASURE_COUNT = 5;

/**
 * @returns {string[]}
 */
export function customMeasureIds() {
  return Array.from({ length: CUSTOM_MEASURE_COUNT }, (_, i) => `custom_${i + 1}`);
}
