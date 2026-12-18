// @ts-check
import { isLocalMediaRef, serializeLocalMedia } from './localMediaCodec.js';
import { mergeMeasureRevisions } from './measureConflicts.js';
/**
 * Biblioteca de ambientes (várias sessões no localStorage).
 *
 * - Índice: asbuildo_library_v1
 * - Corpo: asbuildo_sess_{id}
 * - Migra asbuildo_session_v1 (sessão única legada) na primeira abertura
 */

import { hydrateSession } from './session.js';
import { STORAGE_KEY, LEGACY_SESSION_STORAGE_KEY, parseSessionFile } from './sessionFile.js';
import { mergeSessionBodies } from './sessionMerge.js';
import { listSurveyProjects } from './surveyProjects.js';
import { isSafeImageDataUrl } from './mediaPolicy.js';
import { t } from './i18n.js';
import { ROOM_NAME_MAX, WORK_NAME_MAX, clampSurveyText } from './textLimits.js';
import {
  loadDeletedSessionIds,
  markSessionDeleted,
  SYNC_DELETED_SESSIONS_KEY,
  SYNC_PENDING_DELETIONS_KEY,
  checkSessionDeletionState,
} from './syncTombstones.js';

/**
 * Une medidas de um JSON importado na sessão atual (D-S4).
 * Mesmo id ou ids diferentes: merge de measures/scope pelo mergeSessionBodies
 * com other = importado (preferência do arquivo no empate).
 * @param {import('./session.js').Session} current
 * @param {import('./session.js').Session} imported
 * @returns {{ session: import('./session.js').Session, merge: import('./sessionMerge.js').SessionMergeResult }}
 */
export function mergeImportedSession(current, imported) {
  const base = hydrateSession(current || {});
  const other = hydrateSession(imported || {});
  // força mesmo id para unir measures (import enriquece o ambiente aberto)
  const otherSameId = { ...other, id: base.id || other.id };
  const merge = mergeSessionBodies(base, otherSameId, {
    preferOnTie: 'other',
    preferStep: 'base',
    preferStage: 'base',
    preferFields: 'base',
  });
  merge.session = hydrateSession({
    ...merge.session,
    ...mergeMeasureRevisions(null, base, otherSameId),
  });
  return { session: merge.session, merge };
}

export const LIBRARY_KEY = 'asbuildo_library_v1';
export const SESSION_PREFIX = 'asbuildo_sess_';
/** Backup do índice antes de reconstrução/reindexação. */
export const LIBRARY_INDEX_BACKUP_KEY = 'asbuildo_library_index_backup_v1';

/**
 * @typedef {{
 *   id: string,
 *   title: string,
 *   profileId: string,
 *   updatedAt: string,
 *   stage: string,
 *   measureCount: number,
 *   hasPhoto: boolean,
 *   projectId?: string,
 *   projectName?: string,
 *   locationKind?: 'room'|'work',
 *   archived?: boolean,
 *   surveyProjectCount?: number,
 *   surveyProjects?: Array<{ id: string, name: string, kind: string, archived: boolean, status?:string, startedAt?:string, completedAt?:string, statusUpdatedAt?:string }>,
 * }} LibraryEntry
 *
 * @typedef {{
 *   id: string,
 *   name: string,
 *   archived?: boolean,
 * }} LibraryWork
 *
 * @typedef {{
 *   activeId: string|null,
 *   entries: LibraryEntry[],
 *   projects?: LibraryWork[],
 * }} SessionLibrary
 *
 * @typedef {{
 *   id: string,
 *   name: string,
 *   count: number,
 * }} LibraryProjectSummary
 *
 * @typedef {{
 *   projectId: string|null,
 *   projectName: string,
 *   entries: LibraryEntry[],
 * }} LibraryProjectGroup
 */

/**
 * @param {Storage|null|undefined} store
 * @returns {Storage|null}
 */
function resolveStore(store) {
  if (store !== undefined) return store;
  return typeof localStorage !== 'undefined' ? localStorage : null;
}

/**
 * @param {string} id
 */
export function sessionStorageKey(id) {
  return `${SESSION_PREFIX}${id}`;
}

/**
 * Título amigável a partir da sessão.
 * Ordem: `roomName` (identidade do cômodo) → descrição legada → "Sem nome".
 * Nunca usa o id de perfil (`essential`, etc.) como nome do cômodo.
 * @param {import('./session.js').Session} session
 * @param {{ locale?: string|null }} [opts]
 */
export function deriveSessionTitle(session, opts = {}) {
  const room = String(session?.roomName || '').trim();
  if (room) return room.length > 48 ? `${room.slice(0, 45)}…` : room;
  // Legado: antes o nome do cômodo vivia só em basicDescription.
  const desc = String(session?.basicDescription || '').trim();
  if (desc) return desc.length > 48 ? `${desc.slice(0, 45)}…` : desc;
  const loc = opts.locale || session?.settings?.locale || 'pt-BR';
  return loc === 'en-US' ? 'Unnamed room' : 'Sem nome';
}

/**
 * Conta medidas "resolvidas" (número real, N/A ou ausente) — ignora entradas
 * tocadas só por uma nota/anexo (ex. `recordStepNote`), que ainda não têm
 * uma resposta definitiva. Fonte canônica única do critério de contagem:
 * antes, `pushSessionSnapshot` (sessionHistory.js) contava
 * `Object.keys(measures).length` sem filtro nenhum, então a mesma sessão
 * podia mostrar números diferentes de "pontos" na Biblioteca vs. na Central
 * de recuperação (achado baixo da auditoria 2026-07-25).
 * @param {Record<string, { asBuiltMm?: number|null, notApplicable?: boolean, status?: string, measureLater?: boolean }>|null|undefined} measures
 * @returns {number}
 */
export function countFilledMeasures(measures) {
  return Object.values(measures || {}).filter((m) => {
    if (!m) return false;
    // “medir depois” não conta como preenchido
    if (m.measureLater || m.status === 'later') return false;
    const hasPointFn =
      typeof (/** @type {any} */ (m).pointFunction) === 'string' &&
      /** @type {any} */ (m).pointFunction.trim().length > 0;
    return (
      m.asBuiltMm != null ||
      m.notApplicable ||
      m.status === 'absent' ||
      m.status === 'unmeasured' ||
      hasPointFn
    );
  }).length;
}

/**
 * @param {import('./session.js').Session} session
 * @returns {LibraryEntry}
 */
export function entryFromSession(session) {
  // Historical index projectId/projectName identify the work. workId/workName
  // are its portable snapshot, distinct from the session's surveyProjects.
  const measureCount = countFilledMeasures(session?.measures);
  const surveyProjects = listSurveyProjects(session, { includeArchived: true }).map((p) => ({
    id: p.id,
    name: p.name,
    kind: p.kind,
    archived: p.archived === true,
    status: p.status,
    startedAt: p.startedAt,
    completedAt: p.completedAt,
    statusUpdatedAt: p.statusUpdatedAt,
  }));
  return {
    id: session.id,
    ...(session.workId
      ? { projectId: session.workId, projectName: session.workName || session.workId }
      : {}),
    locationKind: session.locationKind === 'work' ? 'work' : 'room',
    ...(session.archived === true ? { archived: true } : {}),
    surveyProjectCount: surveyProjects.filter((p) => !p.archived).length,
    surveyProjects,
    title: deriveSessionTitle(session),
    profileId: session.surveyScope?.profileId || session.roomType || 'generic',
    updatedAt: new Date().toISOString(),
    stage: session.stage || 'intake',
    measureCount,
    hasPhoto: Boolean(
      (Array.isArray(session.widePhotos) &&
        session.widePhotos.some(
          (p) => isSafeImageDataUrl(p?.dataUrl) || isLocalMediaRef(p?.dataUrl)
        )) ||
      isSafeImageDataUrl(session.widePhotoDataUrl) ||
      isLocalMediaRef(session.widePhotoDataUrl)
    ),
  };
}

/** Rótulo canônico para entradas sem projeto (F6). */
export const NO_PROJECT_LABEL = 'Sem projeto';

/**
 * Gera um id de projeto estável o bastante para o índice local.
 * @returns {string}
 */
export function createProjectId() {
  return `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Lista obras distintas presentes no índice (ignora "Sem projeto").
 * @param {SessionLibrary|{ entries?: LibraryEntry[], projects?: Array<{ id?: string, name?: string, archived?: boolean }> }|null|undefined} library
 * @param {{ includeArchived?: boolean }} [opts]
 * @returns {Array<LibraryProjectSummary & { archived?: boolean }>}
 */
export function listProjects(library, opts = {}) {
  const includeArchived = opts.includeArchived === true;
  /** @type {Map<string, LibraryProjectSummary & { archived?: boolean }>} */
  const byId = new Map();
  for (const project of library?.projects || []) {
    const id = typeof project?.id === 'string' ? project.id.trim() : '';
    if (!id) continue;
    const name = typeof project?.name === 'string' ? project.name.trim() : '';
    byId.set(id, { id, name: name || id, count: 0, archived: project?.archived === true });
  }
  for (const e of library?.entries || []) {
    const id = typeof e?.projectId === 'string' ? e.projectId.trim() : '';
    if (!id) continue;
    const nameRaw = typeof e.projectName === 'string' ? e.projectName.trim() : '';
    const prev = byId.get(id);
    if (!prev) {
      byId.set(id, {
        id,
        name: nameRaw || id,
        count: e?.archived === true ? 0 : 1,
        archived: false,
      });
    } else {
      if (e?.archived !== true) prev.count += 1;
      if (nameRaw) prev.name = nameRaw;
    }
  }
  return [...byId.values()]
    .filter((item) => includeArchived || !item.archived)
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'pt-BR', { sensitivity: 'base' }));
}

/**
 * Agrupa entradas por obra. Entradas sem projectId caem em "Sem projeto"
 * (projectId null).
 * @param {LibraryEntry[]|null|undefined} entries
 * @param {{ noProjectLabel?: string, projects?: Array<{ id?: string, name?: string, archived?: boolean }>, includeArchivedWorks?: boolean }} [opts]
 * @returns {Array<LibraryProjectGroup & { archived?: boolean }>}
 */
export function groupEntriesByProject(entries, opts = {}) {
  const noProjectLabel = opts.noProjectLabel || NO_PROJECT_LABEL;
  const includeArchivedWorks = opts.includeArchivedWorks === true;
  /** @type {Map<string, LibraryProjectGroup & { archived?: boolean }>} */
  const groups = new Map();
  /** @type {Set<string>} */
  const archivedWorkIds = new Set();
  for (const project of opts.projects || []) {
    const id = typeof project?.id === 'string' ? project.id.trim() : '';
    if (!id) continue;
    const isArch = project?.archived === true;
    if (isArch) archivedWorkIds.add(id);
    if (isArch && !includeArchivedWorks) continue;
    const name = typeof project?.name === 'string' ? project.name.trim() : '';
    groups.set(id, {
      projectId: id,
      projectName: name || id,
      archived: isArch,
      entries: [],
    });
  }
  for (const e of entries || []) {
    if (!e?.id) continue;
    const pid = typeof e.projectId === 'string' && e.projectId.trim() ? e.projectId.trim() : null;
    if (pid && archivedWorkIds.has(pid) && !includeArchivedWorks) continue;
    const key = pid || '';
    let g = groups.get(key);
    if (!g) {
      const nameRaw = typeof e.projectName === 'string' ? e.projectName.trim() : '';
      g = {
        projectId: pid,
        projectName: pid ? nameRaw || pid : noProjectLabel,
        archived: pid ? archivedWorkIds.has(pid) : false,
        entries: [],
      };
      groups.set(key, g);
    } else if (pid) {
      const nameRaw = typeof e.projectName === 'string' ? e.projectName.trim() : '';
      if (nameRaw) g.projectName = nameRaw;
    }
    g.entries.push(e);
  }
  const named = [...groups.values()]
    .filter((g) => g.projectId)
    .sort((a, b) =>
      String(a.projectName).localeCompare(String(b.projectName), 'pt-BR', {
        sensitivity: 'base',
      })
    );
  const ungrouped = groups.get('');
  /** @type {Array<LibraryProjectGroup & { archived?: boolean }>} */
  const out = [];
  if (ungrouped) out.push(ungrouped);
  out.push(...named);
  return out;
}

/**
 * Obras explícitas mais as que ainda só existem no vínculo dos cômodos.
 * Uma obra sem cômodo permanece.
 * @param {unknown} raw
 * @param {LibraryEntry[]} entries
 */
function normalizeProjects(raw, entries) {
  /** @type {Map<string, { id: string, name: string, archived?: boolean }>} */
  const byId = new Map();
  const list = Array.isArray(raw) ? raw : [];
  for (const item of list) {
    const id = typeof item?.id === 'string' ? item.id.trim() : '';
    if (!id) continue;
    const name = typeof item?.name === 'string' ? item.name.trim() : '';
    byId.set(id, {
      id,
      name: name || id,
      ...(item?.archived === true ? { archived: true } : {}),
    });
  }
  for (const entry of entries || []) {
    const id = typeof entry?.projectId === 'string' ? entry.projectId.trim() : '';
    if (!id) continue;
    const name = typeof entry?.projectName === 'string' ? entry.projectName.trim() : '';
    const prev = byId.get(id);
    if (!prev) byId.set(id, { id, name: name || id });
    else if (name) prev.name = name;
  }
  return [...byId.values()];
}

export function loadLibrary(store) {
  const local = resolveStore(store);
  if (!local) return { activeId: null, entries: [], projects: [] };
  try {
    const raw = local.getItem(LIBRARY_KEY);
    if (!raw) return { activeId: null, entries: [], projects: [] };
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return { activeId: null, entries: [], projects: [] };
    const entries = Array.isArray(data.entries) ? data.entries.filter((e) => e && e.id) : [];
    return {
      activeId: typeof data.activeId === 'string' ? data.activeId : null,
      entries,
      projects: normalizeProjects(data.projects, entries),
    };
  } catch {
    return { activeId: null, entries: [], projects: [] };
  }
}

/**
 * @param {SessionLibrary} lib
 * @param {Storage|null} [store]
 */
function saveLibrary(lib, store) {
  const local = resolveStore(store);
  if (!local) return { ok: /** @type {false} */ (false), error: 'localStorage indisponível.' };
  try {
    local.setItem(
      LIBRARY_KEY,
      JSON.stringify({
        activeId: lib.activeId || null,
        entries: lib.entries || [],
        projects: Array.isArray(lib.projects) ? lib.projects : [],
      })
    );
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error:
        e && typeof e === 'object' && 'name' in e && e.name === 'QuotaExceededError'
          ? 'Espaço do navegador cheio ao gravar índice de ambientes.'
          : e instanceof Error
            ? e.message
            : 'Falha ao gravar biblioteca',
    };
  }
}

/**
 * Migra sessão única legada (STORAGE_KEY) para a biblioteca.
 * @param {Storage|null} [store]
 * @param {Storage|null} [sessionStore]
 * @returns {{ migrated: boolean, library: SessionLibrary }}
 */
function migrateLegacyToLibrary(store, sessionStore) {
  const local = resolveStore(store);
  const lib = loadLibrary(local);
  if (!local) return { migrated: false, library: lib };
  if (lib.entries.length > 0) return { migrated: false, library: lib };

  let raw = local.getItem(STORAGE_KEY);
  if (!raw && sessionStore) {
    raw = sessionStore.getItem(LEGACY_SESSION_STORAGE_KEY);
  }
  if (!raw) return { migrated: false, library: lib };

  const parsed = parseSessionFile(raw);
  if (!parsed.ok) return { migrated: false, library: lib };

  const session = parsed.session;
  if (!checkSessionDeletionState(local).ok) return { migrated: false, library: lib };
  if (loadDeletedSessionIds(local).includes(session.id)) return { migrated: false, library: lib };
  const key = sessionStorageKey(session.id);
  try {
    local.setItem(key, serializeLocalMedia(session));
  } catch {
    return { migrated: false, library: lib };
  }

  const next = {
    activeId: session.id,
    entries: [entryFromSession(session)],
  };
  saveLibrary(next, local);
  // Mantém STORAGE_KEY como espelho enxuto da ativa (compat; sem foto/anexos)
  try {
    local.setItem(STORAGE_KEY, JSON.stringify(leanMirrorSession(session)));
  } catch {
    /* ignore */
  }
  if (sessionStore) {
    try {
      sessionStore.removeItem(LEGACY_SESSION_STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }
  return { migrated: true, library: next };
}

/**
 * @param {string} id
 * @param {Storage|null} [store]
 * @returns {import('./session.js').Session|null}
 */
export function loadSessionById(id, store) {
  const local = resolveStore(store);
  if (!local || !id) return null;
  if (!checkSessionDeletionState(local).ok) return null;
  if (loadDeletedSessionIds(local).includes(id)) return null;
  try {
    const raw = local.getItem(sessionStorageKey(id));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const body = parsed?.session && typeof parsed.session === 'object' ? parsed.session : parsed;
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
    const bodyId = typeof body.id === 'string' ? body.id.trim() : '';
    if (bodyId && bodyId !== id) {
      // O slot é a autoridade. Nunca hidratar/tocar o ID divergente.
      return null;
    }
    const repairedMissingId = !bodyId;
    if (repairedMissingId) body.id = id;
    const workEntry = loadLibrary(local).entries.find((e) => e.id === id);
    let session = hydrateSession({
      ...body,
      ...(workEntry
        ? { workId: workEntry.projectId || null, workName: workEntry.projectName || '' }
        : {}),
    });
    if (session.id !== id) return null;
    if (repairedMissingId) {
      /** @type {import('./audit.js').AuditFinding} */
      const finding = {
        code: 'session_id_repaired_from_slot',
        severity: 'warn',
        message: `Corpo sem ID reparado com o ID do slot ${id}.`,
        detail: `slot=${id}`,
        fixed: true,
      };
      session = {
        ...session,
        auditLog: [finding, ...(Array.isArray(session.auditLog) ? session.auditLog : [])],
      };
    }
    const repairedUnsafeMedia = session.auditLog.some(
      (finding) => finding?.code === 'unsafe_attachment_stripped' && finding.fixed === true
    );
    if (repairedMissingId || repairedUnsafeMedia) {
      try {
        // Repara exatamente o mesmo slot e preserva a identidade da biblioteca.
        local.setItem(sessionStorageKey(id), serializeLocalMedia(session));
      } catch {
        // Ainda retorna a sessão reparada em memória se a quota estiver cheia.
      }
    }
    return session;
  } catch {
    return null;
  }
}

/**
 * @param {unknown} e
 * @returns {boolean}
 */
export function isQuotaExceededError(e) {
  if (!e || typeof e !== 'object') return false;
  if ('name' in e && e.name === 'QuotaExceededError') return true;
  if ('code' in e && (e.code === 22 || e.code === 1014)) return true;
  return false;
}

/**
 * Sessão sem foto embutida (fallback de cota).
 * @param {import('./session.js').Session} session
 */
/**
 * Remove anexos de foto de todas as etapas (fallback de cota).
 * @param {import('./session.js').Session} session
 */
export function stripStepAttachments(session) {
  if (!session?.measures) return session;
  /** @type {Record<string, import('./session.js').MeasureEntry>} */
  const measures = {};
  for (const [k, m] of Object.entries(session.measures)) {
    if (!m || typeof m !== 'object') continue;
    measures[k] = { ...m, attachments: [] };
  }
  return { ...session, measures };
}

export function stripSessionPhoto(session) {
  if (!session) return session;
  const base = {
    ...session,
    widePhotoDataUrl: null,
    widePhotoName: session.widePhotoName
      ? `${session.widePhotoName} (removida por limite de armazenamento)`
      : '(foto removida por limite de armazenamento)',
    widePhotos: [],
    clarifiedPhotos: [],
  };
  // Cota: tira também anexos de etapa (croqui/ângulos) se existirem
  return stripStepAttachments(base);
}

/**
 * Grava chave no Storage; em QuotaExceeded tenta sem foto.
 * @param {Storage} local
 * @param {string} key
 * @param {import('./session.js').Session} session
 * @returns {{ ok: true, session: import('./session.js').Session, photoStripped: boolean }
 *          | { ok: false, error: string }}
 */
export function writeSessionBody(local, key, session) {
  // A write-only sink does not own an authority registry. Keep the legacy
  // low-level contract by consulting the ambient registry in that case;
  // an actual Storage reader that throws still fails closed.
  const authorityStore = typeof local?.getItem === 'function' ? local : undefined;
  const state = checkSessionDeletionState(authorityStore);
  if (!state.ok) return { ok: false, error: state.error || 'Armazenamento bloqueado.' };
  if (session?.id && loadDeletedSessionIds(authorityStore).includes(session.id))
    return {
      ok: false,
      error: 'Este cômodo foi excluído; o writer não pode recriar a identidade.',
    };
  try {
    local.setItem(key, serializeLocalMedia(session));
    return { ok: true, session, photoStripped: false };
  } catch (e) {
    if (!isQuotaExceededError(e)) {
      return {
        ok: false,
        error: e instanceof Error ? e.message : 'Falha ao gravar sessão',
      };
    }
    if (serializeLocalMedia(session).includes('asbuildo-media-v1:'))
      return {
        ok: false,
        error:
          'Espaço insuficiente para salvar os dados. Originais preservados no banco de fotos; baixe um backup e libere espaço.',
      };
    // Fallback de cota do formato antigo, antes de preparar seus binários.
    const stripped = stripSessionPhoto(session);
    try {
      local.setItem(key, serializeLocalMedia(stripped));
      return { ok: true, session: stripped, photoStripped: true };
    } catch (e2) {
      if (isQuotaExceededError(e2)) {
        return {
          ok: false,
          error:
            'Espaço do navegador cheio. Apague ambientes antigos ou baixe o arquivo de sessão.',
        };
      }
      return {
        ok: false,
        error: e2 instanceof Error ? e2.message : 'Falha ao gravar sessão',
      };
    }
  }
}

/**
 * Espelho legado enxuto (STORAGE_KEY): sem foto ampla nem anexos de etapa.
 * Corpo completo fica em asbuildo_sess_{id}. Medidas numéricas preservadas.
 * @param {import('./session.js').Session} session
 * @returns {import('./session.js').Session}
 */
export function leanMirrorSession(session) {
  if (!session || typeof session !== 'object') return session;
  const measures = session.measures && typeof session.measures === 'object' ? session.measures : {};
  /** @type {Record<string, import('./session.js').MeasureEntry>} */
  const leanMeasures = {};
  for (const [id, ent] of Object.entries(measures)) {
    if (!ent || typeof ent !== 'object') continue;
    leanMeasures[id] = {
      ...ent,
      attachments: [],
    };
  }
  const leanConflicts =
    session.measureConflicts && typeof session.measureConflicts === 'object'
      ? Object.fromEntries(
          Object.entries(session.measureConflicts).map(([cid, conflict]) => {
            if (!conflict || typeof conflict !== 'object') return [cid, conflict];
            const variants = Array.isArray(conflict.variants)
              ? conflict.variants.map((v) =>
                  v && typeof v === 'object' ? { ...v, attachments: [] } : v
                )
              : conflict.variants;
            return [cid, { ...conflict, variants }];
          })
        )
      : session.measureConflicts;
  const leanProjects = Array.isArray(session.surveyProjects)
    ? session.surveyProjects.map((p) => {
        if (!p || typeof p !== 'object' || !p.docRevisionState) return p;
        return {
          ...p,
          docRevisionState: {
            ...p.docRevisionState,
            frozenSnapshot: null,
            previousFrozenRevision: null,
            documentRevisions: [],
          },
        };
      })
    : session.surveyProjects;
  return {
    ...session,
    widePhotoDataUrl: null,
    widePhotos: [],
    clarifiedPhotos: [],
    frozenSnapshot: null,
    previousFrozenRevision: null,
    documentRevisions: [],
    measures: leanMeasures,
    ...(Array.isArray(leanProjects) ? { surveyProjects: leanProjects } : {}),
    ...(leanConflicts !== undefined ? { measureConflicts: leanConflicts } : {}),
  };
}

/**
 * Grava sessão no slot da biblioteca e atualiza índice.
 * Em cota cheia: tenta de novo sem foto (medidas preservadas).
 * @param {import('./session.js').Session} session
 * @param {Storage|null} [store]
 * @returns {{ ok: true, library: SessionLibrary, session: import('./session.js').Session, warning?: string }
 *          | { ok: false, error: string }}
 */
function writeSessionToLibrary(session, store, opts = {}) {
  const local = resolveStore(store);
  if (!local) return { ok: /** @type {false} */ (false), error: 'localStorage indisponível.' };
  if (!session?.id) return { ok: false, error: 'Sessão sem id.' };
  const state = checkSessionDeletionState(local);
  if (!state.ok) return { ok: false, error: state.error || 'Armazenamento bloqueado.' };
  if (loadDeletedSessionIds(local).includes(session.id))
    return {
      ok: false,
      error: 'Este cômodo foi excluído. Recupere o rascunho como um novo ambiente.',
    };

  let toWrite = session;
  if (opts.mergeExisting !== false) {
    // Save normal/multi-aba: writer vence escalares, medidas são reconciliadas.
    const existing = loadSessionById(session.id, local);
    if (!existing && local.getItem(sessionStorageKey(session.id))) {
      return {
        ok: false,
        error:
          'A versão armazenada não pôde ser lida. Recarregue a mídia antes de salvar; o documento existente foi preservado.',
      };
    }
    if (existing && existing.id === session.id) {
      try {
        const merged = mergeSessionBodies(existing, session, {
          preferOnTie: 'other',
          preferFields: 'other',
          trackMeasureConflicts: false,
        });
        toWrite = merged.session;
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Conflito de dados impediu a mesclagem segura deste cômodo.',
        };
      }
    }
  }

  const bodyKey = sessionStorageKey(session.id);
  const previousBody = local.getItem(bodyKey);
  const previousMirror = local.getItem(STORAGE_KEY);
  const workEntry = loadLibrary(local).entries.find((e) => e.id === session.id);
  if (workEntry && opts.preserveExistingProject !== false) {
    toWrite = {
      ...toWrite,
      workId: workEntry.projectId || null,
      workName: workEntry.projectName || '',
    };
  }
  const wrote = writeSessionBody(local, bodyKey, toWrite);
  if (!wrote.ok) return { ok: false, error: wrote.error };

  const savedSession = wrote.session;
  const lib = loadLibrary(local);
  const promoteActive = opts.promoteActive !== false;
  const nextActiveId = promoteActive ? savedSession.id : lib.activeId || null;
  // Espelho legado = cômodo ativo. Pull de ausentes não pode sobrescrever.
  if (nextActiveId === savedSession.id) {
    const mirrorPayload = leanMirrorSession(savedSession);
    const mirror = writeSessionBody(local, STORAGE_KEY, mirrorPayload);
    if (!mirror.ok && !wrote.photoStripped) {
      // espelho falhou; corpo principal ok — não rebaixa a sessão ativa
    }
  }

  const prev = (lib.entries || []).find((e) => e.id === savedSession.id);
  const entry = entryFromSession(savedSession);
  // Se a sessão tem roomName explícito, o título da lista acompanha o nome
  // do cômodo. Senão, renomeação manual na lista permanece estável.
  const roomNamed = String(savedSession?.roomName || '').trim();
  if (roomNamed) {
    entry.title = roomNamed.length > 48 ? `${roomNamed.slice(0, 45)}…` : roomNamed;
  } else if (opts.preserveExistingTitle !== false && prev?.title && String(prev.title).trim()) {
    entry.title = String(prev.title).trim();
  }
  // F6: vínculo de projeto vive só no índice — preserve como o título.
  if (opts.preserveExistingProject !== false && prev) {
    const pid = typeof prev.projectId === 'string' ? prev.projectId.trim() : '';
    if (pid) {
      entry.projectId = pid;
      const pname = typeof prev.projectName === 'string' ? prev.projectName.trim() : '';
      if (pname) entry.projectName = pname;
    }
  }
  const others = (lib.entries || []).filter((e) => e.id !== savedSession.id);
  const next = {
    activeId: nextActiveId,
    entries: [entry, ...others].sort((a, b) =>
      String(b.updatedAt).localeCompare(String(a.updatedAt))
    ),
    projects: lib.projects || [],
  };
  const saved = saveLibrary(next, local);
  if (!saved.ok) {
    for (const [key, value] of /** @type {[string, string|null][]} */ ([
      [bodyKey, previousBody],
      [STORAGE_KEY, previousMirror],
    ])) {
      try {
        if (value === null) local.removeItem(key);
        else local.setItem(key, value);
      } catch {
        /* Report failure; retain memory and available previous data. */
      }
    }
    return { ok: false, error: saved.error || 'Falha ao salvar biblioteca.' };
  }

  /** @type {{ ok: true, library: SessionLibrary, session: import('./session.js').Session, warning?: string }} */
  const out = { ok: true, library: next, session: savedSession };
  if (wrote.photoStripped) {
    out.warning =
      'Espaço do navegador limitado: a foto foi removida para salvar as medidas. Baixe o arquivo de sessão e apague ambientes antigos se precisar da foto.';
  }
  return out;
}

/**
 * Save normal da aplicação: reconcilia a mesma sessão com outra aba.
 * @param {import('./session.js').Session} session
 * @param {Storage|null} [store]
 * @param {{ mergeExisting?: boolean }} [opts]
 */
export function saveSessionToLibrary(session, store, opts = {}) {
  return writeSessionToLibrary(session, store, {
    mergeExisting: opts.mergeExisting !== false,
    preserveExistingTitle: true,
    promoteActive: true,
  });
}

/**
 * Grava/atualiza o cômodo no índice sem torná-lo o ativo (pull de ausentes).
 * @param {import('./session.js').Session} session
 * @param {Storage|null} [store]
 */
export function upsertSessionInLibrary(session, store) {
  return writeSessionToLibrary(session, store, {
    mergeExisting: true,
    preserveExistingTitle: true,
    promoteActive: false,
  });
}

/**
 * Substituição fiel: grava o corpo informado no mesmo ID, sem união com o slot.
 * @param {import('./session.js').Session} session
 * @param {Storage|null} [store]
 */
export function replaceSessionInLibrary(session, store) {
  return writeSessionToLibrary(session, store, {
    mergeExisting: false,
    preserveExistingTitle: false,
    preserveExistingProject: false,
    promoteActive: loadLibrary(store).activeId === session.id,
  });
}

/**
 * Importação segura padrão: clona o arquivo com uma identidade nova.
 * @param {import('./session.js').Session} imported
 * @param {Storage|null} [store]
 */
export function importSessionAsNew(imported, store, opts = {}) {
  const local = resolveStore(store);
  if (!local) return { ok: /** @type {false} */ (false), error: 'localStorage indisponível.' };
  const source = hydrateSession(imported || {});
  const originalId = source.id;
  let id;
  do {
    id = `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
  } while (local.getItem(sessionStorageKey(id)));
  if (
    opts.id &&
    /^[A-Za-z0-9._-]{6,80}$/.test(opts.id) &&
    !local.getItem(sessionStorageKey(opts.id))
  )
    id = opts.id;
  /** @type {import('./audit.js').AuditFinding} */
  const finding = {
    code: 'session_imported_as_new',
    severity: 'info',
    message: `Arquivo ${originalId} importado como novo ambiente ${id}.`,
    detail: `source_id=${originalId}`,
    fixed: true,
  };
  const cloned = {
    ...source,
    id,
    auditLog: [finding, ...(Array.isArray(source.auditLog) ? source.auditLog : [])],
  };
  return replaceSessionInLibrary(cloned, local);
}

/**
 * Resumo sem mutação para confirmação de merge/replace.
 * @param {import('./session.js').Session} current
 * @param {import('./session.js').Session} imported
 */
export function summarizeImportDiff(current, imported) {
  const currentMeasures = current?.measures || {};
  const importedMeasures = imported?.measures || {};
  const currentIds = new Set(Object.keys(currentMeasures));
  const importedIds = new Set(Object.keys(importedMeasures));
  let added = 0;
  let changed = 0;
  for (const id of importedIds) {
    if (!currentIds.has(id)) {
      added++;
      continue;
    }
    if (JSON.stringify(currentMeasures[id]) !== JSON.stringify(importedMeasures[id])) {
      changed++;
    }
  }
  const absentFromFile = [...currentIds].filter((id) => !importedIds.has(id)).length;
  return {
    added,
    changed,
    absentFromFile,
    importedTotal: importedIds.size,
    currentTotal: currentIds.size,
    text: `Arquivo: ${importedIds.size} ponto(s) · novos: ${added} · conflitos/alterados: ${changed} · existentes ausentes no arquivo: ${absentFromFile}.`,
  };
}

/**
 * Mensagem de UI após gravar foto (não força “sucesso” se a cota removeu a foto).
 * @param {{ ok?: boolean, warning?: string, error?: string, photoStripped?: boolean }|null} save
 * @param {{ hasPhoto?: boolean, compressWarning?: string, fallbackError?: string, locale?: string|null }} [opts]
 * @returns {{ kind: 'success'|'warn'|'error', text: string }}
 */
export function messageAfterPhotoPersist(save, opts = {}) {
  const loc = opts.locale;
  if (!save || save.ok === false) {
    return {
      kind: 'error',
      text: save?.error || opts.fallbackError || t('photo.persist.fail', loc),
    };
  }
  const stripped = Boolean(save.warning) || Boolean(save.photoStripped) || opts.hasPhoto === false;
  if (stripped) {
    return {
      kind: 'warn',
      text: save.warning || t('photo.persist.stripped', loc),
    };
  }
  return {
    kind: 'success',
    text: opts.compressWarning || t('photo.persist.ok', loc),
  };
}

/**
 * Chave de storage afeta a biblioteca / sessão ativa?
 * @param {string|null} key
 */
export function shouldReconcileStorageKey(key) {
  if (key == null) return true; // clear()
  if (key === LIBRARY_KEY || key === STORAGE_KEY) return true;
  if (String(key).startsWith(SESSION_PREFIX)) return true;
  return false;
}

/**
 * Reconcilia estado a partir do Storage (outra aba ou reload).
 * Índice: last-write-wins no activeId. Corpo do id atual: **merge de medidas**
 * com a cópia em memória (se fornecida), em vez de substituir às cegas.
 * @param {{ local?: Storage|null, session?: Storage|null }} [stores]
 * @param {{ currentSessionId?: string|null, localSession?: import('./session.js').Session|null, preferLocalFields?: boolean }} [opts]
 * @returns {{
 *   library: SessionLibrary,
 *   session: import('./session.js').Session|null,
 *   activeChanged: boolean,
 *   migrated: boolean,
 *   merge: import('./sessionMerge.js').SessionMergeResult|null,
 * }}
 */
export function reconcileLibraryFromStorage(stores = {}, opts = {}) {
  const boot = bootstrapLibrary(stores);
  const prevId = opts.currentSessionId ?? null;
  const activeId = boot.library.activeId;
  const activeChanged = Boolean(prevId && activeId && prevId !== activeId);
  // Se o id atual ainda existe no índice, preferir esse corpo (possivelmente merge)
  let session = boot.session;
  /** @type {import('./sessionMerge.js').SessionMergeResult|null} */
  let merge = null;
  if (prevId && loadSessionById(prevId, stores.local !== undefined ? stores.local : undefined)) {
    const remote = loadSessionById(prevId, resolveStore(stores.local));
    if (remote) {
      const localSess = opts.localSession;
      if (localSess && localSess.id === remote.id) {
        // base = cópia desta aba; other = storage (outra aba gravou)
        // preferStep base = mantém etapa aberta nesta aba; medidas: other no empate
        try {
          merge = mergeSessionBodies(localSess, remote, {
            preferOnTie: 'other',
            preferStep: 'base',
            preferFields: opts.preferLocalFields ? 'base' : 'other',
          });
          session = merge.session;
        } catch {
          session = localSess;
        }
      } else {
        session = remote;
      }
      return {
        library: boot.library,
        session,
        activeChanged: false,
        migrated: boot.migrated,
        merge,
      };
    }
  }
  return {
    library: boot.library,
    session,
    activeChanged,
    migrated: boot.migrated,
    merge: null,
  };
}

/**
 * @param {string} id
 * @param {Storage|null} [store]
 */
export function setActiveSessionId(id, store) {
  const local = resolveStore(store);
  const lib = loadLibrary(local);
  const next = { ...lib, activeId: id };
  saveLibrary(next, local);
  const session = loadSessionById(id, local);
  if (session && local) {
    try {
      local.setItem(STORAGE_KEY, JSON.stringify(leanMirrorSession(session)));
    } catch {
      /* ignore */
    }
  }
  return next;
}

/**
 * @param {string} id
 * @param {string} title
 * @param {Storage|null} [store]
 */
export function renameLibraryEntry(id, title, store) {
  const local = resolveStore(store);
  const lib = loadLibrary(local);
  const t = clampSurveyText(String(title || ''), ROOM_NAME_MAX) || 'Ambiente';
  const nowIso = new Date().toISOString();
  const entries = lib.entries.map((e) => (e.id === id ? { ...e, title: t, updatedAt: nowIso } : e));
  const next = { ...lib, entries };
  saveLibrary(next, local);
  if (local && id) {
    const existing = loadSessionById(id, local);
    if (existing) {
      writeSessionBody(local, sessionStorageKey(id), {
        ...existing,
        roomName: t,
        updatedAt: nowIso,
      });
    }
  }
  return next;
}

/**
 * Associa (ou remove) um ambiente a um projeto no índice.
 * projectId/projectName null/vazio → remove do projeto ("Sem projeto").
 * @param {string} id
 * @param {string|null|undefined} projectId
 * @param {string|null|undefined} projectName
 * @param {Storage|null} [store]
 * @returns {SessionLibrary & { ok?: boolean, error?: string }}
 */
export function setLibraryEntryProject(id, projectId, projectName, store) {
  const local = resolveStore(store);
  const lib = loadLibrary(local);
  const state = checkSessionDeletionState(local);
  if (!state.ok) return { ...lib, ok: false, error: state.error };
  if (!local || loadDeletedSessionIds(local).includes(id))
    return { ...lib, ok: false, error: 'Cômodo excluído ou armazenamento indisponível.' };
  const pid = typeof projectId === 'string' ? projectId.trim() : '';
  const pname = typeof projectName === 'string' ? clampSurveyText(projectName, WORK_NAME_MAX) : '';
  const now = new Date().toISOString();
  const entries = (lib.entries || []).map((e) => {
    if (e.id !== id) {
      // Alinha o nome em todas as entradas do mesmo projeto quando informado.
      if (pid && pname && e.projectId === pid) {
        return { ...e, projectName: pname };
      }
      return e;
    }
    if (!pid) {
      /** @type {LibraryEntry} */
      const cleared = {
        id: e.id,
        title: e.title,
        profileId: e.profileId,
        updatedAt: now,
        stage: e.stage,
        measureCount: e.measureCount,
        hasPhoto: e.hasPhoto,
        ...(e.locationKind ? { locationKind: e.locationKind } : {}),
        ...(e.archived === true ? { archived: true } : {}),
        ...(typeof e.surveyProjectCount === 'number'
          ? { surveyProjectCount: e.surveyProjectCount }
          : {}),
        ...(Array.isArray(e.surveyProjects) ? { surveyProjects: e.surveyProjects } : {}),
      };
      return cleared;
    }
    return {
      ...e,
      projectId: pid,
      projectName: pname || e.projectName || pid,
      updatedAt: now,
    };
  });
  const projects = Array.isArray(lib.projects) ? lib.projects.map((p) => ({ ...p })) : [];
  if (pid) {
    const existingWork = projects.find((p) => p.id === pid);
    const name = pname || existingWork?.name || pid;
    const index = projects.findIndex((p) => p.id === pid);
    if (index >= 0) {
      projects[index] = { ...existingWork, id: pid, name };
    } else {
      projects.push({ id: pid, name });
    }
  }
  const next = { ...lib, entries, projects };
  const bodyKey = sessionStorageKey(id);
  /** @type {[string, string|null][]} */
  const before = [bodyKey, LIBRARY_KEY, STORAGE_KEY].map((key) => [key, local.getItem(key)]);
  const body = loadSessionById(id, local);
  try {
    if (body) {
      const wrote = writeSessionBody(local, bodyKey, {
        ...body,
        workId: pid || null,
        workName: pname || (pid ? projects.find((p) => p.id === pid)?.name || pid : ''),
      });
      if (!wrote.ok) throw new Error(wrote.error);
      if (lib.activeId === id) {
        const mirror = writeSessionBody(local, STORAGE_KEY, leanMirrorSession(wrote.session));
        if (!mirror.ok) throw new Error(mirror.error);
      }
    } else if (local.getItem(bodyKey))
      throw new Error('Corpo do cômodo ilegível. Nenhum vínculo foi alterado.');
    const saved = saveLibrary(next, local);
    if (!saved.ok) throw new Error(saved.error);
  } catch (cause) {
    for (const [key, value] of before)
      try {
        if (value === null) local.removeItem(key);
        else local.setItem(key, value);
      } catch {
        /* Keep remaining evidence and report incomplete commit. */
      }
    return {
      ...loadLibrary(local),
      ok: false,
      error: cause instanceof Error ? cause.message : 'Falha ao mover o cômodo.',
    };
  }
  return next;
}

/**
 * Renomeia uma obra em todas as entradas e corpos com o mesmo projectId.
 * @param {string} projectId
 * @param {string} projectName
 * @param {Storage|null} [store]
 * @returns {SessionLibrary}
 */
export function renameLibraryProject(projectId, projectName, store) {
  const local = resolveStore(store);
  const lib = loadLibrary(local);
  const pid = String(projectId || '').trim();
  const pname = clampSurveyText(String(projectName || ''), WORK_NAME_MAX);
  if (!pid || !pname) return lib;
  const now = new Date().toISOString();
  const entries = (lib.entries || []).map((e) =>
    e.projectId === pid ? { ...e, projectName: pname, updatedAt: now } : e
  );
  const projects = Array.isArray(lib.projects) ? lib.projects.map((p) => ({ ...p })) : [];
  if (pid) {
    const prev = projects.find((p) => p.id === pid);
    const name = pname || prev?.name || pid;
    const index = projects.findIndex((p) => p.id === pid);
    if (index >= 0) projects[index] = { ...prev, id: pid, name };
    else projects.push({ id: pid, name });
  }
  const next = { ...lib, entries, projects };
  saveLibrary(next, local);
  if (local) {
    for (const entry of entries) {
      if (entry.projectId !== pid) continue;
      const body = loadSessionById(entry.id, local);
      if (body) {
        writeSessionBody(local, sessionStorageKey(entry.id), {
          ...body,
          workId: pid,
          workName: pname,
          updatedAt: now,
        });
      }
    }
  }
  return next;
}

/**
 * Arquiva ou restaura uma obra sem apagar cômodos, projetos ou medições.
 * @param {string} projectId
 * @param {boolean} archived
 * @param {Storage|null} [store]
 * @returns {SessionLibrary}
 */
export function archiveLibraryProject(projectId, archived, store) {
  const local = resolveStore(store);
  const lib = loadLibrary(local);
  const pid = String(projectId || '').trim();
  if (!pid) return lib;
  const projects = Array.isArray(lib.projects) ? lib.projects.map((p) => ({ ...p })) : [];
  const index = projects.findIndex((p) => p.id === pid);
  const fallbackName = (lib.entries || []).find((e) => e.projectId === pid)?.projectName || pid;
  if (index >= 0) {
    if (archived) projects[index] = { ...projects[index], archived: true };
    else {
      const { archived: _arch, ...rest } = projects[index];
      projects[index] = rest;
    }
  } else {
    projects.push({
      id: pid,
      name: fallbackName,
      ...(archived ? { archived: true } : {}),
    });
  }
  const next = { ...lib, projects };
  saveLibrary(next, local);
  return next;
}

/**
 * Calcula impacto de exclusão de uma obra (quantidade de cômodos, projetos e medições).
 * @param {string} projectId
 * @param {Storage|null} [store]
 */
export function inspectLibraryWorkImpact(projectId, store) {
  const local = resolveStore(store);
  const lib = loadLibrary(local);
  const pid = String(projectId || '').trim();
  const roomEntries = (lib.entries || []).filter((e) => e.projectId === pid);
  let surveyProjectCount = 0;
  let measureCount = 0;
  for (const e of roomEntries) {
    const body = local ? loadSessionById(e.id, local) : null;
    if (body) {
      surveyProjectCount += listSurveyProjects(body, { includeArchived: true }).length;
      measureCount += countFilledMeasures(body.measures);
    } else {
      surveyProjectCount += Array.isArray(e.surveyProjects)
        ? e.surveyProjects.length
        : Number(e.surveyProjectCount) || 0;
      measureCount += Number(e.measureCount) || 0;
    }
  }
  const workMeta = (lib.projects || []).find((p) => p.id === pid);
  return {
    projectId: pid,
    projectName: workMeta?.name || roomEntries[0]?.projectName || pid,
    roomCount: roomEntries.length,
    projectCount: surveyProjectCount,
    surveyProjectCount,
    measureCount,
    roomIds: roomEntries.map((e) => e.id),
  };
}

/**
 * Calcula impacto de exclusão de um cômodo (quantidade de projetos e medições).
 * @param {string} id
 * @param {Storage|null} [store]
 */
export function inspectLibraryRoomImpact(id, store) {
  const local = resolveStore(store);
  const lib = loadLibrary(local);
  const entry = (lib.entries || []).find((e) => e.id === id);
  const body = local ? loadSessionById(id, local) : null;
  const projects = body
    ? listSurveyProjects(body, { includeArchived: true })
    : Array.isArray(entry?.surveyProjects)
      ? entry.surveyProjects
      : [];
  const measureCount = body ? countFilledMeasures(body.measures) : Number(entry?.measureCount) || 0;
  return {
    id,
    title: entry?.title || (body ? deriveSessionTitle(body) : id),
    projectCount: projects.length,
    surveyProjectCount: projects.length,
    measureCount,
  };
}

/**
 * Atualiza nome, tipologia (`profileId`), abrangência (`locationKind`) ou arquivamento de um cômodo.
 * @param {string} id
 * @param {{ title?: string, profileId?: string, locationKind?: 'room'|'work', archived?: boolean }} patch
 * @param {Storage|null} [store]
 */
export function updateLibraryEntryRoom(id, patch, store) {
  const local = resolveStore(store);
  const lib = loadLibrary(local);
  if (!local) return { ok: false, error: 'localStorage indisponível.', library: lib };
  const state = checkSessionDeletionState(local);
  if (!state.ok) return { ok: false, error: state.error, library: lib };
  if (loadDeletedSessionIds(local).includes(id)) {
    return { ok: false, error: 'Cômodo excluído.', library: lib };
  }
  const existingEntry = (lib.entries || []).find((e) => e.id === id);
  if (!existingEntry) return { ok: false, error: 'Cômodo não encontrado.', library: lib };
  const bodyKey = sessionStorageKey(id);
  /** @type {[string, string|null][]} */
  const before = [bodyKey, LIBRARY_KEY, STORAGE_KEY].map((k) => [k, local.getItem(k)]);
  const body = loadSessionById(id, local);
  if (!body && local.getItem(bodyKey)) {
    return { ok: false, error: 'Corpo do cômodo ilegível.', library: lib };
  }
  const now = new Date().toISOString();
  const nextTitle =
    patch.title !== undefined
      ? clampSurveyText(String(patch.title || ''), ROOM_NAME_MAX) || existingEntry.title
      : existingEntry.title;
  const nextProfileId =
    typeof patch.profileId === 'string' && patch.profileId.trim()
      ? patch.profileId.trim()
      : existingEntry.profileId;
  const nextLocationKind =
    patch.locationKind === 'work' || patch.locationKind === 'room'
      ? patch.locationKind
      : existingEntry.locationKind || (body?.locationKind === 'work' ? 'work' : 'room');
  const nextArchived =
    typeof patch.archived === 'boolean' ? patch.archived : existingEntry.archived === true;

  const entries = (lib.entries || []).map((e) => {
    if (e.id !== id) return e;
    const updated = {
      ...e,
      title: nextTitle,
      profileId: nextProfileId,
      locationKind: nextLocationKind,
      updatedAt: now,
    };
    if (nextArchived) updated.archived = true;
    else delete updated.archived;
    return updated;
  });
  let nextActiveId = lib.activeId;
  if (nextArchived && lib.activeId === id) {
    nextActiveId = entries.find((e) => e.id !== id && !e.archived)?.id || null;
  }
  const nextLib = { ...lib, activeId: nextActiveId, entries };
  try {
    /** @type {import('./session.js').Session|null} */
    let updatedSession = null;
    if (body) {
      const nextBody = hydrateSession({
        ...body,
        roomName: nextTitle,
        locationKind: nextLocationKind,
        roomType: nextProfileId,
        surveyScope: {
          ...(body.surveyScope || {}),
          profileId: nextProfileId,
        },
        ...(nextArchived ? { archived: true } : { archived: false }),
        updatedAt: now,
      });
      if (!nextArchived) delete nextBody.archived;
      const wrote = writeSessionBody(local, bodyKey, nextBody);
      if (!wrote.ok) throw new Error(wrote.error);
      updatedSession = wrote.session;
      if (nextActiveId === id) {
        const mirror = writeSessionBody(local, STORAGE_KEY, leanMirrorSession(wrote.session));
        if (!mirror.ok) throw new Error(mirror.error);
      }
    }
    const saved = saveLibrary(nextLib, local);
    if (!saved.ok) throw new Error(saved.error);
    if (nextActiveId && nextActiveId !== id) setActiveSessionId(nextActiveId, local);
    else if (!nextActiveId) local.removeItem(STORAGE_KEY);
    return { ok: true, library: nextLib, session: updatedSession };
  } catch (cause) {
    for (const [k, v] of before) {
      try {
        if (v === null) local.removeItem(k);
        else local.setItem(k, v);
      } catch {
        /* ignore */
      }
    }
    return {
      ok: false,
      error: cause instanceof Error ? cause.message : 'Falha ao atualizar o cômodo.',
      library: loadLibrary(local),
    };
  }
}

/**
 * Regista a obra mesmo antes do primeiro cômodo.
 * @param {string} projectId
 * @param {string} projectName
 * @param {Storage|null} [store]
 * @returns {SessionLibrary}
 */
export function ensureLibraryProject(projectId, projectName, store) {
  return setLibraryEntryProject('', projectId, projectName, store);
}

/**
 * Remove uma obra vazia. Com cômodos ligados, não altera nada (compatibilidade legada).
 * @param {string} projectId
 * @param {Storage|null} [store]
 * @returns {SessionLibrary}
 */
export function deleteLibraryProject(projectId, store) {
  const local = resolveStore(store);
  const lib = loadLibrary(local);
  const pid = String(projectId || '').trim();
  if (!pid) return lib;
  if ((lib.entries || []).some((e) => e.projectId === pid)) return lib;
  const next = {
    ...lib,
    projects: (lib.projects || []).filter((p) => p.id !== pid),
  };
  saveLibrary(next, local);
  return next;
}

/**
 * Exclui uma obra atomicamente, removendo também seus cômodos subordinados e
 * registrando tombstones sincronizáveis (`markSessionDeleted`) para que o Atlas
 * não recrie registros excluídos. Em caso de falha parcial, reverte integralmente.
 * @param {string} projectId
 * @param {Storage|null} [store]
 */
export function deleteLibraryProjectCascade(projectId, store) {
  const local = resolveStore(store);
  if (!local) {
    return {
      ok: false,
      error: 'localStorage indisponível.',
      library: loadLibrary(),
      deletedRoomIds: [],
    };
  }
  const state = checkSessionDeletionState(local);
  if (!state.ok) {
    return {
      ok: false,
      error: state.error,
      library: loadLibrary(local),
      deletedRoomIds: [],
    };
  }
  const pid = String(projectId || '').trim();
  const lib = loadLibrary(local);
  if (!pid) {
    return { ok: false, error: 'Obra inválida.', library: lib, deletedRoomIds: [] };
  }
  const targetRooms = (lib.entries || []).filter((e) => e.projectId === pid);
  const deletedRoomIds = targetRooms.map((e) => e.id);
  const remainingEntries = (lib.entries || []).filter((e) => e.projectId !== pid);
  const activeWasDeleted = Boolean(lib.activeId && deletedRoomIds.includes(lib.activeId));
  const nextActiveId = activeWasDeleted
    ? remainingEntries.find((e) => !e.archived)?.id || remainingEntries[0]?.id || null
    : lib.activeId;
  const nextLib = {
    ...lib,
    activeId: nextActiveId,
    entries: remainingEntries,
    projects: (lib.projects || []).filter((p) => p.id !== pid),
  };
  const keys = [
    ...deletedRoomIds.map((rid) => sessionStorageKey(rid)),
    LIBRARY_KEY,
    STORAGE_KEY,
    SYNC_DELETED_SESSIONS_KEY,
    SYNC_PENDING_DELETIONS_KEY,
  ];
  const before = keys.map((k) => [k, local.getItem(k)]);
  try {
    for (const rid of deletedRoomIds) {
      if (!markSessionDeleted(rid, local).ok) {
        throw new Error('Não foi possível registrar a exclusão sincronizável dos cômodos.');
      }
    }
    const saved = saveLibrary(nextLib, local);
    if (!saved.ok) throw new Error(saved.error);
    for (const rid of deletedRoomIds) {
      local.removeItem(sessionStorageKey(rid));
      if (local.getItem(sessionStorageKey(rid)) !== null) {
        throw new Error('Falha ao excluir corpo de cômodo subordinado.');
      }
    }
    if (nextActiveId) setActiveSessionId(nextActiveId, local);
    else local.removeItem(STORAGE_KEY);
    return { ok: true, library: nextLib, deletedRoomIds };
  } catch (cause) {
    for (const [k, v] of before) {
      try {
        if (v === null) local.removeItem(k);
        else local.setItem(k, v);
      } catch {
        /* preserve remaining evidence */
      }
    }
    return {
      ok: false,
      error: cause instanceof Error ? cause.message : 'Falha ao excluir a obra.',
      library: loadLibrary(local),
      deletedRoomIds: [],
    };
  }
}

/**
 * Remove ambiente da biblioteca. Se era o ativo, activeId = próximo ou null.
 * @param {string} id
 * @param {Storage|null} [store]
 */
export function deleteSessionFromLibrary(id, store) {
  const local = resolveStore(store);
  if (!local) return { ok: false, error: 'localStorage indisponível.', library: loadLibrary() };
  const state = checkSessionDeletionState(local);
  if (!state.ok) return { ok: false, error: state.error, library: loadLibrary(local) };
  const lib = loadLibrary(local);
  const entries = lib.entries.filter((e) => e.id !== id);
  const activeId = lib.activeId === id ? entries[0]?.id || null : lib.activeId;
  const next = { ...lib, activeId, entries };
  const keys = [
    sessionStorageKey(id),
    LIBRARY_KEY,
    STORAGE_KEY,
    SYNC_DELETED_SESSIONS_KEY,
    SYNC_PENDING_DELETIONS_KEY,
  ];
  /** @type {[string, string|null][]} */
  const before = keys.map((key) => [key, local.getItem(key)]);
  try {
    if (!markSessionDeleted(id, local).ok)
      throw new Error('Não foi possível registrar a intenção de exclusão.');
    const saved = saveLibrary(next, local);
    if (!saved.ok) throw new Error(saved.error);
    local.removeItem(sessionStorageKey(id));
    if (local.getItem(sessionStorageKey(id)) !== null)
      throw new Error('O corpo do cômodo não foi excluído.');
    if (activeId) setActiveSessionId(activeId, local);
    else local.removeItem(STORAGE_KEY);
  } catch (cause) {
    for (const [key, value] of before) {
      try {
        if (value === null) local.removeItem(key);
        else local.setItem(key, value);
      } catch {
        /* Preserve remaining evidence; never report a partial delete as success. */
      }
    }
    return {
      ok: false,
      error: cause instanceof Error ? cause.message : 'Falha ao excluir o cômodo.',
      library: loadLibrary(local),
    };
  }
  return { ok: true, library: next };
}

/**
 * Carrega biblioteca + sessão ativa (com migração legada).
 * @param {{ local?: Storage|null, session?: Storage|null }} [stores]
 * @returns {{
 *   library: SessionLibrary,
 *   session: import('./session.js').Session|null,
 *   migrated: boolean,
 *   error?: string,
 * }}
 */
/**
 * Guarda o índice atual (truncado) antes de reconstrução.
 * @param {SessionLibrary} lib
 * @param {Storage|null} [store]
 * @param {string} [reason]
 */
function backupLibraryIndex(lib, store, reason = 'reindex') {
  const local = resolveStore(store);
  if (!local) return { ok: /** @type {false} */ (false), error: 'localStorage indisponível.' };
  try {
    const payload = {
      savedAt: new Date().toISOString(),
      reason,
      activeId: lib?.activeId || null,
      entries: (lib?.entries || []).slice(0, 64).map((e) => ({
        id: e.id,
        title: e.title,
        profileId: e.profileId,
        updatedAt: e.updatedAt,
        stage: e.stage,
        measureCount: e.measureCount,
        hasPhoto: e.hasPhoto,
        ...(e.projectId ? { projectId: e.projectId } : {}),
        ...(e.projectName ? { projectName: e.projectName } : {}),
      })),
    };
    local.setItem(LIBRARY_INDEX_BACKUP_KEY, JSON.stringify(payload));
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : 'falha no backup do índice',
    };
  }
}

/**
 * Compara duas listas de LibraryEntry por id (ordem não importa).
 * @param {LibraryEntry[]} a
 * @param {LibraryEntry[]} b
 * @returns {boolean}
 */
function libraryEntriesEqual(a, b) {
  if (a.length !== b.length) return false;
  const mapA = new Map(a.map((e) => [e.id, e]));
  for (const eb of b) {
    const ea = mapA.get(eb.id);
    if (!ea || JSON.stringify(ea) !== JSON.stringify(eb)) return false;
  }
  return true;
}

/**
 * Reindexa corpos `asbuildo_sess_*` órfãos e remove entradas sem corpo.
 * Autoridade do ID: o id do slot (chave) prevalece sobre o id no JSON.
 * @param {Storage|null} [store]
 * @returns {{
 *   ok: boolean,
 *   library: SessionLibrary,
 *   reindexed: number,
 *   removed: number,
 *   repairedIds: number,
 *   error?: string,
 * }}
 */
export function reindexOrphanSessionBodies(store) {
  const local = resolveStore(store);
  if (!local) {
    return {
      ok: false,
      library: { activeId: null, entries: [] },
      reindexed: 0,
      removed: 0,
      repairedIds: 0,
      error: 'localStorage indisponível.',
    };
  }
  const before = loadLibrary(local);
  const deletionState = checkSessionDeletionState(local);
  if (!deletionState.ok)
    return {
      ok: false,
      library: before,
      reindexed: 0,
      removed: 0,
      repairedIds: 0,
      error: deletionState.error,
    };

  /** @type {Map<string, LibraryEntry>} */
  const byId = new Map();
  let repairedIds = 0;
  let removed = 0;

  for (const entry of before.entries || []) {
    if (!entry?.id) continue;
    if (loadDeletedSessionIds(local).includes(entry.id)) {
      removed += 1;
      continue;
    }
    const raw = local.getItem(sessionStorageKey(entry.id));
    if (!raw) {
      removed += 1;
      continue;
    }
    const parsed = parseSessionFile(raw);
    if (!parsed.ok || !parsed.session) {
      removed += 1;
      continue;
    }
    let sess = parsed.session;
    if (sess.id !== entry.id) {
      sess = { ...sess, id: entry.id };
      repairedIds += 1;
      try {
        local.setItem(
          sessionStorageKey(entry.id),
          serializeLocalMedia({
            format: 'asbuildo-session-v1',
            app: 'asbuildo',
            session: sess,
          })
        );
      } catch {
        /* quota — mantém entrada a partir do corpo lido */
      }
    }
    const entryFresh = entryFromSession(sess);
    /** @type {LibraryEntry} */
    const preserved = {
      ...entryFresh,
      title: entry.title || entryFresh.title,
      updatedAt: entry.updatedAt || entryFresh.updatedAt,
    };
    // F6 / DATA-06: reindex repara o corpo, mas o vínculo de projeto só existe
    // no índice — copiar de volta da entrada antiga.
    const oldPid = typeof entry.projectId === 'string' ? entry.projectId.trim() : '';
    if (oldPid) {
      preserved.projectId = oldPid;
      const oldPname = typeof entry.projectName === 'string' ? entry.projectName.trim() : '';
      if (oldPname) preserved.projectName = oldPname;
    }
    byId.set(entry.id, preserved);
  }

  let reindexed = 0;
  for (let i = 0; i < local.length; i++) {
    const key = local.key(i);
    if (!key || !key.startsWith(SESSION_PREFIX)) continue;
    const id = key.slice(SESSION_PREFIX.length);
    if (!id || byId.has(id) || loadDeletedSessionIds(local).includes(id)) continue;
    const raw = local.getItem(key);
    if (!raw) continue;
    const parsed = parseSessionFile(raw);
    if (!parsed.ok || !parsed.session) continue;
    let sess = parsed.session;
    if (sess.id !== id) {
      sess = { ...sess, id };
      repairedIds += 1;
      try {
        local.setItem(
          key,
          serializeLocalMedia({
            format: 'asbuildo-session-v1',
            app: 'asbuildo',
            session: sess,
          })
        );
      } catch {
        /* ignore */
      }
    }
    byId.set(id, entryFromSession(sess));
    reindexed += 1;
  }

  const entries = [...byId.values()].sort((a, b) =>
    String(b.updatedAt).localeCompare(String(a.updatedAt))
  );
  let activeId = before.activeId;
  if (activeId && !byId.has(activeId)) {
    activeId = entries[0]?.id || null;
  }
  if (!activeId) activeId = entries[0]?.id || null;

  // Achado baixo da auditoria 2026-07-25: bootstrapLibrary chama esta função
  // em TODO boot, e antes ela sempre gravava um backup + reescrevia o índice
  // + índice ativo, mesmo sem nada para corrigir — o que tornava
  // LIBRARY_INDEX_BACKUP_KEY inútil como ponto de restauração de um estado
  // bom conhecido (era sobrescrito a cada abertura) e gerava escritas de
  // localStorage desnecessárias. Agora só grava quando algo de fato mudou.
  const unchanged =
    repairedIds === 0 &&
    removed === 0 &&
    reindexed === 0 &&
    activeId === before.activeId &&
    libraryEntriesEqual(entries, before.entries || []);
  if (unchanged) {
    return { ok: true, library: before, reindexed, removed, repairedIds };
  }

  backupLibraryIndex(before, local, 'before_reindex');
  const next = { activeId, entries, projects: before.projects || [] };
  const saved = saveLibrary(next, local);
  if (!saved.ok) {
    return {
      ok: false,
      library: before,
      reindexed,
      removed,
      repairedIds,
      error: saved.error,
    };
  }
  if (activeId) setActiveSessionId(activeId, local);
  return { ok: true, library: next, reindexed, removed, repairedIds };
}

export function bootstrapLibrary(stores = {}) {
  const local = resolveStore(stores.local);
  const sessStore =
    stores.session !== undefined
      ? stores.session
      : typeof sessionStorage !== 'undefined'
        ? sessionStorage
        : null;

  const mig = migrateLegacyToLibrary(local, sessStore);
  let library = mig.library;
  let migrated = mig.migrated;

  if (!library.entries.length && local) {
    // tenta STORAGE_KEY mesmo com índice vazio
    const raw = local.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = parseSessionFile(raw);
      if (parsed.ok) {
        const r = saveSessionToLibrary(parsed.session, local);
        if (r.ok) {
          library = r.library;
          migrated = true;
        }
      }
    }
  }

  // DATA-06: reindexa órfãos e remove entradas sem corpo na abertura.
  if (local) {
    const idx = reindexOrphanSessionBodies(local);
    if (idx.ok) {
      library = idx.library;
      if (idx.reindexed > 0 || idx.removed > 0) migrated = true;
    }
  }

  const activeId = library.activeId || library.entries[0]?.id || null;
  let session = activeId ? loadSessionById(activeId, local) : null;
  if (!session && library.entries[0]) {
    session = loadSessionById(library.entries[0].id, local);
    if (session) {
      library = setActiveSessionId(session.id, local);
    }
  }

  return { library, session, migrated };
}
