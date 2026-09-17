import { serializeLocalMedia, restoreLocalMedia } from './localMediaCodec.js';
/**
 * Snapshots leves de sessão (D-S3 / DATA-04) — histórico local e Central de recuperação.
 * Guarda metadados + corpo sem fotos grandes (medidas preservadas).
 */

import { hydrateSession } from './session.js';
import { leanMirrorSession, countFilledMeasures } from './sessionLibrary.js';

export const SNAPSHOTS_KEY = 'asbuildo_snapshots_v1';
export const MAX_SNAPSHOTS = 8;

/**
 * @typedef {{
 *   id: string,
 *   savedAt: string,
 *   title: string,
 *   sessionId: string,
 *   reason: string,
 *   description?: string,
 *   measureCount?: number,
 *   session: object,
 * }} SessionSnapshot
 *
 * @typedef {{
 *   id: string,
 *   savedAt: string,
 *   title: string,
 *   sessionId: string,
 *   reason: string,
 *   description: string,
 *   measureCount: number,
 * }} SnapshotSummary
 */

/**
 * @param {Storage|null|undefined} store
 * @returns {Storage|null}
 */
function resolveStore(store) {
  if (store !== undefined && store !== null) return store;
  return typeof localStorage !== 'undefined' ? localStorage : null;
}

/**
 * @param {string} reason
 * @returns {string}
 */
export function describeSnapshotReason(reason) {
  const map = {
    before_new_environment: 'Antes de abrir um novo ambiente',
    before_restore: 'Antes de restaurar um snapshot (desfazer)',
    manual: 'Snapshot manual',
    before_clear: 'Antes de limpar dados',
    survey_revision: 'Versão do levantamento',
    test: 'Teste',
  };
  return map[reason] || reason || 'Snapshot';
}

/**
 * @param {SessionSnapshot} snap
 * @returns {SnapshotSummary}
 */
function summarizeSnapshot(snap) {
  const measures = snap?.session?.measures || {};
  const measureCount =
    typeof snap.measureCount === 'number' ? snap.measureCount : Object.keys(measures).length;
  return {
    id: snap.id,
    savedAt: snap.savedAt,
    title: snap.title || snap.sessionId || snap.id,
    sessionId: snap.sessionId,
    reason: snap.reason || 'manual',
    description: snap.description || describeSnapshotReason(snap.reason),
    measureCount,
  };
}

/**
 * @param {Storage|null|undefined} store
 * @returns {SessionSnapshot[]}
 */
export function listSessionSnapshots(store) {
  const local = resolveStore(store);
  if (!local) return [];
  try {
    const raw = local.getItem(SNAPSHOTS_KEY);
    if (!raw) return [];
    const data = restoreLocalMedia(JSON.parse(raw));
    return Array.isArray(data?.items) ? data.items : [];
  } catch {
    return [];
  }
}

/**
 * Lista resumos para a Central de recuperação (sem corpo completo).
 * @param {Storage|null|undefined} store
 * @returns {SnapshotSummary[]}
 */
export function listSnapshotSummaries(store) {
  return listSessionSnapshots(store).map(summarizeSnapshot);
}

/**
 * @param {SessionSnapshot[]} items
 * @param {Storage|null|undefined} store
 * @returns {{ ok: boolean, error?: string }}
 */
function saveAll(items, store) {
  const local = resolveStore(store);
  if (!local) return { ok: false, error: 'localStorage indisponível' };
  try {
    local.setItem(SNAPSHOTS_KEY, serializeLocalMedia({ items: items.slice(0, MAX_SNAPSHOTS) }));
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'quota' };
  }
}

/**
 * União por id (D-S5): duas abas/aparelhos não perdem snapshot. Empate → savedAt mais recente.
 * @param {unknown} baseList
 * @param {unknown} otherList
 * @returns {SessionSnapshot[]}
 */
export function mergeSnapshotLists(baseList, otherList) {
  /** @type {Map<string, SessionSnapshot>} */
  const byId = new Map();
  /** @param {unknown} item */
  function consider(item) {
    if (!item || typeof item !== 'object') return;
    const row = /** @type {SessionSnapshot} */ (item);
    if (typeof row.id !== 'string' || !row.id) return;
    if (!row.session || typeof row.session !== 'object') return;
    const prev = byId.get(row.id);
    if (!prev) {
      byId.set(row.id, row);
      return;
    }
    const pt = Date.parse(prev.savedAt || '') || 0;
    const nt = Date.parse(row.savedAt || '') || 0;
    if (nt >= pt) byId.set(row.id, row);
  }
  for (const item of Array.isArray(baseList) ? baseList : []) consider(item);
  for (const item of Array.isArray(otherList) ? otherList : []) consider(item);
  return [...byId.values()]
    .sort((a, b) => (Date.parse(b.savedAt || '') || 0) - (Date.parse(a.savedAt || '') || 0))
    .slice(0, MAX_SNAPSHOTS);
}

/**
 * Substitui o histórico local (após merge com o Atlas).
 * @param {unknown} items
 * @param {Storage|null|undefined} store
 */
export function replaceSessionSnapshots(items, store) {
  return saveAll(mergeSnapshotLists(items, []), store);
}

/**
 * Grava snapshot enxuto (sem data URLs de foto).
 * @param {import('./session.js').Session} session
 * @param {{ reason?: string, store?: Storage|null, description?: string }} [opts]
 * @returns {{ ok: boolean, snapshot?: SessionSnapshot, error?: string }}
 */
export function pushSessionSnapshot(session, opts = {}) {
  if (!session?.id) return { ok: false, error: 'sessão sem id' };
  const lean = leanMirrorSession(session);
  // Mesmo critério de entryFromSession (sessionLibrary.js) — achado baixo
  // da auditoria 2026-07-25: antes contava Object.keys(measures).length
  // sem filtro, divergindo da contagem mostrada na Biblioteca.
  const measureCount = countFilledMeasures(session.measures);
  /** @type {SessionSnapshot} */
  const snap = {
    id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    savedAt: new Date().toISOString(),
    title:
      String(session.basicDescription || '')
        .trim()
        .slice(0, 48) ||
      session.surveyScope?.profileId ||
      session.id,
    sessionId: session.id,
    reason: opts.reason || 'manual',
    description: opts.description || describeSnapshotReason(opts.reason || 'manual'),
    measureCount,
    session: lean,
  };
  const prev = listSessionSnapshots(opts.store);
  const next = [snap, ...prev].slice(0, MAX_SNAPSHOTS);
  const saved = saveAll(next, opts.store);
  if (!saved.ok) return { ok: false, error: saved.error };
  return { ok: true, snapshot: snap };
}

/**
 * @param {string} snapshotId
 * @param {Storage|null|undefined} store
 * @returns {import('./session.js').Session|null}
 */
export function restoreSessionSnapshot(snapshotId, store) {
  const items = listSessionSnapshots(store);
  const hit = items.find((s) => s.id === snapshotId);
  if (!hit?.session) return null;
  try {
    return hydrateSession(hit.session);
  } catch {
    return null;
  }
}

/**
 * Apaga um snapshot do histórico.
 * @param {string} snapshotId
 * @param {Storage|null|undefined} store
 * @returns {{ ok: boolean, error?: string }}
 */
export function deleteSessionSnapshot(snapshotId, store) {
  const items = listSessionSnapshots(store);
  const next = items.filter((s) => s.id !== snapshotId);
  if (next.length === items.length) {
    return { ok: false, error: 'snapshot não encontrado' };
  }
  return saveAll(next, store);
}

/**
 * Restaura snapshot como novo ambiente (novo id) e guarda before_restore do atual.
 * @param {string} snapshotId
 * @param {import('./session.js').Session|null|undefined} currentSession
 * @param {(imported: import('./session.js').Session, store?: Storage|null) =>
 *   { ok: boolean, library?: object, session?: import('./session.js').Session, error?: string }} importAsNew
 * @param {Storage|null|undefined} store
 * @returns {{
 *   ok: boolean,
 *   session?: import('./session.js').Session,
 *   library?: object,
 *   undoSnapshotId?: string,
 *   error?: string,
 * }}
 */
export function restoreSnapshotAsNewEnvironment(snapshotId, currentSession, importAsNew, store) {
  const restored = restoreSessionSnapshot(snapshotId, store);
  if (!restored) {
    return { ok: false, error: 'Snapshot corrompido ou ausente.' };
  }
  let undoSnapshotId;
  if (currentSession?.id) {
    const undo = pushSessionSnapshot(currentSession, {
      reason: 'before_restore',
      store,
      description: 'Antes de restaurar (desfazer)',
    });
    if (undo.ok) undoSnapshotId = undo.snapshot?.id;
  }
  const saved = importAsNew(restored, store);
  if (!saved?.ok) {
    return { ok: false, error: saved?.error || 'Falha ao importar snapshot.' };
  }
  return {
    ok: true,
    session: saved.session,
    library: saved.library,
    undoSnapshotId,
  };
}
