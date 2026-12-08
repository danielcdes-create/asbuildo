// @ts-check
/**
 * Zonas de projeto (F4) — amarra medidas as-built a uma intervenção pretendida
 * e devolve números de execução (vão controlante, calço, desconto de prumo, folgas).
 *
 * Domínio puro: sem DOM, sem localStorage, sem import de app/ui.
 */

import { buildSpatialElements, sharedWallContacts } from './spatialElements.js';
import { roundMm } from './consensus.js';
import { publishableMeasure, withPublicationMeasures } from './measureAvailability.js';
import { computeWallPlumb, computeFloorLevelness } from './plumb.js';
import { activeSurveyProject, isFocusedProject } from './surveyProjects.js';
import { criticalTreatmentSize } from './openingControl.js';
import { isStepActive } from './profiles.js';
import { resolveFaceDrop, resolveFaceHeight, resolveMm } from './proSequence.js';
import {
  normalizeCeilingPanels,
  normalizeWallSegments,
  resolveCeilingPanelDrop,
  resolveCeilingPanelFreeHeight,
  resolveHostFreeHeight,
  resolveMultiFaceFreeHeight,
} from './spatialLayout.js';

/**
 * @typedef {'cabinet'|'curtain'|'ceiling'|'generic'} PlanningZoneKind
 *
 * @typedef {object} ZoneClearances
 * @property {number} sideMm
 * @property {number} topMm
 * @property {number} backMm
 * @property {number} [floorClearanceMm]  cortina: folga do piso
 * @property {number} [minFinalHeightMm]  teto: limite de atenção (pé-direito final)
 * @property {number} [dropMm]            rebaixo declarado (quando não há medida de queda)
 *
 * @typedef {object} PlanningZone
 * @property {string} id
 * @property {PlanningZoneKind} kind
 * @property {string} label
 * @property {string[]} widthIds
 * @property {string[]} heightIds
 * @property {string[]} depthIds
 * @property {string|null} plumbRef
 * @property {string|null} floorPairRef
 * @property {string[]} obstacleIds
 * @property {string|null} [hostFaceId]  parede Pro (`prow_N`) — envelope da intervenção
 * @property {string|null} [hostOpeningId]  abertura Pro (`proo_*`) hospedada na face
 * @property {string[]} [hostFaceIds]
 * @property {string[]} [hostOpeningIds]
 * @property {string|null} [hostSegmentId]
 * @property {string|null} [hostPanelId]
 * @property {string|null} [sectorId]
 * @property {ZoneClearances} clearances
 * @property {string} notes
 * @property {string|null} [projectId]
 * @property {string|null} [updatedAt]
 *
 * @typedef {object} ZoneWarning
 * @property {string} code
 * @property {'info'|'warn'} severity
 * @property {string} message
 *
 * @typedef {object} ZoneFit
 * @property {number|null} controllingWidthMm
 * @property {number|null} controllingHeightMm
 * @property {number|null} controllingDepthMm
 * @property {number|null} widthSpreadMm
 * @property {number|null} plumbLossMm
 * @property {number|null} floorShimMm
 * @property {{ widthMm: number|null, heightMm: number|null, depthMm: number|null, trackWidthMm?: number|null, dropMm?: number|null, finalCeilingHeightMm?: number|null, usableCabinetHeightMm?: number|null }} recommended
 * @property {ZoneWarning[]} warnings
 * @property {{
 *   hostFaceId: string|null,
 *   hostOpeningId: string|null,
 *   sillId: string|null,
 *   lintelId: string|null,
 *   dropId: string|null,
 *   envelopeWidthIds: string[],
 *   envelopeHeightIds: string[],
 *   freeHeightMm: number|null,
 *   heightOrigin: 'local'|'inherited'|'incomplete'|null,
 * } | null} [host]
 * @property {boolean} [executable]
 */

/** Folgas padrão por tipo (mm). Tudo configurável via zone.clearances / opts. */
export const DEFAULT_CLEARANCES = Object.freeze({
  cabinet: Object.freeze({ sideMm: 5, topMm: 10, backMm: 5 }),
  curtain: Object.freeze({ sideMm: 150, topMm: 0, backMm: 50, floorClearanceMm: 15 }),
  ceiling: Object.freeze({ sideMm: 0, topMm: 0, backMm: 0, minFinalHeightMm: 2400, dropMm: 0 }),
  generic: Object.freeze({ sideMm: 0, topMm: 0, backMm: 0 }),
});

/** Acima deste spread entre larguras ⇒ aviso de painel de arremate. */
export const WIDTH_SPREAD_WARN_MM = 10;

const KINDS = new Set(['cabinet', 'curtain', 'ceiling', 'generic']);

const ZONE_OPENING_KIND_LABELS = Object.freeze({
  door: 'Porta',
  window: 'Janela',
  niche: 'Nicho',
  curtain: 'Cortina/persiana',
  sink: 'Pia/tanque',
  counter: 'Bancada',
  outlet: 'Tomada',
  switch: 'Interruptor',
  water_point: 'Ponto hidráulico',
  gas_point: 'Ponto de gás',
  drain: 'Esgoto/ralo',
  ac_unit: 'Ar-condicionado',
  electrical_panel: 'Quadro elétrico',
  shaft: 'Shaft',
  pillar: 'Pilar',
  beam: 'Viga',
});

/**
 * Converte IDs internos (`prow_1`, `proo_window_1`, `pro_wall_1_ceiling_drop_depth`, etc.)
 * em rótulos legíveis para relatórios e avisos de intervenções (F-04).
 * @param {string|null|undefined} rawId
 * @returns {string}
 */
export function humanizeZoneRefId(rawId) {
  const id = typeof rawId === 'string' ? rawId.trim() : '';
  if (!id) return '';
  if (id === 'pro_ceiling_height_default' || id === 'ceiling_height') return 'Pé-direito padrão';
  const prow = id.match(/^prow_(\d+)$/);
  if (prow) return `Parede ${prow[1]}`;
  const proo = id.match(/^proo_([a-z_]+)_(\d+)$/);
  if (proo) {
    const kind = ZONE_OPENING_KIND_LABELS[proo[1]] || proo[1].replace(/_/g, ' ');
    return `${kind} ${proo[2]}`;
  }
  const proWallDrop = id.match(/^pro_wall_(\d+)_ceiling_drop_([a-z0-9_]+)$/);
  if (proWallDrop) {
    const subMap = {
      depth: 'queda do gesso',
      projection: 'profundidade do gesso',
      start: 'início do gesso',
      end: 'fim do gesso',
    };
    const sub =
      subMap[/** @type {keyof typeof subMap} */ (proWallDrop[2])] ||
      proWallDrop[2].replace(/^underside_corner_(\d+)$/, 'canto inferior $1').replace(/_/g, ' ');
    return `${sub} (Parede ${proWallDrop[1]})`;
  }
  const proWallField = id.match(/^pro_wall_(\d+)_([a-z0-9_]+)$/);
  if (proWallField) {
    const fieldMap = {
      length: 'comprimento',
      height: 'pé-direito',
      baseboard_height: 'altura do rodapé',
      plumb_delta: 'desaprumo',
      plumb_height: 'altura de prumo',
    };
    const field =
      fieldMap[/** @type {keyof typeof fieldMap} */ (proWallField[2])] ||
      proWallField[2].replace(/_/g, ' ');
    return `Parede ${proWallField[1]} (${field})`;
  }
  const proOpeningField = id.match(
    /^pro_(door|window|niche|curtain|sink|counter|outlet|switch|water_point|gas_point|drain|ac_unit|electrical_panel|shaft|pillar|beam)_(\d+)(?:_([a-z0-9_]+))?$/
  );
  if (proOpeningField) {
    const kind = ZONE_OPENING_KIND_LABELS[proOpeningField[1]] || proOpeningField[1];
    const sub = proOpeningField[3];
    if (!sub) return `${kind} ${proOpeningField[2]}`;
    const subMap = {
      sill: 'peitoril',
      sill_height: 'peitoril',
      opening_height: 'altura do vão',
      height: 'altura',
      opening_width: 'largura do vão',
      width: 'largura',
      offset: 'posição desde o canto',
      top_gap: 'topo até teto/gesso',
      depth_clearance: 'folga de profundidade',
      thickness: 'espessura',
    };
    const subLabel = subMap[/** @type {keyof typeof subMap} */ (sub)] || sub.replace(/_/g, ' ');
    return `${subLabel} (${kind} ${proOpeningField[2]})`;
  }
  const classicWall = id.match(/^wall_(\d+)_length$/);
  if (classicWall) return `Parede ${classicWall[1]} (comprimento)`;
  const classicOutlet = id.match(/^outlet_(\d+)_height$/);
  if (classicOutlet) return `Tomada ${classicOutlet[1]} (altura)`;
  const classicPlumb = id.match(/^wall_plumb_(\d+)/);
  if (classicPlumb) return `Desaprumo ${classicPlumb[1]}`;
  const classicFloor = id.match(/^floor_level_(\d+)/);
  if (classicFloor) return `Par de piso ${classicFloor[1]}`;
  const pan = id.match(/^pan_(\d+)$/);
  if (pan) return `Pano de forro ${pan[1]}`;
  return id;
}

/**
 * @param {unknown} n
 * @param {number} [fallback=0]
 * @returns {number}
 */
function nonNegMm(n, fallback = 0) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback;
  return n < 0 ? 0 : n;
}

/**
 * @param {unknown} arr
 * @returns {string[]}
 */
function stringIdList(arr) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  const seen = new Set();
  for (const x of arr) {
    if (typeof x !== 'string') continue;
    const id = x.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * @param {unknown} raw
 * @returns {string|null}
 */
function optionalId(raw) {
  if (typeof raw !== 'string') return null;
  const id = raw.trim();
  return id || null;
}

/**
 * @param {string[]} ids
 * @returns {string[]}
 */
function uniqueIds(ids) {
  const seen = new Set();
  /** @type {string[]} */
  const out = [];
  for (const id of ids) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * @param {Partial<PlanningZone>|PlanningZone|null|undefined} zone
 * @returns {string[]}
 */
export function listZoneHostFaceIds(zone) {
  if (!zone || typeof zone !== 'object') return [];
  return uniqueIds(
    [optionalId(zone.hostFaceId), ...stringIdList(zone.hostFaceIds)].filter(
      /** @type {(id: string|null) => id is string} */ ((id) => Boolean(id))
    )
  );
}

/**
 * @param {Partial<PlanningZone>|PlanningZone|null|undefined} zone
 * @returns {string[]}
 */
export function listZoneHostOpeningIds(zone) {
  if (!zone || typeof zone !== 'object') return [];
  return uniqueIds(
    [optionalId(zone.hostOpeningId), ...stringIdList(zone.hostOpeningIds)].filter(
      /** @type {(id: string|null) => id is string} */ ((id) => Boolean(id))
    )
  );
}

/**
 * Ancora uma intervenção (zona) numa face e/ou abertura do envelope.
 * Não cria cômodo: a zona consome as cotas do hospedeiro.
 * @param {Partial<PlanningZone>|PlanningZone} zone
 * @param {{
 *   hostFaceId?: string|null,
 *   hostOpeningId?: string|null,
 *   hostFaceIds?: string[],
 *   hostOpeningIds?: string[],
 *   hostSegmentId?: string|null,
 *   hostPanelId?: string|null,
 *   sectorId?: string|null,
 * }} [host]
 * @returns {PlanningZone}
 */
export function bindInterventionToHost(zone, host = {}) {
  const faceIds = uniqueIds(
    [
      ...(host.hostFaceIds || []),
      host.hostFaceId,
      ...(zone.hostFaceIds || []),
      zone.hostFaceId,
    ].filter(/** @type {(id: unknown) => id is string} */ ((id) => typeof id === 'string' && id))
  );
  const openingIds = uniqueIds(
    [
      ...(host.hostOpeningIds || []),
      host.hostOpeningId,
      ...(zone.hostOpeningIds || []),
      zone.hostOpeningId,
    ].filter(/** @type {(id: unknown) => id is string} */ ((id) => typeof id === 'string' && id))
  );
  return createPlanningZone({
    ...zone,
    hostFaceId: faceIds[0] || null,
    hostOpeningId: openingIds[0] || null,
    hostFaceIds: faceIds,
    hostOpeningIds: openingIds,
    hostSegmentId: host.hostSegmentId ?? zone.hostSegmentId ?? null,
    hostPanelId: host.hostPanelId ?? zone.hostPanelId ?? null,
    sectorId: host.sectorId ?? zone.sectorId ?? null,
  });
}

/**
 * Envelope profissional só existe quando há parede no percurso.
 * Sessão sem parede — inclusive um Medir antigo já normalizado para
 * Profissional — não passa a exigir âncora (NT-IA-002 §6).
 * @param {SessionLike|null|undefined} session
 * @returns {boolean}
 */
export function sessionHasProEnvelope(session) {
  if (isFocusedProject(/** @type {any} */ (session))) return false;
  const seq = Array.isArray(session?.proSequence) ? session.proSequence : [];
  return seq.some((it) => it && it.kind === 'wall');
}

/**
 * No Profissional, armário/gesso exigem face; persiana/cortina exigem vão.
 * @param {SessionLike|null|undefined} session
 * @param {Partial<PlanningZone>|null|undefined} zone
 * @returns {boolean}
 */
export function interventionMissingRequiredAnchor(session, zone) {
  if (!sessionHasProEnvelope(session) || !zone || typeof zone !== 'object') return false;
  const kind = zone.kind;
  if (kind === 'cabinet' || kind === 'ceiling') {
    const faces = listZoneHostFaceIds(zone);
    const panel = optionalId(zone.hostPanelId);
    if (!faces.length && !panel) return true;
  }
  if (kind === 'curtain') {
    if (!listZoneHostOpeningIds(zone).length) return true;
  }
  return false;
}

/**
 * Intervenção completa o bastante para exporto de execução (NT-IA-002 §3.3).
 * @param {SessionLike|null|undefined} session
 * @param {Partial<PlanningZone>|null|undefined} zone
 * @returns {boolean}
 */
export function isInterventionExecutable(session, zone) {
  if (!zone || typeof zone !== 'object') return false;
  if (interventionMissingRequiredAnchor(session, zone)) return false;
  const fit = computeZoneFit(session, zone);
  const blocking = new Set([
    'host_missing',
    'host_anchor_required',
    'host_height_incomplete',
    'host_drop_incomplete',
    'host_free_height_incomplete',
  ]);
  return !fit.warnings.some((w) => blocking.has(w.code));
}

/**
 * Filtra zonas de projeto que pertencem ao escopo ativo (`whole` vs projeto focado `target_<id>::*`),
 * evitando vazamento de zonas do cômodo para projetos focados e vice-versa.
 * @param {SessionLike|null|undefined} session
 * @param {unknown} [zones]
 * @returns {PlanningZone[]}
 */
export function planningZonesForActiveScope(session, zones = session?.planningZones) {
  const list = normalizePlanningZones(zones);
  if (!session) return list;
  const activeProj = activeSurveyProject(/** @type {any} */ (session));
  const isFocused = Boolean(activeProj && activeProj.kind !== 'room' && activeProj.id !== 'whole');
  const activeProjId = activeProj?.id || 'whole';
  return list.filter((z) => planningZoneMatchesProjectScope(z, activeProjId, isFocused));
}

/**
 * Zonas que podem ir ao exporto de execução (NT-IA-002 §3.3).
 * @param {SessionLike|null|undefined} session
 * @param {unknown} [zones]
 * @returns {PlanningZone[]}
 */
export function executablePlanningZones(session, zones) {
  return planningZonesForActiveScope(session, zones).filter((z) =>
    isInterventionExecutable(session, z)
  );
}

/**
 * @param {SessionLike|null|undefined} session
 * @returns {{ walls: any[], openings: any[] }}
 */
function proEnvelope(session) {
  const seq = Array.isArray(session?.proSequence) ? session.proSequence : [];
  /** @type {any[]} */
  const walls = [];
  /** @type {any[]} */
  const openings = [];
  for (const it of seq) {
    if (!it || typeof it !== 'object') continue;
    if (it.kind === 'wall') walls.push(it);
    else if (it.kind === 'opening') openings.push(it);
  }
  return { walls, openings };
}

/**
 * Ids de medida do envelope hospedeiro — peitoril/padieira/vão/altura/queda
 * da face ou abertura Pro, nunca `window_N_*` / `ceiling_drop_N_*` do cômodo.
 * @param {SessionLike|null|undefined} session
 * @param {Partial<PlanningZone>|null|undefined} zone
 * @returns {{
 *   widthIds: string[],
 *   heightIds: string[],
 *   depthIds: string[],
 *   sillId: string|null,
 *   lintelId: string|null,
 *   dropId: string|null,
 *   hostWall: any,
 *   hostOpening: any,
 * }}
 */
export function envelopeMeasureIdsForZone(session, zone) {
  const empty = {
    widthIds: /** @type {string[]} */ ([]),
    heightIds: /** @type {string[]} */ ([]),
    depthIds: /** @type {string[]} */ ([]),
    sillId: /** @type {string|null} */ (null),
    lintelId: /** @type {string|null} */ (null),
    dropId: /** @type {string|null} */ (null),
    hostWall: /** @type {any} */ (null),
    hostOpening: /** @type {any} */ (null),
  };
  if (!zone || typeof zone !== 'object') return empty;
  const { walls, openings } = proEnvelope(session);
  const faceIds = listZoneHostFaceIds(zone);
  const openingIds = listZoneHostOpeningIds(zone);
  const hostOpenings = openingIds.map((id) => openings.find((o) => o.id === id)).filter(Boolean);
  const hostOpening = hostOpenings[0] || null;
  const wallIdsFromOpenings = hostOpenings
    .map((o) => (o && typeof o.hostWallId === 'string' ? o.hostWallId : null))
    .filter(Boolean);
  const allFaceIds = uniqueIds([...faceIds, ...wallIdsFromOpenings]);
  const hostWalls = allFaceIds.map((id) => walls.find((w) => w.id === id)).filter(Boolean);
  const hostWall = hostWalls[0] || null;

  /** @type {string[]} */
  const widthIds = [];
  /** @type {string[]} */
  const heightIds = [];
  /** @type {string[]} */
  const depthIds = [];
  /** @type {string|null} */
  let sillId = null;
  /** @type {string|null} */
  let lintelId = null;
  /** @type {string|null} */
  let dropId = null;

  for (const op of hostOpenings) {
    const dims =
      op.dimMeasureIds && typeof op.dimMeasureIds === 'object'
        ? /** @type {Record<string, string>} */ (op.dimMeasureIds)
        : {};
    const widthFromOpening = dims.width || dims.opening_width || null;
    const heightFromOpening = dims.height || dims.opening_height || dims.drop_height || null;
    if (widthFromOpening) widthIds.push(widthFromOpening);
    if (heightFromOpening) heightIds.push(heightFromOpening);
    if (!sillId && dims.sill_height) sillId = dims.sill_height;
    if (!lintelId && (dims.opening_height || dims.height)) {
      lintelId = dims.opening_height || dims.height;
    }
    const depthFromOpening = dims.thickness || dims.depth_clearance || null;
    if (depthFromOpening) depthIds.push(depthFromOpening);
  }
  if (!hostOpenings.length) {
    for (const w of hostWalls) {
      if (typeof w.lengthMeasureId === 'string') widthIds.push(w.lengthMeasureId);
    }
  }
  const panelId = optionalId(zone.hostPanelId);
  const panel = panelId
    ? normalizeCeilingPanels(session?.ceilingPanels).find((p) => p.id === panelId) || null
    : null;
  if (panel) {
    widthIds.push(panel.planLengthMeasureId, panel.planWidthMeasureId);
    if (panel.dropMeasureId) dropId = panel.dropMeasureId;
  }

  if (hostWall && !panel) {
    const dropRes = resolveFaceDrop(
      /** @type {import('./session.js').Session} */ (session),
      /** @type {import('./proSequence.js').ProWallItem} */ (hostWall)
    );
    dropId = dropRes.measureId;
    if (!hostOpening) {
      const heightRes = resolveFaceHeight(
        /** @type {import('./session.js').Session} */ (session),
        /** @type {import('./proSequence.js').ProWallItem} */ (hostWall)
      );
      if (heightRes.origin !== 'incomplete' && heightRes.measureId) {
        if (!heightIds.includes(heightRes.measureId)) heightIds.push(heightRes.measureId);
      }
    }
  }

  return {
    widthIds: uniqueIds(widthIds),
    heightIds: uniqueIds(heightIds),
    depthIds: uniqueIds(depthIds),
    sillId,
    lintelId,
    dropId,
    hostWall,
    hostOpening,
  };
}

/**
 * @param {unknown} raw
 * @param {PlanningZoneKind} kind
 * @returns {ZoneClearances}
 */
function normalizeClearances(raw, kind) {
  const base = DEFAULT_CLEARANCES[kind] || DEFAULT_CLEARANCES.generic;
  const src = raw && typeof raw === 'object' ? /** @type {Record<string, unknown>} */ (raw) : {};
  /** @type {ZoneClearances} */
  const out = {
    sideMm: nonNegMm(src.sideMm, base.sideMm),
    topMm: nonNegMm(src.topMm, base.topMm),
    backMm: nonNegMm(src.backMm, base.backMm),
  };
  if (kind === 'curtain' || 'floorClearanceMm' in base || 'floorClearanceMm' in src) {
    out.floorClearanceMm = nonNegMm(
      src.floorClearanceMm,
      /** @type {{ floorClearanceMm?: number }} */ (base).floorClearanceMm ?? 15
    );
  }
  if (kind === 'ceiling' || 'minFinalHeightMm' in base || 'minFinalHeightMm' in src) {
    out.minFinalHeightMm = nonNegMm(
      src.minFinalHeightMm,
      /** @type {{ minFinalHeightMm?: number }} */ (base).minFinalHeightMm ?? 2400
    );
    out.dropMm = nonNegMm(src.dropMm, /** @type {{ dropMm?: number }} */ (base).dropMm ?? 0);
  }
  return out;
}

/**
 * @param {Partial<PlanningZone> & { kind?: string, label?: string }} [opts]
 * @returns {PlanningZone}
 */
export function createPlanningZone(opts = {}) {
  const kindRaw = typeof opts.kind === 'string' ? opts.kind : 'generic';
  /** @type {PlanningZoneKind} */
  const kind = KINDS.has(kindRaw) ? /** @type {PlanningZoneKind} */ (kindRaw) : 'generic';
  const id =
    typeof opts.id === 'string' && opts.id.trim()
      ? opts.id.trim()
      : `zone_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  return {
    id,
    kind,
    label: typeof opts.label === 'string' ? opts.label.trim() : '',
    widthIds: stringIdList(opts.widthIds),
    heightIds: stringIdList(opts.heightIds),
    depthIds: stringIdList(opts.depthIds),
    plumbRef:
      typeof opts.plumbRef === 'string' && opts.plumbRef.trim() ? opts.plumbRef.trim() : null,
    floorPairRef:
      typeof opts.floorPairRef === 'string' && opts.floorPairRef.trim()
        ? opts.floorPairRef.trim()
        : null,
    obstacleIds: stringIdList(opts.obstacleIds),
    hostFaceId: optionalId(opts.hostFaceId),
    hostOpeningId: optionalId(opts.hostOpeningId),
    hostFaceIds: (() => {
      const listed = stringIdList(opts.hostFaceIds);
      if (listed.length) return listed;
      const primary = optionalId(opts.hostFaceId);
      return primary ? [primary] : [];
    })(),
    hostOpeningIds: (() => {
      const listed = stringIdList(opts.hostOpeningIds);
      if (listed.length) return listed;
      const primary = optionalId(opts.hostOpeningId);
      return primary ? [primary] : [];
    })(),
    hostSegmentId: optionalId(opts.hostSegmentId),
    hostPanelId: optionalId(opts.hostPanelId),
    sectorId: optionalId(opts.sectorId),
    ...(typeof opts.projectId === 'string' && opts.projectId.trim()
      ? { projectId: opts.projectId.trim() }
      : {}),
    clearances: normalizeClearances(opts.clearances, kind),
    notes: typeof opts.notes === 'string' ? opts.notes : '',
    updatedAt:
      typeof opts.updatedAt === 'string' && opts.updatedAt.trim()
        ? opts.updatedAt.trim()
        : new Date().toISOString(),
  };
}

/**
 * Normaliza lista de zonas (ids únicos, campos tipados). Não remove refs órfãs
 * — isso é papel de audit.js (zone_orphan_measure).
 * @param {unknown} raw
 * @returns {PlanningZone[]}
 */
export function normalizePlanningZones(raw) {
  if (!Array.isArray(raw)) return [];
  /** @type {PlanningZone[]} */
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const z = createPlanningZone(/** @type {Partial<PlanningZone>} */ (item));
    if (seen.has(z.id)) continue;
    seen.add(z.id);
    out.push(z);
  }
  return out;
}

/**
 * Normaliza lista de IDs de zonas explicitamente removidas.
 * @param {unknown} raw
 * @returns {string[]}
 */
export function normalizePlanningZoneRemovedIds(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

import {
  invalidateFrozenDocument,
  ownerProjectIdForMeasureId,
  planningZoneMatchesProjectScope,
} from './documentState.js';

/**
 * @param {Partial<PlanningZone>|null|undefined} z
 * @param {any} session
 * @returns {string}
 */
export function ownerProjectIdForPlanningZone(z, session) {
  if (!z || typeof z !== 'object') return session?.activeProjectId || 'whole';
  if (typeof z.projectId === 'string' && z.projectId.trim()) return z.projectId.trim();
  const refs = [
    ...(Array.isArray(z.widthIds) ? z.widthIds : []),
    ...(Array.isArray(z.heightIds) ? z.heightIds : []),
    ...(Array.isArray(z.depthIds) ? z.depthIds : []),
    ...(Array.isArray(z.obstacleIds) ? z.obstacleIds : []),
    ...(typeof z.plumbRef === 'string' && z.plumbRef.trim() ? [z.plumbRef.trim()] : []),
    ...(typeof z.floorPairRef === 'string' && z.floorPairRef.trim() ? [z.floorPairRef.trim()] : []),
  ].filter((r) => typeof r === 'string' && r.trim());
  for (const r of refs) {
    const owner = ownerProjectIdForMeasureId(r, session);
    if (owner && owner !== 'whole') return owner;
  }
  return 'whole';
}

/**
 * Remove uma zona pelo ID e registra tombstone local/remota para reconciliação.
 * @template {{ planningZones?: PlanningZone[], planningZoneRemovedIds?: string[] }} T
 * @param {T} session
 * @param {string} zoneId
 * @returns {T}
 */
export function removePlanningZone(session, zoneId) {
  const cleanId = typeof zoneId === 'string' ? zoneId.trim() : '';
  const prevZones = normalizePlanningZones(session?.planningZones);
  const removedZone = prevZones.find((z) => z.id === cleanId) || null;
  const nextZones = prevZones.filter((z) => z.id !== cleanId);
  const removed = normalizePlanningZoneRemovedIds([
    ...(session?.planningZoneRemovedIds || []),
    ...(cleanId ? [cleanId] : []),
  ]);
  const next = /** @type {any} */ ({
    ...session,
    planningZones: nextZones,
    planningZoneRemovedIds: removed,
  });
  if (prevZones.length === nextZones.length) return /** @type {T} */ (next);
  const ownerProjId = removedZone ? ownerProjectIdForPlanningZone(removedZone, session) : undefined;
  return /** @type {T} */ (
    /** @type {unknown} */ (
      invalidateFrozenDocument(next, 'planning_zone_removed', { projectId: ownerProjId })
    )
  );
}

/**
 * União multi-aba por id. Mesmo id ⇒ vence updatedAt mais recente.
 * @param {PlanningZone[]|null|undefined} a
 * @param {PlanningZone[]|null|undefined} b
 * @param {Iterable<string>|null|undefined} [removedIds]
 * @returns {PlanningZone[]}
 */
export function unionPlanningZones(a, b, removedIds = null) {
  const removed = removedIds ? new Set(removedIds) : null;
  /** @type {Map<string, PlanningZone>} */
  const map = new Map();
  for (const z of [...(a || []), ...(b || [])]) {
    if (!z || typeof z !== 'object' || !z.id) continue;
    if (removed && removed.has(z.id)) continue;
    const prev = map.get(z.id);
    if (!prev) {
      map.set(z.id, z);
      continue;
    }
    const ta = Date.parse(prev.updatedAt || '') || 0;
    const tb = Date.parse(z.updatedAt || '') || 0;
    map.set(z.id, tb >= ta ? z : prev);
  }
  return [...map.values()];
}

/**
 * @typedef {{
 *   measures?: Record<string, any>,
 *   surveyScope?: any,
 *   planningZones?: any,
 *   proSequence?: any,
 *   guideViewMode?: string,
 *   ceilingPanels?: any,
 * }} SessionLike
 */

/**
 * safeMm de uma medida; null se N/A, recoleta sem valor, ou ausente.
 * @param {any} m
 * @returns {number|null}
 */
function measureSafeMm(m) {
  if (!m || typeof m !== 'object') return null;
  if (m.notApplicable || m.status === 'absent') return null;
  if (m.needsRecollect || m.status === 'recollect' || m.measureLater || m.status === 'later') {
    return null;
  }
  const caps = [m.safeMm, m.minMm, m.asBuiltMm, m.reading1, m.reading2, m.reading3].filter(
    (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0
  );
  if (caps.length) return Math.min(...caps);
  return null;
}

/**
 * @param {SessionLike|null|undefined} session
 * @param {string[]} ids
 * @returns {number[]}
 */
function collectSafeValues(session, ids) {
  const measures =
    session?.measures && typeof session.measures === 'object' ? session.measures : {};
  /** @type {number[]} */
  const vals = [];
  for (const id of ids || []) {
    const v = measureSafeMm(measures[id]);
    if (v != null) vals.push(v);
  }
  return vals;
}

function measureMaxAbsMm(m) {
  if (!m || typeof m !== 'object') return null;
  if (m.notApplicable || m.status === 'absent') return null;
  if (m.needsRecollect || m.status === 'recollect' || m.measureLater || m.status === 'later') {
    return null;
  }
  const vals = [m.maxMm, m.minMm, m.asBuiltMm, m.reading1, m.reading2, m.reading3].filter(
    (v) => typeof v === 'number' && Number.isFinite(v)
  );
  if (!vals.length) return null;
  let best = vals[0];
  for (const v of vals) {
    if (Math.abs(v) > Math.abs(best)) best = v;
  }
  return best;
}

/**
 * Resolve wall_plumb_N a partir de plumbRef ('wall_plumb_1' ou id de Δx).
 * @param {SessionLike|null|undefined} session
 * @param {string|null} plumbRef
 * @returns {{ deltaXMm: number, heightMm: number }|null}
 */
function resolvePlumb(session, plumbRef) {
  if (!plumbRef || typeof plumbRef !== 'string') return null;
  const proMatch = plumbRef.match(/^pro_wall_(\d+)_plumb(?:_delta_x|_height)?$/);
  if (proMatch) {
    const n = Number(proMatch[1]);
    const dx = publishableMeasure(session, `pro_wall_${n}_plumb_delta_x`);
    const H = publishableMeasure(session, `pro_wall_${n}_plumb_height`);
    const dxMm = measureMaxAbsMm(dx);
    const hMm = measureSafeMm(H);
    if (dxMm == null || hMm == null || hMm <= 0) return null;
    return { deltaXMm: dxMm, heightMm: hMm };
  }
  const targetMatch = plumbRef.match(/^(target_[A-Za-z0-9_-]+(?:::|_))plumb$/);
  if (targetMatch) {
    const prefix = targetMatch[1];
    const dx = publishableMeasure(session, plumbRef);
    const dxMm = measureMaxAbsMm(dx);
    if (dxMm == null) return null;
    const spanFromMeta =
      typeof dx?.plumbBaseHeightMm === 'number' && dx.plumbBaseHeightMm > 0
        ? dx.plumbBaseHeightMm
        : typeof dx?.plumbEndHeightMm === 'number' &&
            typeof dx?.plumbStartHeightMm === 'number' &&
            dx.plumbEndHeightMm - dx.plumbStartHeightMm > 0
          ? dx.plumbEndHeightMm - dx.plumbStartHeightMm
          : null;
    const hVals = collectSafeValues(session, [
      `${prefix}height_1`,
      `${prefix}height_2`,
      `${prefix}height_3`,
      `${prefix}stone_underside_1`,
      `${prefix}stone_underside_2`,
    ]);
    const hMm = spanFromMeta ?? (hVals.length ? Math.min(...hVals) : null);
    if (hMm == null || hMm <= 0) return null;
    return { deltaXMm: dxMm, heightMm: hMm };
  }
  /** @type {number|null} */
  let n = null;
  const m1 = plumbRef.match(/^wall_plumb_(\d+)(?:_delta_x|_height)?$/);
  if (m1) n = Number(m1[1]);
  else if (/^\d+$/.test(plumbRef)) n = Number(plumbRef);
  if (n == null || !Number.isFinite(n)) return null;
  const dx = publishableMeasure(session, `wall_plumb_${n}_delta_x`);
  const H = publishableMeasure(session, `wall_plumb_${n}_height`);
  const dxMm = measureMaxAbsMm(dx);
  const hMm = measureSafeMm(H);
  if (dxMm == null || hMm == null || hMm <= 0) return null;
  return { deltaXMm: dxMm, heightMm: hMm };
}

/**
 * Resolve floor_level_N a partir de floorPairRef.
 * @param {SessionLike|null|undefined} session
 * @param {string|null} floorPairRef
 * @returns {{ h1Mm: number, h2Mm: number, lengthMm: number }|null}
 */
function resolveFloorPair(session, floorPairRef) {
  if (!floorPairRef || typeof floorPairRef !== 'string') return null;
  /** @type {number|null} */
  let n = null;
  const m1 = floorPairRef.match(/^floor_level_(\d+)(?:_h1|_h2|_L)?$/);
  if (m1) n = Number(m1[1]);
  else if (/^\d+$/.test(floorPairRef)) n = Number(floorPairRef);
  if (n == null || !Number.isFinite(n)) return null;
  const h1 = publishableMeasure(session, `floor_level_${n}_h1`);
  const h2 = publishableMeasure(session, `floor_level_${n}_h2`);
  const L = publishableMeasure(session, `floor_level_${n}_L`);
  const h1Mm =
    typeof h1?.asBuiltMm === 'number' && Number.isFinite(h1.asBuiltMm)
      ? h1.asBuiltMm
      : measureSafeMm(h1);
  const h2Mm =
    typeof h2?.asBuiltMm === 'number' && Number.isFinite(h2.asBuiltMm)
      ? h2.asBuiltMm
      : measureSafeMm(h2);
  const lengthMm = measureSafeMm(L);
  if (h1Mm == null || h2Mm == null || lengthMm == null || lengthMm <= 0) return null;
  return { h1Mm, h2Mm, lengthMm };
}

/**
 * Calcula fit da zona a partir de medidas já coletadas.
 * @param {SessionLike|null|undefined} session
 * @param {Partial<PlanningZone>|PlanningZone|null|undefined} zone
 * @param {{
 *   spreadWarnMm?: number,
 *   pieceHeightMm?: number|null,
 *   clearances?: Partial<ZoneClearances>,
 *   trackProjectionMm?: number|null,
 * }} [opts]
 * @returns {ZoneFit}
 */
export function computeZoneFit(session, zone, opts = {}) {
  session = withPublicationMeasures(session);
  /** @type {ZoneWarning[]} */
  const warnings = [];
  const kindRaw = zone && typeof zone.kind === 'string' ? zone.kind : 'generic';
  /** @type {PlanningZoneKind} */
  const kind = KINDS.has(kindRaw) ? /** @type {PlanningZoneKind} */ (kindRaw) : 'generic';

  const baseClear = normalizeClearances(
    {
      ...(zone?.clearances || {}),
      ...(opts.clearances || {}),
    },
    kind
  );
  // Rejeita folgas negativas (já normalizadas para 0) — avisa se o raw era negativo
  /** @type {Record<string, unknown>} */
  const rawClear = /** @type {any} */ (zone?.clearances) || {};
  for (const key of /** @type {const} */ (['sideMm', 'topMm', 'backMm'])) {
    const v = rawClear[key];
    if (typeof v === 'number' && Number.isFinite(v) && v < 0) {
      warnings.push({
        code: 'negative_clearance',
        severity: 'warn',
        message: `Folga ${key} negativa (${v} mm) ignorada — usando 0 mm.`,
      });
    }
  }

  const hosted = envelopeMeasureIdsForZone(session, zone);
  if (interventionMissingRequiredAnchor(session, zone)) {
    warnings.push({
      code: 'host_anchor_required',
      severity: 'warn',
      message:
        kind === 'curtain'
          ? 'Persiana/cortina exige um vão-anfitrião selecionado — sem âncora a intervenção fica incompleta.'
          : 'Armário/rebaixo exige uma parede-anfitriã selecionada — sem âncora a intervenção fica incompleta.',
    });
  }
  if (
    zone &&
    (listZoneHostFaceIds(zone).length ||
      listZoneHostOpeningIds(zone).length ||
      optionalId(zone.hostPanelId))
  ) {
    if (!hosted.hostWall && !hosted.hostOpening && !optionalId(zone.hostPanelId)) {
      warnings.push({
        code: 'host_missing',
        severity: 'warn',
        message:
          'Intervenção ancorada num hospedeiro que não está na sequência — a face/vão precisa existir no envelope.',
      });
    }
    if (hosted.hostWall && !hosted.hostOpening) {
      const heightRes = resolveFaceHeight(
        /** @type {import('./session.js').Session} */ (session),
        /** @type {import('./proSequence.js').ProWallItem} */ (hosted.hostWall)
      );
      if (heightRes.origin === 'incomplete') {
        warnings.push({
          code: 'host_height_incomplete',
          severity: 'warn',
          message:
            'Pé-direito desta face está incompleto (variação declarada sem medida local) — não usar o padrão do espaço.',
        });
      }
      const dropRes = resolveFaceDrop(
        /** @type {import('./session.js').Session} */ (session),
        /** @type {import('./proSequence.js').ProWallItem} */ (hosted.hostWall)
      );
      if (dropRes.origin === 'incomplete') {
        warnings.push({
          code: 'host_drop_incomplete',
          severity: 'warn',
          message: 'Rebaixo desta face está incompleto (variação declarada sem medida local).',
        });
      }
    }
  }
  const widthIds = uniqueIds([...hosted.widthIds, ...stringIdList(zone?.widthIds)]);
  const heightIds = uniqueIds([...hosted.heightIds, ...stringIdList(zone?.heightIds)]);
  const depthIds = uniqueIds([...hosted.depthIds, ...stringIdList(zone?.depthIds)]);

  const widthVals = collectSafeValues(session, widthIds);
  const heightVals = collectSafeValues(session, heightIds);
  const depthVals = collectSafeValues(session, depthIds);

  /** @type {number|null} */
  let controllingWidthMm = widthVals.length ? Math.min(...widthVals) : null;
  if (kind === 'curtain' && listZoneHostOpeningIds(zone).length > 1 && widthVals.length) {
    controllingWidthMm = widthVals.reduce((a, b) => a + b, 0);
  }
  /** @type {number|null} */
  let controllingHeightMm = heightVals.length ? Math.min(...heightVals) : null;
  /** @type {number|null} */
  const controllingDepthMm = depthVals.length ? Math.min(...depthVals) : null;

  /** @type {import('./proSequence.js').FaceFreeHeight|null} */
  let freeHeight = null;
  const { walls } = proEnvelope(session);
  const hostWalls = listZoneHostFaceIds(zone)
    .map((id) => walls.find((w) => w.id === id))
    .filter(Boolean);
  const panelId = optionalId(zone?.hostPanelId);
  const panel = panelId
    ? normalizeCeilingPanels(session?.ceilingPanels).find((p) => p.id === panelId) || null
    : null;
  const explicitHeightVals = collectSafeValues(session, stringIdList(zone?.heightIds));
  const conservativeEnvelope = { conservative: true };
  if (panel && (kind === 'ceiling' || kind === 'cabinet' || kind === 'generic')) {
    const panelWalls = panel.hostFaceIds
      .map((id) => walls.find((w) => w.id === id))
      .filter(Boolean);
    freeHeight = resolveCeilingPanelFreeHeight(
      /** @type {import('./session.js').Session} */ (session),
      panel,
      /** @type {import('./proSequence.js').ProWallItem[]} */ (panelWalls),
      conservativeEnvelope
    );
  } else if (hostWalls.length && (kind === 'cabinet' || kind === 'generic' || kind === 'ceiling')) {
    const segmentId = optionalId(zone?.hostSegmentId);
    if (segmentId && hostWalls[0]) {
      const segs = normalizeWallSegments(hostWalls[0].segments, hostWalls[0].order);
      const seg = segs.find((s) => s.id === segmentId) || null;
      freeHeight = resolveHostFreeHeight(
        /** @type {import('./session.js').Session} */ (session),
        /** @type {import('./proSequence.js').ProWallItem} */ (hostWalls[0]),
        seg,
        conservativeEnvelope
      );
    } else if (hostWalls.length > 1) {
      freeHeight = resolveMultiFaceFreeHeight(
        /** @type {import('./session.js').Session} */ (session),
        /** @type {import('./proSequence.js').ProWallItem[]} */ (hostWalls),
        conservativeEnvelope
      );
    } else {
      freeHeight = resolveHostFreeHeight(
        /** @type {import('./session.js').Session} */ (session),
        /** @type {import('./proSequence.js').ProWallItem} */ (hostWalls[0]),
        undefined,
        conservativeEnvelope
      );
    }
  }
  if (freeHeight && !panel && hostWalls.length) {
    const spatial = buildSpatialElements(/** @type {import('./session.js').Session} */ (session));
    let contacts = hostWalls
      .flatMap((w) => sharedWallContacts(spatial, w.id))
      .filter((c) => c.source.typeId === 'ceiling_drop');
    const segmentId = optionalId(zone?.hostSegmentId);
    if (segmentId && hostWalls[0]) {
      const segment = normalizeWallSegments(hostWalls[0].segments, hostWalls[0].order).find(
        (s) => s.id === segmentId
      );
      const start = segment
        ? resolveMm(
            /** @type {import('./session.js').Session} */ (session),
            segment.startOffsetMeasureId
          )
        : null;
      const length = segment
        ? resolveMm(
            /** @type {import('./session.js').Session} */ (session),
            segment.lengthMeasureId
          )
        : null;
      if (contacts.length && (start == null || length == null)) {
        freeHeight = { ...freeHeight, valueMm: null, origin: 'incomplete' };
        warnings.push({
          code: 'shared_element_segment_pending',
          severity: 'warn',
          message:
            'Meça a posição e o comprimento do trecho para conferir o rebaixo compartilhado.',
        });
      } else if (start != null && length != null)
        contacts = contacts.filter(
          (c) => c.wallId === hostWalls[0].id && c.start < start + length && c.end > start
        );
    }
    if (contacts.length && freeHeight.valueMm != null) {
      freeHeight = {
        ...freeHeight,
        valueMm: Math.min(freeHeight.valueMm, ...contacts.map((c) => c.bottom)),
      };
      warnings.push({
        code: 'shared_ceiling_clearance',
        severity: 'info',
        message:
          'Rebaixo compartilhado considerado na altura livre mínima desta zona. O efeito se limita aos trechos de contato; delimite um trecho para planejar fora deles.',
      });
    }
  }
  if (freeHeight && (kind === 'cabinet' || kind === 'generic')) {
    if (freeHeight.origin === 'incomplete') {
      controllingHeightMm = null;
      warnings.push({
        code: 'host_free_height_incomplete',
        severity: 'warn',
        message:
          'Altura livre desta face está incompleta (variação declarada sem medida local) — não usar o padrão do espaço.',
      });
    } else if (freeHeight.valueMm != null) {
      controllingHeightMm = explicitHeightVals.length
        ? Math.min(freeHeight.valueMm, ...explicitHeightVals)
        : freeHeight.valueMm;
    }
  }

  if (widthIds.length > 0 && widthVals.length === 0) {
    warnings.push({
      code: 'no_width_data',
      severity: 'warn',
      message: 'Sem dado de largura (todas N/A, recoleta ou ausentes).',
    });
  }
  if (heightIds.length > 0 && heightVals.length === 0) {
    warnings.push({
      code: 'no_height_data',
      severity: 'info',
      message: 'Sem dado de altura (todas N/A, recoleta ou ausentes).',
    });
  }

  /** @type {number|null} */
  let widthSpreadMm = null;
  if (widthVals.length >= 2) {
    widthSpreadMm = roundMm(Math.max(...widthVals) - Math.min(...widthVals));
    const thr =
      typeof opts.spreadWarnMm === 'number' && Number.isFinite(opts.spreadWarnMm)
        ? opts.spreadWarnMm
        : WIDTH_SPREAD_WARN_MM;
    if (widthSpreadMm > thr) {
      warnings.push({
        code: 'walls_not_parallel',
        severity: 'warn',
        message: `Paredes não paralelas (variação ${widthSpreadMm} mm): prever painel de arremate de ~${widthSpreadMm} mm.`,
      });
    }
  }

  // Prumo: plumbLossMm = |Δx| × (alturaDaPeça / H)
  /** @type {number|null} */
  let plumbLossMm = null;
  const plumb = resolvePlumb(session, zone?.plumbRef ?? null);
  if (plumb) {
    const wr = computeWallPlumb(plumb.deltaXMm, plumb.heightMm);
    if (wr.ok && wr.deltaXMm != null && wr.heightMm != null && wr.heightMm > 0) {
      const pieceH =
        typeof opts.pieceHeightMm === 'number' &&
        Number.isFinite(opts.pieceHeightMm) &&
        opts.pieceHeightMm > 0
          ? opts.pieceHeightMm
          : controllingHeightMm != null && controllingHeightMm > 0
            ? controllingHeightMm
            : wr.heightMm;
      plumbLossMm = roundMm(Math.abs(wr.deltaXMm) * (pieceH / wr.heightMm));
    }
  }

  // Piso: calço = Δh do par referenciado
  /** @type {number|null} */
  let floorShimMm = null;
  const floor = resolveFloorPair(session, zone?.floorPairRef ?? null);
  if (floor) {
    const fr = computeFloorLevelness(floor.h1Mm, floor.h2Mm, floor.lengthMm);
    if (fr.ok && typeof fr.deltaHMm === 'number') {
      floorShimMm = fr.deltaHMm;
    }
  }

  const side = baseClear.sideMm;
  const top = baseClear.topMm;
  const plumbLoss = plumbLossMm ?? 0;
  const floorShim = floorShimMm ?? 0;

  /** @type {ZoneFit['recommended']} */
  const recommended = {
    widthMm: null,
    heightMm: null,
    depthMm: null,
  };

  if (kind === 'cabinet' || kind === 'generic') {
    if (controllingWidthMm != null) {
      recommended.widthMm = roundMm(controllingWidthMm - 2 * side - plumbLoss);
    }
    if (controllingHeightMm != null) {
      recommended.heightMm = roundMm(controllingHeightMm - top - floorShim);
    }
    if (controllingDepthMm != null) {
      recommended.depthMm = roundMm(controllingDepthMm - baseClear.backMm);
    }
  }

  if (kind === 'curtain') {
    const project = session ? activeSurveyProject(session) : null;
    const treatment =
      project && (project.kind === 'curtain' || project.kind === 'blind')
        ? criticalTreatmentSize(/** @type {import('./session.js').Session} */ (session), project)
        : null;
    if (treatment && treatment.mounting === 'inside') {
      if (treatment.widthMm != null) {
        controllingWidthMm = treatment.widthMm;
        recommended.trackWidthMm = treatment.widthMm;
        recommended.widthMm = treatment.widthMm;
      }
      if (treatment.heightMm != null) {
        controllingHeightMm = treatment.heightMm;
        recommended.dropMm = treatment.heightMm;
        recommended.heightMm = treatment.heightMm;
      }
    } else if (treatment && treatment.mounting === 'unknown') {
      recommended.widthMm = null;
      recommended.trackWidthMm = null;
      recommended.heightMm = null;
    } else if (
      treatment &&
      (treatment.mounting === 'outside' || treatment.mounting === 'ceiling')
    ) {
      if (treatment.widthMm != null) {
        controllingWidthMm = treatment.widthMm;
        recommended.trackWidthMm = treatment.widthMm;
        recommended.widthMm = treatment.widthMm;
      } else {
        recommended.widthMm = null;
        recommended.trackWidthMm = null;
      }
      const floorClr = baseClear.floorClearanceMm ?? 15;
      if (controllingHeightMm != null) {
        recommended.dropMm = roundMm(controllingHeightMm - floorClr);
        recommended.heightMm = recommended.dropMm;
      }
    } else {
      // trackWidth = vão + transbordo L + R; usa curtain_N_side_left/right se medidos
      const measures = session?.measures || {};
      let leftOverhang = side;
      let rightOverhang = side;
      for (const id of widthIds) {
        const mLeft = String(id).match(/^curtain_(\d+)_/);
        if (mLeft) {
          const n = mLeft[1];
          const L = measureSafeMm(measures[`curtain_${n}_side_left`]);
          const R = measureSafeMm(measures[`curtain_${n}_side_right`]);
          if (L != null) leftOverhang = L;
          if (R != null) rightOverhang = R;
        }
      }
      const hostDims =
        hosted.hostOpening && hosted.hostOpening.dimMeasureIds
          ? /** @type {Record<string, string>} */ (hosted.hostOpening.dimMeasureIds)
          : {};
      const hostLeft = measureSafeMm(measures[hostDims.side_left]);
      const hostRight = measureSafeMm(measures[hostDims.side_right]);
      if (hostLeft != null) leftOverhang = hostLeft;
      if (hostRight != null) rightOverhang = hostRight;
      if (controllingWidthMm != null) {
        recommended.trackWidthMm = roundMm(controllingWidthMm + leftOverhang + rightOverhang);
        recommended.widthMm = recommended.trackWidthMm;
      }
      const floorClr = baseClear.floorClearanceMm ?? 15;
      if (controllingHeightMm != null) {
        recommended.dropMm = roundMm(controllingHeightMm - floorClr);
        recommended.heightMm = recommended.dropMm;
      }
    }
    if (controllingDepthMm != null) {
      recommended.depthMm = controllingDepthMm;
      const proj =
        typeof opts.trackProjectionMm === 'number' && Number.isFinite(opts.trackProjectionMm)
          ? opts.trackProjectionMm
          : baseClear.backMm;
      if (proj > 0 && controllingDepthMm < proj) {
        warnings.push({
          code: 'curtain_depth_insufficient',
          severity: 'warn',
          message: `Folga de profundidade ${controllingDepthMm} mm insuficiente para projeção do trilho ${proj} mm.`,
        });
      }
    }
  }

  if (kind === 'ceiling') {
    /** @type {number} */
    let dropMm = 0;
    if (freeHeight && freeHeight.dropMm > 0) dropMm = freeHeight.dropMm;
    if (panel) {
      const dropRes = resolveCeilingPanelDrop(
        /** @type {import('./session.js').Session} */ (session),
        panel
      );
      if (dropRes.origin === 'local' && dropRes.valueMm != null) {
        dropMm = dropRes.valueMm;
      }
    } else if (hosted.hostWall) {
      const dropRes = resolveFaceDrop(
        /** @type {import('./session.js').Session} */ (session),
        /** @type {import('./proSequence.js').ProWallItem} */ (hosted.hostWall)
      );
      if (dropRes.origin === 'local' && dropRes.valueMm != null) {
        dropMm = dropRes.valueMm;
      }
    }
    if (dropMm <= 0 && typeof baseClear.dropMm === 'number' && baseClear.dropMm > 0) {
      dropMm = baseClear.dropMm;
    } else if (dropMm <= 0 && heightVals.length >= 2) {
      dropMm = roundMm(Math.max(...heightVals) - Math.min(...heightVals));
    }
    if (controllingHeightMm == null && freeHeight && freeHeight.valueMm != null) {
      controllingHeightMm = freeHeight.valueMm;
      dropMm = 0;
    }
    if (controllingHeightMm != null) {
      const finalH = roundMm(controllingHeightMm - dropMm);
      recommended.finalCeilingHeightMm = finalH;
      recommended.heightMm = finalH;
      recommended.dropMm =
        dropMm > 0 ? dropMm : freeHeight && freeHeight.dropMm > 0 ? freeHeight.dropMm : undefined;
      const minFinal = baseClear.minFinalHeightMm ?? 2400;
      if (finalH < minFinal) {
        warnings.push({
          code: 'ceiling_below_attention',
          severity: 'info',
          message: `Pé-direito final ${finalH} mm abaixo do limite de atenção (${minFinal} mm) — valor configurável, não é veredito normativo.`,
        });
      }
      recommended.usableCabinetHeightMm = roundMm(finalH - top);
    } else if (dropMm > 0 && heightVals.length) {
      const finalH = roundMm(Math.min(...heightVals) - dropMm);
      recommended.finalCeilingHeightMm = finalH;
      recommended.heightMm = finalH;
      recommended.dropMm = dropMm;
    }
  }

  // Obstáculos: avisa se a cota (altura/posição) do obstáculo cai na faixa da zona
  const obstacleIds = stringIdList(zone?.obstacleIds);
  const measures = session?.measures || {};
  const zoneHMin = 0;
  const zoneHMax =
    controllingHeightMm != null
      ? controllingHeightMm
      : recommended.heightMm != null
        ? recommended.heightMm
        : null;
  for (const oid of obstacleIds) {
    const m = measures[oid];
    const oidLabel =
      (typeof m?.customLabel === 'string' && m.customLabel.trim()) || humanizeZoneRefId(oid);
    const obsNums = [m?.maxMm, m?.reading1, m?.reading2, m?.reading3, m?.asBuiltMm].filter(
      /** @returns {v is number} */ (v) => typeof v === 'number' && Number.isFinite(v)
    );
    const val = obsNums.length ? Math.max(...obsNums) : measureSafeMm(m);
    if (val == null) {
      warnings.push({
        code: 'obstacle_no_data',
        severity: 'info',
        message: `Obstáculo (${oidLabel}) sem medida numérica — confira no local.`,
      });
      continue;
    }
    // Heurística: se há faixa de altura da zona e a cota está dentro, avisa
    if (zoneHMax != null && val >= zoneHMin && val <= zoneHMax + 50) {
      warnings.push({
        code: 'obstacle_in_zone',
        severity: 'warn',
        message: `Obstáculo (${oidLabel}) com cota ${val} mm na faixa da zona — prever recorte/desvio.`,
      });
    } else if (zoneHMax == null) {
      warnings.push({
        code: 'obstacle_listed',
        severity: 'info',
        message: `Obstáculo (${oidLabel}) listado na zona (cota ${val} mm).`,
      });
    }
    // ac_unit / beam na faixa do trilho (cortina)
    if (kind === 'curtain' && /ac_unit|beam|split|viga/i.test(oid)) {
      warnings.push({
        code: 'curtain_track_obstacle',
        severity: 'warn',
        message: `Possível obstáculo na faixa do trilho: ${oidLabel}.`,
      });
    }
  }

  if (
    controllingWidthMm == null &&
    controllingHeightMm == null &&
    controllingDepthMm == null &&
    widthIds.length === 0 &&
    heightIds.length === 0 &&
    depthIds.length === 0
  ) {
    warnings.push({
      code: 'zone_empty',
      severity: 'info',
      message: 'Zona sem medidas associadas — associe larguras/alturas/profundidades já coletadas.',
    });
  }

  return {
    controllingWidthMm,
    controllingHeightMm,
    controllingDepthMm,
    widthSpreadMm,
    plumbLossMm,
    floorShimMm,
    recommended,
    warnings,
    host:
      hosted.hostWall || hosted.hostOpening
        ? {
            hostFaceId:
              hosted.hostWall && typeof hosted.hostWall.id === 'string' ? hosted.hostWall.id : null,
            hostOpeningId:
              hosted.hostOpening && typeof hosted.hostOpening.id === 'string'
                ? hosted.hostOpening.id
                : null,
            sillId: hosted.sillId,
            lintelId: hosted.lintelId,
            dropId: hosted.dropId,
            envelopeWidthIds: hosted.widthIds,
            envelopeHeightIds: hosted.heightIds,
            freeHeightMm: freeHeight ? freeHeight.valueMm : null,
            heightOrigin: freeHeight ? freeHeight.origin : null,
          }
        : null,
    executable: !warnings.some((w) =>
      [
        'host_missing',
        'host_anchor_required',
        'host_height_incomplete',
        'host_drop_incomplete',
        'host_free_height_incomplete',
      ].includes(w.code)
    ),
  };
}

/**
 * Relatório textual em pt-BR. `fmt` é injetado (não importa units.js).
 * @param {Partial<PlanningZone>|null|undefined} zone
 * @param {ZoneFit} fit
 * @param {(mm: number|null|undefined) => string} fmt
 * @returns {string}
 */
export function formatZoneReport(zone, fit, fmt) {
  const label =
    (zone && typeof zone.label === 'string' && zone.label.trim()) || (zone && zone.kind) || 'Zona';
  /** @type {Record<string, string>} */
  const kindLabels = {
    cabinet: 'Armário',
    curtain: 'Cortina/persiana',
    ceiling: 'Rebaixo/teto',
    generic: 'Genérica',
  };
  const kindLabel =
    kindLabels[/** @type {string} */ (zone?.kind || '')] || String(zone?.kind || '');
  const lines = [
    `Zona de projeto — ${label} (${kindLabel})`,
    `  Largura controlante: ${fit.controllingWidthMm != null ? fmt(fit.controllingWidthMm) : '—'}`,
    `  Altura controlante: ${fit.controllingHeightMm != null ? fmt(fit.controllingHeightMm) : '—'}`,
    `  Profundidade controlante: ${fit.controllingDepthMm != null ? fmt(fit.controllingDepthMm) : '—'}`,
  ];
  if (fit.host) {
    const bits = [];
    if (fit.host.hostFaceId) bits.push(humanizeZoneRefId(fit.host.hostFaceId));
    if (fit.host.hostOpeningId) bits.push(`vão: ${humanizeZoneRefId(fit.host.hostOpeningId)}`);
    if (fit.host.sillId) bits.push(`peitoril: ${humanizeZoneRefId(fit.host.sillId)}`);
    if (fit.host.lintelId) bits.push(`verga: ${humanizeZoneRefId(fit.host.lintelId)}`);
    if (fit.host.dropId) bits.push(`rebaixo: ${humanizeZoneRefId(fit.host.dropId)}`);
    if (bits.length) lines.push(`  Envelope: ${bits.join(' · ')}`);
    if (fit.host.freeHeightMm != null) {
      const originLabel =
        fit.host.heightOrigin === 'local'
          ? 'medida da face'
          : fit.host.heightOrigin === 'incomplete'
            ? 'incompleto'
            : 'padrão do espaço';
      lines.push(`  Altura livre da face: ${fmt(fit.host.freeHeightMm)} (${originLabel})`);
    } else if (fit.host.heightOrigin === 'incomplete') {
      lines.push('  Altura livre da face: incompleto (variação declarada sem medida local)');
    }
  }
  if (fit.widthSpreadMm != null) {
    lines.push(`  Variação de largura (spread): ${fmt(fit.widthSpreadMm)}`);
  }
  if (fit.plumbLossMm != null) {
    lines.push(`  Desconto de prumo: ${fmt(fit.plumbLossMm)}`);
  }
  if (fit.floorShimMm != null) {
    lines.push(`  Calço de piso: ${fmt(fit.floorShimMm)}`);
  }
  const rec = fit.recommended || {};
  if (rec.trackWidthMm != null) {
    lines.push(`  Trilho recomendado: ${fmt(rec.trackWidthMm)}`);
  } else if (rec.widthMm != null) {
    lines.push(`  Largura recomendada da peça: ${fmt(rec.widthMm)}`);
  }
  if (rec.dropMm != null) {
    lines.push(`  Queda (drop) recomendada: ${fmt(rec.dropMm)}`);
  } else if (rec.heightMm != null && zone?.kind !== 'ceiling') {
    lines.push(`  Altura recomendada da peça: ${fmt(rec.heightMm)}`);
  }
  if (rec.finalCeilingHeightMm != null) {
    lines.push(`  Pé-direito final sob rebaixo: ${fmt(rec.finalCeilingHeightMm)}`);
  }
  if (rec.usableCabinetHeightMm != null) {
    lines.push(`  Altura útil p/ armário alto sob sanca: ${fmt(rec.usableCabinetHeightMm)}`);
  }
  if (rec.depthMm != null) {
    lines.push(`  Profundidade recomendada: ${fmt(rec.depthMm)}`);
  }
  if (Array.isArray(fit.warnings) && fit.warnings.length) {
    lines.push('  Avisos:');
    for (const w of fit.warnings) {
      const tag = w.severity === 'warn' ? '⚠' : '·';
      lines.push(`    ${tag} ${w.message}`);
    }
  }
  return lines.join('\n');
}

/**
 * Remove refs de medida inexistentes ou fora do escopo (audit).
 * Mantém a zona; devolve zonas + findings zone_orphan_measure.
 * @param {PlanningZone[]} zones
 * @param {SessionLike|null|undefined} session
 * @param {{ autoFix?: boolean }} [opts]
 * @returns {{ zones: PlanningZone[], findings: import('./audit.js').AuditFinding[] }}
 */
export function stripOrphanZoneMeasureRefs(zones, session, opts = {}) {
  const autoFix = opts.autoFix !== false;
  const measures =
    session?.measures && typeof session.measures === 'object' ? session.measures : {};
  const scope = session?.surveyScope;
  /** @type {import('./audit.js').AuditFinding[]} */
  const findings = [];
  /** @type {PlanningZone[]} */
  const out = [];

  /**
   * @param {string} id
   * @returns {boolean} true se a ref deve ser removida
   */
  function isOrphan(id) {
    if (!id) return true;
    // Medida inexistente no corpo
    if (!(id in measures) && !isPlumbOrFloorRef(id)) return true;
    // Fora do escopo (módulo off / qtd menor) — só se for step de catálogo
    if (scope && !isPlumbOrFloorRef(id)) {
      try {
        if (!isStepActive(id, scope)) return true;
      } catch {
        // id desconhecido no mapa de módulos: se não está em measures, já tratado
      }
    }
    return false;
  }

  for (const raw of zones || []) {
    if (!raw || typeof raw !== 'object') continue;
    const z = createPlanningZone(raw);
    /** @type {string[]} */
    const stripped = [];

    /**
     * @param {string[]} ids
     * @returns {string[]}
     */
    function filterIds(ids) {
      /** @type {string[]} */
      const keep = [];
      for (const id of ids) {
        if (isOrphan(id)) stripped.push(id);
        else keep.push(id);
      }
      return keep;
    }

    const widthIds = filterIds(z.widthIds);
    const heightIds = filterIds(z.heightIds);
    const depthIds = filterIds(z.depthIds);
    const obstacleIds = filterIds(z.obstacleIds);

    let plumbRef = z.plumbRef;
    if (plumbRef && isOrphanPlumbRef(plumbRef, measures, scope)) {
      stripped.push(plumbRef);
      plumbRef = null;
    }
    let floorPairRef = z.floorPairRef;
    if (floorPairRef && isOrphanFloorRef(floorPairRef, measures, scope)) {
      stripped.push(floorPairRef);
      floorPairRef = null;
    }

    if (stripped.length) {
      findings.push({
        code: 'zone_orphan_measure',
        severity: 'info',
        message: `Zona [${z.id}] ${z.label || ''}: removidas refs órfãs/fora do escopo: ${stripped.join(', ')}.`,
        fixed: autoFix,
        detail: stripped.join(','),
      });
    }

    if (autoFix || stripped.length === 0) {
      out.push({
        ...z,
        widthIds: autoFix ? widthIds : z.widthIds,
        heightIds: autoFix ? heightIds : z.heightIds,
        depthIds: autoFix ? depthIds : z.depthIds,
        obstacleIds: autoFix ? obstacleIds : z.obstacleIds,
        plumbRef: autoFix ? plumbRef : z.plumbRef,
        floorPairRef: autoFix ? floorPairRef : z.floorPairRef,
      });
    } else {
      out.push(z);
    }
  }
  return { zones: out, findings };
}

/**
 * @param {string} id
 */
function isPlumbOrFloorRef(id) {
  return (
    /^wall_plumb_\d+$/.test(id) ||
    /^pro_wall_\d+_plumb(?:_delta_x|_height)?$/.test(id) ||
    /^target_[A-Za-z0-9_-]+(?:::|_)plumb$/.test(id) ||
    /^floor_level_\d+$/.test(id) ||
    /^wall_plumb_\d+_(delta_x|height)$/.test(id) ||
    /^floor_level_\d+_(h1|h2|L)$/.test(id)
  );
}

/**
 * @param {string} ref
 * @param {Record<string, unknown>} measures
 * @param {object|undefined} scope
 */
function isOrphanPlumbRef(ref, measures, scope) {
  const proM = String(ref).match(/^pro_wall_(\d+)_plumb/);
  if (proM) {
    const n = proM[1];
    return !(
      `pro_wall_${n}_plumb_delta_x` in measures ||
      `pro_wall_${n}_plumb_height` in measures ||
      ref in measures
    );
  }
  if (/^target_[A-Za-z0-9_-]+(?:::|_)plumb$/.test(String(ref))) {
    return !(ref in measures);
  }
  const m = String(ref).match(/^wall_plumb_(\d+)/);
  if (!m) return true;
  const n = m[1];
  const dxId = `wall_plumb_${n}_delta_x`;
  const hId = `wall_plumb_${n}_height`;
  if (!(dxId in measures) && !(hId in measures) && !(ref in measures)) return true;
  if (scope) {
    try {
      if (!isStepActive(dxId, scope) && !isStepActive(hId, scope)) return true;
    } catch {
      /* ignore */
    }
  }
  return false;
}

/**
 * @param {string} ref
 * @param {Record<string, unknown>} measures
 * @param {object|undefined} scope
 */
function isOrphanFloorRef(ref, measures, scope) {
  const m = String(ref).match(/^floor_level_(\d+)/);
  if (!m) return true;
  const n = m[1];
  const ids = [`floor_level_${n}_h1`, `floor_level_${n}_h2`, `floor_level_${n}_L`];
  if (!ids.some((id) => id in measures) && !(ref in measures)) return true;
  if (scope) {
    try {
      if (!ids.some((id) => isStepActive(id, scope))) return true;
    } catch {
      /* ignore */
    }
  }
  return false;
}
