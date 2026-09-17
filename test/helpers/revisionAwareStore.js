/** Model a client remembering only revisions acknowledged by the server. */
export function revisionAwareStore(store) {
  const revisions = new Map();
  return {
    ...store,
    async putSession(body, opts) {
      const id = body?.session?.id;
      const result = await store.putSession(
        { expectedServerRevision: revisions.get(id) || 0, ...body },
        opts
      );
      if (result.ok) revisions.set(id, result.serverRevision);
      return result;
    },
  };
}
