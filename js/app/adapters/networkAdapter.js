import { sessionForPhotoSync } from '../../domain/photoManagement.js';
import { hasMeasurementData } from '../../domain/measurementPhotos.js';
import { createMeasurementMediaAdapter } from './measurementMediaAdapter.js';
import { reconcileSessionRevision } from '../../domain/sessionReconciliation.js';
import { createMeasurementPhotoTransfer } from './measurementPhotoTransfer.js';
/**
 * Adaptador de rede (proxy IA / sessão dev-server / D-S5 sync).
 */

/**
 * @param {{ fetch?: typeof fetch }} [deps]
 */
export function createNetworkAdapter(deps = {}) {
  const fetchFn = deps.fetch ?? globalThis.fetch;

  /**
   * @param {string} token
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

  const photoTransfer = createMeasurementPhotoTransfer({ fetchFn, headers: syncHeaders });
  const revisions = new Map();
  const media = createMeasurementMediaAdapter();
  const transientBases = new Map();
  const bases = globalThis.indexedDB
    ? media
    : {
        getSyncBase: (id) => transientBases.get(id),
        putSyncBase: (id, session, serverRevision) =>
          transientBases.set(id, { session, serverRevision }),
      };
  return {
    /** @returns {Promise<Response>} */
    /**
     * @param {{ token?: string }} [opts]
     * @returns {Promise<Response>}
     */
    fetchAiStatus: (opts = {}) =>
      fetchFn('/api/ai/status', {
        credentials: 'same-origin',
        headers: syncHeaders(opts.token),
      }),

    /**
     * @param {{ token?: string }} [opts]
     * @returns {Promise<Response>}
     */
    fetchDevSession: (opts = {}) =>
      fetchFn('/api/session', {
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
      fetchFn('/api/ai/pipeline', {
        method: 'POST',
        headers: {
          ...syncHeaders(opts.token),
          'Content-Type': 'application/json',
        },
        credentials: 'same-origin',
        body: JSON.stringify(body),
      }),

    syncHeaders,
    createMeasurementPhotoJob: (body, token) =>
      fetchFn('/api/ai/measurement-photo-jobs', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { ...syncHeaders(token), 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    getMeasurementPhotoJob: (sessionId, requestId, token) =>
      fetchFn(
        '/api/ai/measurement-photo-jobs/' +
          encodeURIComponent(requestId) +
          '?sessionId=' +
          encodeURIComponent(sessionId),
        { credentials: 'same-origin', cache: 'no-store', headers: syncHeaders(token) }
      ),
    getMeasurementPhotoJobResult: (sessionId, requestId, token) =>
      fetchFn(
        '/api/ai/measurement-photo-jobs/' +
          encodeURIComponent(requestId) +
          '/result?sessionId=' +
          encodeURIComponent(sessionId),
        { credentials: 'same-origin', cache: 'no-store', headers: syncHeaders(token) }
      ),
    cancelMeasurementPhotoJob: (sessionId, requestId, token) =>
      fetchFn(
        '/api/ai/measurement-photo-jobs/' +
          encodeURIComponent(requestId) +
          '?sessionId=' +
          encodeURIComponent(sessionId),
        { method: 'DELETE', credentials: 'same-origin', headers: syncHeaders(token) }
      ),

    /**
     * @param {string} token
     * @returns {Promise<Response>}
     */
    fetchSyncStatus: (token) =>
      fetchFn('/api/sync/status', {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: syncHeaders(token),
      }),

    /**
     * @param {string} token
     * @returns {Promise<Response>}
     */
    fetchSyncLibrary: (token) =>
      fetchFn('/api/sync/library', {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: syncHeaders(token),
      }),

    /**
     * @param {string} id
     * @param {{ token: string, includePhoto?: boolean }} opts
     * @returns {Promise<Response>}
     */
    fetchSyncSession: async (id, opts) => {
      const q = opts.includePhoto ? '?includePhoto=1' : '';
      const response = await fetchFn(`/api/sync/sessions/${encodeURIComponent(id)}${q}`, {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: syncHeaders(opts.token),
      });
      if (response.ok) {
        const body = await response.clone().json();
        const envelope = body.envelope || body;
        // Reading a remote copy does not mean the active local document accepted it.
        if (envelope.session) {
          await photoTransfer.pull(envelope.session, opts.token);
          // Advance the accepted base only after a successful reconciled PUT.
        }
      }
      return response;
    },

    /**
     * @param {string} id
     * @param {object} body
     * @param {{ token: string, includePhoto?: boolean }} opts
     * @returns {Promise<Response>}
     */
    putSyncSession: async (id, body, opts) => {
      const modern = hasMeasurementData(body.session);
      const accepted = await bases.getSyncBase(id);
      if (modern) {
        await photoTransfer.push(sessionForPhotoSync(body.session), opts.token);
      }
      body = {
        ...body,
        expectedServerRevision: accepted?.serverRevision ?? revisions.get(id) ?? 0,
      };
      const q = opts.includePhoto ? '?includePhoto=1' : '';
      const send = (payload) =>
        fetchFn(`/api/sync/sessions/${encodeURIComponent(id)}${q}`, {
          method: 'PUT',
          credentials: 'same-origin',
          headers: { ...syncHeaders(opts.token), 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...payload, session: sessionForPhotoSync(payload.session) }),
        });
      let response = await send(body),
        reconciledSession = null;
      if (response.status === 409) {
        const failure = await response.clone().json();
        if (failure.code === 'VERSION_CONFLICT') {
          const remote = await fetchFn(`/api/sync/sessions/${encodeURIComponent(id)}`, {
            credentials: 'same-origin',
            cache: 'no-store',
            headers: syncHeaders(opts.token),
          });
          if (!remote.ok) return remote;
          const envelope = await remote.json(),
            received = envelope.envelope || envelope;
          await photoTransfer.pull(received.session, opts.token);
          reconciledSession = reconcileSessionRevision(
            accepted?.session,
            body.session,
            received.session
          );
          body = {
            ...body,
            session: reconciledSession,
            expectedServerRevision: received.serverRevision,
          };
          response = await send(body);
        }
      }
      if (response.ok) {
        const result = await response.clone().json();
        if (Number.isSafeInteger(result.serverRevision)) {
          revisions.set(id, result.serverRevision);
          await bases.putSyncBase(id, body.session, result.serverRevision);
        }
        if (reconciledSession)
          return new Response(JSON.stringify({ ...result, reconciledSession }), {
            status: response.status,
            headers: { 'Content-Type': 'application/json' },
          });
      }
      return response;
    },

    /**
     * @param {string} id
     * @param {{ token: string }} opts
     * @returns {Promise<Response>}
     */
    deleteSyncSession: (id, opts) =>
      fetchFn(`/api/sync/sessions/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: syncHeaders(opts.token),
      }),

    /**
     * @param {string} token
     * @returns {Promise<Response>}
     */
    fetchSyncSnapshots: (token) =>
      fetchFn('/api/sync/snapshots', {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: syncHeaders(token),
      }),

    /**
     * @param {string} id
     * @param {object} body
     * @param {{ token: string }} opts
     * @returns {Promise<Response>}
     */
    putSyncSnapshot: (id, body, opts) =>
      fetchFn(`/api/sync/snapshots/${encodeURIComponent(id)}`, {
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
                snapshot: { ...body.snapshot, session: sessionForPhotoSync(body.snapshot.session) },
              }
            : {}),
        }),
      }),

    /**
     * @param {string} id
     * @param {{ token: string }} opts
     * @returns {Promise<Response>}
     */
    deleteSyncSnapshot: (id, opts) =>
      fetchFn(`/api/sync/snapshots/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: syncHeaders(opts.token),
      }),

    /**
     * @param {string} token
     * @returns {Promise<Response>}
     */
    fetchSyncCatalog: (token) =>
      fetchFn('/api/sync/catalog', {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: syncHeaders(token),
      }),

    /**
     * @param {object} body
     * @param {{ token: string }} opts
     * @returns {Promise<Response>}
     */
    putSyncCatalog: (body, opts) =>
      fetchFn('/api/sync/catalog', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: {
          ...syncHeaders(opts.token),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      }),
  };
}
