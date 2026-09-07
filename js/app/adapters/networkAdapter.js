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
    fetchSyncSession: (id, opts) => {
      const q = opts.includePhoto ? '?includePhoto=1' : '';
      return fetchFn(`/api/sync/sessions/${encodeURIComponent(id)}${q}`, {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: syncHeaders(opts.token),
      });
    },

    /**
     * @param {string} id
     * @param {object} body
     * @param {{ token: string, includePhoto?: boolean }} opts
     * @returns {Promise<Response>}
     */
    putSyncSession: (id, body, opts) => {
      const q = opts.includePhoto ? '?includePhoto=1' : '';
      return fetchFn(`/api/sync/sessions/${encodeURIComponent(id)}${q}`, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: {
          ...syncHeaders(opts.token),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });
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
        body: JSON.stringify(body),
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
