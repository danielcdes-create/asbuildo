/**
 * Arquivo de sessão Asbuildo (.json) + helpers de storage local.
 * Formato versionado, reimportável em qualquer browser com o app.
 */

import { hydrateSession, SESSION_SCHEMA_VERSION } from './session.js';
import { isSafeImageDataUrl } from './mediaPolicy.js';

export const SESSION_FILE_FORMAT = 'asbuildo-session-v1';
export const STORAGE_KEY = 'asbuildo_session_v1';
/** Chave antiga (sessionStorage) — migrada uma vez para localStorage. */
export const LEGACY_SESSION_STORAGE_KEY = 'asbuildo_session_v1';
export { SESSION_SCHEMA_VERSION };

/**
 * Monta o payload do arquivo de sessão (o que o usuário baixa/envia).
 * @param {import('./session.js').Session} session
 * @param {{ includePhoto?: boolean, keepPhotoMeta?: boolean }} [opts]
 * @returns {object}
 */
export function buildSessionFile(session, opts = {}) {
  // Privacidade por padrão: mídia só entra mediante escolha explícita.
  const includePhoto = opts.includePhoto === true;
  const keepPhotoMeta = opts.keepPhotoMeta === true;
  /** @type {import('./session.js').Session} */
  let body = session;
  if (!includePhoto && session) {
    const stripBytes = (p) => (p && typeof p === 'object' ? { ...p, dataUrl: '' } : p);
    /** @type {Record<string, import('./session.js').MeasureEntry>} */
    const measures = {};
    for (const [k, m] of Object.entries(session.measures || {})) {
      if (!m || typeof m !== 'object') continue;
      measures[k] = {
        ...m,
        attachments: keepPhotoMeta ? (m.attachments || []).map(stripBytes) : [],
      };
    }
    body = {
      ...session,
      widePhotoDataUrl: keepPhotoMeta ? (session.widePhotoDataUrl ? '' : null) : null,
      widePhotoName: keepPhotoMeta
        ? session.widePhotoName
        : session.widePhotoName
          ? `${session.widePhotoName} (foto omitida no arquivo)`
          : '(foto omitida no arquivo)',
      widePhotos: keepPhotoMeta ? (session.widePhotos || []).map(stripBytes) : [],
      clarifiedPhotos: keepPhotoMeta ? (session.clarifiedPhotos || []).map(stripBytes) : [],
      measures,
    };
  }
  return {
    format: SESSION_FILE_FORMAT,
    app: 'asbuildo',
    sessionSchemaVersion: SESSION_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    note:
      'Arquivo de sessão Asbuildo. Importe no app (Abrir arquivo de sessão) para continuar o levantamento. ' +
      'Não é o relatório CAD/BIM — é o estado completo da sessão.',
    session: {
      ...body,
      sessionSchemaVersion: body?.sessionSchemaVersion ?? SESSION_SCHEMA_VERSION,
    },
  };
}

/**
 * Envelope keepPhotoMeta (ids com dataUrl vazio) ou anexos com id.
 * Lista vazia = bytes omitidos / cota — não é exclusão.
 * @param {object|null|undefined} session
 */
export function sessionListsMediaMeta(session) {
  if (!session || typeof session !== 'object') return false;
  const photos = [...(session.widePhotos || []), ...(session.clarifiedPhotos || [])];
  if (photos.some((p) => p && typeof p === 'object' && p.id)) return true;
  const measures = session.measures && typeof session.measures === 'object' ? session.measures : {};
  for (const entry of Object.values(measures)) {
    if ((entry?.attachments || []).some((a) => a && typeof a === 'object' && a.id)) return true;
  }
  return false;
}

/**
 * PUT com bytes (`includePhoto`) ou stubs keepPhotoMeta: pode podar.
 * PUT sem ids (cota / auto-sync vazio): não podar.
 * @param {object|null|undefined} rawSession
 * @param {{ pruneMedia?: boolean }} [opts]
 */
export function shouldPruneStoredMedia(rawSession, opts = {}) {
  return opts.pruneMedia === true || sessionListsMediaMeta(rawSession);
}

/**
 * @param {object|null|undefined} incoming
 * @param {Map<string, object>} prevById
 */
function restorePhotoBytes(incoming, prevById) {
  if (!incoming || typeof incoming !== 'object') return null;
  const id = typeof incoming.id === 'string' ? incoming.id : '';
  const dataUrl = isSafeImageDataUrl(incoming.dataUrl)
    ? incoming.dataUrl
    : (id && prevById.get(id)?.dataUrl) || null;
  if (!isSafeImageDataUrl(dataUrl)) return null;
  return { ...incoming, dataUrl };
}

/**
 * @param {unknown} incomingList
 * @param {unknown} previousList
 */
function mergePhotoList(incomingList, previousList) {
  /** @type {Map<string, object>} */
  const prevById = new Map();
  if (Array.isArray(previousList)) {
    for (const p of previousList) {
      if (p && typeof p === 'object' && typeof p.id === 'string' && p.id) prevById.set(p.id, p);
    }
  }
  /** @type {object[]} */
  const out = [];
  if (!Array.isArray(incomingList)) return out;
  for (const p of incomingList) {
    const restored = restorePhotoBytes(p, prevById);
    if (restored) out.push(restored);
  }
  return out;
}

/**
 * @param {object|null|undefined} incomingMeasures
 * @param {object|null|undefined} previousMeasures
 * @param {boolean} prune
 */
function mergeMeasureAttachments(incomingMeasures, previousMeasures, prune) {
  const inc = incomingMeasures && typeof incomingMeasures === 'object' ? incomingMeasures : {};
  const prev = previousMeasures && typeof previousMeasures === 'object' ? previousMeasures : {};
  /** @type {Record<string, object>} */
  const out = { ...inc };
  for (const [stepId, entry] of Object.entries(inc)) {
    if (!entry || typeof entry !== 'object') continue;
    if (!prune) {
      const prevAtt = prev[stepId]?.attachments;
      if (Array.isArray(prevAtt) && prevAtt.length) {
        out[stepId] = { ...entry, attachments: prevAtt };
      }
      continue;
    }
    const prevAtt = Array.isArray(prev[stepId]?.attachments) ? prev[stepId].attachments : [];
    /** @type {Map<string, object>} */
    const prevById = new Map();
    for (const a of prevAtt) {
      if (a && typeof a === 'object' && typeof a.id === 'string' && a.id) prevById.set(a.id, a);
    }
    const incomingAtt = Array.isArray(entry.attachments) ? entry.attachments : [];
    const attachments = [];
    for (const a of incomingAtt) {
      const restored = restorePhotoBytes(a, prevById);
      if (restored) attachments.push(restored);
    }
    out[stepId] = { ...entry, attachments };
  }
  return out;
}

/**
 * Restaura JPEG já gravado em stubs keepPhotoMeta; sem prune, lista vazia
 * não apaga mídia (cota / auto-sync).
 * @param {object|null|undefined} incoming
 * @param {object|null|undefined} previous
 * @param {{ prune?: boolean }} [opts]
 */
export function mergeStoredSessionMedia(incoming, previous, opts = {}) {
  const src = incoming && typeof incoming === 'object' ? incoming : {};
  const prev = previous && typeof previous === 'object' ? previous : null;
  const prune = opts.prune === true;
  if (!prune && prev) {
    return {
      ...src,
      widePhotos: Array.isArray(prev.widePhotos) ? prev.widePhotos : src.widePhotos,
      clarifiedPhotos: Array.isArray(prev.clarifiedPhotos)
        ? prev.clarifiedPhotos
        : src.clarifiedPhotos,
      widePhotoDataUrl: prev.widePhotoDataUrl ?? src.widePhotoDataUrl,
      widePhotoName: prev.widePhotoName ?? src.widePhotoName,
      measures: mergeMeasureAttachments(src.measures, prev.measures, false),
    };
  }
  if (!prev) return src;
  const wideMerged = mergePhotoList(src.widePhotos, prev.widePhotos);
  return {
    ...src,
    widePhotos: wideMerged,
    clarifiedPhotos: mergePhotoList(src.clarifiedPhotos, prev.clarifiedPhotos),
    measures: mergeMeasureAttachments(src.measures, prev.measures, true),
    widePhotoDataUrl: wideMerged[0]?.dataUrl || null,
    widePhotoName: wideMerged[0]?.fileName || src.widePhotoName || null,
  };
}

/**
 * Serializa para string JSON (pretty).
 * @param {import('./session.js').Session} session
 * @param {{ includePhoto?: boolean }} [opts]
 * @returns {string}
 */
export function serializeSessionFile(session, opts = {}) {
  return JSON.stringify(buildSessionFile(session, opts), null, 2);
}

/**
 * Nome sugerido para download.
 * @param {import('./session.js').Session} session
 * @returns {string}
 */
export function sessionFileName(session) {
  const id = (session?.id || 'sess').replace(/[^\w.-]+/g, '_').slice(0, 40);
  const desc = String(session?.basicDescription || '')
    .trim()
    .slice(0, 30)
    .replace(/[^\wÀ-ú\s-]+/gi, '')
    .trim()
    .replace(/\s+/g, '-');
  const stamp = new Date().toISOString().slice(0, 10);
  const mid = desc ? `_${desc}` : '';
  return `asbuildo-sessao_${stamp}${mid}_${id}.json`;
}

// --- Backup da biblioteca inteira (F4.1 PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE) ---
// Todos os ambientes vivem só no localStorage de UM browser; snapshots e
// backup de índice também moram lá. Este é o único caminho para um arquivo
// FORA do browser que restaura tudo.

export const LIBRARY_BACKUP_FORMAT = 'asbuildo-library-backup-v1';

/**
 * Monta o payload do backup de todos os ambientes.
 * Privacidade por padrão: mídia (fotos/anexos) só com opt-in explícito,
 * mesmo default do arquivo de sessão única.
 *
 * `entriesById` carrega o que vive **só no índice da biblioteca** e não no
 * corpo da sessão: o título renomeado pelo usuário e o vínculo de projeto
 * (F6). Sem isso, restaurar devolvia "Cozinha do Silva" como o título
 * derivado da descrição e desfazia o agrupamento por projeto — perda
 * silenciosa de organização (achado da revisão adversarial 2026-08-05).
 * @param {import('./session.js').Session[]} sessions
 * @param {{ includeMedia?: boolean, entriesById?: Record<string, { title?: string, projectId?: string, projectName?: string }> }} [opts]
 * @returns {object}
 */
export function buildLibraryBackup(sessions, opts = {}) {
  const includeMedia = opts.includeMedia === true;
  const entriesById = opts.entriesById || {};
  const list = (Array.isArray(sessions) ? sessions : []).filter(
    (s) => s && typeof s === 'object' && typeof s.id === 'string' && s.id
  );
  return {
    format: LIBRARY_BACKUP_FORMAT,
    app: 'asbuildo',
    sessionSchemaVersion: SESSION_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    note:
      'Backup completo da biblioteca Asbuildo. Restaure pelo app (Central de recuperação → ' +
      'Restaurar backup) — cada ambiente entra como NOVO, sem sobrescrever os existentes.',
    sessions: list.map((s) => buildSessionFile(s, { includePhoto: includeMedia }).session),
    libraryMeta: list.map((s) => {
      const e = entriesById[s.id] || {};
      /** @type {{ id: string, title?: string, projectId?: string, projectName?: string }} */
      const meta = { id: s.id };
      if (typeof e.title === 'string' && e.title.trim()) meta.title = e.title.trim();
      if (typeof e.projectId === 'string' && e.projectId.trim())
        meta.projectId = e.projectId.trim();
      if (typeof e.projectName === 'string' && e.projectName.trim())
        meta.projectName = e.projectName.trim();
      return meta;
    }),
  };
}

/**
 * @param {import('./session.js').Session[]} sessions
 * @param {{ includeMedia?: boolean }} [opts]
 * @returns {string}
 */
export function serializeLibraryBackup(sessions, opts = {}) {
  return JSON.stringify(buildLibraryBackup(sessions, opts), null, 2);
}

/** @returns {string} */
export function libraryBackupFileName() {
  const stamp = new Date().toISOString().slice(0, 10);
  return `asbuildo-backup_${stamp}.json`;
}

/**
 * Valida e hidrata um backup de biblioteca.
 * @param {string|object} raw
 * @returns {{ ok: true, sessions: import('./session.js').Session[], libraryMeta: Record<string, { title?: string, projectId?: string, projectName?: string }>, meta: { exportedAt: string|null, total: number, valid: number } }
 *          | { ok: false, error: string }}
 */
export function parseLibraryBackup(raw) {
  let data;
  try {
    data = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return { ok: false, error: 'Arquivo JSON inválido (não deu para ler).' };
  }
  if (!data || typeof data !== 'object' || data.format !== LIBRARY_BACKUP_FORMAT) {
    return {
      ok: false,
      error:
        'JSON não reconhecido como backup de biblioteca Asbuildo (format esperado: ' +
        `${LIBRARY_BACKUP_FORMAT}). Para 1 ambiente, use "Abrir arquivo de sessão".`,
    };
  }
  if (!Array.isArray(data.sessions) || data.sessions.length === 0) {
    return { ok: false, error: 'Backup sem ambientes.' };
  }
  /** @type {import('./session.js').Session[]} */
  const sessions = [];
  for (const r of data.sessions) {
    if (!r || typeof r !== 'object') continue;
    const id =
      typeof (/** @type {{ id?: unknown }} */ (r).id) === 'string' ? String(r.id).trim() : '';
    if (!id) continue; // sem ID não entra — mesma regra do arquivo de sessão
    sessions.push(hydrateSession({ ...r, id }));
  }
  if (sessions.length === 0) {
    return { ok: false, error: 'Nenhum ambiente válido no backup.' };
  }
  /** @type {Record<string, { title?: string, projectId?: string, projectName?: string }>} */
  const libraryMeta = {};
  if (Array.isArray(data.libraryMeta)) {
    for (const m of data.libraryMeta) {
      if (!m || typeof m !== 'object' || typeof m.id !== 'string') continue;
      /** @type {{ title?: string, projectId?: string, projectName?: string }} */
      const entry = {};
      if (typeof m.title === 'string' && m.title.trim()) entry.title = m.title.trim();
      if (typeof m.projectId === 'string' && m.projectId.trim())
        entry.projectId = m.projectId.trim();
      if (typeof m.projectName === 'string' && m.projectName.trim())
        entry.projectName = m.projectName.trim();
      libraryMeta[m.id] = entry;
    }
  }
  return {
    ok: true,
    sessions,
    libraryMeta,
    meta: {
      exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : null,
      total: data.sessions.length,
      valid: sessions.length,
    },
  };
}

/**
 * Valida e hidrata um JSON de arquivo de sessão (ou sessão crua legada).
 * @param {string|object} raw
 * @returns {{ ok: true, session: import('./session.js').Session, meta: object }
 *          | { ok: false, error: string }}
 */
export function parseSessionFile(raw) {
  let data;
  try {
    data = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return { ok: false, error: 'Arquivo JSON inválido (não deu para ler).' };
  }
  if (!data || typeof data !== 'object') {
    return { ok: false, error: 'Conteúdo vazio ou não é um objeto JSON.' };
  }

  // Formato envelope v1
  if (data.format === SESSION_FILE_FORMAT || data.format === 'asbuildo-session-v1') {
    if (!data.session || typeof data.session !== 'object') {
      return {
        ok: false,
        error: 'Arquivo de sessão sem campo “session”. Exporte de novo pelo Asbuildo.',
      };
    }
    const rawId = typeof data.session.id === 'string' ? data.session.id.trim() : '';
    if (!rawId) {
      return {
        ok: false,
        error:
          'Sessão no arquivo sem ID. O Asbuildo não cria identidade silenciosamente durante a importação.',
      };
    }
    const session = hydrateSession({ ...data.session, id: rawId });
    return {
      ok: true,
      session,
      meta: {
        format: data.format,
        exportedAt: data.exportedAt || null,
        app: data.app || 'asbuildo',
      },
    };
  }

  // Sessão crua (backup antigo / localStorage direto)
  const rawSessionId = typeof data.id === 'string' ? data.id.trim() : '';
  if (rawSessionId && (data.stage || data.measures || data.basicDescription != null)) {
    const session = hydrateSession({ ...data, id: rawSessionId });
    return {
      ok: true,
      session,
      meta: { format: 'raw-session', exportedAt: null, app: 'asbuildo' },
    };
  }
  if (
    !rawSessionId &&
    data.format !== 'asbuildo-cad-bim-v1' &&
    (data.stage || data.measures || data.basicDescription != null)
  ) {
    return {
      ok: false,
      error:
        'Sessão crua sem ID. O Asbuildo não cria identidade silenciosamente durante a importação.',
    };
  }

  // Confusão com o backup da biblioteca inteira (caminho simétrico do erro
  // que parseLibraryBackup já trata com dica acionável).
  if (data.format === LIBRARY_BACKUP_FORMAT) {
    return {
      ok: false,
      error:
        'Este é um backup da biblioteca inteira, não um ambiente só. Use “Restaurar backup…” na ' +
        'Central de recuperação (Ajustes).',
    };
  }

  // Confusão com export CAD/BIM JSON
  if (data.format === 'asbuildo-cad-bim-v1') {
    return {
      ok: false,
      error:
        'Este é um export CAD/BIM, não um arquivo de sessão. Use “Baixar arquivo de sessão” na revisão.',
    };
  }

  return {
    ok: false,
    error:
      'JSON não reconhecido como sessão Asbuildo. Esperado format “asbuildo-session-v1” ou objeto de sessão.',
  };
}
