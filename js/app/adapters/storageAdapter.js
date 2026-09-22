/**
 * Adaptador de persistência local (localStorage / biblioteca).
 */

import {
  bootstrapLibrary,
  sessionStorageKey,
  saveSessionToLibrary,
  upsertSessionInLibrary,
  loadLibrary,
  loadSessionById,
  setActiveSessionId,
  deleteSessionFromLibrary,
  renameLibraryEntry,
  setLibraryEntryProject,
  renameLibraryProject,
  ensureLibraryProject,
  deleteLibraryProject,
  listProjects,
  groupEntriesByProject,
  createProjectId,
  shouldReconcileStorageKey,
  reconcileLibraryFromStorage,
  mergeImportedSession,
  replaceSessionInLibrary,
  importSessionAsNew,
  reindexOrphanSessionBodies,
} from '../../domain/sessionLibrary.js';
import { estimateAsbuildoStorage, evaluateStoragePressure } from '../../domain/storageQuota.js';
import {
  pushSessionSnapshot,
  listSnapshotSummaries,
  listSessionSnapshots,
  replaceSessionSnapshots,
  deleteSessionSnapshot,
  restoreSnapshotAsNewEnvironment,
} from '../../domain/sessionHistory.js';
import { prepareLegacyMedia } from './legacyMediaAdapter.js';

export function createStorageAdapter(deps = {}) {
  const local = deps.local ?? undefined;
  const sessionStorage = deps.session ?? undefined;

  return {
    bootstrapLibrary: (opts = {}) => bootstrapLibrary({ local, session: sessionStorage, ...opts }),
    saveSessionToLibrary: (session, store) => saveSessionToLibrary(session, store ?? local),
    upsertSessionInLibrary: (session, store) => upsertSessionInLibrary(session, store ?? local),
    loadLibrary: (store) => loadLibrary(store ?? local),
    loadSessionById: (id, store) => loadSessionById(id, store ?? local),
    readSessionRaw: (id) => (local ?? globalThis.localStorage)?.getItem(sessionStorageKey(id)),
    prepareSessionMedia: async (id) => {
      const raw = (local ?? globalThis.localStorage)?.getItem(sessionStorageKey(id));
      if (raw) await prepareLegacyMedia(JSON.parse(raw));
    },
    setActiveSessionId: (id, store) => setActiveSessionId(id, store ?? local),
    deleteSessionFromLibrary: (id, store) => deleteSessionFromLibrary(id, store ?? local),
    renameLibraryEntry: (id, title, store) => renameLibraryEntry(id, title, store ?? local),
    setLibraryEntryProject: (id, projectId, projectName, store) =>
      setLibraryEntryProject(id, projectId, projectName, store ?? local),
    renameLibraryProject: (projectId, projectName, store) =>
      renameLibraryProject(projectId, projectName, store ?? local),
    ensureLibraryProject: (projectId, projectName, store) =>
      ensureLibraryProject(projectId, projectName, store ?? local),
    deleteLibraryProject: (projectId, store) => deleteLibraryProject(projectId, store ?? local),
    listProjects: (library) => listProjects(library ?? loadLibrary(local)),
    groupEntriesByProject: (entries, opts) => groupEntriesByProject(entries, opts),
    createProjectId: () => createProjectId(),
    shouldReconcileStorageKey: (key) => shouldReconcileStorageKey(key),
    reconcileLibraryFromStorage: (opts, ctx) =>
      reconcileLibraryFromStorage(opts, {
        local,
        session: sessionStorage,
        ...ctx,
      }),
    mergeImportedSession: (localSession, imported) => mergeImportedSession(localSession, imported),
    replaceSessionInLibrary: (session, store) => replaceSessionInLibrary(session, store ?? local),
    importSessionAsNew: (session, store, opts) => importSessionAsNew(session, store ?? local, opts),
    reindexOrphanSessionBodies: (store) => reindexOrphanSessionBodies(store ?? local),
    estimateAsbuildoStorage: (store) => estimateAsbuildoStorage(store ?? local),
    evaluateStoragePressure,
    pushSessionSnapshot: (session, opts = {}) =>
      pushSessionSnapshot(session, { store: local, ...opts }),
    listSnapshotSummaries: (store) => listSnapshotSummaries(store ?? local),
    listSessionSnapshots: (store) => listSessionSnapshots(store ?? local),
    replaceSessionSnapshots: (items, store) => replaceSessionSnapshots(items, store ?? local),
    deleteSessionSnapshot: (id, store) => deleteSessionSnapshot(id, store ?? local),
    restoreSnapshotAsNewEnvironment: (snapshotId, currentSession, importFn, store) =>
      restoreSnapshotAsNewEnvironment(snapshotId, currentSession, importFn, store ?? local),
  };
}
