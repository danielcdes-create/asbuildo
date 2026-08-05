/**
 * Controller testável: biblioteca, import/export, recovery, multi-tab sync.
 */

import { createSessionWithFirstRunDefaults } from '../sessionHelpers.js';
import { summarizeImportDiff } from '../../domain/sessionLibrary.js';
import { deriveSessionTitle } from '../../domain/sessionLibrary.js';
import { sanitizeSessionMedia } from '../../domain/photo.js';

/**
 * @param {import('../store.js').AppStore} store
 * @param {{
 *   storage: ReturnType<import('../adapters/storageAdapter.js').createStorageAdapter>,
 *   files: ReturnType<import('../adapters/fileAdapter.js').createFileAdapter>,
 *   ensureSession: (session: import('../../domain/session.js').Session) => import('../../domain/session.js').Session,
 *   restoreStepIndex: () => void,
 *   confirm?: (msg: string) => boolean,
 * }} deps
 */
export function createLibraryController(store, deps) {
  const confirmFn = deps.confirm ?? ((msg) => globalThis.confirm(msg));

  /**
   * @returns {{ ok: boolean, warning?: string, error?: string, photoStripped?: boolean }}
   */
  function persist() {
    const { session } = store.getState();
    const r = deps.storage.saveSessionToLibrary(session);
    if (!r.ok) {
      store.setState({ lastStorageError: r.error ?? null });
      return {
        ok: false,
        error: r.error || 'Falha ao gravar',
        storageResult: r,
      };
    }
    const patch = {
      lastStorageError: null,
      library: r.library,
      ...(r.session ? { session: deps.ensureSession(r.session) } : {}),
    };
    store.setState(patch);
    return {
      ok: true,
      warning: r.warning,
      photoStripped: Boolean(r.warning),
      storageResult: r,
    };
  }

  function restore() {
    const r = deps.storage.bootstrapLibrary();
    store.setState({ library: r.library });
    if (r.session) {
      const ensured = deps.ensureSession(r.session);
      store.setState({ session: ensured });
      deps.restoreStepIndex();
      if (r.migrated) persist();
    }
    if (r.error) store.setState({ lastStorageError: r.error });
    return r;
  }

  /**
   * @param {StorageEvent|null} ev
   * @returns {null
   *   | { kind: 'library_only' }
   *   | { kind: 'same_session', prevStage: import('../../domain/session.js').SessionStage, banner: string, session: import('../../domain/session.js').Session }}
   */
  function onStorageSync(ev) {
    const state = store.getState();
    if (ev && !deps.storage.shouldReconcileStorageKey(ev.key)) return null;
    const rec = deps.storage.reconcileLibraryFromStorage(
      {},
      {
        currentSessionId: state.session?.id || null,
        localSession: state.session,
        preferLocalFields: state.intakeDirtyFields.size > 0,
      }
    );
    store.setState({ library: rec.library });
    if (rec.session && rec.session.id === state.session?.id) {
      const prevStage = state.session.stage;
      const session = deps.ensureSession(rec.session);
      store.setState({ session });
      deps.restoreStepIndex();
      let banner =
        'Outra aba atualizou este ambiente. Medidas de ids distintos foram unidas; em conflito, vence a mais completa (ou a mais recente).';
      const m = rec.merge;
      if (m?.hadMeasureMerge) {
        const bits = [];
        if (m.keptFromOther?.length) bits.push(`+${m.keptFromOther.length} do storage`);
        if (m.conflictIds?.length) bits.push(`${m.conflictIds.length} conflito(s) resolvido(s)`);
        if (bits.length) banner += ` (${bits.join(' · ')})`;
      } else {
        banner =
          'Outra aba atualizou este ambiente. Sessão recarregada (sem conflito de medidas detectado).';
      }
      return { kind: 'same_session', prevStage, banner, session };
    }
    return { kind: 'library_only' };
  }

  function openLibrarySession(id) {
    if (!id) return { ok: false, error: 'ID inválido' };
    const state = store.getState();
    if (state.session?.id && state.session.id !== id) {
      deps.storage.saveSessionToLibrary(state.session);
    }
    const s = deps.storage.loadSessionById(id);
    if (!s) return { ok: false, error: 'Ambiente não encontrado no navegador.' };
    const library = deps.storage.setActiveSessionId(id);
    const session = deps.ensureSession(s);
    store.setState({ library, session });
    deps.restoreStepIndex();
    return { ok: true, session, title: deriveSessionTitle(session) };
  }

  /**
   * @returns {{ ok: false, cancelled: true, error?: undefined } | { ok: false, cancelled?: false, error: string } | { ok: true, message: string }}
   */
  function onReindexLibrary() {
    if (
      !confirmFn(
        'Reindexar biblioteca?\n\nCorpos órfãos voltam ao índice; entradas sem corpo são removidas. Um backup do índice é gravado antes.'
      )
    ) {
      return { ok: false, cancelled: true };
    }
    const r = deps.storage.reindexOrphanSessionBodies();
    if (!r.ok) return { ok: false, error: r.error || 'Falha na reindexação.' };
    store.setState({
      lastReindexSummary: {
        reindexed: r.reindexed,
        removed: r.removed,
        repairedIds: r.repairedIds,
      },
      library: r.library,
    });
    const { library } = store.getState();
    if (library.activeId) {
      const s = deps.storage.loadSessionById(library.activeId);
      if (s) {
        store.setState({ session: deps.ensureSession(s) });
        deps.restoreStepIndex();
      }
    }
    return {
      ok: true,
      message: `Reindexação: +${r.reindexed} órfão(s), −${r.removed} sem corpo, ${r.repairedIds} id(s) alinhado(s).`,
    };
  }

  function onRestoreSnapshotAsNew(snapshotId) {
    if (
      !confirmFn(
        'Restaurar este snapshot como NOVO ambiente?\n\n' +
          'O ambiente atual permanece na biblioteca. Um snapshot before_restore é criado para desfazer.'
      )
    ) {
      return { ok: false, cancelled: true };
    }
    const state = store.getState();
    if (state.session?.id) deps.storage.saveSessionToLibrary(state.session);
    const r = deps.storage.restoreSnapshotAsNewEnvironment(
      snapshotId,
      state.session,
      deps.storage.importSessionAsNew
    );
    if (!r.ok || !r.session) {
      return { ok: false, error: r.error || 'Falha ao restaurar snapshot.' };
    }
    store.setState({
      library: r.library || deps.storage.loadLibrary(),
      session: deps.ensureSession(r.session),
    });
    deps.restoreStepIndex();
    return {
      ok: true,
      title: deriveSessionTitle(store.getState().session),
    };
  }

  function deleteLibraryEntry(id) {
    const r = deps.storage.deleteSessionFromLibrary(id);
    store.setState({ library: r.library });
    if (r.library.activeId) {
      const s = deps.storage.loadSessionById(r.library.activeId);
      if (s) {
        store.setState({ session: deps.ensureSession(s) });
        deps.restoreStepIndex();
        return { ok: true, kind: 'switched' };
      }
    }
    store.setState({ session: createSessionWithFirstRunDefaults(), stepIndex: 0 });
    return { ok: true, kind: 'new_session' };
  }

  /**
   * F6: associa ambiente a um projeto (índice apenas).
   * @param {string} id
   * @param {string|null|undefined} projectId
   * @param {string|null|undefined} projectName
   */
  function setEntryProject(id, projectId, projectName) {
    const library = deps.storage.setLibraryEntryProject(id, projectId, projectName);
    store.setState({ library });
    return { ok: true, library };
  }

  /**
   * F6: renomeia projeto em todas as entradas com o mesmo projectId.
   * @param {string} projectId
   * @param {string} projectName
   */
  function renameProject(projectId, projectName) {
    const library = deps.storage.renameLibraryProject(projectId, projectName);
    store.setState({ library });
    return { ok: true, library };
  }

  /** @returns {import('../../domain/sessionLibrary.js').LibraryProjectSummary[]} */
  function listProjects() {
    return deps.storage.listProjects(store.getState().library);
  }

  /**
   * @param {File} file
   * @param {{ mode?: 'new'|'replace'|'merge', persistIntakeDraftNow?: () => void }} [opts]
   */
  async function importSessionFile(file, opts = {}) {
    opts.persistIntakeDraftNow?.();
    const read = await deps.files.readTextFile(file);
    if (!read.ok) return { ok: false, error: read.error };
    const parsed = deps.files.parseSessionFile(read.text);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    // PRIV-EXIF: reencode/strip antes de gravar (import só validava isSafeImageDataUrl).
    const imported = await sanitizeSessionMedia(parsed.session);
    const mode = opts.mode === 'replace' || opts.mode === 'merge' ? opts.mode : 'new';
    const { session } = store.getState();
    const diff = summarizeImportDiff(session, imported);
    let saved;
    if (mode === 'replace') {
      if (!session?.id || imported.id !== session.id) {
        return {
          ok: false,
          error: '“Substituir mesmo ID” exige que o ID do arquivo seja igual ao ambiente aberto.',
        };
      }
      if (
        !confirmFn(
          `SUBSTITUIR o ambiente aberto sem mesclar?\n\n${diff.text}\n\nOs ${diff.absentFromFile} ponto(s) ausentes no arquivo serão removidos. Esta ação mantém o mesmo ID.`
        )
      ) {
        return { ok: false, cancelled: true };
      }
      saved = deps.storage.replaceSessionInLibrary(imported);
    } else if (mode === 'merge') {
      if (!session?.id) {
        return { ok: false, error: 'Não há ambiente aberto para mesclar.' };
      }
      if (
        !confirmFn(
          `MESCLAR o arquivo no ambiente aberto?\n\n${diff.text}\n\nPontos ausentes no arquivo serão preservados; em conflito vence a entrada mais completa/recente.`
        )
      ) {
        return { ok: false, cancelled: true };
      }
      const merged = deps.storage.mergeImportedSession(session, imported);
      saved = deps.storage.saveSessionToLibrary(merged.session);
    } else {
      if (session?.id) deps.storage.saveSessionToLibrary(session);
      saved = deps.storage.importSessionAsNew(imported);
    }
    if (!saved?.ok) {
      return {
        ok: false,
        error: saved?.error || 'Não foi possível gravar a sessão importada.',
      };
    }
    store.setState({
      session: deps.ensureSession(saved.session),
      library: saved.library,
    });
    deps.restoreStepIndex();
    return { ok: true, mode, summary: diff.text };
  }

  function downloadSessionFile(opts = {}) {
    return deps.files.downloadSessionFile(store.getState().session, opts);
  }

  function listRecoverySnapshots() {
    return deps.storage.listSnapshotSummaries();
  }

  function deleteRecoverySnapshot(id) {
    return deps.storage.deleteSessionSnapshot(id);
  }

  return {
    persist,
    restore,
    onStorageSync,
    openLibrarySession,
    onReindexLibrary,
    onRestoreSnapshotAsNew,
    deleteLibraryEntry,
    setEntryProject,
    renameProject,
    listProjects,
    importSessionFile,
    downloadSessionFile,
    listRecoverySnapshots,
    deleteRecoverySnapshot,
  };
}
