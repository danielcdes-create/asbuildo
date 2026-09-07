/**
 * Mapeamento sessão Asbuildo ↔ documentos MongoDB.
 * Fotos saem do corpo (limite 16 MB); Home lê sessions sem body.
 */
import { createHash } from 'node:crypto';
import { hydrateSession, SESSION_SCHEMA_VERSION } from '../js/domain/session.js';
import {
  countFilledMeasures,
  deriveSessionTitle,
  entryFromSession,
} from '../js/domain/sessionLibrary.js';
import { isSafeImageDataUrl } from '../js/domain/mediaPolicy.js';

export const MONGO_DB_NAME = 'asbuildo';

export const COLLECTIONS = Object.freeze({
  projects: 'projects',
  sessions: 'sessions',
  media: 'media',
  snapshots: 'snapshots',
  catalog: 'catalog',
});

export const CATALOG_DOC_ID = 'custom_profiles';
export const MAX_STORE_SNAPSHOTS = 32;

export const MEDIA_KIND = Object.freeze({
  wide: 'wide',
  clarified: 'clarified',
  attachment: 'attachment',
  legacyWide: 'legacyWide',
});

const SAFE_ID = /^[A-Za-z0-9._-]{6,80}$/;

/**
 * @param {unknown} id
 */
export function isSafeMongoId(id) {
  return typeof id === 'string' && SAFE_ID.test(id);
}

/**
 * `_id` de mídia cabe em 80 chars. Session id no teto + sufixo truncava e colidia.
 * @param {string} sessionId
 * @param {string} kind
 * @param {string} localId
 */
export function mediaDocId(sessionId, kind, localId) {
  const raw = `${sessionId}::${kind}::${localId}`;
  if (raw.length <= 80) return raw;
  const h = createHash('sha256').update(raw).digest('hex').slice(0, 12);
  return `${String(sessionId).slice(0, 48)}::${kind}::${h}`.slice(0, 80);
}

/**
 * @param {unknown} value
 * @returns {Date}
 */
function asDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  const parsed = new Date(typeof value === 'string' ? value : Date.now());
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function asIso(value) {
  return asDate(value).toISOString();
}

/**
 * Sessão crua do envelope D-S5, antes do hydrate.
 * `keepPhotoMeta` manda ids com `dataUrl` vazio; `hydrateSession` descarta
 * esses stubs e um prune pelos ids hidratados apagaria a coleção `media`.
 * @param {unknown} body
 * @param {import('../js/domain/session.js').Session} parsedSession
 */
export function rawSessionFromSyncBody(body, parsedSession) {
  if (body && typeof body === 'object' && /** @type {{ session?: unknown }} */ (body).session) {
    const envelope = /** @type {{ session: Record<string, unknown> }} */ (body).session;
    if (envelope && typeof envelope === 'object') {
      const sid =
        typeof envelope.id === 'string' && envelope.id.trim()
          ? envelope.id.trim()
          : parsedSession.id;
      return { ...envelope, id: sid };
    }
  }
  return parsedSession;
}

/**
 * @param {import('../js/domain/session.js').Session} session
 * @param {{ title?: string, projectId?: string, projectName?: string }} [meta]
 */
export function splitSessionForMongo(session, meta = {}) {
  const hydrated = hydrateSession(session || {});
  if (!isSafeMongoId(hydrated.id)) {
    throw new Error('ID de sessão inválido.');
  }
  /** @type {object[]} */
  const media = [];
  /** @type {string[]} */
  const referencedMediaIds = [];
  const raw = session && typeof session === 'object' ? session : {};
  const rawMeasures =
    raw.measures && typeof raw.measures === 'object' ? raw.measures : hydrated.measures;
  const measures = {};
  for (const [stepId, entry] of Object.entries(rawMeasures || {})) {
    if (!entry || typeof entry !== 'object') continue;
    const attachments = [];
    for (const att of entry.attachments || []) {
      if (!att || typeof att !== 'object') continue;
      const attId = String(att.id || `${stepId}_${attachments.length + 1}`);
      const mediaKey = mediaDocId(hydrated.id, 'att', attId);
      referencedMediaIds.push(mediaKey);
      if (isSafeImageDataUrl(att.dataUrl)) {
        media.push({
          _id: mediaKey,
          sessionId: hydrated.id,
          kind: MEDIA_KIND.attachment,
          stepId,
          fileName: String(att.fileName || 'anexo.jpg'),
          contentType: guessContentType(att.dataUrl),
          byteLength: estimateDataUrlBytes(att.dataUrl),
          dataUrl: att.dataUrl,
          addedAt: asDate(att.addedAt),
          sourceIndex: null,
        });
      }
      attachments.push({ ...att, id: attId, dataUrl: '' });
    }
    measures[stepId] = { ...entry, attachments };
  }

  const sourceWide = Array.isArray(raw.widePhotos) ? raw.widePhotos : hydrated.widePhotos || [];
  const widePhotos = [];
  for (const photo of sourceWide) {
    if (!photo || typeof photo !== 'object') continue;
    const id = String(photo.id || `wide_${widePhotos.length + 1}`);
    const mediaKey = mediaDocId(hydrated.id, 'wide', id);
    referencedMediaIds.push(mediaKey);
    if (isSafeImageDataUrl(photo.dataUrl)) {
      media.push({
        _id: mediaKey,
        sessionId: hydrated.id,
        kind: MEDIA_KIND.wide,
        stepId: null,
        fileName: String(photo.fileName || 'foto.jpg'),
        contentType: guessContentType(photo.dataUrl),
        byteLength: estimateDataUrlBytes(photo.dataUrl),
        dataUrl: photo.dataUrl,
        addedAt: asDate(photo.addedAt),
        sourceIndex: null,
        stepId:
          typeof photo.stepId === 'string' && photo.stepId.trim() ? photo.stepId.trim() : null,
      });
    }
    widePhotos.push({
      ...photo,
      id,
      dataUrl: '',
      stepId: typeof photo.stepId === 'string' && photo.stepId.trim() ? photo.stepId.trim() : null,
    });
  }

  const sourceClarified = Array.isArray(raw.clarifiedPhotos)
    ? raw.clarifiedPhotos
    : hydrated.clarifiedPhotos || [];
  const clarifiedPhotos = [];
  for (const photo of sourceClarified) {
    if (!photo || typeof photo !== 'object') continue;
    const id = String(photo.id || `clarified_${clarifiedPhotos.length + 1}`);
    const mediaKey = mediaDocId(hydrated.id, 'clarified', id);
    referencedMediaIds.push(mediaKey);
    if (isSafeImageDataUrl(photo.dataUrl)) {
      media.push({
        _id: mediaKey,
        sessionId: hydrated.id,
        kind: MEDIA_KIND.clarified,
        stepId: null,
        fileName: String(photo.fileName || 'croqui.jpg'),
        contentType: guessContentType(photo.dataUrl),
        byteLength: estimateDataUrlBytes(photo.dataUrl),
        dataUrl: photo.dataUrl,
        addedAt: asDate(photo.addedAt),
        sourceIndex: typeof photo.sourceIndex === 'number' ? photo.sourceIndex : null,
      });
    }
    clarifiedPhotos.push({ ...photo, id, dataUrl: '' });
  }

  let widePhotoDataUrl = null;
  if (widePhotos.length === 0 && isSafeImageDataUrl(hydrated.widePhotoDataUrl)) {
    const mediaKey = mediaDocId(hydrated.id, 'legacyWide', 'legacy');
    referencedMediaIds.push(mediaKey);
    media.push({
      _id: mediaKey,
      sessionId: hydrated.id,
      kind: MEDIA_KIND.legacyWide,
      stepId: null,
      fileName: String(hydrated.widePhotoName || 'foto-ampla.jpg'),
      contentType: guessContentType(hydrated.widePhotoDataUrl),
      byteLength: estimateDataUrlBytes(hydrated.widePhotoDataUrl),
      dataUrl: hydrated.widePhotoDataUrl,
      addedAt: asDate(hydrated.createdAt),
      sourceIndex: null,
    });
    widePhotoDataUrl = '';
  }

  const body = {
    ...hydrated,
    measures,
    widePhotos,
    clarifiedPhotos,
    widePhotoDataUrl,
  };

  const projectIdRaw = String(meta.projectId || '').trim();
  const projectId = isSafeMongoId(projectIdRaw) ? projectIdRaw : null;
  const title = String(meta.title || '').trim() || deriveSessionTitle(hydrated);
  const now = new Date();
  const doc = {
    _id: hydrated.id,
    projectId,
    projectName: projectId ? String(meta.projectName || '').trim() : '',
    title,
    roomName: String(hydrated.roomName || '').trim(),
    roomType: String(hydrated.roomType || '').trim(),
    profileId: String(hydrated.surveyScope?.profileId || hydrated.roomType || 'generic'),
    stage: hydrated.stage || 'intake',
    schemaVersion: Number(hydrated.sessionSchemaVersion) || SESSION_SCHEMA_VERSION,
    measureCount: countFilledMeasures(hydrated.measures),
    hasPhoto:
      widePhotos.length > 0 ||
      Boolean(widePhotoDataUrl) ||
      media.some((m) => m.kind === MEDIA_KIND.wide || m.kind === MEDIA_KIND.legacyWide),
    guideViewMode: hydrated.guideViewMode || 'list',
    body,
    updatedAt: now,
    createdAt: asDate(hydrated.createdAt),
  };
  return {
    sessionDoc: doc,
    media,
    referencedMediaIds,
    entry: libraryEntryFromSessionDoc(doc),
  };
}

/**
 * @param {object} sessionDoc
 * @param {object[]} [mediaDocs]
 */
export function joinSessionFromMongo(sessionDoc, mediaDocs = []) {
  if (!sessionDoc || typeof sessionDoc !== 'object') return null;
  const body = sessionDoc.body && typeof sessionDoc.body === 'object' ? sessionDoc.body : {};
  const byKind = { wide: new Map(), clarified: new Map(), attachment: new Map(), legacyWide: null };
  for (const row of mediaDocs) {
    if (!row || typeof row !== 'object') continue;
    if (row.kind === MEDIA_KIND.wide) byKind.wide.set(stripMediaSuffix(row._id), row);
    else if (row.kind === MEDIA_KIND.clarified)
      byKind.clarified.set(stripMediaSuffix(row._id), row);
    else if (row.kind === MEDIA_KIND.attachment) {
      const stepId = String(row.stepId || '');
      if (!byKind.attachment.has(stepId)) byKind.attachment.set(stepId, []);
      byKind.attachment.get(stepId).push(row);
    } else if (row.kind === MEDIA_KIND.legacyWide) byKind.legacyWide = row;
  }

  const widePhotos = (body.widePhotos || []).map((photo) => {
    const hit =
      byKind.wide.get(photo?.id) ||
      [...byKind.wide.values()].find((m) => m.fileName === photo?.fileName);
    return hit
      ? {
          ...photo,
          dataUrl: hit.dataUrl,
          fileName: hit.fileName || photo.fileName,
          stepId: photo.stepId || hit.stepId || null,
        }
      : photo;
  });
  const clarifiedPhotos = (body.clarifiedPhotos || []).map((photo) => {
    const hit = byKind.clarified.get(photo?.id);
    return hit ? { ...photo, dataUrl: hit.dataUrl } : photo;
  });
  const measures = {};
  for (const [stepId, entry] of Object.entries(body.measures || {})) {
    const rows = byKind.attachment.get(stepId) || [];
    const attachments = (entry.attachments || []).map((att) => {
      const hit =
        rows.find((r) => String(r._id).endsWith(`::att::${att.id}`)) ||
        rows.find((r) => r.fileName === att.fileName);
      return hit ? { ...att, dataUrl: hit.dataUrl } : att;
    });
    measures[stepId] = { ...entry, attachments };
  }

  let widePhotoDataUrl = body.widePhotoDataUrl || null;
  let widePhotoName = body.widePhotoName || null;
  if ((!widePhotos.length || !widePhotos.some((p) => p.dataUrl)) && byKind.legacyWide) {
    widePhotoDataUrl = byKind.legacyWide.dataUrl;
    widePhotoName = byKind.legacyWide.fileName || widePhotoName;
  }

  return hydrateSession({
    ...body,
    id: sessionDoc._id,
    roomName: sessionDoc.roomName || body.roomName,
    measures,
    widePhotos,
    clarifiedPhotos,
    widePhotoDataUrl,
    widePhotoName,
  });
}

/**
 * @param {object} sessionDoc
 */
export function libraryEntryFromSessionDoc(sessionDoc) {
  const base = entryFromSession({
    id: sessionDoc._id,
    roomName: sessionDoc.roomName || sessionDoc.title,
    surveyScope: sessionDoc.body?.surveyScope || {
      profileId: sessionDoc.profileId || sessionDoc.roomType || 'generic',
    },
    roomType: sessionDoc.roomType,
    stage: sessionDoc.stage,
    measures: sessionDoc.body?.measures || {},
  });
  return {
    ...base,
    id: sessionDoc._id,
    title: sessionDoc.title || base.title,
    updatedAt: asIso(sessionDoc.updatedAt),
    stage: sessionDoc.stage || base.stage,
    measureCount: sessionDoc.measureCount ?? base.measureCount,
    hasPhoto: Boolean(sessionDoc.hasPhoto),
    projectId: sessionDoc.projectId || undefined,
    projectName: sessionDoc.projectName || undefined,
  };
}

/**
 * @param {object[]} sessionDocs
 * @param {string|null} [activeId]
 */
export function libraryFromSessionDocs(sessionDocs, activeId = null) {
  const entries = (sessionDocs || [])
    .map((d) => libraryEntryFromSessionDoc(d))
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  return {
    activeId: activeId && entries.some((e) => e.id === activeId) ? activeId : null,
    entries,
  };
}

/**
 * @param {string} projectId
 * @param {string} projectName
 * @param {object[]} sessionDocs
 */
export function projectDocFromSessions(projectId, projectName, sessionDocs) {
  const rooms = (sessionDocs || [])
    .filter((d) => d.projectId === projectId)
    .sort((a, b) => asDate(b.updatedAt) - asDate(a.updatedAt))
    .slice(0, 200)
    .map((d) => ({
      sessionId: d._id,
      title: d.title,
      roomName: d.roomName,
      stage: d.stage,
      updatedAt: asDate(d.updatedAt),
      measureCount: d.measureCount || 0,
      hasPhoto: Boolean(d.hasPhoto),
    }));
  const latest = rooms[0]?.updatedAt || new Date();
  return {
    _id: projectId,
    name: String(projectName || projectId).trim() || projectId,
    roomCount: rooms.length,
    rooms,
    updatedAt: latest,
    createdAt: asDate(sessionDocs[0]?.createdAt),
  };
}

/**
 * @param {string} dataUrl
 */
function guessContentType(dataUrl) {
  const m = String(dataUrl || '').match(/^data:([^;,]+)/i);
  return m ? m[1].toLowerCase() : 'application/octet-stream';
}

/**
 * @param {string} dataUrl
 */
function estimateDataUrlBytes(dataUrl) {
  const i = String(dataUrl || '').indexOf(',');
  const b64 = i >= 0 ? dataUrl.slice(i + 1) : '';
  return Math.floor((b64.length * 3) / 4);
}

/**
 * @param {unknown} id
 */
function stripMediaSuffix(id) {
  const raw = String(id || '');
  const parts = raw.split('::');
  return parts.length >= 3 ? parts.slice(2).join('::') : raw;
}

/**
 * @param {unknown} snap
 */
export function snapshotToMongoDoc(snap) {
  if (!snap || typeof snap !== 'object') return null;
  const row = /** @type {Record<string, unknown>} */ (snap);
  const id = typeof row.id === 'string' ? row.id.trim() : '';
  const sessionId = typeof row.sessionId === 'string' ? row.sessionId.trim() : '';
  if (!isSafeMongoId(id) || !isSafeMongoId(sessionId)) return null;
  if (!row.session || typeof row.session !== 'object') return null;
  return {
    _id: id,
    sessionId,
    savedAt: asDate(row.savedAt),
    title: String(row.title || '').slice(0, 120),
    reason: String(row.reason || 'manual').slice(0, 80),
    description: String(row.description || '').slice(0, 200),
    measureCount: Number(row.measureCount) || 0,
    session: row.session,
  };
}

/**
 * @param {unknown} doc
 */
export function snapshotFromMongoDoc(doc) {
  if (!doc || typeof doc !== 'object') return null;
  const row = /** @type {Record<string, unknown>} */ (doc);
  const id = typeof row._id === 'string' ? row._id : '';
  if (!id || !row.session || typeof row.session !== 'object') return null;
  return {
    id,
    sessionId: String(row.sessionId || ''),
    savedAt: asIso(row.savedAt),
    title: String(row.title || ''),
    reason: String(row.reason || 'manual'),
    description: String(row.description || ''),
    measureCount: Number(row.measureCount) || 0,
    session: row.session,
  };
}
