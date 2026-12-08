/**
 * Mapeamento sessão Asbuildo ↔ documentos MongoDB.
 * Fotos saem do corpo (limite 16 MB); Home lê sessions sem body.
 */
import { createHash } from 'node:crypto';
import { BSON } from 'mongodb';
import { hydrateSession, SESSION_SCHEMA_VERSION } from '../js/domain/session.js';
import {
  countFilledMeasures,
  deriveSessionTitle,
  entryFromSession,
  leanMirrorSession,
} from '../js/domain/sessionLibrary.js';
import { isSafeImageDataUrl } from '../js/domain/mediaPolicy.js';
import { resolveCanonicalMeasureId } from '../js/domain/measureIds.js';
import { MAX_WIDE_PHOTOS } from '../js/domain/sessionPhotos.js';
import { MAX_STEP_ATTACHMENTS } from '../js/domain/sessionMeasures.js';
import { stripEmbeddedMedia } from '../js/domain/sessionFile.js';

export const MONGO_DB_NAME = 'asbuildo';

export const COLLECTIONS = Object.freeze({
  projects: 'projects',
  sessions: 'sessions',
  media: 'media',
  mediaChunks: 'mediaChunks',
  snapshots: 'snapshots',
  catalog: 'catalog',
  sessionTombstones: 'sessionTombstones',
  sessionMutationGuards: 'sessionMutationGuards',
  measurementPhotoJobs: 'measurementPhotoJobs',
});

export const CATALOG_DOC_ID = 'custom_profiles';
export const MAX_STORE_SNAPSHOTS = 32;

export const MEDIA_KIND = Object.freeze({
  wide: 'wide',
  clarified: 'clarified',
  attachment: 'attachment',
  legacyWide: 'legacyWide',
  measurementOriginal: 'measurementOriginal',
  measurementImagine: 'measurementImagine',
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

/** Old clients cannot safely write the project lifecycle introduced in schema 10.
 * Legacy files remain importable locally and are migrated before their next sync.
 * @param {unknown} body
 */
export function checkSyncSessionSchema(body) {
  let envelope = body;
  if (typeof envelope === 'string') {
    try {
      envelope = JSON.parse(envelope);
    } catch {
      return null; // The session parser reports invalid JSON.
    }
  }
  if (!isRecord(envelope)) return null;
  const raw = isRecord(envelope.session) ? envelope.session : envelope;
  const versions = [raw.sessionSchemaVersion];
  if (envelope !== raw && Object.hasOwn(envelope, 'sessionSchemaVersion'))
    versions.push(envelope.sessionSchemaVersion);
  if (versions.every((version) => version === SESSION_SCHEMA_VERSION)) return null;
  return {
    ok: false,
    status: 409,
    code: 'CLIENT_UPGRADE_REQUIRED',
    error: 'Atualize o Asbuildo e abra a sessão na versão atual antes de sincronizar.',
  };
}

/** @param {unknown} value */
function isRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

/** @param {unknown} value */
function sourceIndexOrNull(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

/**
 * Normaliza a mídia sem transformar um stub legítimo em foto inexistente.
 * IDs repetidos com bytes diferentes são ambíguos e não podem ser sobrescritos.
 */
function normalizeMediaRows(raw, prefix, limit) {
  if (!Array.isArray(raw)) return [];
  const byId = new Map();
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const hasBytes = isSafeImageDataUrl(item.dataUrl);
    const isStub = item.dataUrl == null || item.dataUrl === '';
    if (!hasBytes && !isStub) continue;
    const suppliedId = typeof item.id === 'string' && item.id.trim() ? item.id : '';
    if (isStub && !suppliedId) continue;
    const id = suppliedId || prefix + '_' + (byId.size + 1);
    const row = {
      id,
      dataUrl: hasBytes ? item.dataUrl : '',
      fileName: typeof item.fileName === 'string' ? item.fileName : 'foto.jpg',
      addedAt: asIso(item.addedAt),
    };
    if (prefix === 'att' && item.measurementPhotoId)
      row.measurementPhotoId = item.measurementPhotoId;
    if (prefix === 'wide') {
      row.stepId =
        typeof item.stepId === 'string' && item.stepId.trim() ? item.stepId.trim() : null;
    }
    if (prefix === 'clarified') {
      row.sourceIndex = sourceIndexOrNull(item.sourceIndex);
      row.sourceImageId = typeof item.sourceImageId === 'string' ? item.sourceImageId : null;
      if (isRecord(item.generation)) {
        row.generation = globalThis.structuredClone(item.generation);
      }
      if (typeof item.resultHash === 'string' && item.resultHash.trim()) {
        row.resultHash = item.resultHash.trim();
      }
    }
    const previous = byId.get(id);
    if (previous?.dataUrl && row.dataUrl && previous.dataUrl !== row.dataUrl) {
      throw new Error('ID de mídia repetido com conteúdos diferentes.');
    }
    if (!previous || (!previous.dataUrl && row.dataUrl)) byId.set(id, row);
    if (byId.size > limit) throw new Error('Quantidade de fotos acima do limite da sessão.');
  }
  return [...byId.values()];
}

/**
 * A hidratação migra medidas e referências. Metadados sem bytes são guardados
 * à parte, pois a hidratação normal do app só aceita imagens completas.
 */
function normalizedSessionWithMedia(raw) {
  const widePhotos = normalizeMediaRows(raw.widePhotos, 'wide', MAX_WIDE_PHOTOS);
  const clarifiedPhotos = normalizeMediaRows(raw.clarifiedPhotos, 'clarified', MAX_WIDE_PHOTOS);
  const sourceMeasures = isRecord(raw.measures) ? raw.measures : {};
  const attachmentsByStep = new Map();
  const cleanMeasures = Object.fromEntries(
    Object.entries(sourceMeasures)
      .filter(([, entry]) => isRecord(entry))
      .map(([id, entry]) => {
        const attachments = normalizeMediaRows(entry.attachments, 'att', MAX_STEP_ATTACHMENTS);
        const canonicalId = resolveCanonicalMeasureId(id);
        attachmentsByStep.set(canonicalId, [
          ...(attachmentsByStep.get(canonicalId) || []),
          ...attachments,
        ]);
        return [id, { ...entry, attachments: attachments.filter((row) => row.dataUrl) }];
      })
  );
  const hydrated = hydrateSession({
    ...raw,
    measures: cleanMeasures,
    widePhotos: widePhotos.filter((row) => row.dataUrl),
    clarifiedPhotos: clarifiedPhotos.filter((row) => row.dataUrl),
    widePhotoDataUrl: isSafeImageDataUrl(raw.widePhotoDataUrl) ? raw.widePhotoDataUrl : null,
  });
  const measures = Object.fromEntries(
    Object.entries(hydrated.measures).map(([id, entry]) => {
      const attachments = normalizeMediaRows(
        attachmentsByStep.get(id) || entry.attachments,
        'att',
        MAX_STEP_ATTACHMENTS
      );
      return [id, { ...entry, attachments }];
    })
  );
  return {
    ...hydrated,
    measures,
    widePhotos: widePhotos.length ? widePhotos : hydrated.widePhotos,
    clarifiedPhotos,
    // Compatibilidade com documentos anteriores que separavam uma foto única.
    widePhotoDataUrl:
      !widePhotos.length && raw.widePhotoDataUrl === '' ? '' : hydrated.widePhotoDataUrl,
    widePhotoName:
      typeof raw.widePhotoName === 'string' ? raw.widePhotoName : hydrated.widePhotoName,
  };
}

function attachmentMediaDocId(sessionId, stepId, attachmentId) {
  return mediaDocId(sessionId, 'att', JSON.stringify([stepId, attachmentId]));
}

/**
 * IDs físicos da mesma referência. O segundo ID de anexo é compatibilidade
 * com documentos antigos; não representa uma segunda foto obrigatória.
 * @param {string} sessionId
 * @param {{kind?: string, id?: string, stepId?: string|null}} descriptor
 */
export function mediaReferenceIds(sessionId, descriptor) {
  if (!isSafeMongoId(sessionId) || !isRecord(descriptor)) return [];
  if (typeof descriptor.id !== 'string' || !descriptor.id.trim()) return [];
  if (descriptor.kind === MEDIA_KIND.attachment) {
    if (typeof descriptor.stepId !== 'string' || !descriptor.stepId.trim()) return [];
    return [
      attachmentMediaDocId(sessionId, resolveCanonicalMeasureId(descriptor.stepId), descriptor.id),
      mediaDocId(sessionId, 'att', descriptor.id),
    ];
  }
  if (
    ![
      MEDIA_KIND.wide,
      MEDIA_KIND.clarified,
      MEDIA_KIND.legacyWide,
      MEDIA_KIND.measurementOriginal,
      MEDIA_KIND.measurementImagine,
    ].includes(descriptor.kind)
  )
    return [];
  return [
    mediaDocId(
      sessionId,
      descriptor.kind,
      descriptor.kind === MEDIA_KIND.legacyWide ? 'legacy' : descriptor.id
    ),
  ];
}

/**
 * @param {import('../js/domain/session.js').Session} session
 * @param {{ title?: string, projectId?: string, projectName?: string }} [meta]
 */
export function splitSessionForMongo(session, meta = {}) {
  if (!isRecord(session) || !isSafeMongoId(session.id)) throw new Error('ID de sessão inválido.');
  const normalized = normalizedSessionWithMedia(session);
  const media = [];
  const referencedMediaIds = new Set();
  for (const asset of Object.values(normalized.measurementPhotoAssets || {}))
    referencedMediaIds.add(
      mediaDocId(
        normalized.id,
        asset.kind === 'original' ? 'measurementOriginal' : 'measurementImagine',
        asset.id
      )
    );
  const legacyReferencedMediaIds = new Set();
  const mediaReferenceGroups = [];

  function separate(row, kind, stepId = null) {
    if (row.measurementPhotoId) return { ...row, dataUrl: '' };
    const key =
      kind === MEDIA_KIND.attachment
        ? attachmentMediaDocId(normalized.id, stepId, row.id)
        : mediaDocId(normalized.id, kind, row.id);
    referencedMediaIds.add(key);
    const alternatives = [key];
    if (kind === MEDIA_KIND.attachment && !row.dataUrl) {
      const legacyKey = mediaDocId(normalized.id, 'att', row.id);
      legacyReferencedMediaIds.add(legacyKey);
      alternatives.push(legacyKey);
    }
    mediaReferenceGroups.push(alternatives);
    if (row.dataUrl) {
      media.push({
        _id: key,
        sessionId: normalized.id,
        kind,
        stepId: kind === MEDIA_KIND.wide ? row.stepId || null : stepId,
        fileName: row.fileName,
        contentType: guessContentType(row.dataUrl),
        byteLength: estimateDataUrlBytes(row.dataUrl),
        dataUrl: row.dataUrl,
        addedAt: asDate(row.addedAt),
        sourceIndex: kind === MEDIA_KIND.clarified ? sourceIndexOrNull(row.sourceIndex) : null,
      });
    }
    return { ...row, dataUrl: '' };
  }

  const measures = Object.fromEntries(
    Object.entries(normalized.measures).map(([id, entry]) => [
      id,
      {
        ...entry,
        attachments: entry.attachments.map((row) => separate(row, MEDIA_KIND.attachment, id)),
      },
    ])
  );
  const widePhotos = normalized.widePhotos.map((row) => separate(row, MEDIA_KIND.wide));
  const clarifiedPhotos = normalized.clarifiedPhotos.map((row) =>
    separate(row, MEDIA_KIND.clarified)
  );
  let widePhotoDataUrl = null;
  if (!widePhotos.length && normalized.widePhotoDataUrl === '') {
    const key = mediaDocId(normalized.id, MEDIA_KIND.legacyWide, 'legacy');
    referencedMediaIds.add(key);
    mediaReferenceGroups.push([key]);
    widePhotoDataUrl = '';
  }
  const body = {
    ...normalized,
    measures,
    widePhotos,
    clarifiedPhotos,
    widePhotoDataUrl,
    measureConflicts: stripEmbeddedMedia(normalized.measureConflicts || {}),
  };
  const projectIdRaw = String(
    Object.hasOwn(meta, 'projectId') ? meta.projectId || '' : normalized.workId || ''
  ).trim();
  const projectId = isSafeMongoId(projectIdRaw) ? projectIdRaw : null;
  const summary = entryFromSession(normalized);
  const archived =
    typeof meta.archived === 'boolean' ? meta.archived : Boolean(normalized.archived);
  const doc = {
    _id: normalized.id,
    projectId,
    projectName: projectId ? String(meta.projectName || normalized.workName || '').trim() : '',
    title: String(meta.title || '').trim() || deriveSessionTitle(normalized),
    roomName: String(normalized.roomName || '').trim(),
    roomType: String(normalized.roomType || '').trim(),
    profileId: String(normalized.surveyScope?.profileId || normalized.roomType || 'generic'),
    stage: normalized.stage || 'intake',
    schemaVersion: Number(normalized.sessionSchemaVersion) || SESSION_SCHEMA_VERSION,
    measureCount: countFilledMeasures(normalized.measures),
    locationKind: normalized.locationKind,
    archived,
    surveyProjectCount: summary.surveyProjectCount,
    surveyProjects: summary.surveyProjects,
    hasPhoto: widePhotos.length > 0 || widePhotoDataUrl === '',
    guideViewMode: normalized.guideViewMode || 'list',
    body,
    updatedAt: new Date(),
    createdAt: asDate(normalized.createdAt),
  };
  if (BSON.calculateObjectSize(doc) > 15 * 1024 * 1024)
    throw new Error(
      'Documento do cômodo excede o limite seguro BSON. Exporte um backup antes de dividir o levantamento.'
    );
  return {
    sessionDoc: doc,
    media,
    referencedMediaIds: [...referencedMediaIds],
    legacyReferencedMediaIds: [...legacyReferencedMediaIds],
    mediaReferenceGroups,
    entry: libraryEntryFromSessionDoc(doc),
  };
}

/**
 * @param {object} sessionDoc
 * @param {object[]} [mediaDocs]
 */
export function joinSessionFromMongo(sessionDoc, mediaDocs = []) {
  if (!isRecord(sessionDoc) || !isSafeMongoId(sessionDoc._id) || !isRecord(sessionDoc.body))
    return null;
  const body = sessionDoc.body;
  const byId = new Map();
  for (const row of Array.isArray(mediaDocs) ? mediaDocs : []) {
    if (!isRecord(row) || row.sessionId !== sessionDoc._id || !isSafeImageDataUrl(row.dataUrl))
      continue;
    if (typeof row._id === 'string') byId.set(row._id, row);
  }
  function restore(photo, kind, stepId = null) {
    const keys =
      kind === MEDIA_KIND.attachment
        ? [
            attachmentMediaDocId(sessionDoc._id, stepId, photo.id),
            mediaDocId(sessionDoc._id, 'att', photo.id),
          ]
        : [mediaDocId(sessionDoc._id, kind, photo.id)];
    const hit = keys
      .map((key) => byId.get(key))
      .find(
        (row) =>
          row?.kind === kind &&
          (kind !== MEDIA_KIND.attachment ||
            resolveCanonicalMeasureId(String(row.stepId || '')) === stepId)
      );
    return hit ? { ...photo, dataUrl: hit.dataUrl } : photo;
  }
  try {
    const widePhotos = normalizeMediaRows(body.widePhotos, 'wide', MAX_WIDE_PHOTOS).map((row) =>
      restore(row, MEDIA_KIND.wide)
    );
    const clarifiedPhotos = normalizeMediaRows(
      body.clarifiedPhotos,
      'clarified',
      MAX_WIDE_PHOTOS
    ).map((row) => restore(row, MEDIA_KIND.clarified));
    const measures = Object.fromEntries(
      Object.entries(isRecord(body.measures) ? body.measures : {})
        .filter(([, entry]) => isRecord(entry))
        .map(([id, entry]) => [
          id,
          {
            ...entry,
            attachments: normalizeMediaRows(entry.attachments, 'att', MAX_STEP_ATTACHMENTS).map(
              (row) => restore(row, MEDIA_KIND.attachment, resolveCanonicalMeasureId(id))
            ),
          },
        ])
    );
    const legacy = byId.get(mediaDocId(sessionDoc._id, MEDIA_KIND.legacyWide, 'legacy'));
    const useLegacy =
      !widePhotos.some((row) => row.dataUrl) && legacy?.kind === MEDIA_KIND.legacyWide;
    return normalizedSessionWithMedia({
      ...body,
      id: sessionDoc._id,
      workId: sessionDoc.projectId || null,
      workName: sessionDoc.projectName || '',
      roomName: sessionDoc.roomName || body.roomName,
      measures,
      widePhotos,
      clarifiedPhotos,
      widePhotoDataUrl: useLegacy ? legacy.dataUrl : body.widePhotoDataUrl,
      widePhotoName: useLegacy ? legacy.fileName : body.widePhotoName,
    });
  } catch {
    return null;
  }
}

/**
 * @param {object} sessionDoc
 */
export function libraryEntryFromSessionDoc(sessionDoc) {
  const base = entryFromSession({
    ...(sessionDoc.body || {}),
    id: sessionDoc._id,
    roomName: sessionDoc.roomName || sessionDoc.title,
    surveyScope: sessionDoc.body?.surveyScope || {
      profileId: sessionDoc.profileId || sessionDoc.roomType || 'generic',
    },
    roomType: sessionDoc.roomType,
    stage: sessionDoc.stage,
    measures: sessionDoc.body?.measures || {},
    locationKind: sessionDoc.body?.locationKind || sessionDoc.locationKind,
    surveyProjects: sessionDoc.body?.surveyProjects || sessionDoc.surveyProjects || [],
  });
  return {
    ...base,
    id: sessionDoc._id,
    title: sessionDoc.title || base.title,
    archived:
      typeof sessionDoc.archived === 'boolean' ? sessionDoc.archived : Boolean(base.archived),
    updatedAt: asIso(sessionDoc.updatedAt),
    stage: sessionDoc.stage || base.stage,
    measureCount: sessionDoc.measureCount ?? base.measureCount,
    surveyProjectCount: base.surveyProjectCount,
    hasPhoto: Boolean(sessionDoc.hasPhoto),
    projectId: sessionDoc.projectId || undefined,
    projectName: sessionDoc.projectName || undefined,
    serverRevision: sessionDoc.serverRevision || 0,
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
  const matching = (sessionDocs || [])
    .filter((d) => d.projectId === projectId)
    .sort((a, b) => asDate(b.updatedAt) - asDate(a.updatedAt));
  const rooms = matching.slice(0, 2000).map((d) => ({
    sessionId: d._id,
    title: d.title,
    roomName: d.roomName,
    stage: d.stage,
    updatedAt: asDate(d.updatedAt),
    measureCount: d.measureCount || 0,
    hasPhoto: Boolean(d.hasPhoto),
  }));
  const latest = rooms[0]?.updatedAt || new Date();
  const createdAt = matching.reduce((oldest, doc) => {
    const at = asDate(doc.createdAt);
    return !oldest || at < oldest ? at : oldest;
  }, /** @type {Date|null} */ (null));
  return {
    _id: projectId,
    name: String(projectName || projectId).trim() || projectId,
    roomCount: Math.min(matching.length, 2000),
    totalRoomCount: matching.length,
    rooms,
    updatedAt: latest,
    createdAt: createdAt || new Date(),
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
  const b64 = i >= 0 ? String(dataUrl).slice(i + 1) : '';
  return Buffer.from(b64, 'base64').byteLength;
}

/**
 * @param {unknown} snap
 */
export function snapshotToMongoDoc(snap) {
  if (!isRecord(snap)) return null;
  const id = typeof snap.id === 'string' ? snap.id.trim() : '';
  const sessionId = typeof snap.sessionId === 'string' ? snap.sessionId.trim() : '';
  if (!isSafeMongoId(id) || !isSafeMongoId(sessionId)) return null;
  if (!isRecord(snap.session) || snap.session.id !== sessionId) return null;
  try {
    const session = leanMirrorSession(normalizedSessionWithMedia(snap.session));
    return {
      _id: id,
      sessionId,
      savedAt: asDate(snap.savedAt),
      title: String(snap.title || '').slice(0, 120),
      reason: String(snap.reason || 'manual').slice(0, 80),
      description: String(snap.description || '').slice(0, 200),
      measureCount: countFilledMeasures(session.measures),
      session,
    };
  } catch {
    return null;
  }
}

/**
 * @param {unknown} doc
 */
export function snapshotFromMongoDoc(doc) {
  if (!isRecord(doc)) return null;
  if (doc.deletedSnapshot?.version === 1) return null;
  const normalized = snapshotToMongoDoc({ ...doc, id: doc._id });
  if (!normalized) return null;
  return {
    id: normalized._id,
    sessionId: normalized.sessionId,
    savedAt: normalized.savedAt.toISOString(),
    title: normalized.title,
    reason: normalized.reason,
    description: normalized.description,
    measureCount: normalized.measureCount,
    session: normalized.session,
  };
}
