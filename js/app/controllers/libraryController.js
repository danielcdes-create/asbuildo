// @ts-check
import { stablePhotoJson } from '../../domain/photoDimensionMerge.js';
import { applyDeletedMedia } from '../../domain/sessionFile.js';
import { prepareLegacyMedia } from '../adapters/legacyMediaAdapter.js';
import { reconcileSessionRevision } from '../../domain/sessionReconciliation.js';
import {
  prepareMeasurementBackupImport,
  confirmMeasurementBackupImport,
} from '../adapters/measurementPhotoTransfer.js';
/**
 * Controller testável: biblioteca, import/export, recovery, multi-tab sync.
 */

import { createSessionWithFirstRunDefaults } from '../sessionHelpers.js';
import { summarizeImportDiff } from '../../domain/sessionLibrary.js';
import { deriveSessionTitle } from '../../domain/sessionLibrary.js';
import { transferSurveyProjectBetweenRooms } from '../../domain/surveyProjects.js';
import { sanitizeSessionMedia } from '../../domain/photo.js';
import { buildSessionFile, parseSessionFile } from '../../domain/sessionFile.js';
import {
  applyPulledSession,
  loadSyncToken,
  saveSyncToken,
  loadDeletedSessionIds,
  markSessionDeleted,
  loadPendingDeletedSessionIds,
  acknowledgeDeletedSession,
  checkSessionDeletionState,
  deletedMediaBetween,
  queueDeletedMedia,
  loadDeletedMedia,
  acknowledgeDeletedMedia,
} from '../../domain/sessionSync.js';
import { mergeSnapshotLists } from '../../domain/sessionHistory.js';
import { createOnlineSyncGate } from './onlineSyncGate.js';
import { uiText, systemError } from '../../domain/uiSystemText.js';
import { getDefaultMeasurementMediaAdapter } from '../adapters/measurementMediaAdapter.js';
import { hasNativeSyncToken, tauriSyncNativeToken } from '../adapters/tauriNativeBridge.js';

/**
 * @param {import('../store.js').AppStore} store
 * @param {{
 *   storage: ReturnType<typeof import('../adapters/storageAdapter.js').createStorageAdapter>,
 *   files: ReturnType<typeof import('../adapters/fileAdapter.js').createFileAdapter>,
 *   ensureSession: (session: import('../../domain/session.js').Session) => import('../../domain/session.js').Session,
 *   restoreStepIndex: () => void,
 *   confirm?: (msg: string) => boolean | Promise<boolean>,
 *   network?: ReturnType<typeof import('../adapters/networkAdapter.js').createNetworkAdapter>,
 *   sessionStorage?: Storage|null,
 *   customProfiles?: ReturnType<typeof import('../adapters/customProfilesAdapter.js').createCustomProfilesAdapter>,
 *   onlineSyncDelayMs?: number,
 *   setTimeout?: typeof setTimeout,
 *   clearTimeout?: typeof clearTimeout,
 * }} deps
 */
export function createLibraryController(store, deps) {
  const confirmFn = deps.confirm ?? ((msg) => globalThis.confirm(msg));
  const tokenStore = deps.sessionStorage;
  let baseline = globalThis.structuredClone(store.getState().session);
  /** @type {Promise<void> | null} */
  let mediaRefresh = null;
  store.subscribe((state, previous) => {
    if (state.session.id !== previous.session.id)
      baseline = globalThis.structuredClone(state.session);
  });
  const scheduleTimeout = deps.setTimeout ?? globalThis.setTimeout;
  const cancelTimeout = deps.clearTimeout ?? globalThis.clearTimeout;
  /** @type {ReturnType<typeof setTimeout>|null} */
  let onlineSyncTimer = null;

  /** @returns {{partial?: boolean, missingAssets?: string[], warning?: string}} */
  function mediaSyncResult(body, missing = []) {
    const envelope = body?.envelope || body || {};
    const ids = [
      ...new Set([
        ...missing,
        ...(envelope.missingAssets || []),
        ...Object.entries(envelope.measurementMediaAvailability || {})
          .filter(([, state]) => state !== 'committed')
          .map(([id]) => id),
      ]),
    ];
    return ids.length
      ? {
          partial: true,
          missingAssets: ids,
          warning: `Metadados preservados; ${ids.length} imagem(ns) continuam pendentes.`,
        }
      : {};
  }

  /**
   * @param {{ online?: boolean }} [opts]
   * @returns {{ ok: boolean, skipped?: boolean, warning?: string, error?: string, photoStripped?: boolean, storageResult?: any }}
   */
  function persist(opts = {}) {
    if (store.getState().wipeInProgress) {
      return { ok: true, skipped: true };
    }
    let { session } = store.getState();
    const deletionState = checkSessionDeletionState(tokenStore);
    const localDeletionState = deps.storage.checkDeletionState?.();
    if (!deletionState.ok || localDeletionState?.ok === false) {
      const error =
        deletionState.error || localDeletionState?.error || 'Registro de exclusões ilegível.';
      store.setState({ lastStorageError: error });
      return { ok: false, error };
    }
    if (loadDeletedSessionIds(tokenStore).includes(session?.id)) {
      const error = 'Este cômodo foi excluído. Recupere o rascunho como novo ambiente.';
      store.setState({ lastStorageError: error });
      return { ok: false, error };
    }
    const lib = deps.storage.loadLibrary();
    const alreadyIndexed = Boolean((lib.entries || []).some((e) => e.id === session?.id));
    if (!sessionHasContent(session) && !alreadyIndexed) {
      return { ok: true, skipped: true };
    }
    const removedMedia = deletedMediaBetween(
      baseline?.id === session.id ? baseline : null,
      session
    );
    if (removedMedia.length && !queueDeletedMedia(session.id, removedMedia, tokenStore).ok) {
      const error =
        'Não foi possível registrar a exclusão da mídia. Libere espaço e tente novamente.';
      store.setState({ lastStorageError: error });
      return { ok: false, error };
    }
    session = /** @type {import('../../domain/session.js').Session} */ (
      applyDeletedMedia(session, removedMedia)
    );
    const remote = deps.storage.loadSessionById(session.id);
    if (!remote && deps.storage.readSessionRaw?.(session.id)) {
      const error = 'Carregando fotos atualizadas por outra aba. Aguarde e tente salvar novamente.';
      store.setState({ lastStorageError: error });
      if (!mediaRefresh && deps.storage.prepareSessionMedia) {
        const id = session.id;
        const refreshWipe = store.getState().wipeEpoch || 0;
        mediaRefresh = deps.storage
          .prepareSessionMedia(id)
          .then(() => {
            if (
              (store.getState().wipeEpoch || 0) === refreshWipe &&
              !store.getState().wipeInProgress &&
              store.getState().session.id === id &&
              deps.storage.loadSessionById(id)
            )
              persist(opts);
          })
          .catch((cause) => {
            if (
              (store.getState().wipeEpoch || 0) === refreshWipe &&
              store.getState().session.id === id
            )
              store.setState({ lastStorageError: cause.message });
          })
          .finally(() => {
            mediaRefresh = null;
          });
      }
      return { ok: false, error };
    }
    try {
      if (remote)
        session = reconcileSessionRevision(
          baseline?.id === session.id ? baseline : null,
          session,
          remote
        );
    } catch (cause) {
      const error = cause instanceof Error ? cause.message : 'Falha ao reconciliar alterações.';
      store.setState({ lastStorageError: error });
      return { ok: false, error };
    }
    let r;
    try {
      r = deps.storage.saveSessionToLibrary(session, undefined, { mergeExisting: !remote });
    } catch (cause) {
      const error = cause instanceof Error ? cause.message : 'Falha ao gravar';
      store.setState({ lastStorageError: error });
      return { ok: false, error };
    }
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
    baseline = globalThis.structuredClone(store.getState().session);
    if (opts.online !== false) scheduleOnlineSync();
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
      baseline = globalThis.structuredClone(ensured);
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
      const remote = deps.storage.loadSessionById(state.session.id) || rec.session;
      const reconciled = reconcileSessionRevision(baseline, state.session, remote);
      const session = deps.ensureSession({
        ...reconciled,
        stage: state.session.stage,
        currentStepId: state.session.currentStepId,
      });
      // Reconcile no-op (o storage tinha exatamente o que já está na tela —
      // eco de escrita própria via segundo contexto do mesmo origin): sem
      // banner. Anunciar "Outra aba atualizou este ambiente" aqui só assusta
      // (achado R3 do PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE).
      if (stablePhotoJson(session) === stablePhotoJson(state.session)) {
        baseline = globalThis.structuredClone(remote);
        return { kind: 'library_only' };
      }
      store.setState({ session });
      baseline = globalThis.structuredClone(remote);
      deps.restoreStepIndex();
      let banner =
        'Outra aba atualizou este ambiente. Medidas de ids distintos foram unidas; conflitos precisam de conferência na Revisão.';
      const m = rec.merge;
      if (m?.hadMeasureMerge) {
        const bits = [];
        if (m.keptFromOther?.length) bits.push(`+${m.keptFromOther.length} do storage`);
        if (m.conflictIds?.length) bits.push(`${m.conflictIds.length} conflito(s) para conferir`);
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
      const locale = state.session.settings?.locale;
      const fallback = uiText(
        'Não foi possível salvar o cômodo atual. Tente novamente antes de abrir outro.',
        'Could not save the current room. Try again before opening another one.',
        locale
      );
      try {
        const saved = deps.storage.saveSessionToLibrary(state.session);
        // Legacy test doubles may return nothing; a real failure must block navigation.
        if (saved?.ok === false)
          return { ok: false, error: systemError(saved.error || fallback, locale) };
      } catch (cause) {
        return {
          ok: false,
          error: systemError(cause instanceof Error ? cause.message : fallback, locale),
        };
      }
    }
    const s = deps.storage.loadSessionById(id);
    if (!s) return { ok: false, error: 'Ambiente não encontrado no navegador.' };
    const library = deps.storage.setActiveSessionId(id);
    const session = deps.ensureSession(s);
    baseline = globalThis.structuredClone(session);
    store.setState({ library, session });
    deps.restoreStepIndex();
    return { ok: true, session, title: deriveSessionTitle(session) };
  }

  /**
   * @param {string | undefined} locale
   */
  function finishReindexLibrary(locale) {
    const r = deps.storage.reindexOrphanSessionBodies();
    if (!r.ok)
      return {
        ok: false,
        error: systemError(
          r.error || uiText('Falha na reindexação.', 'Could not reindex the library.', locale),
          locale
        ),
      };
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
        const ensured = deps.ensureSession(s);
        baseline = globalThis.structuredClone(ensured);
        store.setState({ session: ensured });
        deps.restoreStepIndex();
      }
    }
    return {
      ok: true,
      message: uiText(
        `Reindexação: +${r.reindexed} órfão(s), −${r.removed} sem corpo, ${r.repairedIds} id(s) alinhado(s).`,
        `Reindex: +${r.reindexed} orphan(s), −${r.removed} without a body, ${r.repairedIds} ID(s) aligned.`,
        locale
      ),
    };
  }

  /**
   * @param {{ confirmed?: boolean }} [opts]
   */
  function onReindexLibrary(opts = {}) {
    const locale = store.getState().session?.settings?.locale;
    if (opts.confirmed !== true) {
      const confirmed = confirmFn(
        uiText(
          'Reindexar biblioteca?\n\nCorpos órfãos voltam ao índice; entradas sem corpo são removidas. Um backup do índice é gravado antes.',
          'Reindex library?\n\nOrphan bodies return to the index; entries without a body are removed. The index is backed up first.',
          locale
        )
      );
      if (confirmed && typeof (/** @type {any} */ (confirmed).then) === 'function') {
        return /** @type {Promise<boolean>} */ (/** @type {unknown} */ (confirmed)).then((ok) =>
          ok ? finishReindexLibrary(locale) : { ok: false, cancelled: true }
        );
      }
      if (!confirmed) {
        return { ok: false, cancelled: true };
      }
    }
    return finishReindexLibrary(locale);
  }

  /** @returns {Promise<{ok: boolean, cancelled?: boolean, error?: string, title?: string, warning?: string, partial?: boolean, missingAssets?: string[]}>} */
  async function onRestoreSnapshotAsNew(snapshotId) {
    const locale = store.getState().session?.settings?.locale;
    if (
      !(await confirmFn(
        uiText(
          'Restaurar este snapshot como NOVO ambiente?\n\n' +
            'O ambiente atual permanece na biblioteca. Um snapshot before_restore é criado para desfazer.',
          'Restore this snapshot as a NEW room?\n\n' +
            'The current room remains in the library. A before_restore snapshot is created so you can undo.',
          locale
        )
      ))
    ) {
      return { ok: false, cancelled: true };
    }
    const state = store.getState();
    if (state.session?.id) deps.storage.saveSessionToLibrary(state.session);
    const r = await deps.storage.restoreSnapshotAsNewEnvironment(
      snapshotId,
      state.session,
      deps.storage.importSessionAsNew
    );
    if (!r.ok || !r.session) {
      return {
        ok: false,
        error: systemError(
          r.error ||
            uiText('Falha ao restaurar snapshot.', 'Could not restore the snapshot.', locale),
          locale
        ),
      };
    }
    if (store.getState().session !== state.session) {
      deps.storage.setActiveSessionId(store.getState().session.id);
      store.setState({ library: deps.storage.loadLibrary() });
      return {
        ok: false,
        cancelled: true,
        error: uiText(
          'O ambiente mudou. A restauração foi preservada na biblioteca.',
          'The room changed. The restored room was preserved in the library.',
          locale
        ),
      };
    }
    const ensured = deps.ensureSession(r.session);
    baseline = globalThis.structuredClone(ensured);
    store.setState({
      library:
        /** @type {import('../../domain/sessionLibrary.js').SessionLibrary} */ (r.library) ||
        deps.storage.loadLibrary(),
      session: ensured,
    });
    deps.restoreStepIndex();
    return {
      ok: true,
      title: deriveSessionTitle(store.getState().session),
      warning: r.warning,
      partial: r.partial,
      missingAssets: r.missingAssets,
    };
  }

  function deleteLibraryEntry(id) {
    const curSess =
      store.getState().session?.id === id
        ? store.getState().session
        : deps.storage.loadSessionById?.(id);
    if (curSess) {
      deps.storage.pushSessionSnapshot?.(curSess, { reason: 'before_delete_room' });
    }
    const r = deps.storage.deleteSessionFromLibrary(id);
    if (!r.ok) return r;
    store.setState({ library: r.library });
    markSessionDeleted(id, tokenStore);
    void getDefaultMeasurementMediaAdapter()
      .deleteSessionAssets(id)
      .catch(() => {});
    void flushDeletedSession(id);
    if (r.library.activeId) {
      const s = deps.storage.loadSessionById(r.library.activeId);
      if (s) {
        const ensured = deps.ensureSession(s);
        baseline = globalThis.structuredClone(ensured);
        store.setState({ session: ensured });
        deps.restoreStepIndex();
        return { ok: true, kind: 'switched' };
      }
    }
    const fresh = createSessionWithFirstRunDefaults();
    baseline = globalThis.structuredClone(fresh);
    store.setState({ session: fresh, stepIndex: 0 });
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
    if (library?.ok === false)
      return { ok: false, error: library.error || 'Não foi possível mover o cômodo.' };
    store.setState({ library });
    if (store.getState().session.id === id)
      store.setState({
        session: {
          ...store.getState().session,
          workId: projectId || null,
          workName: projectName || '',
        },
      });
    scheduleOnlineSync();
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
    const entry = library.entries.find((e) => e.id === store.getState().session.id);
    if (entry?.projectId === projectId)
      store.setState({
        session: { ...store.getState().session, workId: projectId, workName: projectName || '' },
      });
    scheduleOnlineSync();
    return { ok: true, library };
  }

  /**
   * @param {File} file
   * @param {{ mode?: 'new'|'replace'|'merge', persistIntakeDraftNow?: () => void }} [opts]
   * @returns {Promise<{ok: boolean, cancelled?: boolean, error?: string, mode?: string, summary?: string, warning?: string, partial?: boolean, missingAssets?: string[]}>}
   */
  async function importSessionFile(file, opts = {}) {
    opts.persistIntakeDraftNow?.();
    const origin = store.getState().session;
    const startWipe = store.getState().wipeEpoch || 0;
    const changed = () =>
      store.getState().session !== origin ||
      (store.getState().wipeEpoch || 0) !== startWipe ||
      Boolean(store.getState().wipeInProgress);
    const stale = () => ({
      ok: false,
      cancelled: true,
      error: 'O ambiente mudou durante a importação. Abra o arquivo novamente.',
    });
    const read = await deps.files.readTextFile(file);
    if (!read.ok || typeof read.text !== 'string') return { ok: false, error: read.error };
    const parsed = deps.files.parseSessionFile(read.text);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    // PRIV-EXIF: reencode/strip antes de gravar (import só validava isSafeImageDataUrl).
    const imported = await sanitizeSessionMedia(parsed.session);
    if (changed()) return stale();
    await prepareLegacyMedia(imported);
    if (changed()) return stale();
    const mode = opts.mode === 'replace' || opts.mode === 'merge' ? opts.mode : 'new';
    const { session } = store.getState();
    const targetId = mode === 'new' ? `sess_${globalThis.crypto.randomUUID()}` : session.id;
    try {
      await prepareMeasurementBackupImport(JSON.parse(read.text), targetId);
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
    if (changed()) return stale();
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
        !(await confirmFn(
          `SUBSTITUIR o ambiente aberto sem mesclar?\n\n${diff.text}\n\nOs ${diff.absentFromFile} ponto(s) ausentes no arquivo serão removidos. Esta ação mantém o mesmo ID.`
        ))
      ) {
        return { ok: false, cancelled: true };
      }
      saved = deps.storage.replaceSessionInLibrary(imported);
    } else if (mode === 'merge') {
      if (!session?.id) {
        return { ok: false, error: 'Não há ambiente aberto para mesclar.' };
      }
      if (
        !(await confirmFn(
          `MESCLAR o arquivo no ambiente aberto?\n\n${diff.text}\n\nPontos ausentes no arquivo serão preservados; em conflito vence a entrada mais completa/recente.`
        ))
      ) {
        return { ok: false, cancelled: true };
      }
      const merged = deps.storage.mergeImportedSession(session, imported);
      await deps.storage.copySessionAssets?.(imported, session.id);
      saved = deps.storage.saveSessionToLibrary(merged.session);
    } else {
      if (session?.id) deps.storage.saveSessionToLibrary(session);
      saved = await deps.storage.importSessionAsNew(imported, undefined, { id: targetId });
    }
    if (!saved?.ok) {
      return {
        ok: false,
        error: saved?.error || 'Não foi possível gravar a sessão importada.',
      };
    }
    await confirmMeasurementBackupImport(saved.session.id);
    if (changed()) {
      deps.storage.setActiveSessionId(store.getState().session.id);
      return stale();
    }
    const ensured = deps.ensureSession(saved.session);
    baseline = globalThis.structuredClone(ensured);
    store.setState({
      session: ensured,
      library: saved.library,
    });
    deps.restoreStepIndex();
    return {
      ok: true,
      mode,
      summary: diff.text,
      ...mediaSyncResult(saved, saved.missingAssets || []),
    };
  }

  function downloadSessionFile(opts = {}) {
    return deps.files.downloadSessionFile(store.getState().session, opts);
  }

  /**
   * Backup da biblioteca inteira num único .json (F4.1). Salva a sessão
   * ativa antes, para o backup não perder o rascunho atual.
   * @param {{ includeMedia?: boolean, allowPartial?: boolean }} [opts]
   */
  function downloadLibraryBackup(opts = {}) {
    const state = store.getState();
    const active = state.session;
    const activeHasContent = sessionHasContent(active);
    /** @type {any} */
    const saveRes = activeHasContent ? deps.storage.saveSessionToLibrary(active) : { ok: true };
    const lib = deps.storage.loadLibrary();
    /** @type {import('../../domain/session.js').Session[]} */
    const sessions = [];
    /** @type {Record<string, { title?: string, projectId?: string, projectName?: string }>} */
    const entriesById = {};
    /** @type {Array<{ id: string, title: string }>} */
    const omittedEntries = [];
    const indexedIds = new Set();

    for (const entry of lib?.entries || []) {
      if (!entry?.id) continue;
      indexedIds.add(entry.id);
      const stored = deps.storage.loadSessionById(entry.id);
      let chosen = stored;
      if (activeHasContent && active?.id === entry.id) {
        if (!saveRes?.ok || saveRes.warning || !stored) {
          chosen = active;
        } else if (saveRes.session) {
          chosen = saveRes.session;
        } else {
          const activeTs = Date.parse(active.updatedAt || '') || 0;
          const storedTs = Date.parse(stored.updatedAt || '') || 0;
          chosen = activeTs >= storedTs ? active : stored;
        }
      }
      if (!chosen) {
        omittedEntries.push({ id: entry.id, title: String(entry.title || '').trim() });
        continue;
      }
      sessions.push(deps.ensureSession(chosen));
      // Título renomeado e vínculo de projeto vivem só no índice — sem levá-los
      // no arquivo, restaurar perde a organização inteira.
      const activeTitle =
        chosen === active && String(active.roomName || '').trim()
          ? String(active.roomName).trim()
          : entry.title;
      entriesById[entry.id] = {
        title: activeTitle,
        projectId: entry.projectId,
        projectName: entry.projectName,
      };
    }

    if (activeHasContent && active?.id && !indexedIds.has(active.id)) {
      indexedIds.add(active.id);
      sessions.push(deps.ensureSession(active));
      entriesById[active.id] = {
        title: String(active.roomName || active.basicDescription || '').trim() || undefined,
        projectId: active.workId || undefined,
        projectName: active.workName || undefined,
      };
    }

    const exportedIds = new Set(sessions.map((s) => s.id));
    for (const id of indexedIds) {
      if (!exportedIds.has(id) && !omittedEntries.some((e) => e.id === id)) {
        const idxEntry = (lib?.entries || []).find((e) => e?.id === id);
        omittedEntries.push({ id, title: String(idxEntry?.title || '').trim() });
      }
    }

    if (omittedEntries.length > 0 && opts.allowPartial !== true) {
      const affected = omittedEntries
        .map((e) => (e.title ? `${e.title} (${e.id})` : e.id))
        .join(', ');
      return {
        ok: false,
        incomplete: true,
        partialAvailable: sessions.length > 0,
        count: 0,
        expectedCount: indexedIds.size,
        omittedIds: omittedEntries.map((e) => e.id),
        omittedEntries,
        error: `Backup incompleto: não foi possível ler ${omittedEntries.length} ambiente(s): ${affected}.`,
      };
    }

    if (sessions.length === 0) {
      return { ok: false, error: 'Nenhum ambiente para incluir no backup.' };
    }

    const buildOutcome = (result) => {
      if (!result?.ok) return result;
      if (omittedEntries.length > 0) {
        const affected = omittedEntries
          .map((e) => (e.title ? `${e.title} (${e.id})` : e.id))
          .join(', ');
        return {
          ok: true,
          partial: true,
          complete: false,
          count: sessions.length,
          expectedCount: indexedIds.size,
          omittedIds: omittedEntries.map((e) => e.id),
          omittedEntries,
          warning: `Backup parcial (${sessions.length} de ${indexedIds.size}): ambiente(s) ilegível(is) omitido(s): ${affected}.`,
        };
      }
      return {
        ok: true,
        complete: true,
        count: sessions.length,
        ...(saveRes && !saveRes.ok ? { saveWarning: saveRes.error } : {}),
      };
    };

    /** @type {any} */
    const r = deps.files.downloadLibraryBackup(sessions, { ...opts, entriesById });
    if (r && typeof r.then === 'function') return r.then(buildOutcome);
    return buildOutcome(r);
  }

  /**
   * Sessão com algo que valha gravar? Uma sessão recém-criada (browser novo,
   * ou logo após limpar dados) não pode entrar na biblioteca como "Sem nome"
   * só porque o usuário abriu a Central de recuperação.
   * @param {import('../../domain/session.js').Session|null|undefined} s
   */
  function sessionHasContent(s) {
    if (!s?.id) return false;
    if (String(s.roomName || '').trim()) return true;
    if (String(s.basicDescription || '').trim()) return true;
    if (Object.keys(s.measures || {}).length > 0) return true;
    if (Array.isArray(s.widePhotos) && s.widePhotos.length > 0) return true;
    if (Array.isArray(s.proSequence) && s.proSequence.length > 0) return true;
    return false;
  }

  /**
   * Restaura um backup de biblioteca: cada ambiente entra como NOVO (id
   * novo, mesmo pipeline de sanitize do import de sessão única) — nunca
   * sobrescreve os existentes.
   * @param {File} file
   */
  async function restoreLibraryBackup(file) {
    const origin = store.getState().session;
    const startWipe = store.getState().wipeEpoch || 0;
    const isWiped = () => (store.getState().wipeEpoch || 0) !== startWipe;
    const read = await deps.files.readTextFile(file);
    if (!read.ok || typeof read.text !== 'string') return { ok: false, error: read.error };
    if (isWiped()) return { ok: false, cancelled: true, error: 'Operação cancelada após limpeza.' };
    const parsed = deps.files.parseLibraryBackup(read.text);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    let backupObj;
    try {
      backupObj = JSON.parse(read.text) || {};
    } catch {
      backupObj = {};
    }
    const mediaAssetsBySession = new Map();
    if (Array.isArray(backupObj.measurementMediaAssets)) {
      for (const a of backupObj.measurementMediaAssets) {
        if (!a?.sessionId) continue;
        let list = mediaAssetsBySession.get(a.sessionId);
        if (!list) {
          list = [];
          mediaAssetsBySession.set(a.sessionId, list);
        }
        list.push(a);
      }
    }
    const state = store.getState();
    if (sessionHasContent(state.session)) deps.storage.saveSessionToLibrary(state.session);
    let restored = 0;
    let photoStripped = 0;
    /** @type {any} */
    let lastSaved = null;
    for (const s of parsed.sessions) {
      if (isWiped())
        return { ok: false, cancelled: true, error: 'Operação cancelada após limpeza.' };
      // PRIV-EXIF: mesmo reencode/strip do import de sessão única.
      const clean = await sanitizeSessionMedia(s);
      if (isWiped())
        return { ok: false, cancelled: true, error: 'Operação cancelada após limpeza.' };
      await prepareLegacyMedia(clean);
      if (isWiped())
        return { ok: false, cancelled: true, error: 'Operação cancelada após limpeza.' };
      const targetId = 'sess_' + globalThis.crypto.randomUUID();
      if (Array.isArray(backupObj.measurementMediaAssets)) {
        try {
          await prepareMeasurementBackupImport(
            {
              session: s,
              measurementMediaAssets: mediaAssetsBySession.get(s.id) || [],
              missingMeasurementAssetIds: backupObj.missingMeasurementAssetIds,
            },
            targetId
          );
        } catch (error) {
          return { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
      }
      if (isWiped())
        return { ok: false, cancelled: true, error: 'Operação cancelada após limpeza.' };
      const saved = await deps.storage.importSessionAsNew(clean, undefined, { id: targetId });
      if (!saved?.ok) continue;
      if (saved.session?.id && Array.isArray(backupObj.measurementMediaAssets)) {
        await confirmMeasurementBackupImport(saved.session.id);
      }
      restored += 1;
      lastSaved = saved;
      // Cota estourada: writeSessionBody grava SEM fotos e devolve ok + warning.
      // Sem contar isso, a UI dizia "N de N restaurados" em verde enquanto as
      // fotos sumiam (achado da revisão adversarial 2026-08-05).
      if (saved.warning || /** @type {any} */ (saved).photoStripped) photoStripped += 1;
      // Título renomeado e projeto voltam do arquivo (vivem só no índice).
      const meta = parsed.libraryMeta?.[s.id];
      const newId = saved.session?.id;
      if (meta && newId) {
        if (meta.title) deps.storage.renameLibraryEntry(newId, meta.title);
        if (meta.projectId) {
          lastSaved = {
            ...saved,
            library: deps.storage.setLibraryEntryProject(
              newId,
              meta.projectId,
              meta.projectName || ''
            ),
          };
        }
      }
    }
    if (restored === 0 || !lastSaved) {
      return { ok: false, error: 'Nenhum ambiente pôde ser restaurado deste backup.' };
    }
    if (store.getState().session !== origin) {
      deps.storage.setActiveSessionId(store.getState().session.id);
      store.setState({ library: deps.storage.loadLibrary() });
      return { ok: true, restored, total: parsed.meta.total, photoStripped, background: true };
    }
    const library = deps.storage.loadLibrary();
    const ensured = deps.ensureSession(lastSaved.session);
    baseline = globalThis.structuredClone(ensured);
    store.setState({
      session: ensured,
      library,
    });
    deps.restoreStepIndex();
    return { ok: true, restored, total: parsed.meta.total, photoStripped };
  }

  /**
   * @param {Response} res
   * @returns {Promise<Record<string, any>>}
   */
  async function readSyncJson(res) {
    let body;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    return body && typeof body === 'object' ? body : {};
  }

  let sessionSyncAuthorized = false;
  /** @type {Map<string, any>} */
  const lastSyncedSessionsById = new Map();

  /**
   * @param {any} sessionObj
   */
  function canonicalSessionSnapshot(sessionObj) {
    if (!sessionObj || typeof sessionObj !== 'object') return null;
    const built = buildSessionFile(sessionObj, { includePhoto: true }).session;
    if (!built || typeof built !== 'object') return null;
    const { auditLog: _ignoredAudit, __evaluation: _ignoredEval, ...comparable } = built;
    void _ignoredAudit;
    void _ignoredEval;
    return comparable;
  }

  /**
   * @param {any} id
   * @param {any} sessionObj
   */
  function rememberSyncedSession(id, sessionObj) {
    if (!id || !sessionObj) return;
    const snap = canonicalSessionSnapshot(sessionObj);
    if (snap) lastSyncedSessionsById.set(id, snap);
  }

  /**
   * @param {import('../../domain/session.js').Session} session
   */
  async function hasDivergentLocalEdits(session) {
    const netBase = await deps.network?.getSyncBase?.(session.id);
    const baseSession = netBase?.session || null;
    const baseSnap = baseSession
      ? canonicalSessionSnapshot(baseSession)
      : lastSyncedSessionsById.get(session.id) || null;
    if (!baseSnap) {
      return sessionHasContent(session);
    }
    const currentSnap = canonicalSessionSnapshot(session);
    return stablePhotoJson(currentSnap) !== stablePhotoJson(baseSnap);
  }

  /**
   * Trata 410 SESSION_DELETED vindo de outro aparelho: preserva cópia local com nova
   * identidade se houver edições divergentes e retira o ID antigo do índice, seleção e fila.
   * @param {import('../../domain/session.js').Session} sentSession
   * @param {{ title?: string, projectId?: string, projectName?: string } | undefined} localEntry
   */
  async function reconcileRemoteDeletedSession(sentSession, localEntry) {
    const live = store.getState().session;
    const session =
      live?.id === sentSession.id
        ? live
        : deps.storage.loadSessionById(sentSession.id) || sentSession;
    const startWipe = store.getState().wipeEpoch || 0;
    const isWiped = () =>
      (store.getState().wipeEpoch || 0) !== startWipe || Boolean(store.getState().wipeInProgress);
    const divergent = await hasDivergentLocalEdits(session);
    if (isWiped()) {
      return { ok: false, error: 'Operação cancelada após limpeza de dados locais.' };
    }
    /** @type {string | null} */
    let recoveredId = null;
    /** @type {string | null} */
    let recoveredTitle = null;
    if (divergent) {
      const recovered = await deps.storage.importSessionAsNew(session);
      if (isWiped()) {
        return { ok: false, error: 'Operação cancelada após limpeza de dados locais.' };
      }
      if (!recovered?.ok || !recovered.session?.id) {
        return {
          ok: false,
          error:
            (!recovered?.ok ? recovered?.error : null) ||
            'Cômodo excluído remotamente, mas falhou ao preservar cópia local recuperável.',
        };
      }
      recoveredId = recovered.session.id;
      const baseTitle =
        String(localEntry?.title || deriveSessionTitle(session) || '').trim() || 'Ambiente';
      recoveredTitle = baseTitle.includes('(recuperado)') ? baseTitle : `${baseTitle} (recuperado)`;
      deps.storage.renameLibraryEntry(recoveredId, recoveredTitle);
      if (localEntry?.projectId) {
        deps.storage.setLibraryEntryProject(
          recoveredId,
          localEntry.projectId,
          localEntry.projectName || ''
        );
      }
    }

    if (isWiped()) {
      return { ok: false, error: 'Operação cancelada após limpeza de dados locais.' };
    }
    const markRes = markSessionDeleted(session.id, tokenStore);
    if (markRes?.ok === false) {
      return { ok: false, error: markRes.error || 'Falha ao registrar exclusão remota.' };
    }
    acknowledgeDeletedSession(session.id, tokenStore);
    acknowledgeDeletedMedia(session.id, loadDeletedMedia(session.id, tokenStore), tokenStore);
    lastSyncedSessionsById.delete(session.id);
    await deps.network?.discardSyncSession?.(session.id);
    void getDefaultMeasurementMediaAdapter()
      .deleteSessionAssets(session.id)
      .catch(() => {});

    const wasActive = store.getState().session?.id === session.id;
    const delRes = deps.storage.deleteSessionFromLibrary(session.id);
    if (delRes?.ok === false) {
      return { ok: false, error: delRes.error || 'Falha ao remover ID excluído remotamente.' };
    }

    if (wasActive) {
      if (recoveredId) {
        const libAfter = deps.storage.setActiveSessionId(recoveredId);
        const loadedRecovered = deps.storage.loadSessionById(recoveredId);
        if (loadedRecovered) {
          const ensured = deps.ensureSession(loadedRecovered);
          baseline = globalThis.structuredClone(ensured);
          store.setState({ session: ensured, library: libAfter });
          deps.restoreStepIndex();
        }
      } else {
        const nextLib = delRes?.library || deps.storage.loadLibrary();
        const nextActive = nextLib?.activeId
          ? deps.storage.loadSessionById(nextLib.activeId)
          : null;
        if (nextActive) {
          const ensured = deps.ensureSession(nextActive);
          baseline = globalThis.structuredClone(ensured);
          store.setState({ session: ensured, library: nextLib });
          deps.restoreStepIndex();
        } else {
          const fresh = createSessionWithFirstRunDefaults();
          baseline = globalThis.structuredClone(fresh);
          store.setState({ session: fresh, library: nextLib, stepIndex: 0 });
        }
      }
    } else {
      store.setState({ library: deps.storage.loadLibrary() });
    }

    return {
      ok: true,
      recoveredId,
      recoveredTitle,
      divergent,
    };
  }

  /**
   * @returns {Promise<
   *   | { ok: true, syncEnabled: boolean, sessionAuth?: boolean, appVersion?: string, entryCount: number, listenHint: string, lanMode: boolean }
   *   | { ok: false, error: string, status?: number, authRequired?: boolean }
   * >}
   */
  async function fetchSyncStatus() {
    if (!deps.network) return { ok: false, error: 'Rede indisponível.' };
    const token = loadSyncToken(tokenStore);
    if (!token && !sessionSyncAuthorized && typeof deps.network.fetchHealth === 'function') {
      try {
        const healthRes = await deps.network.fetchHealth();
        const healthBody = await readSyncJson(healthRes);
        if (healthRes.ok && healthBody.syncAuthRequired === true) {
          return {
            ok: false,
            authRequired: true,
            error: 'Informe o token de sync (≥ 16 caracteres) para conectar ao servidor.',
            status: 401,
          };
        }
      } catch {
        // Fallback to /api/sync/status if /api/health probe is unavailable
      }
    }
    try {
      const res = await deps.network.fetchSyncStatus(token);
      const body = await readSyncJson(res);
      if (res.status === 401) {
        sessionSyncAuthorized = false;
        return { ok: false, error: body.error || 'Token de sync inválido.', status: 401 };
      }
      if (!res.ok) {
        return { ok: false, error: body.error || `Sync HTTP ${res.status}`, status: res.status };
      }
      const syncEnabled = Boolean(body.syncEnabled);
      const sessionAuth = Boolean(body.sessionAuth);
      sessionSyncAuthorized = syncEnabled && sessionAuth;
      return {
        ok: true,
        syncEnabled,
        sessionAuth,
        appVersion: typeof body.appVersion === 'string' ? body.appVersion : '',
        entryCount: Number(body.entryCount) || 0,
        listenHint: typeof body.listenHint === 'string' ? body.listenHint : '',
        lanMode: Boolean(body.lanMode),
      };
    } catch {
      return {
        ok: false,
        error: 'Servidor de sync não alcançado (atalho Asbuildo / Tailscale).',
      };
    }
  }

  /**
   * @param {string} [missingTokenError]
   * @returns {Promise<{ ok: true, token: string } | { ok: false, error: string, status?: number }>}
   */
  async function resolveSyncCredentials(missingTokenError = 'Cole o token de sync.') {
    const token = loadSyncToken(tokenStore);
    if (token || sessionSyncAuthorized || hasNativeSyncToken()) return { ok: true, token };
    const status = await fetchSyncStatus();
    if (status.ok && status.syncEnabled && status.sessionAuth) {
      return { ok: true, token: '' };
    }
    if (!status.ok && status.status === 401) {
      return { ok: false, error: status.error, status: 401 };
    }
    return { ok: false, error: missingTokenError };
  }

  /**
   * @returns {Promise<
   *   | { ok: true, library: { entries?: Array<{ id: string, title?: string, projectId?: string, projectName?: string }> } }
   *   | { ok: false, error: string, status?: number }
   * >}
   */
  async function fetchSyncLibrary() {
    if (!deps.network) return { ok: false, error: 'Rede indisponível.' };
    const auth = await resolveSyncCredentials('Cole o token de sync.');
    if (!auth.ok) return auth;
    const { token } = auth;
    try {
      const res = await deps.network.fetchSyncLibrary(token);
      const body = await readSyncJson(res);
      if (!res.ok) {
        return { ok: false, error: body.error || `Sync HTTP ${res.status}`, status: res.status };
      }
      return { ok: true, library: body.library || { entries: [] } };
    } catch {
      return { ok: false, error: 'Servidor de sync não alcançado (atalho Asbuildo / Tailscale).' };
    }
  }

  /**
   * @param {{ includePhoto?: boolean }} [opts]
   * @returns {Promise<{ok: boolean, id?: string, status?: number, code?: string, remotelyDeleted?: boolean, recoveredId?: string | null, error?: string, warning?: string, partial?: boolean, missingAssets?: string[]}>}
   */
  async function pushActiveToSync(opts = {}) {
    const startWipe = store.getState().wipeEpoch || 0;
    const isWiped = () => (store.getState().wipeEpoch || 0) !== startWipe;
    if (!deps.network) return { ok: false, error: 'Rede indisponível.' };
    const auth = await resolveSyncCredentials('Cole o token de sync (mesmo do .env do PC).');
    if (isWiped()) return { ok: false, error: 'Operação cancelada após limpeza de dados locais.' };
    if (!auth.ok) return auth;
    const { token } = auth;
    const persisted = persist({ online: false });
    if (!persisted.ok) return persisted;
    const session = store.getState().session;
    if (!session?.id) return { ok: false, error: 'Nenhum cômodo ativo para enviar.' };
    if (loadDeletedSessionIds(tokenStore).includes(session.id)) {
      return { ok: false, error: 'Este cômodo foi excluído neste aparelho.' };
    }
    const includePhoto = opts.includePhoto === true;
    const lib = deps.storage.loadLibrary();
    const localEntry = (lib.entries || []).find((e) => e.id === session.id);
    const envelope = buildSessionFile(session, {
      includePhoto,
      keepPhotoMeta: !includePhoto,
    });
    envelope.mediaSyncMode = 'merge';
    envelope.deletedMedia = loadDeletedMedia(session.id, tokenStore);
    envelope.libraryMeta = {
      title: localEntry?.title,
      projectId: localEntry?.projectId || '',
      projectName: localEntry?.projectName || '',
    };
    try {
      const res = await deps.network.putSyncSession(session.id, envelope, {
        token,
        includePhoto,
        localSession: session,
      });
      if (isWiped())
        return { ok: false, error: 'Operação cancelada após limpeza de dados locais.' };
      const body = await readSyncJson(res);
      if (isWiped())
        return { ok: false, error: 'Operação cancelada após limpeza de dados locais.' };
      if (loadDeletedSessionIds(tokenStore).includes(session.id)) {
        const deleted = await flushDeletedSession(session.id);
        return deleted.ok
          ? { ok: false, error: 'O cômodo foi excluído durante o envio.' }
          : { ok: false, error: 'Exclusão remota pendente. Tente sincronizar novamente.' };
      }
      if (res.status === 410 && body.code === 'SESSION_DELETED') {
        const reconciledDel = await reconcileRemoteDeletedSession(session, localEntry);
        if (!reconciledDel.ok) {
          return { ok: false, status: 410, error: reconciledDel.error };
        }
        return {
          ok: false,
          status: 410,
          code: 'SESSION_DELETED',
          remotelyDeleted: true,
          recoveredId: reconciledDel.recoveredId,
          error: reconciledDel.recoveredId
            ? `Cômodo excluído em outro aparelho. Suas edições locais foram preservadas em "${reconciledDel.recoveredTitle}".`
            : 'Este cômodo foi excluído em outro aparelho e retirado da lista local.',
        };
      }
      if (!res.ok || body.ok !== true || body.id !== session.id) {
        return {
          ok: false,
          error: body.error || `Falha ao enviar (${res.status}).`,
          status: res.status,
        };
      }
      if (body.reconciledSession) {
        const saved = deps.storage.replaceSessionInLibrary(
          reconcileSessionRevision(
            session,
            store.getState().session.id === session.id
              ? store.getState().session
              : deps.storage.loadSessionById(session.id) || session,
            body.reconciledSession
          )
        );
        if (!saved.ok)
          return { ok: false, error: saved.error || 'Não foi possível salvar a reconciliação.' };
        if (store.getState().session.id === session.id) {
          const liveLocal = store.getState().session;
          const ensured = deps.ensureSession(
            liveLocal.stage === 'guided_measure'
              ? {
                  ...saved.session,
                  stage: liveLocal.stage,
                  currentStepId: liveLocal.currentStepId,
                }
              : saved.session
          );
          baseline = globalThis.structuredClone(ensured);
          store.setState({ session: ensured, library: saved.library });
        }
        try {
          await deps.network.acceptSyncBase?.(
            session.id,
            body.reconciledSession,
            body.serverRevision
          );
        } catch {
          /* IndexedDB transient failure must not fail committed server PUT */
        }
        rememberSyncedSession(session.id, body.reconciledSession);
      } else {
        rememberSyncedSession(session.id, session);
      }
      acknowledgeDeletedMedia(session.id, envelope.deletedMedia, tokenStore);
      return { ok: true, id: body.id, ...mediaSyncResult(body) };
    } catch (err) {
      if (
        err &&
        typeof err === 'object' &&
        'code' in err &&
        typeof (/** @type {any} */ (err).message) === 'string'
      ) {
        return {
          ok: false,
          code: String(/** @type {any} */ (err).code),
          error: /** @type {any} */ (err).message,
        };
      }
      return { ok: false, error: 'Servidor de sync não alcançado (atalho Asbuildo / Tailscale).' };
    }
  }

  /**
   * @param {{ mode?: 'new'|'merge', remoteId?: string, includePhoto?: boolean }} [opts]
   * @returns {Promise<{ok: boolean, cancelled?: boolean, id?: string, mode?: string, error?: string, warning?: string, partial?: boolean, missingAssets?: string[]}>}
   */
  async function pullFromSync(opts = {}) {
    const startWipe = store.getState().wipeEpoch || 0;
    const isWiped = () => (store.getState().wipeEpoch || 0) !== startWipe;
    const origin = store.getState().session;
    if (!deps.network) return { ok: false, error: 'Rede indisponível.' };
    const auth = await resolveSyncCredentials('Cole o token de sync (mesmo do .env do PC).');
    if (isWiped()) return { ok: false, error: 'Operação cancelada após limpeza de dados locais.' };
    if (!auth.ok) return auth;
    const { token } = auth;
    const mode = opts.mode === 'merge' ? 'merge' : 'new';
    let remoteId = String(opts.remoteId || '').trim();
    if (!remoteId) {
      const listed = await fetchSyncLibrary();
      if (isWiped())
        return { ok: false, error: 'Operação cancelada após limpeza de dados locais.' };
      if (!listed.ok) return listed;
      const entries = listed.library?.entries || [];
      if (entries.length === 0) return { ok: false, error: 'Nenhum ambiente no PC para puxar.' };
      remoteId = entries[0].id;
    }
    try {
      const res = await deps.network.fetchSyncSession(remoteId, {
        token,
        includePhoto: opts.includePhoto === true,
      });
      if (isWiped())
        return { ok: false, error: 'Operação cancelada após limpeza de dados locais.' };
      const body = await readSyncJson(res);
      if (isWiped())
        return { ok: false, error: 'Operação cancelada após limpeza de dados locais.' };
      if (res.status === 410 && body.code === 'SESSION_DELETED') {
        const localForRemote =
          store.getState().session?.id === remoteId
            ? store.getState().session
            : deps.storage.loadSessionById(remoteId);
        if (localForRemote) {
          const libEntry = (deps.storage.loadLibrary().entries || []).find(
            (e) => e.id === remoteId
          );
          const reconciledDel = await reconcileRemoteDeletedSession(localForRemote, libEntry);
          if (!reconciledDel.ok) {
            return { ok: false, error: reconciledDel.error };
          }
          return {
            ok: false,
            error: reconciledDel.recoveredId
              ? `Cômodo excluído em outro aparelho. Edições locais preservadas em "${reconciledDel.recoveredTitle}".`
              : 'Este cômodo foi excluído em outro aparelho e retirado da lista local.',
          };
        }
      }
      if (!res.ok) {
        return { ok: false, error: body.error || `Falha ao puxar (${res.status}).` };
      }
      const parsed = parseSessionFile(body);
      if (!parsed.ok) return { ok: false, error: parsed.error };
      if (parsed.session.id !== remoteId) {
        return { ok: false, error: 'ID recebido não corresponde ao cômodo solicitado.' };
      }
      const imported = await sanitizeSessionMedia(parsed.session);
      if (isWiped())
        return { ok: false, error: 'Operação cancelada após limpeza de dados locais.' };
      await prepareLegacyMedia(imported);
      if (isWiped())
        return { ok: false, error: 'Operação cancelada após limpeza de dados locais.' };
      if (store.getState().session !== origin)
        return {
          ok: false,
          error: 'O ambiente mudou durante o download. Repita a operação no ambiente desejado.',
        };
      const { session } = store.getState();
      if (session?.id) deps.storage.saveSessionToLibrary(session);
      let saved;
      if (mode === 'merge') {
        if (!session?.id) return { ok: false, error: 'Não há cômodo aberto para mesclar.' };
        const applied = applyPulledSession(session, imported, 'merge');
        await deps.storage.copySessionAssets?.(imported, session.id);
        saved = deps.storage.saveSessionToLibrary(applied.session);
      } else {
        const applied = applyPulledSession(session, imported, 'new');
        saved = await deps.storage.importSessionAsNew(applied.session);
      }
      if (!saved?.ok) {
        return { ok: false, error: saved?.error || 'Não foi possível gravar o ambiente puxado.' };
      }
      if (store.getState().session !== origin) {
        deps.storage.setActiveSessionId(store.getState().session.id);
        store.setState({ library: deps.storage.loadLibrary() });
        return {
          ok: false,
          cancelled: true,
          error: 'O ambiente mudou. O download foi preservado na biblioteca.',
        };
      }
      if (mode === 'merge' && imported.id === saved.session.id) {
        await deps.network?.acceptSyncBase?.(
          imported.id,
          imported,
          (body.envelope || body).serverRevision
        );
        rememberSyncedSession(imported.id, saved.session);
      }
      const ensuredPulled = deps.ensureSession(saved.session);
      baseline = globalThis.structuredClone(ensuredPulled);
      store.setState({
        session: ensuredPulled,
        library: saved.library,
      });
      deps.restoreStepIndex();
      return {
        ok: true,
        mode,
        id: saved.session.id,
        ...mediaSyncResult(body, saved.missingAssets || []),
      };
    } catch {
      return { ok: false, error: 'Servidor de sync não alcançado (atalho Asbuildo / Tailscale).' };
    }
  }

  /**
   * Envia o cômodo ativo (e os outros da biblioteca) e baixa os que só existem no Atlas.
   * Fotos ficam de fora no automático — o checkbox da Home cobre o envio com mídia.
   * @param {{ includePhoto?: boolean }} [opts]
   */
  function syncOnlineNow(opts = {}) {
    return onlineSyncGate.syncOnlineNow(opts);
  }

  /**
   * @param {{ includePhoto: boolean }} args
   */
  async function runOnlineSync({ includePhoto }) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { ok: false, offline: true };
    }
    const startWipe = store.getState().wipeEpoch || 0;
    const isWiped = () => (store.getState().wipeEpoch || 0) !== startWipe;
    const status = await fetchSyncStatus();
    if (isWiped()) return { ok: false, cancelled: true };
    if (!status.ok) return status;
    if (!status.syncEnabled) return { ok: true, syncEnabled: false, pushed: 0, pulled: 0 };
    const token = loadSyncToken(tokenStore);
    if (!token && !sessionSyncAuthorized && !hasNativeSyncToken())
      return { ok: false, error: 'Cole o token de sync.' };
    const deleted = await flushDeletedSessions();
    if (isWiped()) return { ok: false, cancelled: true };
    if (!deleted.ok) return deleted;
    let transferMissing = [];
    try {
      const retried = await deps.network?.retryMeasurementTransfers?.(token);
      if (retried?.missing?.length) transferMissing = retried.missing;
    } catch {
      /* do not block metadata sync on transient asset transfer error */
    }
    if (isWiped()) return { ok: false, cancelled: true };
    const pushed = await pushLibraryToSync({ includePhoto, startWipe });
    if (isWiped()) return { ok: false, cancelled: true };
    const pulled = await pullMissingFromSync({ includePhoto: true, startWipe });
    if (isWiped()) return { ok: false, cancelled: true };
    const snapshots = await syncSnapshots(token, startWipe);
    if (isWiped()) return { ok: false, cancelled: true };
    const catalog = await syncCatalog(token, startWipe);
    if (isWiped()) return { ok: false, cancelled: true };
    /** @type {any} */
    const pushedAny = pushed;
    /** @type {any} */
    const pulledAny = pulled;
    /** @type {any} */
    const phaseFailure = [pushed, pulled, snapshots, catalog].find((r) => !r.ok);
    const mergedMissing = mediaSyncResult({
      missingAssets: [
        ...transferMissing,
        ...(pushedAny.missingAssets || []),
        ...(pulledAny.missingAssets || []),
      ],
    });
    if (phaseFailure) {
      return {
        ok: false,
        error: phaseFailure.error,
        status: phaseFailure.status,
        pushed: pushedAny.pushed,
        pulled: pulledAny.pulled,
        ...mergedMissing,
      };
    }
    const latest = await fetchSyncStatus();
    return {
      ok: true,
      syncEnabled: true,
      pushed: pushedAny.pushed,
      pulled: pulledAny.pulled,
      entryCount: latest.ok ? latest.entryCount : status.entryCount,
      ...mergedMissing,
    };
  }

  const onlineSyncGate = createOnlineSyncGate(runOnlineSync);

  /**
   * @param {string} id
   */
  async function flushDeletedSession(id) {
    const startWipe = store.getState().wipeEpoch || 0;
    const token = loadSyncToken(tokenStore);
    if ((!token && !sessionSyncAuthorized) || !deps.network?.deleteSyncSession)
      return { ok: false };
    try {
      const res = await deps.network.deleteSyncSession(id, { token });
      if (
        (store.getState().wipeEpoch || 0) !== startWipe ||
        Boolean(store.getState().wipeInProgress)
      ) {
        return { ok: false };
      }
      if (res.ok || res.status === 404) {
        // O tombstone permanece: outra aba/aparelho pode reenviar uma cópia antiga.
        return acknowledgeDeletedSession(id, tokenStore);
      }
      return { ok: false, status: res.status };
    } catch {
      return { ok: false };
    }
  }

  async function flushDeletedSessions() {
    const state = checkSessionDeletionState(tokenStore);
    if (!state.ok) return { ok: false, error: state.error };
    const ids = loadPendingDeletedSessionIds(tokenStore);
    let hasPendingError = false;
    for (const id of ids) {
      const deleted = await flushDeletedSession(id);
      if (!deleted.ok) {
        hasPendingError = true;
      }
    }
    if (hasPendingError) {
      return { ok: false, error: 'Exclusão remota pendente. Tente sincronizar novamente.' };
    }
    return { ok: true };
  }

  function cancelScheduledSync() {
    if (onlineSyncTimer) {
      cancelTimeout(onlineSyncTimer);
      onlineSyncTimer = null;
    }
  }

  function scheduleOnlineSync() {
    const delay = deps.onlineSyncDelayMs;
    const ms = delay === undefined ? 1500 : delay;
    if (ms < 0) return;
    if (!loadSyncToken(tokenStore) && !sessionSyncAuthorized) return;
    if (onlineSyncTimer) cancelTimeout(onlineSyncTimer);
    onlineSyncTimer = scheduleTimeout(() => {
      onlineSyncTimer = null;
      void syncOnlineNow({ includePhoto: false });
    }, ms);
  }

  /**
   * @param {{ includePhoto?: boolean, startWipe?: number }} [opts]
   */
  async function pushLibraryToSync(opts = {}) {
    const startWipe = opts.startWipe ?? (store.getState().wipeEpoch || 0);
    const isWiped = () => (store.getState().wipeEpoch || 0) !== startWipe;
    const token = loadSyncToken(tokenStore);
    if (!token && !sessionSyncAuthorized && !hasNativeSyncToken())
      return { ok: false, error: 'Cole o token de sync.' };
    if (!deps.network) return { ok: false, error: 'Rede indisponível.' };
    const persisted = persist({ online: false });
    if (!persisted.ok) return persisted;
    const includePhoto = opts.includePhoto === true;
    const deleted = new Set(loadDeletedSessionIds(tokenStore));
    const lib = deps.storage.loadLibrary();
    const activeSession = store.getState().session;
    const activeId = activeSession?.id;
    const activeIndexed = Boolean((lib.entries || []).some((e) => e?.id === activeId));
    const ids = [];
    if (activeId && (activeIndexed || sessionHasContent(activeSession))) ids.push(activeId);
    for (const entry of lib.entries || []) {
      if (entry?.id && entry.id !== activeId) ids.push(entry.id);
    }
    let pushed = 0;
    const missingAssets = [];
    /** @type {{ error: string, status?: number, code?: string } | null} */
    let firstFailure = null;
    for (const id of ids) {
      if (isWiped()) return { ok: false, cancelled: true, pushed };
      if (deleted.has(id)) continue;
      const session =
        id === store.getState().session?.id
          ? store.getState().session
          : deps.storage.loadSessionById(id);
      if (!session?.id) continue;
      const localEntry = (lib.entries || []).find((e) => e.id === session.id);
      const pendingMediaDel = loadDeletedMedia(session.id, tokenStore);
      if (id !== activeId && pendingMediaDel.length === 0) {
        const netBase = await deps.network?.getSyncBase?.(session.id).catch(() => null);
        if (
          netBase &&
          Number.isSafeInteger(netBase.serverRevision) &&
          netBase.serverRevision > 0 &&
          !(await hasDivergentLocalEdits(session))
        ) {
          const baseTitle = netBase.session?.roomName || netBase.session?.basicDescription || '';
          const baseProjId = netBase.session?.workId || '';
          const metaUnchanged =
            (!localEntry?.title || localEntry.title === baseTitle) &&
            (localEntry?.projectId || '') === baseProjId;
          if (metaUnchanged) {
            continue;
          }
        }
      }
      const envelope = buildSessionFile(session, {
        includePhoto,
        keepPhotoMeta: !includePhoto,
      });
      envelope.mediaSyncMode = 'merge';
      envelope.deletedMedia = pendingMediaDel;
      envelope.libraryMeta = {
        title: localEntry?.title,
        projectId: localEntry?.projectId || '',
        projectName: localEntry?.projectName || '',
      };
      try {
        const res = await deps.network.putSyncSession(session.id, envelope, {
          token,
          includePhoto,
          localSession: session,
        });
        if (isWiped()) return { ok: false, cancelled: true, pushed };
        const body = await readSyncJson(res);
        if (loadDeletedSessionIds(tokenStore).includes(session.id)) {
          const deletedAfterPut = await flushDeletedSession(session.id);
          if (!deletedAfterPut.ok && !firstFailure) {
            firstFailure = {
              error: 'Exclusão remota pendente. Tente sincronizar novamente.',
            };
          }
          continue;
        }
        if (res.status === 410 && body.code === 'SESSION_DELETED') {
          const reconciledDel = await reconcileRemoteDeletedSession(session, localEntry);
          if (!reconciledDel.ok && !firstFailure) {
            firstFailure = {
              error: reconciledDel.error,
              status: 410,
            };
          }
          continue;
        }
        if (!res.ok || body.ok !== true || body.id !== session.id) {
          if (!firstFailure) {
            firstFailure = {
              error: body.error || `Falha ao enviar (${res.status}).`,
              status: res.status,
            };
          }
          continue;
        }
        if (body.reconciledSession) {
          const saved = deps.storage.replaceSessionInLibrary(
            reconcileSessionRevision(
              session,
              store.getState().session.id === session.id
                ? store.getState().session
                : deps.storage.loadSessionById(session.id) || session,
              body.reconciledSession
            )
          );
          if (!saved.ok) {
            if (!firstFailure) {
              firstFailure = {
                error: saved.error || 'Não foi possível salvar a reconciliação.',
              };
            }
            continue;
          }
          if (store.getState().session.id === session.id) {
            const liveLocal = store.getState().session;
            const ensured = deps.ensureSession(
              liveLocal.stage === 'guided_measure'
                ? {
                    ...saved.session,
                    stage: liveLocal.stage,
                    currentStepId: liveLocal.currentStepId,
                  }
                : saved.session
            );
            baseline = globalThis.structuredClone(ensured);
            store.setState({ session: ensured, library: saved.library });
          }
          try {
            await deps.network.acceptSyncBase?.(
              session.id,
              body.reconciledSession,
              body.serverRevision
            );
          } catch {
            /* IndexedDB transient failure must not fail committed server PUT */
          }
          rememberSyncedSession(session.id, body.reconciledSession);
        } else {
          rememberSyncedSession(session.id, session);
        }
        acknowledgeDeletedMedia(session.id, envelope.deletedMedia, tokenStore);
        missingAssets.push(...(mediaSyncResult(body).missingAssets || []));
        pushed += 1;
      } catch (err) {
        if (!firstFailure) {
          if (
            err &&
            typeof err === 'object' &&
            'code' in err &&
            typeof (/** @type {any} */ (err).message) === 'string'
          ) {
            firstFailure = {
              error: /** @type {any} */ (err).message,
              code: String(/** @type {any} */ (err).code),
            };
          } else {
            firstFailure = {
              error: 'Servidor de sync não alcançado (atalho Asbuildo / Tailscale).',
            };
          }
        }
      }
    }
    if (firstFailure) {
      return {
        ok: false,
        ...firstFailure,
        pushed,
        ...mediaSyncResult({ missingAssets }),
      };
    }
    return { ok: true, pushed, ...mediaSyncResult({ missingAssets }) };
  }

  /**
   * @param {{ includePhoto?: boolean, startWipe?: number }} [opts]
   */
  async function pullMissingFromSync(opts = {}) {
    const startWipe = opts.startWipe ?? (store.getState().wipeEpoch || 0);
    const isWiped = () => (store.getState().wipeEpoch || 0) !== startWipe;
    const token = loadSyncToken(tokenStore);
    if (!token && !sessionSyncAuthorized && !hasNativeSyncToken())
      return { ok: false, error: 'Cole o token de sync.' };
    const listed = await fetchSyncLibrary();
    if (isWiped()) return { ok: false, cancelled: true, pulled: 0 };
    if (!listed.ok) return listed;
    const lib = deps.storage.loadLibrary();
    const have = new Set((lib.entries || []).map((e) => e.id));
    const deleted = new Set(loadDeletedSessionIds(tokenStore));
    const missing = (listed.library?.entries || []).filter(
      (e) => e?.id && !have.has(e.id) && !deleted.has(e.id)
    );
    let pulled = 0;
    const missingAssets = [];
    /** @type {{ error: string, status?: number, code?: string } | null} */
    let firstFailure = null;
    if (!deps.network) return { ok: false, error: 'Rede indisponível.' };
    for (const entry of missing) {
      try {
        const res = await deps.network.fetchSyncSession(entry.id, {
          token,
          includePhoto: opts.includePhoto === true,
        });
        const body = await readSyncJson(res);
        if (!res.ok) {
          if (!firstFailure) {
            firstFailure = {
              error: body.error || `Falha ao baixar (${res.status}).`,
              status: res.status,
            };
          }
          continue;
        }
        const parsed = parseSessionFile(body);
        if (!parsed.ok) {
          if (!firstFailure) firstFailure = { error: parsed.error };
          continue;
        }
        if (parsed.session.id !== entry.id) {
          if (!firstFailure) {
            firstFailure = { error: 'ID recebido não corresponde ao cômodo solicitado.' };
          }
          continue;
        }
        const imported = await sanitizeSessionMedia(parsed.session);
        if (isWiped()) return { ok: false, cancelled: true, pulled };
        await prepareLegacyMedia(imported);
        if (isWiped()) return { ok: false, cancelled: true, pulled };
        if (loadDeletedSessionIds(tokenStore).includes(entry.id)) continue;
        const upsert = deps.storage.upsertSessionInLibrary || deps.storage.saveSessionToLibrary;
        const saved = upsert(imported);
        if (!saved?.ok) {
          if (!firstFailure) {
            firstFailure = { error: saved?.error || 'Falha ao gravar o cômodo recebido.' };
          }
          continue;
        }
        await deps.network?.acceptSyncBase?.(
          entry.id,
          imported,
          (body.envelope || body).serverRevision
        );
        if (isWiped()) return { ok: false, cancelled: true, pulled };
        rememberSyncedSession(entry.id, saved.session || imported);
        missingAssets.push(...(mediaSyncResult(body).missingAssets || []));
        if (entry.title) deps.storage.renameLibraryEntry(imported.id, entry.title);
        if (entry.projectId) {
          deps.storage.setLibraryEntryProject(
            imported.id,
            entry.projectId,
            entry.projectName || ''
          );
        }
        pulled += 1;
      } catch {
        if (!firstFailure) {
          firstFailure = { error: 'Falha ao baixar o cômodo. Tente sincronizar novamente.' };
        }
      }
    }
    if (pulled > 0) {
      store.setState({ library: deps.storage.loadLibrary() });
    }
    if (firstFailure) {
      return {
        ok: false,
        ...firstFailure,
        pulled,
        ...mediaSyncResult({ missingAssets }),
      };
    }
    return { ok: true, pulled, ...mediaSyncResult({ missingAssets }) };
  }

  function listRecoverySnapshots() {
    return deps.storage.listSnapshotSummaries();
  }

  function deleteRecoverySnapshot(id) {
    const r = deps.storage.deleteSessionSnapshot(id);
    const token = loadSyncToken(tokenStore);
    if (r?.ok && (token || sessionSyncAuthorized) && deps.network?.deleteSyncSnapshot) {
      void flushDeletedSnapshot(id, token);
    }
    return r;
  }

  async function flushDeletedSnapshot(id, token) {
    const startWipe = store.getState().wipeEpoch || 0;
    if (!deps.network?.deleteSyncSnapshot) return { ok: false };
    try {
      const res = await deps.network.deleteSyncSnapshot(id, { token });
      if (
        (store.getState().wipeEpoch || 0) !== startWipe ||
        Boolean(store.getState().wipeInProgress)
      ) {
        return { ok: false };
      }
      if (!res.ok && res.status !== 404) return { ok: false, status: res.status };
      return deps.storage.acknowledgeDeletedSnapshot?.(id) || { ok: true };
    } catch {
      return { ok: false };
    }
  }

  /**
   * @param {string} token
   * @param {number} [startWipe]
   */
  async function syncSnapshots(token, startWipe = store.getState().wipeEpoch || 0) {
    const isWiped = () =>
      (store.getState().wipeEpoch || 0) !== startWipe || Boolean(store.getState().wipeInProgress);
    if (isWiped()) return { ok: false, cancelled: true };
    if (!deps.network?.fetchSyncSnapshots || !deps.network?.putSyncSnapshot) return { ok: true };
    if (typeof deps.storage.listSessionSnapshots !== 'function') return { ok: true };
    const deletionState = deps.storage.checkSnapshotDeletionState?.();
    if (deletionState?.ok === false) return { ok: false, error: deletionState.error };
    try {
      for (const id of deps.storage.loadPendingDeletedSnapshotIds?.() || []) {
        const flushed = await flushDeletedSnapshot(id, token);
        if (isWiped()) return { ok: false, cancelled: true };
        if (!flushed.ok)
          return {
            ok: false,
            error: 'Exclusão de snapshot pendente. Tente sincronizar novamente.',
          };
      }
      /** @type {{ error: string, status?: number } | null} */
      let firstSnapFailure = null;
      const deleted = new Set(deps.storage.loadDeletedSnapshotIds?.() || []);
      const local = deps.storage.listSessionSnapshots().filter((snap) => !deleted.has(snap.id));
      for (const snap of local) {
        try {
          const res = await deps.network.putSyncSnapshot(snap.id, snap, { token });
          if (isWiped()) return { ok: false, cancelled: true };
          const body = await readSyncJson(res);
          if (isWiped()) return { ok: false, cancelled: true };
          if (res.status === 410 && body.code === 'SNAPSHOT_DELETED') {
            const removed = deps.storage.deleteSessionSnapshot(snap.id);
            if (!removed.ok) {
              if (!firstSnapFailure) {
                firstSnapFailure = {
                  error: removed.error || 'Não foi possível reconhecer a exclusão do snapshot.',
                };
              }
              continue;
            }
            const acknowledged = deps.storage.acknowledgeDeletedSnapshot?.(snap.id);
            if (acknowledged?.ok === false) {
              if (!firstSnapFailure) {
                firstSnapFailure = { error: 'ACK local da exclusão de snapshot pendente.' };
              }
              continue;
            }
            deleted.add(snap.id);
            continue;
          }
          if (!res.ok || body.ok !== true || body.id !== snap.id) {
            if (!firstSnapFailure) {
              firstSnapFailure = {
                error: body.error || 'Não foi possível enviar os snapshots de recuperação.',
                status: res.status,
              };
            }
          }
        } catch {
          if (isWiped()) return { ok: false, cancelled: true };
          if (!firstSnapFailure) {
            firstSnapFailure = { error: 'Não foi possível enviar os snapshots de recuperação.' };
          }
        }
      }
      const res = await deps.network.fetchSyncSnapshots(token);
      if (isWiped()) return { ok: false, cancelled: true };
      const body = await readSyncJson(res);
      if (isWiped()) return { ok: false, cancelled: true };
      if (!res.ok || body.ok !== true || !Array.isArray(body.items)) {
        return {
          ok: false,
          error: body.error || 'Resposta inválida ao baixar snapshots de recuperação.',
          status: res.status,
        };
      }
      const merged = mergeSnapshotLists(
        local.filter((snap) => !deleted.has(snap.id)),
        body.items.filter((snap) => !deleted.has(snap.id))
      );
      await prepareLegacyMedia(merged);
      if (isWiped()) return { ok: false, cancelled: true };
      const saved = deps.storage.replaceSessionSnapshots(merged);
      if (saved?.ok === false)
        return {
          ok: false,
          error: saved.error || 'Não foi possível gravar snapshots de recuperação.',
        };
      if (firstSnapFailure) return { ok: false, ...firstSnapFailure };
      return { ok: true };
    } catch {
      return {
        ok: false,
        error: 'Falha ao sincronizar snapshots de recuperação. Tente novamente.',
      };
    }
  }

  /**
   * @param {string} token
   * @param {number} [startWipe]
   */
  async function syncCatalog(token, startWipe = store.getState().wipeEpoch || 0) {
    const isWiped = () => (store.getState().wipeEpoch || 0) !== startWipe;
    const profiles = deps.customProfiles;
    if (!profiles || !deps.network?.fetchSyncCatalog || !deps.network?.putSyncCatalog)
      return { ok: true };
    try {
      const listed = await deps.network.fetchSyncCatalog(token);
      if (isWiped()) return { ok: false, cancelled: true };
      const body = await readSyncJson(listed);
      if (!listed.ok || body.ok !== true || !Array.isArray(body.items)) {
        return {
          ok: false,
          error: body.error || 'Resposta inválida ao baixar o catálogo de perfis.',
          status: listed.status,
        };
      }
      const merged = profiles.mergeFromRemote(body.items);
      if (JSON.stringify(merged) !== JSON.stringify(profiles.list())) {
        return { ok: false, error: 'Não foi possível gravar o catálogo de perfis neste aparelho.' };
      }
      const uploaded = await deps.network.putSyncCatalog({ items: profiles.list() }, { token });
      const result = await readSyncJson(uploaded);
      if (!uploaded.ok || result.ok !== true || !Array.isArray(result.items)) {
        return {
          ok: false,
          error: result.error || 'Não foi possível enviar o catálogo de perfis.',
          status: uploaded.status,
        };
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Falha ao sincronizar o catálogo de perfis. Tente novamente.' };
    }
  }

  function archiveProject(projectId, archived) {
    const library = deps.storage.archiveLibraryProject(projectId, archived);
    store.setState({ library });
    scheduleOnlineSync();
    return { ok: true, library };
  }

  function updateEntryRoom(id, patch) {
    const r = deps.storage.updateLibraryEntryRoom(id, patch);
    if (!r?.ok) return r || { ok: false, error: 'Falha ao atualizar o cômodo.' };
    store.setState({ library: r.library });
    if (store.getState().session?.id === id && r.session) {
      const ensured = deps.ensureSession(r.session);
      baseline = globalThis.structuredClone(ensured);
      store.setState({ session: ensured });
    } else if (r.library.activeId && r.library.activeId !== store.getState().session?.id) {
      const nextActive = deps.storage.loadSessionById(r.library.activeId);
      if (nextActive) {
        const ensured = deps.ensureSession(nextActive);
        baseline = globalThis.structuredClone(ensured);
        store.setState({ session: ensured });
        deps.restoreStepIndex();
      }
    }
    scheduleOnlineSync();
    return { ok: true, library: r.library, session: r.session };
  }

  async function deleteProjectCascade(projectId) {
    const activeBefore = store.getState().session;
    const r = deps.storage.deleteLibraryProjectCascade(projectId);
    if (!r?.ok) return r || { ok: false, error: 'Falha ao excluir a obra.' };
    store.setState({ library: r.library });
    const flushPromises = [];
    for (const rid of r.deletedRoomIds || []) {
      markSessionDeleted(rid, tokenStore);
      lastSyncedSessionsById.delete(rid);
      void getDefaultMeasurementMediaAdapter()
        .deleteSessionAssets(rid)
        .catch(() => {});
      flushPromises.push(flushDeletedSession(rid));
    }
    if (flushPromises.length > 0) {
      await Promise.allSettled(flushPromises);
    }
    if (activeBefore?.id && (r.deletedRoomIds || []).includes(activeBefore.id)) {
      if (r.library.activeId) {
        const nextSess = deps.storage.loadSessionById(r.library.activeId);
        if (nextSess) {
          const ensured = deps.ensureSession(nextSess);
          baseline = globalThis.structuredClone(ensured);
          store.setState({ session: ensured, stepIndex: 0 });
          deps.restoreStepIndex();
          return {
            ok: true,
            library: r.library,
            deletedRoomIds: r.deletedRoomIds,
            kind: 'switched',
          };
        }
      }
      const fresh = createSessionWithFirstRunDefaults();
      baseline = globalThis.structuredClone(fresh);
      store.setState({ session: fresh, stepIndex: 0 });
      return {
        ok: true,
        library: r.library,
        deletedRoomIds: r.deletedRoomIds,
        kind: 'new_session',
      };
    }
    scheduleOnlineSync();
    return { ok: true, library: r.library, deletedRoomIds: r.deletedRoomIds, kind: 'kept_active' };
  }

  async function moveProjectBetweenRooms(sourceRoomId, targetRoomId, projectId, opts = {}) {
    const active = store.getState().session;
    const startWipe = store.getState().wipeEpoch || 0;
    const isWiped = () =>
      (store.getState().wipeEpoch || 0) !== startWipe || Boolean(store.getState().wipeInProgress);
    const copiedAssets = [];
    const rollbackAssets = async () => {
      if (isWiped()) return;
      const liveTarget = deps.storage.loadSessionById(targetRoomId);
      await Promise.allSettled(
        copiedAssets
          .filter((id) => !liveTarget?.measurementPhotoAssets?.[id])
          .map((id) => deps.storage.deleteSessionAsset?.(targetRoomId, id))
      );
    };
    const sourceSession =
      active?.id === sourceRoomId ? active : deps.storage.loadSessionById(sourceRoomId);
    const targetSession =
      active?.id === targetRoomId ? active : deps.storage.loadSessionById(targetRoomId);
    if (!sourceSession || !targetSession) {
      return { ok: false, error: 'Cômodo de origem ou destino não encontrado.' };
    }
    let transfer;
    try {
      transfer = transferSurveyProjectBetweenRooms(sourceSession, targetSession, projectId, opts);
    } catch (cause) {
      return {
        ok: false,
        error: cause instanceof Error ? cause.message : 'Não foi possível mover o projeto.',
      };
    }
    if (!transfer.ok) return transfer;
    if (isWiped()) return { ok: false, cancelled: true };

    if (transfer.transferredAssetIds?.length && deps.storage.copySessionAssets) {
      try {
        const copy = await deps.storage.copySessionAssets(
          {
            id: sourceSession.id,
            measurementPhotoAssets: transfer.transferredAssets || {},
          },
          targetSession.id,
          { onCreated: (id) => copiedAssets.push(id) }
        );
        if (isWiped()) return { ok: false, cancelled: true };
        if (copy?.missing?.length) {
          await rollbackAssets();
          return {
            ok: false,
            error:
              'A transferência requer os arquivos originais das fotos. Sincronize a mídia e tente novamente.',
          };
        }
      } catch (cause) {
        await rollbackAssets();
        return {
          ok: false,
          error:
            cause instanceof Error
              ? cause.message
              : 'Falha ao transferir as fotos do projeto para o cômodo de destino.',
        };
      }
    }

    const savedSource = deps.storage.replaceSessionInLibrary(transfer.sourceSession);
    if (!savedSource?.ok) {
      await rollbackAssets();
      return { ok: false, error: savedSource?.error || 'Falha ao atualizar cômodo de origem.' };
    }
    const savedTarget = deps.storage.replaceSessionInLibrary(transfer.targetSession);
    if (!savedTarget?.ok) {
      // Reverte origem para preservar atomicidade local
      deps.storage.replaceSessionInLibrary(sourceSession);
      await rollbackAssets();
      return { ok: false, error: savedTarget?.error || 'Falha ao atualizar cômodo de destino.' };
    }

    const nextLib = deps.storage.loadLibrary();
    if (active?.id === sourceRoomId) {
      const ensured = deps.ensureSession(savedSource.session);
      baseline = globalThis.structuredClone(ensured);
      store.setState({ session: ensured, library: nextLib, stepIndex: 0 });
      deps.restoreStepIndex();
    } else if (active?.id === targetRoomId) {
      const ensured = deps.ensureSession(savedTarget.session);
      baseline = globalThis.structuredClone(ensured);
      store.setState({ session: ensured, library: nextLib, stepIndex: 0 });
      deps.restoreStepIndex();
    } else {
      store.setState({ library: nextLib });
    }
    scheduleOnlineSync();
    return {
      ok: true,
      movedProjectId: transfer.movedProjectId,
      hadMeasures: transfer.hadMeasures,
      measureCount: transfer.measureCount,
      library: nextLib,
    };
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
    archiveProject,
    updateEntryRoom,
    deleteProjectCascade,
    moveProjectBetweenRooms,
    inspectWorkImpact: (pid) => deps.storage.inspectLibraryWorkImpact(pid),
    inspectRoomImpact: (id) => deps.storage.inspectLibraryRoomImpact(id),
    listProjects: (opts) => deps.storage.listProjects(store.getState().library, opts),
    importSessionFile,
    downloadSessionFile,
    downloadLibraryBackup,
    restoreLibraryBackup,
    listRecoverySnapshots,
    deleteRecoverySnapshot,
    fetchSyncStatus,
    fetchSyncLibrary,
    pushActiveToSync,
    pullFromSync,
    syncOnlineNow,
    scheduleOnlineSync,
    cancelScheduledSync,
    pullMissingFromSync,
    loadSyncToken: () => loadSyncToken(tokenStore),
    saveSyncToken: (token) => {
      const res = saveSyncToken(token, tokenStore);
      if (res?.ok !== false) {
        void tauriSyncNativeToken(loadSyncToken(tokenStore)).catch(() => {});
      }
      return res;
    },
  };
}
