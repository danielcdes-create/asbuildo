// @ts-check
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
  archiveLibraryProject,
  inspectLibraryWorkImpact,
  inspectLibraryRoomImpact,
  updateLibraryEntryRoom,
  ensureLibraryProject,
  deleteLibraryProject,
  deleteLibraryProjectCascade,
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
  loadDeletedSnapshotIds,
  loadPendingDeletedSnapshotIds,
  acknowledgeDeletedSnapshot,
  checkSnapshotDeletionState,
} from '../../domain/sessionHistory.js';
import { prepareLegacyMedia } from './legacyMediaAdapter.js';
import { copyMeasurementSessionAssets } from './measurementPhotoTransfer.js';
import { getDefaultMeasurementMediaAdapter } from './measurementMediaAdapter.js';
import { checkSessionDeletionState } from '../../domain/sessionSync.js';

export function createStorageAdapter(deps = {}) {
  const local = deps.local ?? undefined;
  const sessionStorage = deps.session ?? undefined;

  return {
    checkDeletionState: () => checkSessionDeletionState(local),
    bootstrapLibrary: (opts = {}) => bootstrapLibrary({ local, session: sessionStorage, ...opts }),
    saveSessionToLibrary: (session, store, opts) =>
      saveSessionToLibrary(session, store ?? local, opts),
    upsertSessionInLibrary: (session, store) => upsertSessionInLibrary(session, store ?? local),
    loadLibrary: (store) => loadLibrary(store ?? local),
    loadSessionById: (id, store) => loadSessionById(id, store ?? local),
    readSessionRaw: (id) => (local ?? globalThis.localStorage)?.getItem(sessionStorageKey(id)),
    prepareSessionMedia: async (id) => {
      const raw = (local ?? globalThis.localStorage)?.getItem(sessionStorageKey(id));
      if (!raw) return;
      try {
        await prepareLegacyMedia(JSON.parse(raw));
      } catch {
        /* ignore corrupt raw JSON; loadSessionById handles validation */
      }
    },
    setActiveSessionId: (id, store) => setActiveSessionId(id, store ?? local),
    deleteSessionFromLibrary: (id, store) => deleteSessionFromLibrary(id, store ?? local),
    renameLibraryEntry: (id, title, store) => renameLibraryEntry(id, title, store ?? local),
    setLibraryEntryProject: (id, projectId, projectName, store) =>
      setLibraryEntryProject(id, projectId, projectName, store ?? local),
    renameLibraryProject: (projectId, projectName, store) =>
      renameLibraryProject(projectId, projectName, store ?? local),
    archiveLibraryProject: (projectId, archived, store) =>
      archiveLibraryProject(projectId, archived, store ?? local),
    inspectLibraryWorkImpact: (projectId, store) =>
      inspectLibraryWorkImpact(projectId, store ?? local),
    inspectLibraryRoomImpact: (id, store) => inspectLibraryRoomImpact(id, store ?? local),
    updateLibraryEntryRoom: (id, patch, store) => updateLibraryEntryRoom(id, patch, store ?? local),
    ensureLibraryProject: (projectId, projectName, store) =>
      ensureLibraryProject(projectId, projectName, store ?? local),
    deleteLibraryProject: (projectId, store) => deleteLibraryProject(projectId, store ?? local),
    deleteLibraryProjectCascade: (projectId, store) =>
      deleteLibraryProjectCascade(projectId, store ?? local),
    listProjects: (library, opts) => listProjects(library ?? loadLibrary(local), opts),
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
    copySessionAssets: (source, targetId, options) =>
      copyMeasurementSessionAssets(source, targetId, undefined, options),
    deleteSessionAsset: (sessionId, assetId) =>
      getDefaultMeasurementMediaAdapter().deleteAsset(sessionId, assetId),
    importSessionAsNew: async (session, store, opts = {}) => {
      const target = store ?? local ?? globalThis.localStorage;
      let id = opts.id;
      if (!id || !/^[A-Za-z0-9._-]{6,80}$/.test(id) || target?.getItem(sessionStorageKey(id))) {
        do {
          id = `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
        } while (target?.getItem(sessionStorageKey(id)));
      }
      try {
        const copied = await copyMeasurementSessionAssets(session, id);
        const saved = importSessionAsNew(session, target, { ...opts, id });
        if (!saved.ok) return saved;
        return {
          ...saved,
          partial: copied.missing.length > 0,
          missingAssets: copied.missing,
          ...(copied.missing.length
            ? {
                warning: `Metadados restaurados; ${copied.missing.length} imagem(ns) continuam pendentes.`,
              }
            : {}),
        };
      } catch (cause) {
        return {
          ok: /** @type {false} */ (false),
          error:
            cause instanceof Error
              ? cause.message
              : 'Falha ao copiar as imagens. Originais preservados.',
        };
      }
    },
    reindexOrphanSessionBodies: (store) => reindexOrphanSessionBodies(store ?? local),
    estimateAsbuildoStorage: (store) => estimateAsbuildoStorage(store ?? local),
    evaluateStoragePressure,
    pushSessionSnapshot: (session, opts = {}) =>
      pushSessionSnapshot(session, { store: local, ...opts }),
    listSnapshotSummaries: (store) => listSnapshotSummaries(store ?? local),
    listSessionSnapshots: (store) => listSessionSnapshots(store ?? local),
    replaceSessionSnapshots: (items, store) => replaceSessionSnapshots(items, store ?? local),
    deleteSessionSnapshot: (id, store) => deleteSessionSnapshot(id, store ?? local),
    loadDeletedSnapshotIds: (store) => loadDeletedSnapshotIds(store ?? local),
    loadPendingDeletedSnapshotIds: (store) => loadPendingDeletedSnapshotIds(store ?? local),
    acknowledgeDeletedSnapshot: (id, store) => acknowledgeDeletedSnapshot(id, store ?? local),
    checkSnapshotDeletionState: () => checkSnapshotDeletionState(local),
    restoreSnapshotAsNewEnvironment: (snapshotId, currentSession, importFn, store) =>
      restoreSnapshotAsNewEnvironment(snapshotId, currentSession, importFn, store ?? local),
  };
}
