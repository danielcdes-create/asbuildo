// @ts-check
/**
 * NT-IA-002 itens adiados, agora pedido explícito: setor espacial, trecho de
 * parede, multi-âncora e pano de forro. Opt-in — o Essencial não exige nada
 * disto. Não cria cômodo; não parte nomes com "+".
 */
import {
  PRO_GLOBAL_CEILING_HEIGHT_ID,
  resolveFaceDrop,
  resolveFaceFreeHeight,
  resolveFaceHeight,
  resolveMaxMm,
  resolveMinMm,
  resolveMm,
} from './proSequence.js';
import { invalidateFrozenDocument } from './documentState.js';

/** @param {import('./session.js').Session} next */
function invalidateWholeLayout(next) {
  return invalidateFrozenDocument(next, 'spatial_layout', { projectId: 'whole' });
}

/**
 * @typedef {object} SpatialSector
 * @property {string} id
 * @property {string} label
 * @property {string|null} defaultHeightMeasureId
 *
 * @typedef {object} WallSegment
 * @property {string} id
 * @property {number} order
 * @property {string} startOffsetMeasureId
 * @property {string} lengthMeasureId
 * @property {string|null} heightMeasureId
 * @property {null|{ startMeasureId: string, endMeasureId: string, depthMeasureId: string }} ceilingDrop
 *
 * @typedef {object} CeilingPanel
 * @property {string} id
 * @property {string} label
 * @property {string[]} hostFaceIds
 * @property {string|null} sectorId
 * @property {string} planLengthMeasureId
 * @property {string} planWidthMeasureId
 * @property {string|null} dropMeasureId
 * @property {string|null} heightMeasureId
 * @property {{wallId:string,xMeasureId:string,zMeasureId:string}|null} [placement]
 */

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
 * @param {Partial<SpatialSector>} [opts]
 * @returns {SpatialSector}
 */
export function createSpatialSector(opts = {}) {
  const id =
    typeof opts.id === 'string' && opts.id.trim()
      ? opts.id.trim()
      : `sec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const n = id.replace(/^sec_/, '') || '1';
  return {
    id,
    label: typeof opts.label === 'string' ? opts.label.trim() : '',
    defaultHeightMeasureId:
      optionalId(opts.defaultHeightMeasureId) || `pro_sector_${n}_ceiling_height`,
  };
}

/**
 * @param {unknown} raw
 * @returns {SpatialSector[]}
 */
export function normalizeSpatialSectors(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const s = createSpatialSector(/** @type {Partial<SpatialSector>} */ (item));
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    out.push(s);
  }
  return out;
}

/**
 * @param {SpatialSector[]|null|undefined} a
 * @param {SpatialSector[]|null|undefined} b
 * @returns {SpatialSector[]}
 */
export function unionSpatialSectors(a, b) {
  const map = new Map();
  for (const s of [...(a || []), ...(b || [])]) {
    if (!s || !s.id) continue;
    map.set(s.id, s);
  }
  return [...map.values()];
}

/**
 * @param {import('./session.js').Session} session
 * @param {string} [label]
 * @returns {{ session: import('./session.js').Session, sector: SpatialSector }}
 */
export function addSpatialSector(session, label = '') {
  const existing = normalizeSpatialSectors(session.spatialSectors);
  const order = existing.length + 1;
  const sector = createSpatialSector({
    id: `sec_${order}`,
    label,
    defaultHeightMeasureId: `pro_sector_${order}_ceiling_height`,
  });
  return {
    session: invalidateWholeLayout({ ...session, spatialSectors: [...existing, sector] }),
    sector,
  };
}

/**
 * @param {import('./session.js').Session} session
 * @param {string} wallId
 * @param {string|null} sectorId
 * @returns {import('./session.js').Session}
 */
export function assignWallSector(session, wallId, sectorId) {
  const seq = Array.isArray(session.proSequence) ? session.proSequence : [];
  const normSec = optionalId(sectorId);
  let changed = false;
  const nextSeq = seq.map((it) => {
    if (it && it.kind === 'wall' && it.id === wallId) {
      if ((it.sectorId ?? null) !== normSec) changed = true;
      return { ...it, sectorId: normSec };
    }
    return it;
  });
  if (!changed) return session;
  return invalidateWholeLayout({
    ...session,
    proSequence: nextSeq,
  });
}

/**
 * @param {Partial<WallSegment> & { wallOrder: number, order: number }} opts
 * @returns {WallSegment}
 */
export function createWallSegment(opts) {
  const order = Number.isFinite(opts.order) ? opts.order : 1;
  const wallOrder = Number.isFinite(opts.wallOrder) ? opts.wallOrder : 1;
  const prefix = `pro_wall_${wallOrder}_seg_${order}`;
  return {
    id: typeof opts.id === 'string' && opts.id.trim() ? opts.id.trim() : `${prefix}`,
    order,
    startOffsetMeasureId:
      typeof opts.startOffsetMeasureId === 'string' ? opts.startOffsetMeasureId : `${prefix}_start`,
    lengthMeasureId:
      typeof opts.lengthMeasureId === 'string' ? opts.lengthMeasureId : `${prefix}_length`,
    heightMeasureId: optionalId(opts.heightMeasureId),
    ceilingDrop:
      opts.ceilingDrop && typeof opts.ceilingDrop === 'object'
        ? {
            startMeasureId: opts.ceilingDrop.startMeasureId || `${prefix}_ceiling_drop_start`,
            endMeasureId: opts.ceilingDrop.endMeasureId || `${prefix}_ceiling_drop_end`,
            depthMeasureId: opts.ceilingDrop.depthMeasureId || `${prefix}_ceiling_drop_depth`,
          }
        : null,
  };
}

/**
 * @param {unknown} raw
 * @param {number} wallOrder
 * @returns {WallSegment[]}
 */
export function normalizeWallSegments(raw, wallOrder) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  let n = 1;
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = /** @type {Record<string, unknown>} */ (item);
    const seg = createWallSegment({
      ...rec,
      wallOrder,
      order: Number.isFinite(rec.order) ? /** @type {number} */ (rec.order) : n,
    });
    if (seen.has(seg.id)) continue;
    seen.add(seg.id);
    out.push(seg);
    n += 1;
  }
  return out;
}

/**
 * @param {import('./session.js').Session} session
 * @param {string[]} ids
 */
function stripMeasureIds(session, ids) {
  const stale = new Set((ids || []).filter((id) => typeof id === 'string' && id));
  if (!stale.size) return session;
  const measures = Object.fromEntries(
    Object.entries(session.measures || {}).filter(([id]) => !stale.has(id))
  );
  const measureConflicts = Object.fromEntries(
    Object.entries(session.measureConflicts || {}).filter(
      ([cid, conflict]) => !stale.has(conflict?.measureId || cid)
    )
  );
  return {
    ...session,
    measures,
    ...(session.measureConflicts ? { measureConflicts } : {}),
    currentStepId:
      session.currentStepId != null && stale.has(session.currentStepId)
        ? null
        : session.currentStepId,
  };
}

/**
 * @param {WallSegment} seg
 * @returns {string[]}
 */
function segmentMeasureIds(seg) {
  /** @type {string[]} */
  const ids = [];
  for (const id of [
    seg.startOffsetMeasureId,
    seg.lengthMeasureId,
    seg.heightMeasureId,
    seg.ceilingDrop?.startMeasureId,
    seg.ceilingDrop?.endMeasureId,
    seg.ceilingDrop?.depthMeasureId,
  ]) {
    if (typeof id === 'string' && id) ids.push(id);
  }
  return ids;
}

/**
 * @param {CeilingPanel} panel
 * @returns {string[]}
 */
export function panelMeasureIds(panel) {
  /** @type {string[]} */
  const ids = [];
  for (const id of [
    panel.planLengthMeasureId,
    panel.planWidthMeasureId,
    panel.placement?.xMeasureId,
    panel.placement?.zMeasureId,
    panel.dropMeasureId,
    panel.heightMeasureId,
  ]) {
    if (typeof id === 'string' && id) ids.push(id);
  }
  return ids;
}

/**
 * @param {import('./session.js').Session} session
 * @param {string} wallId
 * @returns {{ session: import('./session.js').Session, segment: WallSegment } | { session: import('./session.js').Session, segment: null }}
 */
export function addProWallSegment(session, wallId) {
  const seq = Array.isArray(session.proSequence) ? session.proSequence : [];
  const wall = seq.find((it) => it && it.kind === 'wall' && it.id === wallId);
  if (!wall || wall.kind !== 'wall') return { session, segment: null };
  const existing = normalizeWallSegments(wall.segments, wall.order);
  const order = existing.length + 1;
  const segment = createWallSegment({ wallOrder: wall.order, order });
  return {
    session: invalidateWholeLayout({
      ...session,
      proSequence: seq.map((it) =>
        it && it.id === wallId ? { ...it, segments: [...existing, segment] } : it
      ),
    }),
    segment,
  };
}

/**
 * @param {import('./session.js').Session} session
 * @param {string} wallId
 * @param {string} segmentId
 * @param {'height'|'ceilingDrop'} detail
 * @param {boolean} enabled
 * @returns {import('./session.js').Session}
 */
export function toggleProWallSegmentDetail(session, wallId, segmentId, detail, enabled) {
  const seq = Array.isArray(session.proSequence) ? session.proSequence : [];
  const wall = seq.find((it) => it && it.kind === 'wall' && it.id === wallId);
  const seg =
    wall && wall.kind === 'wall'
      ? normalizeWallSegments(wall.segments, wall.order).find((s) => s.id === segmentId)
      : null;
  /** @type {string[]} */
  const stale = [];
  if (!enabled && seg) {
    if (detail === 'height' && seg.heightMeasureId) stale.push(seg.heightMeasureId);
    if (detail === 'ceilingDrop' && seg.ceilingDrop) {
      stale.push(
        seg.ceilingDrop.startMeasureId,
        seg.ceilingDrop.endMeasureId,
        seg.ceilingDrop.depthMeasureId
      );
    }
  }
  const next = {
    ...session,
    proSequence: seq.map((it) => {
      if (!it || it.kind !== 'wall' || it.id !== wallId) return it;
      const segments = normalizeWallSegments(it.segments, it.order).map((s) => {
        if (s.id !== segmentId) return s;
        if (detail === 'height') {
          return {
            ...s,
            heightMeasureId: enabled ? `pro_wall_${it.order}_seg_${s.order}_height` : null,
          };
        }
        if (detail === 'ceilingDrop') {
          const prefix = `pro_wall_${it.order}_seg_${s.order}`;
          return {
            ...s,
            ceilingDrop: enabled
              ? {
                  startMeasureId: `${prefix}_ceiling_drop_start`,
                  endMeasureId: `${prefix}_ceiling_drop_end`,
                  depthMeasureId: `${prefix}_ceiling_drop_depth`,
                }
              : null,
          };
        }
        return s;
      });
      return { ...it, segments };
    }),
  };
  const cleaned = stale.length ? stripMeasureIds(next, stale) : next;
  return seg ? invalidateWholeLayout(cleaned) : cleaned;
}

/**
 * @param {import('./session.js').Session} session
 * @param {string} wallId
 * @param {string} segmentId
 * @returns {import('./session.js').Session}
 */
export function removeProWallSegment(session, wallId, segmentId) {
  const seq = Array.isArray(session.proSequence) ? session.proSequence : [];
  const wall = seq.find((it) => it && it.kind === 'wall' && it.id === wallId);
  const seg =
    wall && wall.kind === 'wall'
      ? normalizeWallSegments(wall.segments, wall.order).find((s) => s.id === segmentId)
      : null;
  const stale = seg ? segmentMeasureIds(seg) : [];
  const next = {
    ...session,
    proSequence: seq.map((it) => {
      if (!it || it.kind !== 'wall' || it.id !== wallId) return it;
      return {
        ...it,
        segments: normalizeWallSegments(it.segments, it.order).filter((s) => s.id !== segmentId),
      };
    }),
  };
  const cleaned = stripMeasureIds(next, stale);
  return seg ? invalidateWholeLayout(cleaned) : cleaned;
}

/**
 * @param {Partial<CeilingPanel>} [opts]
 * @returns {CeilingPanel}
 */
export function createCeilingPanel(opts = {}) {
  const id =
    typeof opts.id === 'string' && opts.id.trim()
      ? opts.id.trim()
      : `pan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const n = id.replace(/^pan_/, '') || '1';
  return {
    id,
    label: typeof opts.label === 'string' ? opts.label.trim() : '',
    hostFaceIds: stringIdList(opts.hostFaceIds),
    placement:
      opts.placement &&
      typeof opts.placement.wallId === 'string' &&
      typeof opts.placement.xMeasureId === 'string' &&
      typeof opts.placement.zMeasureId === 'string'
        ? { ...opts.placement }
        : null,
    sectorId: optionalId(opts.sectorId),
    planLengthMeasureId:
      typeof opts.planLengthMeasureId === 'string'
        ? opts.planLengthMeasureId
        : `pro_ceiling_panel_${n}_length`,
    planWidthMeasureId:
      typeof opts.planWidthMeasureId === 'string'
        ? opts.planWidthMeasureId
        : `pro_ceiling_panel_${n}_width`,
    dropMeasureId: optionalId(opts.dropMeasureId),
    heightMeasureId: optionalId(opts.heightMeasureId),
  };
}

/**
 * @param {unknown} raw
 * @returns {CeilingPanel[]}
 */
export function normalizeCeilingPanels(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const p = createCeilingPanel(/** @type {Partial<CeilingPanel>} */ (item));
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    out.push(p);
  }
  return out;
}

/**
 * @param {CeilingPanel[]|null|undefined} a
 * @param {CeilingPanel[]|null|undefined} b
 * @returns {CeilingPanel[]}
 */
export function unionCeilingPanels(a, b) {
  const map = new Map();
  for (const p of [...(a || []), ...(b || [])]) {
    if (!p || !p.id) continue;
    map.set(p.id, p);
  }
  return [...map.values()];
}

/**
 * @param {import('./session.js').Session} session
 * @param {{ label?: string, hostFaceIds?: string[] }} [opts]
 * @returns {{ session: import('./session.js').Session, panel: CeilingPanel }}
 */
export function addCeilingPanel(session, opts = {}) {
  const existing = normalizeCeilingPanels(session.ceilingPanels);
  const order =
    Math.max(
      0,
      ...[...existing.map((p) => p.id), ...(session.ceilingPanelRemovedIds || [])].map(
        (id) => Number(id.replace(/^pan_/, '')) || 0
      )
    ) + 1;
  const panel = createCeilingPanel({
    id: `pan_${order}`,
    label: opts.label || `Pano de forro ${order}`,
    hostFaceIds: opts.hostFaceIds || [],
    planLengthMeasureId: `pro_ceiling_panel_${order}_length`,
    planWidthMeasureId: `pro_ceiling_panel_${order}_width`,
  });
  return {
    session: invalidateWholeLayout({ ...session, ceilingPanels: [...existing, panel] }),
    panel,
  };
}

/**
 * @param {import('./session.js').Session} session
 * @param {string} panelId
 * @param {'drop'|'height'} detail
 * @param {boolean} enabled
 * @returns {import('./session.js').Session}
 */
export function toggleCeilingPanelDetail(session, panelId, detail, enabled) {
  const current = normalizeCeilingPanels(session.ceilingPanels).find((p) => p.id === panelId);
  /** @type {string[]} */
  const stale = [];
  if (!enabled && current) {
    if (detail === 'drop' && current.dropMeasureId) stale.push(current.dropMeasureId);
    if (detail === 'height' && current.heightMeasureId) stale.push(current.heightMeasureId);
  }
  const panels = normalizeCeilingPanels(session.ceilingPanels).map((p) => {
    if (p.id !== panelId) return p;
    const n = p.id.replace(/^pan_/, '') || '1';
    if (detail === 'drop') {
      return { ...p, dropMeasureId: enabled ? `pro_ceiling_panel_${n}_drop` : null };
    }
    if (detail === 'height') {
      return { ...p, heightMeasureId: enabled ? `pro_ceiling_panel_${n}_height` : null };
    }
    return p;
  });
  const next = { ...session, ceilingPanels: panels };
  const cleaned = stale.length ? stripMeasureIds(next, stale) : next;
  return current ? invalidateWholeLayout(cleaned) : cleaned;
}

/**
 * @param {import('./session.js').Session} session
 * @param {string} panelId
 * @returns {import('./session.js').Session}
 */
export function removeCeilingPanel(session, panelId) {
  const panels = normalizeCeilingPanels(session.ceilingPanels);
  const panel = panels.find((p) => p.id === panelId);
  const next = {
    ...session,
    ceilingPanels: panels.filter((p) => p.id !== panelId),
    ceilingPanelRemovedIds: [...new Set([...(session.ceilingPanelRemovedIds || []), panelId])],
  };
  const cleaned = panel ? stripMeasureIds(next, panelMeasureIds(panel)) : next;
  return panel ? invalidateWholeLayout(cleaned) : cleaned;
}

/**
 * @param {import('./session.js').Session} session
 * @param {string} sectorId
 * @returns {import('./session.js').Session}
 */
export function removeSpatialSector(session, sectorId) {
  const sectors = normalizeSpatialSectors(session.spatialSectors);
  const sector = sectors.find((s) => s.id === sectorId);
  const seq = Array.isArray(session.proSequence) ? session.proSequence : [];
  const next = {
    ...session,
    spatialSectors: sectors.filter((s) => s.id !== sectorId),
    proSequence: seq.map((it) =>
      it && it.kind === 'wall' && it.sectorId === sectorId ? { ...it, sectorId: null } : it
    ),
  };
  const cleaned =
    sector && sector.defaultHeightMeasureId
      ? stripMeasureIds(next, [sector.defaultHeightMeasureId])
      : next;
  return sector ? invalidateWholeLayout(cleaned) : cleaned;
}

/**
 * Não parte "Cozinha + Área de Serviço" em setores. Só cria se o usuário pedir.
 * @param {string} roomName
 * @returns {string[]}
 */
export function sectorsFromRoomName(roomName) {
  void roomName;
  return [];
}

/**
 * @param {import('./session.js').Session|null|undefined} session
 * @param {string|null|undefined} sectorId
 * @returns {SpatialSector|null}
 */
export function findSector(session, sectorId) {
  const id = optionalId(sectorId);
  if (!id) return null;
  return normalizeSpatialSectors(session?.spatialSectors).find((s) => s.id === id) || null;
}

/**
 * @param {import('./session.js').Session|null|undefined} session
 * @param {import('./proSequence.js').ProWallItem|null|undefined} wall
 * @param {WallSegment|null|undefined} [segment]
 * @param {{ conservative?: boolean }} [opts]
 * @returns {import('./proSequence.js').EnvelopeResolution}
 */
export function resolveHostHeight(session, wall, segment, opts = {}) {
  const readHeight = opts.conservative ? resolveMinMm : resolveMm;
  if (segment && typeof segment.heightMeasureId === 'string' && segment.heightMeasureId) {
    const local = readHeight(session, segment.heightMeasureId);
    if (local != null) {
      return { valueMm: local, origin: 'local', measureId: segment.heightMeasureId };
    }
    return { valueMm: null, origin: 'incomplete', measureId: segment.heightMeasureId };
  }
  if (wall && typeof wall.heightMeasureId === 'string' && wall.heightMeasureId) {
    return resolveFaceHeight(session, wall, opts);
  }
  const sector = findSector(session, wall && /** @type {{ sectorId?: string }} */ (wall).sectorId);
  if (sector && sector.defaultHeightMeasureId) {
    const inherited = readHeight(session, sector.defaultHeightMeasureId);
    if (inherited != null) {
      return {
        valueMm: inherited,
        origin: 'inherited',
        measureId: sector.defaultHeightMeasureId,
      };
    }
  }
  return resolveFaceHeight(session, wall, opts);
}

/**
 * @param {import('./session.js').Session|null|undefined} session
 * @param {import('./proSequence.js').ProWallItem|null|undefined} wall
 * @param {WallSegment|null|undefined} [segment]
 * @param {{ conservative?: boolean }} [opts]
 * @returns {import('./proSequence.js').EnvelopeResolution}
 */
export function resolveHostDrop(session, wall, segment, opts = {}) {
  const readDrop = opts.conservative ? resolveMaxMm : resolveMm;
  if (segment && segment.ceilingDrop && segment.ceilingDrop.depthMeasureId) {
    const local = readDrop(session, segment.ceilingDrop.depthMeasureId);
    if (local != null) {
      return { valueMm: local, origin: 'local', measureId: segment.ceilingDrop.depthMeasureId };
    }
    return { valueMm: null, origin: 'incomplete', measureId: segment.ceilingDrop.depthMeasureId };
  }
  return resolveFaceDrop(session, wall, opts);
}

/**
 * @param {import('./session.js').Session|null|undefined} session
 * @param {import('./proSequence.js').ProWallItem|null|undefined} wall
 * @param {WallSegment|null|undefined} [segment]
 * @param {{ conservative?: boolean }} [opts]
 * @returns {import('./proSequence.js').FaceFreeHeight}
 */
export function resolveHostFreeHeight(session, wall, segment, opts = {}) {
  const height = resolveHostHeight(session, wall, segment, opts);
  const drop = resolveHostDrop(session, wall, segment, opts);
  if (height.origin === 'incomplete') {
    return {
      valueMm: null,
      origin: 'incomplete',
      measureId: height.measureId,
      heightMm: null,
      dropMm: drop.origin === 'local' && drop.valueMm != null ? drop.valueMm : 0,
    };
  }
  if (drop.origin === 'incomplete') {
    return {
      valueMm: null,
      origin: 'incomplete',
      measureId: drop.measureId,
      heightMm: height.valueMm,
      dropMm: 0,
    };
  }
  const heightMm = height.valueMm;
  const dropMm = drop.valueMm ?? 0;
  if (heightMm == null) {
    return {
      valueMm: null,
      origin: 'incomplete',
      measureId: height.measureId,
      heightMm: null,
      dropMm,
    };
  }
  const origin = height.origin === 'local' || drop.origin === 'local' ? 'local' : 'inherited';
  return {
    valueMm: heightMm - dropMm,
    origin,
    measureId: height.measureId,
    heightMm,
    dropMm,
  };
}

/**
 * Min das alturas livres de várias faces. Qualquer declaração vazia ⇒ incompleto.
 * @param {import('./session.js').Session|null|undefined} session
 * @param {import('./proSequence.js').ProWallItem[]} walls
 * @param {{ conservative?: boolean }} [opts]
 * @returns {import('./proSequence.js').FaceFreeHeight}
 */
export function resolveMultiFaceFreeHeight(session, walls, opts = {}) {
  if (!walls.length) {
    return {
      valueMm: null,
      origin: 'incomplete',
      measureId: PRO_GLOBAL_CEILING_HEIGHT_ID,
      heightMm: null,
      dropMm: 0,
    };
  }
  /** @type {number[]} */
  const values = [];
  let anyLocal = false;
  for (const wall of walls) {
    const free = resolveHostFreeHeight(session, wall, undefined, opts);
    if (free.origin === 'incomplete') return free;
    if (free.valueMm == null) continue;
    values.push(free.valueMm);
    if (free.origin === 'local') anyLocal = true;
  }
  if (!values.length) {
    return resolveFaceFreeHeight(session, walls[0], opts);
  }
  return {
    valueMm: Math.min(...values),
    origin: anyLocal ? 'local' : 'inherited',
    measureId: walls[0].heightMeasureId || PRO_GLOBAL_CEILING_HEIGHT_ID,
    heightMm: Math.min(...values),
    dropMm: 0,
  };
}

/**
 * @param {import('./session.js').Session|null|undefined} session
 * @param {CeilingPanel|null|undefined} panel
 * @param {{ conservative?: boolean }} [opts]
 * @returns {import('./proSequence.js').EnvelopeResolution}
 */
export function resolveCeilingPanelDrop(session, panel, opts = {}) {
  if (!panel) return { valueMm: null, origin: 'inherited', measureId: null };
  if (panel.dropMeasureId) {
    const readDrop = opts.conservative ? resolveMaxMm : resolveMm;
    const local = readDrop(session, panel.dropMeasureId);
    if (local != null) return { valueMm: local, origin: 'local', measureId: panel.dropMeasureId };
    return { valueMm: null, origin: 'incomplete', measureId: panel.dropMeasureId };
  }
  return { valueMm: null, origin: 'inherited', measureId: null };
}

/**
 * @param {import('./session.js').Session|null|undefined} session
 * @param {CeilingPanel|null|undefined} panel
 * @param {import('./proSequence.js').ProWallItem[]} hostWalls
 * @param {{ conservative?: boolean }} [opts]
 * @returns {import('./proSequence.js').FaceFreeHeight}
 */
export function resolveCeilingPanelFreeHeight(session, panel, hostWalls, opts = {}) {
  if (panel && panel.heightMeasureId) {
    const readHeight = opts.conservative ? resolveMinMm : resolveMm;
    const local = readHeight(session, panel.heightMeasureId);
    const drop = resolveCeilingPanelDrop(session, panel, opts);
    if (local == null) {
      return {
        valueMm: null,
        origin: 'incomplete',
        measureId: panel.heightMeasureId,
        heightMm: null,
        dropMm: drop.valueMm ?? 0,
      };
    }
    if (drop.origin === 'incomplete') {
      return {
        valueMm: null,
        origin: 'incomplete',
        measureId: drop.measureId,
        heightMm: local,
        dropMm: 0,
      };
    }
    const dropMm = drop.valueMm ?? 0;
    return {
      valueMm: local,
      origin: 'local',
      measureId: panel.heightMeasureId,
      heightMm: local + dropMm,
      dropMm,
    };
  }
  const drop = resolveCeilingPanelDrop(session, panel, opts);
  const multi = resolveMultiFaceFreeHeight(session, hostWalls, opts);
  if (multi.origin === 'incomplete') return multi;
  if (drop.origin === 'incomplete') {
    return { ...multi, valueMm: null, origin: 'incomplete', measureId: drop.measureId };
  }
  const dropMm = drop.valueMm ?? 0;
  if (multi.valueMm == null) return { ...multi, dropMm };
  return {
    ...multi,
    valueMm: multi.valueMm - dropMm,
    origin: drop.origin === 'local' ? 'local' : multi.origin,
    dropMm,
  };
}

/**
 * Etapas de coleta para setores, trechos e panos — só ids `pro_*`.
 * @param {import('./session.js').Session} session
 * @returns {import('./guide.js').GuideStep[]}
 */
export function stepsFromSpatialLayout(session) {
  /** @type {import('./guide.js').GuideStep[]} */
  const out = [];
  for (const sector of normalizeSpatialSectors(session.spatialSectors)) {
    if (!sector.defaultHeightMeasureId) continue;
    out.push({
      id: sector.defaultHeightMeasureId,
      guidanceKey: 'pro/room/ceiling-height',
      section: 'B. Alturas',
      kind: 'measure',
      title: `Pé-direito padrão — setor ${sector.label || sector.id}`,
      why: 'Default do setor (Cozinha vs Área de Serviço). Faces sem opt-in herdam daqui antes do padrão do espaço.',
      how: 'Do NPA ao teto no setor. 3 leituras. Sem preenchimento, herda o padrão do ambiente.',
      toolTip: 'D9 Pro vertical. Opcional — só se o setor tiver teto típico diferente do espaço.',
      unit: 'mm',
      required: false,
    });
  }
  const seq = Array.isArray(session.proSequence) ? session.proSequence : [];
  for (const it of seq) {
    if (!it || it.kind !== 'wall') continue;
    const segs = normalizeWallSegments(it.segments, it.order);
    for (const seg of segs) {
      out.push({
        id: seg.startOffsetMeasureId,
        guidanceKey: 'pro/segment/left-offset',
        section: 'A. Planta baixa',
        kind: 'measure',
        title: `Parede ${it.order} trecho ${seg.order} — início`,
        why: 'Onde o trecho começa, a partir do canto esquerdo da parede vista de frente pelo interior.',
        how: 'Olhando de frente pelo interior: do canto esquerdo da parede até a borda esquerda deste trecho. 3 leituras. Zero se encostar no canto.',
        toolTip: 'Trena ao longo da parede.',
        unit: 'mm',
        required: false,
      });
      out.push({
        id: seg.lengthMeasureId,
        guidanceKey: 'pro/segment/width',
        section: 'A. Planta baixa',
        kind: 'measure',
        title: `Parede ${it.order} trecho ${seg.order} — comprimento`,
        why: 'Comprimento deste trecho (variação de altura/forro no meio da face).',
        how: 'Ao longo da parede, só neste trecho. 3 leituras.',
        toolTip: 'Trena no trecho. 3 leituras.',
        unit: 'mm',
        required: true,
      });
      if (seg.heightMeasureId) {
        out.push({
          id: seg.heightMeasureId,
          guidanceKey: 'pro/segment/ceiling-height',
          section: 'B. Alturas',
          kind: 'measure',
          title: `Parede ${it.order} trecho ${seg.order} — pé-direito`,
          why: 'Altura própria deste trecho, distinta do resto da face.',
          how: 'Do NPA ao teto no trecho. 3 leituras.',
          toolTip: 'D9 Pro vertical no trecho.',
          unit: 'mm',
          required: false,
        });
      }
      if (seg.ceilingDrop) {
        out.push({
          id: seg.ceilingDrop.depthMeasureId,
          guidanceKey: 'pro/ceiling_drop/drop',
          section: 'B. Alturas / Rebaixamento',
          kind: 'measure',
          title: `Parede ${it.order} trecho ${seg.order} — queda do rebaixo`,
          why: 'Queda de forro só neste trecho.',
          how: 'Degrau vertical do rebaixo. 3 leituras.',
          toolTip: 'D9 Pro no degrau, ou diferença dos dois pés-direitos.',
          unit: 'mm',
          required: false,
        });
      }
    }
  }
  for (const panel of normalizeCeilingPanels(session.ceilingPanels)) {
    if (panel.placement)
      for (const axis of ['x', 'z'])
        out.push({
          id: axis === 'x' ? panel.placement.xMeasureId : panel.placement.zMeasureId,
          guidanceKey: `pro/ceiling_drop/${axis === 'x' ? 'plan-left' : 'wall-back'}`,
          section: 'B. Alturas / Rebaixamento',
          kind: 'measure',
          title: (panel.label || 'Pano de forro') + ' — posição ' + axis.toUpperCase(),
          why: 'Um cadastro posicionado permite desenhar o mesmo forro nas superfícies que ele alcança.',
          how:
            axis === 'x'
              ? 'Na parede de referência, olhando de frente pelo interior: canto esquerdo até a borda esquerda do pano. Informe 0 se encostar.'
              : 'Da face da parede de referência até a borda traseira do pano, em direção ao ambiente. Informe 0 se encostar.',
          toolTip: '3 leituras; mantenha a mesma parede de referência para X e Z.',
          unit: 'mm',
          required: true,
        });
    out.push({
      id: panel.planLengthMeasureId,
      guidanceKey: 'pro/ceiling_drop/plan-length',
      section: 'B. Alturas / Rebaixamento',
      kind: 'measure',
      title: `${panel.label || 'Pano de forro'} — comprimento em planta (X)`,
      why: 'Tamanho do pano de gesso no eixo longo.',
      how: 'No piso, projetando o contorno do forro. Quando posicionado, meça da esquerda para a direita, paralelo à parede de referência (X). 3 leituras.',
      toolTip: 'Trena no piso. 3 leituras.',
      unit: 'mm',
      required: true,
    });
    out.push({
      id: panel.planWidthMeasureId,
      guidanceKey: 'pro/ceiling_drop/plan-width',
      section: 'B. Alturas / Rebaixamento',
      kind: 'measure',
      title: `${panel.label || 'Pano de forro'} — largura em planta`,
      why: 'Tamanho do pano no eixo curto — fecha o retângulo do forro.',
      how: 'Perpendicular à parede de referência e ao comprimento: profundidade do pano (Z). 3 leituras.',
      toolTip: 'Trena no piso. 3 leituras.',
      unit: 'mm',
      required: true,
    });
    if (panel.dropMeasureId) {
      out.push({
        id: panel.dropMeasureId,
        guidanceKey: 'pro/ceiling_drop/drop',
        section: 'B. Alturas / Rebaixamento',
        kind: 'measure',
        title: `${panel.label || 'Pano de forro'} — queda`,
        why: 'Queda deste pano, não da parede inteira.',
        how: 'Degrau do rebaixo. 3 leituras.',
        toolTip: 'D9 Pro no degrau.',
        unit: 'mm',
        required: false,
      });
    }
    if (panel.heightMeasureId) {
      out.push({
        id: panel.heightMeasureId,
        guidanceKey: 'pro/ceiling_drop/floor-bottom',
        section: 'B. Alturas / Rebaixamento',
        kind: 'measure',
        title: `${panel.label || 'Pano de forro'} — pé-direito sob o pano`,
        why: 'Altura livre sob este pano.',
        how: 'Do NPA à face inferior do forro. 3 leituras.',
        toolTip: 'D9 Pro vertical sob o pano.',
        unit: 'mm',
        required: false,
      });
    }
  }
  return out;
}

/** @param {import('./session.js').Session} session @param {string} panelId @param {string} wallId */
export function positionCeilingPanel(session, panelId, wallId) {
  if (!(session.proSequence || []).some((w) => w.kind === 'wall' && w.id === wallId))
    return session;
  const current = normalizeCeilingPanels(session.ceilingPanels).find((p) => p.id === panelId);
  if (!current || current.placement?.wallId === wallId) return session;
  const old = current.placement ? [current.placement.xMeasureId, current.placement.zMeasureId] : [];
  const prefix = 'pro_ceiling_panel_' + panelId.replace(/^pan_/, '') + '_' + wallId;
  const next = {
    ...session,
    ceilingPanels: normalizeCeilingPanels(session.ceilingPanels).map((p) =>
      p.id === panelId
        ? {
            ...p,
            placement: { wallId, xMeasureId: prefix + '_x', zMeasureId: prefix + '_z' },
            dropMeasureId:
              p.dropMeasureId || 'pro_ceiling_panel_' + panelId.replace(/^pan_/, '') + '_drop',
          }
        : p
    ),
  };
  const cleaned = old.length ? stripMeasureIds(next, old) : next;
  return invalidateWholeLayout(cleaned);
}
