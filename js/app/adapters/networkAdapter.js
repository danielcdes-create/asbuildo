/**
 * Adaptador de rede (proxy IA / sessão dev-server).
 */

/**
 * @param {{ fetch?: typeof fetch }} [deps]
 */
export function createNetworkAdapter(deps = {}) {
  const fetchFn = deps.fetch ?? globalThis.fetch;

  return {
    /** @returns {Promise<Response>} */
    fetchAiStatus: () => fetchFn('/api/ai/status', { credentials: 'same-origin' }),

    /** @returns {Promise<Response>} */
    fetchDevSession: () =>
      fetchFn('/api/session', { credentials: 'same-origin', cache: 'no-store' }),

    /**
     * @param {object} body
     * @returns {Promise<Response>}
     */
    fetchAiPipeline: (body) =>
      fetchFn('/api/ai/pipeline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(body),
      }),
  };
}
