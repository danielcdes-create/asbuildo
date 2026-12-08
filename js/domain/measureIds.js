// @ts-check
/**
 * IDs canônicos + aliases de migração (storage antigo).
 * Canônico multi-instância: wall_1_length, door_1_width, fridge_1_width, width_1…
 */

import { isSafeImageDataUrl } from './mediaPolicy.js';

export const MEASURE_ID_ALIASES = {
  width_near_fridge: 'width_1',
  width_near_stove: 'width_2',
  width_near_sink: 'width_3',
  width_zone_1: 'width_1',
  width_zone_2: 'width_2',
  width_zone_3: 'width_3',
  wall_A_length: 'wall_1_length',
  wall_B_length: 'wall_2_length',
  wall_C_length: 'wall_3_length',
  door_width: 'door_1_width',
  door_height: 'door_1_height',
  door_to_corner: 'door_1_to_corner',
  window_width: 'window_1_width',
  window_sill_height: 'window_1_sill_height',
  window_opening_height: 'window_1_opening_height',
  pillar_width: 'pillar_1_width',
  pillar_depth: 'pillar_1_depth',
  pillar_to_wall_left: 'pillar_1_to_wall_a',
  pillar_to_wall_right: 'pillar_1_to_wall_b',
  clearance_to_room: 'pillar_1_clearance',
  fridge_width: 'fridge_1_width',
  fridge_depth: 'fridge_1_depth',
  fridge_height: 'fridge_1_height',
  stove_width: 'stove_1_width',
  counter_length: 'counter_1_length',
  counter_depth: 'counter_1_depth',
  countertop_height: 'counter_1_height',
  sink_outer: 'sink_1_outer',
  tank_height: 'sink_1_height',
  outlet_height_main: 'outlet_1_height',
  switch_height: 'switch_1_height',
  ceiling_wall_mid_A: 'ceiling_wall_mid_1',
  ceiling_wall_mid_B: 'ceiling_wall_mid_2',
  // Rodapé: legado 1 trecho → trecho 1 multi-instância
  baseboard_height: 'baseboard_1_height',
  baseboard_thickness: 'baseboard_1_thickness',
  // baseboard_note (nota) → não aliasa para intro de setup (evita “target obscure” em measures)
};

/**
 * Resolve ID legado → canônico (gravação e leitura).
 * @param {string} id
 * @returns {string}
 */
export function resolveCanonicalMeasureId(id) {
  if (typeof id !== 'string' || !id) return id;
  return MEASURE_ID_ALIASES[id] || id;
}

function entryCompleteness(entry) {
  if (!entry || typeof entry !== 'object') return 0;
  // Uma restrição explícita recente deve substituir uma cota antiga no mesmo ponto.
  if (entry.status === 'unmeasured') return 4;
  if (
    entry.asBuiltMm != null &&
    Number.isFinite(Number(entry.asBuiltMm)) &&
    !entry.needsRecollect &&
    !entry.notApplicable &&
    entry.status !== 'absent'
  ) {
    return 4;
  }
  if (
    typeof entry.pointFunction === 'string' &&
    entry.pointFunction.trim().length > 0 &&
    entry.status === 'ok' &&
    !entry.needsRecollect &&
    !entry.notApplicable
  ) {
    return 4;
  }
  if (entry.notApplicable || entry.status === 'absent') return 3;
  if (
    entry.needsRecollect ||
    entry.status === 'recollect' ||
    entry.reading1 != null ||
    entry.minMm != null
  ) {
    return 2;
  }
  return 1;
}

function updatedTime(entry) {
  const value = Date.parse(String(entry?.updatedAt || ''));
  return Number.isFinite(value) ? value : 0;
}

function mergeNotes(entries) {
  const notes = [];
  for (const entry of entries) {
    const note = typeof entry?.notes === 'string' ? entry.notes.trim() : '';
    if (note && !notes.includes(note)) notes.push(note);
  }
  return notes.join('\n---\n');
}

function mergeSafeAttachments(entries) {
  const out = [];
  const seen = new Set();
  for (const entry of entries) {
    if (!Array.isArray(entry?.attachments)) continue;
    for (const attachment of entry.attachments) {
      if (!attachment || typeof attachment !== 'object') continue;
      const dataUrl = typeof attachment.dataUrl === 'string' ? attachment.dataUrl : '';
      if (
        typeof attachment.measurementPhotoId === 'string' &&
        /^[A-Za-z0-9._-]{1,160}$/.test(attachment.measurementPhotoId) &&
        !['__proto__', 'constructor', 'prototype'].includes(attachment.measurementPhotoId)
      ) {
        const key = `ref:${attachment.measurementPhotoId}`;
        if (!seen.has(key)) {
          seen.add(key);
          out.push({
            id: attachment.id,
            measurementPhotoId: attachment.measurementPhotoId,
            dataUrl: '',
            fileName: attachment.fileName || 'foto.jpg',
            addedAt: attachment.addedAt || new Date(0).toISOString(),
          });
        }
        if (out.length >= 6) return out;
        continue;
      }
      if (!isSafeImageDataUrl(dataUrl)) continue;
      const dedupe = dataUrl || String(attachment.id || '');
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      out.push({
        id:
          typeof attachment.id === 'string' && attachment.id
            ? attachment.id
            : `att_migrated_${out.length + 1}`,
        dataUrl,
        fileName:
          typeof attachment.fileName === 'string' && attachment.fileName
            ? attachment.fileName
            : 'foto.jpg',
        addedAt:
          typeof attachment.addedAt === 'string' && attachment.addedAt
            ? attachment.addedAt
            : new Date(0).toISOString(),
      });
      if (out.length >= 6) return out;
    }
  }
  return out;
}

/**
 * Agrupa aliases antes de escolher o vencedor. Nenhuma entrada preenchida é
 * descartada só porque a chave canônica também existe.
 * @param {Record<string, { id?: string }>} measures
 * @returns {{
 *   measures: Record<string, object>,
 *   conflicts: { canonicalId: string, sourceIds: string[], selectedSourceId: string }[],
 *   changed: boolean,
 * }}
 */
export function migrateMeasureIdsDetailed(measures) {
  if (!measures || typeof measures !== 'object') {
    return { measures: {}, conflicts: [], changed: false };
  }
  const groups = new Map();
  for (const [sourceId, rawEntry] of Object.entries(measures)) {
    if (!rawEntry || typeof rawEntry !== 'object') continue;
    const canonicalId = resolveCanonicalMeasureId(sourceId);
    const list = groups.get(canonicalId) || [];
    list.push({ sourceId, entry: rawEntry });
    groups.set(canonicalId, list);
  }

  const migrated = {};
  const conflicts = [];
  let changed = false;
  for (const [canonicalId, candidates] of groups) {
    const ranked = [...candidates].sort((a, b) => {
      const completeness = entryCompleteness(b.entry) - entryCompleteness(a.entry);
      if (completeness) return completeness;
      const recency = updatedTime(b.entry) - updatedTime(a.entry);
      if (recency) return recency;
      if (a.sourceId === canonicalId && b.sourceId !== canonicalId) return -1;
      if (b.sourceId === canonicalId && a.sourceId !== canonicalId) return 1;
      return a.sourceId.localeCompare(b.sourceId);
    });
    const selected = ranked[0];
    const entriesInPriority = ranked.map((candidate) => candidate.entry);
    const notes = mergeNotes(entriesInPriority);
    const attachments = mergeSafeAttachments(entriesInPriority);
    const winner = {
      ...selected.entry,
      id: canonicalId,
      notes,
      attachments,
    };
    if (!(
      typeof (/** @type {any} */ (winner).designMm) === 'number' &&
      Number.isFinite(/** @type {any} */ (winner).designMm)
    )) {
      const donor = entriesInPriority.find(
        (e) =>
          typeof (/** @type {any} */ (e)?.designMm) === 'number' &&
          Number.isFinite(/** @type {any} */ (e).designMm)
      );
      if (donor) {
        /** @type {any} */ (winner).designMm = /** @type {any} */ (donor).designMm;
      }
    }
    migrated[canonicalId] = winner;
    if (
      candidates.length > 1 ||
      selected.sourceId !== canonicalId ||
      selected.entry.id !== canonicalId
    ) {
      changed = true;
    }
    if (candidates.length > 1) {
      conflicts.push({
        canonicalId,
        sourceIds: candidates.map((candidate) => candidate.sourceId),
        selectedSourceId: selected.sourceId,
      });
    }
  }
  return { measures: migrated, conflicts, changed };
}

/**
 * @param {Record<string, { id?: string }>} measures
 * @returns {Record<string, object>}
 */
export function migrateMeasureIds(measures) {
  return migrateMeasureIdsDetailed(measures).measures;
}

export function isCustomMeasureId(id) {
  return typeof id === 'string' && /^custom_\d+$/.test(id);
}

const CUSTOM_MEASURE_COUNT = 10;

export function customMeasureIds() {
  return Array.from({ length: CUSTOM_MEASURE_COUNT }, (_, i) => `custom_${i + 1}`);
}

/**
 * X local pode ficar à esquerda da pedra; Z negativo indica embutimento/recuo
 * em relação ao plano de referência; desvios geométricos (prumo, planicidade,
 * nível) aceitam sinal (+ avanço ao ambiente / - recuo).
 * Larguras, alturas e profundidades de vão/obstáculo continuam sem valores negativos.
 * @param {string} id
 */
export function allowsSignedMeasure(id) {
  if (typeof id !== 'string') return false;
  if (/_sink_[a-z_]+_[1-9]\d*_(?:[a-z_]+_)?[xz]$/.test(id)) return true;
  if (/(?:^|::|_)flatness_\d+(?:_\d+)?$/.test(id)) return true;
  if (
    /^wall_plumb_\d+_delta_x$/.test(id) ||
    /^pro_wall_\d+_plumb_delta(?:_x)?$/.test(id) ||
    /^target_[A-Za-z0-9_-]+(?:::|_)plumb$/.test(id)
  ) {
    return true;
  }
  if (/(?:^|::|_)support_level$/.test(id) || /^level_/.test(id)) return true;
  return false;
}
