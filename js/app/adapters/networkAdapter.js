// @ts-check
import { sessionForPhotoSync } from '../../domain/photoManagement.js';
import { hasMeasurementData } from '../../domain/measurementPhotos.js';
import { getDefaultMeasurementMediaAdapter, getMediaWipeEpoch } from './measurementMediaAdapter.js';
import { reconcileSessionRevision } from '../../domain/sessionReconciliation.js';
import { buildSessionFile } from '../../domain/sessionFile.js';
import { createMeasurementPhotoTransfer } from './measurementPhotoTransfer.js';
import { checkSessionDeletionState, loadDeletedSessionIds } from '../../domain/sessionSync.js';
/**
 * Adaptador de rede (proxy IA / sessão dev-server / D-S5 sync).
 */

const DEFAULT_META_TIMEOUT_MS = 15000;
const DEFAULT_DATA_TIMEOUT_MS = 60000;
const DEFAULT_AI_TIMEOUT_MS = 180000;

function syncCancelledByWipe() {
  return Response.json(
    { ok: false, cancelled: true, error: 'Operação cancelada após limpeza de dados locais.' },
    { status: 409 }
  );
}

/**
 * @param {Response} response
 * @returns {Promise<Record<string, any>>}
 */
async function readJsonSafe(response) {
  try {
    const parsed = await response.json();
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * @param {{
 *   fetch?: typeof fetch,
 *   localStorage?: Storage,
 *   getActiveSession?: () => any,
 * }} [deps]
 */
export function createNetworkAdapter(deps = {}) {
  const rawFetch = deps.fetch ?? globalThis.fetch;

  /**
   * @param {string} url
   * @param {RequestInit} [init]
   * @param {number} [timeoutMs]
   */
  async function fetchWithTimeout(url, init = {}, timeoutMs = DEFAULT_META_TIMEOUT_MS) {
    if (typeof AbortController !== 'function' || init.signal) {
      return rawFetch(url, init);
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    /** @type {any} */ (timer)?.unref?.();
    try {
      return await rawFetch(url, { ...init, signal: ctrl.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * @param {string | undefined} [token]
   * @returns {Record<string, string>}
   */
  function syncHeaders(token) {
    const value = String(token || '').trim();
    /** @type {Record<string, string>} */
    const headers = { Accept: 'application/json' };
    if (value) {
      headers.Authorization = `Bearer ${value}`;
      headers['X-Asbuildo-Sync-Token'] = value;
    }
    return headers;
  }

  /**
   * Quando não há token manual (ex.: PWA instalado no Tailscale com shell em
   * cache offline), renova o cookie `asbuildo_ai_session` uma vez em 401.
   * @param {() => Promise<Response>} sendFn
   * @param {string} [token]
   * @returns {Promise<Response>}
   */
  async function withSessionCookieRefresh(sendFn, token) {
    const first = await sendFn();
    if (first.status !== 401 || String(token || '').trim()) return first;
    try {
      const refreshed = await fetchWithTimeout('/api/session', {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: syncHeaders(''),
      });
      return refreshed.ok ? sendFn() : first;
    } catch {
      return first;
    }
  }

  /**
   * Renova o cookie `asbuildo_ai_session` uma vez em `401` nas rotas `/api/ai/*`,
   * mesmo quando `syncToken` está presente (o servidor exige cookie nas rotas de IA
   * e aceita o `syncToken` no bootstrap de `/api/session`).
   * @param {() => Promise<Response>} sendFn
   * @param {string} [token]
   * @returns {Promise<Response>}
   */
  async function withAiCookieRefresh(sendFn, token) {
    const first = await sendFn();
    if (first.status !== 401) return first;
    try {
      const refreshed = await fetchWithTimeout('/api/session', {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: syncHeaders(token),
      });
      return refreshed.ok ? sendFn() : first;
    } catch {
      return first;
    }
  }

  const media = getDefaultMeasurementMediaAdapter();
  const photoTransfer = createMeasurementPhotoTransfer({
    fetchFn: (url, init) =>
      withSessionCookieRefresh(
        () => fetchWithTimeout(url, init, DEFAULT_DATA_TIMEOUT_MS),
        /** @type {Record<string, string>|undefined} */ (init?.headers)?.['X-Asbuildo-Sync-Token']
      ),
    headers: syncHeaders,
    media,
    localStorage: deps.localStorage,
    getActiveSession: deps.getActiveSession,
  });
  const revisions = new Map();
  const transientBases = new Map();
  const bases = globalThis.indexedDB
    ? media
    : {
        getSyncBase: (id) => transientBases.get(id),
        putSyncBase: (id, session, serverRevision) =>
          transientBases.set(id, { session, serverRevision }),
      };
  return {
    /**
     * @returns {Promise<Response>}
     */
    fetchHealth: () =>
      fetchWithTimeout('/api/health', {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      }),

    /**
     * @param {{ token?: string }} [opts]
     * @returns {Promise<Response>}
     */
    fetchAiStatus: (opts = {}) =>
      fetchWithTimeout('/api/ai/status', {
        credentials: 'same-origin',
        headers: syncHeaders(opts.token),
      }),

    /**
     * @param {{ token?: string }} [opts]
     * @returns {Promise<Response>}
     */
    fetchDevSession: (opts = {}) =>
      fetchWithTimeout('/api/session', {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: syncHeaders(opts.token),
      }),

    /**
     * @param {object} body
     * @param {{ token?: string }} [opts]
     * @returns {Promise<Response>}
     */
    fetchAiPipeline: (body, opts = {}) =>
      withAiCookieRefresh(
        () =>
          fetchWithTimeout(
            '/api/ai/pipeline',
            {
              method: 'POST',
              headers: {
                ...syncHeaders(opts.token),
                'Content-Type': 'application/json',
              },
              credentials: 'same-origin',
              body: JSON.stringify(body),
            },
            DEFAULT_AI_TIMEOUT_MS
          ),
        opts.token
      ),

    /**
     * Síntese híbrida do diagnóstico técnico (§24.4).
     * @param {object} body
     * @param {{ token?: string }} [opts]
     * @returns {Promise<Response>}
     */
    fetchAiDiagnostics: (body, opts = {}) =>
      withAiCookieRefresh(
        () =>
          fetchWithTimeout(
            '/api/ai/diagnostics',
            {
              method: 'POST',
              headers: {
                ...syncHeaders(opts.token),
                'Content-Type': 'application/json',
              },
              credentials: 'same-origin',
              body: JSON.stringify(body),
            },
            DEFAULT_AI_TIMEOUT_MS
          ),
        opts.token
      ),

    syncHeaders,
    resetSyncState: () => {
      revisions.clear();
      transientBases.clear();
    },
    getSyncBase: async (id) => {
      try {
        return (await bases.getSyncBase(id)) || null;
      } catch {
        return null;
      }
    },
    discardSyncSession: async (id) => {
      revisions.delete(id);
      transientBases.delete(id);
      await photoTransfer.discardSession?.(id);
    },
    acceptSyncBase: async (id, session, serverRevision) => {
      if (session?.id !== id || !Number.isSafeInteger(serverRevision) || serverRevision < 0)
        return { ok: false };
      await bases.putSyncBase(id, globalThis.structuredClone(session), serverRevision);
      revisions.set(id, serverRevision);
      return { ok: true };
    },
    retryMeasurementTransfers: (token) => photoTransfer.retry(token),
    createMeasurementPhotoJob: (body, token) =>
      withAiCookieRefresh(
        () =>
          fetchWithTimeout(
            '/api/ai/measurement-photo-jobs',
            {
              method: 'POST',
              credentials: 'same-origin',
              headers: { ...syncHeaders(token), 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
            },
            DEFAULT_DATA_TIMEOUT_MS
          ),
        token
      ),
    getMeasurementPhotoJob: (sessionId, requestId, token) =>
      withAiCookieRefresh(
        () =>
          fetchWithTimeout(
            '/api/ai/measurement-photo-jobs/' +
              encodeURIComponent(requestId) +
              '?sessionId=' +
              encodeURIComponent(sessionId),
            { credentials: 'same-origin', cache: 'no-store', headers: syncHeaders(token) }
          ),
        token
      ),
    getMeasurementPhotoJobResult: (sessionId, requestId, token) =>
      withAiCookieRefresh(
        () =>
          fetchWithTimeout(
            '/api/ai/measurement-photo-jobs/' +
              encodeURIComponent(requestId) +
              '/result?sessionId=' +
              encodeURIComponent(sessionId),
            { credentials: 'same-origin', cache: 'no-store', headers: syncHeaders(token) },
            DEFAULT_DATA_TIMEOUT_MS
          ),
        token
      ),
    cancelMeasurementPhotoJob: (sessionId, requestId, token) =>
      withAiCookieRefresh(
        () =>
          fetchWithTimeout(
            '/api/ai/measurement-photo-jobs/' +
              encodeURIComponent(requestId) +
              '?sessionId=' +
              encodeURIComponent(sessionId),
            { method: 'DELETE', credentials: 'same-origin', headers: syncHeaders(token) }
          ),
        token
      ),
    /** @param {string} sessionId @param {string} requestId @param {string} [token] */
    ackMeasurementPhotoJob: (sessionId, requestId, token) =>
      withAiCookieRefresh(
        () =>
          fetchWithTimeout(
            '/api/ai/measurement-photo-jobs/' +
              encodeURIComponent(requestId) +
              '/ack?sessionId=' +
              encodeURIComponent(sessionId),
            { method: 'POST', credentials: 'same-origin', headers: syncHeaders(token) }
          ),
        token
      ),

    /**
     * @param {string} token
     * @returns {Promise<Response>}
     */
    fetchSyncStatus: (token) =>
      withSessionCookieRefresh(
        () =>
          fetchWithTimeout('/api/sync/status', {
            credentials: 'same-origin',
            cache: 'no-store',
            headers: syncHeaders(token),
          }),
        token
      ),

    /**
     * @param {string} token
     * @returns {Promise<Response>}
     */
    fetchSyncLibrary: (token) =>
      withSessionCookieRefresh(
        () =>
          fetchWithTimeout('/api/sync/library', {
            credentials: 'same-origin',
            cache: 'no-store',
            headers: syncHeaders(token),
          }),
        token
      ),

    /**
     * @param {string} id
     * @param {{ token: string, includePhoto?: boolean }} opts
     * @returns {Promise<Response>}
     */
    fetchSyncSession: async (id, opts) => {
      const startEpoch = getMediaWipeEpoch();
      const q = opts.includePhoto ? '?includePhoto=1' : '';
      const response = await withSessionCookieRefresh(
        () =>
          fetchWithTimeout(
            `/api/sync/sessions/${encodeURIComponent(id)}${q}`,
            {
              credentials: 'same-origin',
              cache: 'no-store',
              headers: syncHeaders(opts.token),
            },
            DEFAULT_DATA_TIMEOUT_MS
          ),
        opts.token
      );
      if (getMediaWipeEpoch() !== startEpoch) return syncCancelledByWipe();
      if (response.ok) {
        const body = await readJsonSafe(response.clone());
        if (getMediaWipeEpoch() !== startEpoch) return syncCancelledByWipe();
        const envelope = body.envelope || body;
        // Reading a remote copy does not mean the active local document accepted it.
        if (envelope.session && opts?.includePhoto !== false) {
          const missing = await photoTransfer.pull(envelope.session, opts.token);
          if (getMediaWipeEpoch() !== startEpoch) return syncCancelledByWipe();
          if (missing.length) {
            envelope.measurementMediaAvailability = { ...envelope.measurementMediaAvailability };
            for (const aid of missing) envelope.measurementMediaAvailability[aid] = 'pending';
            envelope.missingAssets = missing;
            return new Response(JSON.stringify(body), {
              status: response.status,
              headers: { 'Content-Type': 'application/json' },
            });
          }
        }
      }
      return response;
    },

    /**
     * @param {string} id
     * @param {Record<string, any>} body
     * @param {{ token: string, includePhoto?: boolean, localSession?: any }} opts
     * @returns {Promise<Response>}
     */
    putSyncSession: async (id, body, opts) => {
      const startEpoch = getMediaWipeEpoch();
      const isWiped = () => getMediaWipeEpoch() !== startEpoch;
      const deletionState = checkSessionDeletionState();
      if (!deletionState.ok) throw new Error(deletionState.error);
      if (loadDeletedSessionIds().includes(id))
        return new Response(
          JSON.stringify({
            ok: false,
            code: 'SESSION_DELETED',
            error: 'Cômodo excluído neste aparelho.',
          }),
          { status: 410, headers: { 'Content-Type': 'application/json' } }
        );
      const fullLocalSession = opts?.localSession
        ? globalThis.structuredClone(opts.localSession)
        : globalThis.structuredClone(body.session);
      body = globalThis.structuredClone(body);
      const includePhoto = opts?.includePhoto === true;
      const modern = hasMeasurementData(body.session);
      const accepted = await bases.getSyncBase(id);
      if (isWiped()) return syncCancelledByWipe();
      let missingAssets = [];
      if (modern && includePhoto) {
        const uploaded = await photoTransfer.push(sessionForPhotoSync(body.session), opts.token);
        if (isWiped()) return syncCancelledByWipe();
        if (uploaded.deletedResponse) return uploaded.deletedResponse;
        if (uploaded.missing.length)
          missingAssets = await photoTransfer.pull(body.session, opts.token);
      }
      body = {
        ...body,
        expectedServerRevision: accepted?.serverRevision ?? revisions.get(id) ?? 0,
      };
      const q = includePhoto ? '?includePhoto=1' : '';
      const send = (payload) =>
        withSessionCookieRefresh(
          () =>
            isWiped()
              ? Promise.resolve(syncCancelledByWipe())
              : fetchWithTimeout(
                  `/api/sync/sessions/${encodeURIComponent(id)}${q}`,
                  {
                    method: 'PUT',
                    credentials: 'same-origin',
                    headers: { ...syncHeaders(opts.token), 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      ...payload,
                      session: sessionForPhotoSync(payload.session),
                    }),
                  },
                  DEFAULT_DATA_TIMEOUT_MS
                ),
          opts.token
        );
      const clientMutationId =
        typeof body?.clientMutationId === 'string' && body.clientMutationId
          ? body.clientMutationId
          : 'cmut_' + globalThis.crypto.randomUUID().replaceAll('-', '');
      body = { ...body, clientMutationId };
      let response = await send(body);
      if (isWiped()) return syncCancelledByWipe();
      /** @type {any} */
      let reconciledSession = null;
      if (response.status === 409) {
        const failure = await readJsonSafe(response.clone());
        if (isWiped()) return syncCancelledByWipe();
        if (failure.code === 'VERSION_CONFLICT') {
          const remote = await withSessionCookieRefresh(
            () =>
              fetchWithTimeout(
                `/api/sync/sessions/${encodeURIComponent(id)}?includePhoto=1`,
                {
                  credentials: 'same-origin',
                  cache: 'no-store',
                  headers: syncHeaders(opts.token),
                },
                DEFAULT_DATA_TIMEOUT_MS
              ),
            opts.token
          );
          if (!remote.ok) return remote;
          const envelope = await readJsonSafe(remote),
            received = envelope.envelope || envelope;
          if (isWiped()) return syncCancelledByWipe();
          if (!received?.session) return remote;
          if (
            !accepted?.session &&
            [
              'roomName',
              'basicDescription',
              'workId',
              'workName',
              'roomType',
              'surveyScope',
              'settings',
              'surveyProjects',
            ].some(
              (field) =>
                JSON.stringify(fullLocalSession[field]) !== JSON.stringify(received.session[field])
            )
          )
            return new Response(
              JSON.stringify({
                ok: false,
                code: 'ANCESTOR_MISSING',
                error: 'A base aceita não está disponível. Compare as versões antes de mesclar.',
                remoteSession: received.session,
              }),
              { status: 409, headers: { 'Content-Type': 'application/json' } }
            );
          if (hasMeasurementData(received.session)) {
            missingAssets = await photoTransfer.pull(received.session, opts.token);
          }
          reconciledSession = reconcileSessionRevision(
            accepted?.session,
            fullLocalSession,
            received.session
          );
          const wireSession = includePhoto
            ? reconciledSession
            : buildSessionFile(reconciledSession, {
                includePhoto: false,
                keepPhotoMeta: true,
              }).session;
          const reconciledMeta = (() => {
            const curMeta =
              body.libraryMeta && typeof body.libraryMeta === 'object' ? body.libraryMeta : {};
            const baseSess = accepted?.session || null;
            const remEntry =
              received.entry && typeof received.entry === 'object' ? received.entry : {};
            const remSess = received.session || {};
            const baseWorkId = String(baseSess?.workId || '');
            const localWorkId = String(curMeta.projectId ?? fullLocalSession.workId ?? '');
            const remoteWorkId = String(remEntry.projectId ?? remSess.workId ?? '');
            const finalWorkId =
              localWorkId === baseWorkId && remoteWorkId !== baseWorkId
                ? remoteWorkId
                : localWorkId;
            const finalWorkName =
              finalWorkId === remoteWorkId && remoteWorkId !== localWorkId
                ? String(remEntry.projectName ?? remSess.workName ?? '')
                : String(curMeta.projectName ?? reconciledSession.workName ?? '');
            const baseTitle = String(baseSess?.roomName || baseSess?.basicDescription || '');
            const localTitle = String(curMeta.title || '');
            const remoteTitle = String(remEntry.title || remSess.roomName || '');
            const finalTitle =
              (!localTitle || localTitle === baseTitle) && remoteTitle
                ? remoteTitle
                : localTitle || reconciledSession.roomName;
            return {
              ...curMeta,
              ...(finalTitle ? { title: finalTitle } : {}),
              projectId: finalWorkId,
              projectName: finalWorkName,
            };
          })();
          const work = {
            workId: reconciledMeta.projectId || null,
            workName: reconciledMeta.projectName || '',
          };
          reconciledSession = { ...reconciledSession, ...work };
          body = {
            ...body,
            libraryMeta: reconciledMeta,
            session: { ...wireSession, ...work },
            expectedServerRevision: received.serverRevision,
            mediaSyncMode: body.mediaSyncMode || 'merge',
            clientMutationId: 'cmut_' + globalThis.crypto.randomUUID().replaceAll('-', ''),
          };
          response = await send(body);
        }
      }
      if (isWiped()) return syncCancelledByWipe();
      if (response.ok) {
        const result = await readJsonSafe(response.clone());
        if (isWiped()) return syncCancelledByWipe();
        if (
          result.ok !== true ||
          result.id !== id ||
          !Number.isSafeInteger(result.serverRevision) ||
          result.serverRevision < 0
        )
          return response;
        missingAssets = [
          ...new Set([
            ...missingAssets,
            ...Object.entries(result.measurementMediaAvailability || {})
              .filter(([, state]) => state !== 'committed')
              .map(([aid]) => aid),
          ]),
        ];
        if (!reconciledSession && !loadDeletedSessionIds().includes(id)) {
          revisions.set(id, result.serverRevision);
          await bases.putSyncBase(id, fullLocalSession, result.serverRevision);
        }
        if (isWiped()) return syncCancelledByWipe();
        if (includePhoto) {
          await photoTransfer.acknowledge(id, result.measurementMediaAvailability || {});
        }
        if (isWiped()) return syncCancelledByWipe();
        if (reconciledSession || missingAssets.length)
          return new Response(
            JSON.stringify({
              ...result,
              ...(reconciledSession ? { reconciledSession } : {}),
              ...(missingAssets.length
                ? {
                    missingAssets,
                    partial: true,
                    warning: 'Metadados sincronizados; imagens ainda pendentes.',
                  }
                : {}),
            }),
            {
              status: response.status,
              headers: { 'Content-Type': 'application/json' },
            }
          );
      }
      return response;
    },

    /**
     * @param {string} id
     * @param {{ token: string }} opts
     * @returns {Promise<Response>}
     */
    deleteSyncSession: (id, opts) =>
      withSessionCookieRefresh(
        () =>
          fetchWithTimeout(`/api/sync/sessions/${encodeURIComponent(id)}`, {
            method: 'DELETE',
            credentials: 'same-origin',
            headers: syncHeaders(opts.token),
          }),
        opts.token
      ),

    /**
     * @param {string} token
     * @returns {Promise<Response>}
     */
    fetchSyncSnapshots: (token) =>
      withSessionCookieRefresh(
        () =>
          fetchWithTimeout('/api/sync/snapshots', {
            credentials: 'same-origin',
            cache: 'no-store',
            headers: syncHeaders(token),
          }),
        token
      ),

    /**
     * @param {string} id
     * @param {Record<string, any>} body
     * @param {{ token: string }} opts
     * @returns {Promise<Response>}
     */
    putSyncSnapshot: (id, body, opts) =>
      withSessionCookieRefresh(
        () =>
          fetchWithTimeout(
            `/api/sync/snapshots/${encodeURIComponent(id)}`,
            {
              method: 'PUT',
              credentials: 'same-origin',
              headers: {
                ...syncHeaders(opts.token),
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                ...body,
                ...(body.session ? { session: sessionForPhotoSync(body.session) } : {}),
                ...(body.snapshot?.session
                  ? {
                      snapshot: {
                        ...body.snapshot,
                        session: sessionForPhotoSync(body.snapshot.session),
                      },
                    }
                  : {}),
              }),
            },
            DEFAULT_DATA_TIMEOUT_MS
          ),
        opts.token
      ),

    /**
     * @param {string} id
     * @param {{ token: string }} opts
     * @returns {Promise<Response>}
     */
    deleteSyncSnapshot: (id, opts) =>
      withSessionCookieRefresh(
        () =>
          fetchWithTimeout(`/api/sync/snapshots/${encodeURIComponent(id)}`, {
            method: 'DELETE',
            credentials: 'same-origin',
            headers: syncHeaders(opts.token),
          }),
        opts.token
      ),

    /**
     * @param {string} token
     * @returns {Promise<Response>}
     */
    fetchSyncCatalog: (token) =>
      withSessionCookieRefresh(
        () =>
          fetchWithTimeout('/api/sync/catalog', {
            credentials: 'same-origin',
            cache: 'no-store',
            headers: syncHeaders(token),
          }),
        token
      ),

    /**
     * @param {object} body
     * @param {{ token: string }} opts
     * @returns {Promise<Response>}
     */
    putSyncCatalog: (body, opts) =>
      withSessionCookieRefresh(
        () =>
          fetchWithTimeout('/api/sync/catalog', {
            method: 'PUT',
            credentials: 'same-origin',
            headers: {
              ...syncHeaders(opts.token),
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(body),
          }),
        opts.token
      ),
  };
}
