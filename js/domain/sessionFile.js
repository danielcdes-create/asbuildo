/**
 * Arquivo de sessão Asbuildo (.json) + helpers de storage local.
 * Formato versionado, reimportável em qualquer browser com o app.
 */

import { hydrateSession, SESSION_SCHEMA_VERSION } from './session.js';

export const SESSION_FILE_FORMAT = 'asbuildo-session-v1';
export const STORAGE_KEY = 'asbuildo_session_v1';
/** Chave antiga (sessionStorage) — migrada uma vez para localStorage. */
export const LEGACY_SESSION_STORAGE_KEY = 'asbuildo_session_v1';
export { SESSION_SCHEMA_VERSION };

/**
 * Monta o payload do arquivo de sessão (o que o usuário baixa/envia).
 * @param {import('./session.js').Session} session
 * @param {{ includePhoto?: boolean }} [opts]
 * @returns {object}
 */
export function buildSessionFile(session, opts = {}) {
  // Privacidade por padrão: mídia só entra mediante escolha explícita.
  const includePhoto = opts.includePhoto === true;
  /** @type {import('./session.js').Session} */
  let body = session;
  if (!includePhoto && session) {
    /** @type {Record<string, import('./session.js').MeasureEntry>} */
    const measures = {};
    for (const [k, m] of Object.entries(session.measures || {})) {
      if (!m || typeof m !== 'object') continue;
      measures[k] = { ...m, attachments: [] };
    }
    body = {
      ...session,
      widePhotoDataUrl: null,
      widePhotoName: session.widePhotoName
        ? `${session.widePhotoName} (foto omitida no arquivo)`
        : '(foto omitida no arquivo)',
      widePhotos: [],
      clarifiedPhotos: [],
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
