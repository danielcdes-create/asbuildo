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
import { sanitizeSessionMedia } from '../../domain/photo.js';
import { buildSessionFile, parseSessionFile } from '../../domain/sessionFile.js';
import {
  applyPulledSession,
  loadSyncToken,
  saveSyncToken,
  loadDeletedSessionIds,
  markSessionDeleted,
  deletedMediaBetween,
  queueDeletedMedia,
  loadDeletedMedia,
  acknowledgeDeletedMedia,
} from '../../domain/sessionSync.js';
import { mergeSnapshotLists } from '../../domain/sessionHistory.js';

/**
 * @param {import('../store.js').AppStore} store
 * @param {{
 *   storage: ReturnType<import('../adapters/storageAdapter.js').createStorageAdapter>,
 *   files: ReturnType<import('../adapters/fileAdapter.js').createFileAdapter>,
 *   ensureSession: (session: import('../../domain/session.js').Session) => import('../../domain/session.js').Session,
 *   restoreStepIndex: () => void,
 *   confirm?: (msg: string) => boolean,
 *   network?: ReturnType<import('../adapters/networkAdapter.js').createNetworkAdapter>,
 *   sessionStorage?: Storage|null,
 *   customProfiles?: ReturnType<import('../adapters/customProfilesAdapter.js').createCustomProfilesAdapter>,
 *   onlineSyncDelayMs?: number,
 *   setTimeout?: typeof setTimeout,
 *   clearTimeout?: typeof clearTimeout,
 * }} deps
 */
export function createLibraryController(store, deps) {
  const confirmFn = deps.confirm ?? ((msg) => globalThis.confirm(msg));
  const tokenStore = deps.sessionStorage;
  let baseline = globalThis.structuredClone(store.getState().session);
  let mediaRefresh = null;
  store.subscribe((state, previous) => {
    if (state.session.id !== previous.session.id)
      baseline = globalThis.structuredClone(state.session);
  });
  const scheduleTimeout = deps.setTimeout ?? globalThis.setTimeout;
  const cancelTimeout = deps.clearTimeout ?? globalThis.clearTimeout;
  /** @type {ReturnType<typeof setTimeout>|null} */
  let onlineSyncTimer = null;
  /** @type {Promise<any>|null} */
  let onlineSyncInflight = null;

  /**
   * @param {{ online?: boolean }} [opts]
   * @returns {{ ok: boolean, warning?: string, error?: string, photoStripped?: boolean }}
   */
  function persist(opts = {}) {
    let { session } = store.getState();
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
    session = applyDeletedMedia(session, removedMedia);
    const remote = deps.storage.loadSessionById(session.id);
    if (!remote && deps.storage.readSessionRaw?.(session.id)) {
      const error = 'Carregando fotos atualizadas por outra aba. Aguarde e tente salvar novamente.';
      store.setState({ lastStorageError: error });
      if (!mediaRefresh && deps.storage.prepareSessionMedia) {
        const id = session.id;
        mediaRefresh = deps.storage
          .prepareSessionMedia(id)
          .then(() => {
            if (store.getState().session.id === id && deps.storage.loadSessionById(id))
              persist(opts);
          })
          .catch((cause) => {
            if (store.getState().session.id === id)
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
      r = deps.storage.saveSessionToLibrary(session);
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
      deps.storage.saveSessionToLibrary(state.session);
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
    if (r.ok !== false) {
      markSessionDeleted(id, tokenStore);
      void flushDeletedSession(id);
    }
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
    const origin = store.getState().session;
    const changed = () => store.getState().session !== origin;
    const stale = () => ({
      ok: false,
      cancelled: true,
      error: 'O ambiente mudou durante a importação. Abra o arquivo novamente.',
    });
    const read = await deps.files.readTextFile(file);
    if (!read.ok) return { ok: false, error: read.error };
    const parsed = deps.files.parseSessionFile(read.text);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    // PRIV-EXIF: reencode/strip antes de gravar (import só validava isSafeImageDataUrl).
    const imported = await sanitizeSessionMedia(parsed.session);
    await prepareLegacyMedia(imported);
    if (changed()) return stale();
    const mode = opts.mode === 'replace' || opts.mode === 'merge' ? opts.mode : 'new';
    const { session } = store.getState();
    const targetId = mode === 'new' ? `sess_${globalThis.crypto.randomUUID()}` : session.id;
    try {
      await prepareMeasurementBackupImport(JSON.parse(read.text), targetId);
    } catch (error) {
      return { ok: false, error: error.message };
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
      saved = deps.storage.importSessionAsNew(imported, undefined, { id: targetId });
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

  /**
   * Backup da biblioteca inteira num único .json (F4.1). Salva a sessão
   * ativa antes, para o backup não perder o rascunho atual.
   * @param {{ includeMedia?: boolean }} [opts]
   */
  function downloadLibraryBackup(opts = {}) {
    const state = store.getState();
    if (sessionHasContent(state.session)) deps.storage.saveSessionToLibrary(state.session);
    const lib = deps.storage.loadLibrary();
    /** @type {import('../../domain/session.js').Session[]} */
    const sessions = [];
    /** @type {Record<string, { title?: string, projectId?: string, projectName?: string }>} */
    const entriesById = {};
    for (const entry of lib?.entries || []) {
      const s = deps.storage.loadSessionById(entry.id);
      if (!s) continue;
      sessions.push(deps.ensureSession(s));
      // Título renomeado e vínculo de projeto vivem só no índice — sem levá-los
      // no arquivo, restaurar perde a organização inteira.
      entriesById[entry.id] = {
        title: entry.title,
        projectId: entry.projectId,
        projectName: entry.projectName,
      };
    }
    if (sessions.length === 0 && sessionHasContent(state.session)) sessions.push(state.session);
    if (sessions.length === 0) {
      return { ok: false, error: 'Nenhum ambiente para incluir no backup.' };
    }
    const r = deps.files.downloadLibraryBackup(sessions, { ...opts, entriesById });
    if (r && typeof r.then === 'function')
      return r.then((result) => (result.ok ? { ok: true, count: sessions.length } : result));
    return r.ok ? { ok: true, count: sessions.length } : r;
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
    const read = await deps.files.readTextFile(file);
    if (!read.ok) return { ok: false, error: read.error };
    const parsed = deps.files.parseLibraryBackup(read.text);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    const state = store.getState();
    if (sessionHasContent(state.session)) deps.storage.saveSessionToLibrary(state.session);
    let restored = 0;
    let photoStripped = 0;
    let lastSaved = null;
    for (const s of parsed.sessions) {
      // PRIV-EXIF: mesmo reencode/strip do import de sessão única.
      const clean = await sanitizeSessionMedia(s);
      await prepareLegacyMedia(clean);
      const targetId = 'sess_' + globalThis.crypto.randomUUID();
      const backup = JSON.parse(read.text);
      if (backup.measurementMediaAssets) {
        try {
          await prepareMeasurementBackupImport(
            {
              session: s,
              measurementMediaAssets: backup.measurementMediaAssets.filter(
                (a) => a.sessionId === s.id
              ),
            },
            targetId
          );
        } catch (error) {
          return { ok: false, error: error.message };
        }
      }
      const saved = deps.storage.importSessionAsNew(clean, undefined, { id: targetId });
      if (!saved?.ok) continue;
      restored += 1;
      lastSaved = saved;
      // Cota estourada: writeSessionBody grava SEM fotos e devolve ok + warning.
      // Sem contar isso, a UI dizia "N de N restaurados" em verde enquanto as
      // fotos sumiam (achado da revisão adversarial 2026-08-05).
      if (saved.warning || saved.photoStripped) photoStripped += 1;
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
    store.setState({
      session: deps.ensureSession(lastSaved.session),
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
    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    return body && typeof body === 'object' ? body : {};
  }

  /**
   * @returns {Promise<
   *   | { ok: true, syncEnabled: boolean, entryCount: number, listenHint: string, lanMode: boolean }
   *   | { ok: false, error: string, status?: number }
   * >}
   */
  async function fetchSyncStatus() {
    if (!deps.network) return { ok: false, error: 'Rede indisponível.' };
    const token = loadSyncToken(tokenStore);
    try {
      const res = await deps.network.fetchSyncStatus(token);
      const body = await readSyncJson(res);
      if (res.status === 401) {
        return { ok: false, error: body.error || 'Token de sync inválido.', status: 401 };
      }
      if (!res.ok) {
        return { ok: false, error: body.error || `Sync HTTP ${res.status}`, status: res.status };
      }
      return {
        ok: true,
        syncEnabled: Boolean(body.syncEnabled),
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
   * @returns {Promise<
   *   | { ok: true, library: { entries?: Array<{ id: string, title?: string, projectName?: string }> } }
   *   | { ok: false, error: string, status?: number }
   * >}
   */
  async function fetchSyncLibrary() {
    if (!deps.network) return { ok: false, error: 'Rede indisponível.' };
    const token = loadSyncToken(tokenStore);
    if (!token) return { ok: false, error: 'Cole o token de sync.' };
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
   */
  async function pushActiveToSync(opts = {}) {
    const token = loadSyncToken(tokenStore);
    if (!token) return { ok: false, error: 'Cole o token de sync (mesmo do .env do PC).' };
    if (!deps.network) return { ok: false, error: 'Rede indisponível.' };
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
      const res = await deps.network.putSyncSession(session.id, envelope, { token, includePhoto });
      const body = await readSyncJson(res);
      if (loadDeletedSessionIds(tokenStore).includes(session.id)) {
        const deleted = await flushDeletedSession(session.id);
        return deleted.ok
          ? { ok: false, error: 'O cômodo foi excluído durante o envio.' }
          : { ok: false, error: 'Exclusão remota pendente. Tente sincronizar novamente.' };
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
        if (store.getState().session.id === session.id)
          store.setState({ session: deps.ensureSession(saved.session), library: saved.library });
      }
      acknowledgeDeletedMedia(session.id, envelope.deletedMedia, tokenStore);
      return { ok: true, id: body.id };
    } catch {
      return { ok: false, error: 'Servidor de sync não alcançado (atalho Asbuildo / Tailscale).' };
    }
  }

  /**
   * @param {{ mode?: 'new'|'merge', remoteId?: string, includePhoto?: boolean }} [opts]
   */
  async function pullFromSync(opts = {}) {
    const origin = store.getState().session;
    const token = loadSyncToken(tokenStore);
    if (!token) return { ok: false, error: 'Cole o token de sync (mesmo do .env do PC).' };
    if (!deps.network) return { ok: false, error: 'Rede indisponível.' };
    const mode = opts.mode === 'merge' ? 'merge' : 'new';
    let remoteId = String(opts.remoteId || '').trim();
    if (!remoteId) {
      const listed = await fetchSyncLibrary();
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
      const body = await readSyncJson(res);
      if (!res.ok) {
        return { ok: false, error: body.error || `Falha ao puxar (${res.status}).` };
      }
      const parsed = parseSessionFile(body);
      if (!parsed.ok) return { ok: false, error: parsed.error };
      if (parsed.session.id !== remoteId) {
        return { ok: false, error: 'ID recebido não corresponde ao cômodo solicitado.' };
      }
      const imported = await sanitizeSessionMedia(parsed.session);
      await prepareLegacyMedia(imported);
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
        saved = deps.storage.saveSessionToLibrary(applied.session);
      } else {
        const applied = applyPulledSession(session, imported, 'new');
        saved = deps.storage.importSessionAsNew(applied.session);
      }
      if (!saved?.ok) {
        return { ok: false, error: saved?.error || 'Não foi possível gravar o ambiente puxado.' };
      }
      store.setState({
        session: deps.ensureSession(saved.session),
        library: saved.library,
      });
      deps.restoreStepIndex();
      return { ok: true, mode, id: saved.session.id };
    } catch {
      return { ok: false, error: 'Servidor de sync não alcançado (atalho Asbuildo / Tailscale).' };
    }
  }

  /**
   * Envia o cômodo ativo (e os outros da biblioteca) e baixa os que só existem no Atlas.
   * Fotos ficam de fora no automático — o checkbox da Home cobre o envio com mídia.
   * @param {{ includePhoto?: boolean }} [opts]
   */
  async function syncOnlineNow(opts = {}) {
    if (onlineSyncInflight) return onlineSyncInflight;
    onlineSyncInflight = (async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return { ok: false, offline: true };
      }
      const token = loadSyncToken(tokenStore);
      if (!token) return { ok: false, error: 'Cole o token de sync.' };
      const status = await fetchSyncStatus();
      if (!status.ok) return status;
      if (!status.syncEnabled) return { ok: true, syncEnabled: false, pushed: 0, pulled: 0 };
      const deleted = await flushDeletedSessions();
      if (!deleted.ok) return deleted;
      const pushed = await pushLibraryToSync({ includePhoto: opts.includePhoto === true });
      if (!pushed.ok) return pushed;
      const pulled = await pullMissingFromSync({ includePhoto: true });
      if (!pulled.ok) return { ...pulled, pushed: pushed.pushed };
      const snapshots = await syncSnapshots(token);
      if (!snapshots.ok) return { ...snapshots, pushed: pushed.pushed, pulled: pulled.pulled };
      const catalog = await syncCatalog(token);
      if (!catalog.ok) return { ...catalog, pushed: pushed.pushed, pulled: pulled.pulled };
      const latest = await fetchSyncStatus();
      return {
        ok: true,
        syncEnabled: true,
        pushed: pushed.pushed,
        pulled: pulled.pulled,
        entryCount: latest.ok ? latest.entryCount : status.entryCount,
      };
    })().finally(() => {
      onlineSyncInflight = null;
    });
    return onlineSyncInflight;
  }

  /**
   * @param {string} id
   */
  async function flushDeletedSession(id) {
    const token = loadSyncToken(tokenStore);
    if (!token || !deps.network?.deleteSyncSession) return { ok: false };
    try {
      const res = await deps.network.deleteSyncSession(id, { token });
      if (res.ok || res.status === 404) {
        // O tombstone permanece: outra aba/aparelho pode reenviar uma cópia antiga.
        return { ok: true };
      }
      return { ok: false, status: res.status };
    } catch {
      return { ok: false };
    }
  }

  async function flushDeletedSessions() {
    const ids = loadDeletedSessionIds(tokenStore);
    for (const id of ids) {
      const deleted = await flushDeletedSession(id);
      if (!deleted.ok) {
        return { ok: false, error: 'Exclusão remota pendente. Tente sincronizar novamente.' };
      }
    }
    return { ok: true };
  }

  function scheduleOnlineSync() {
    const delay = deps.onlineSyncDelayMs;
    const ms = delay === undefined ? 1500 : delay;
    if (ms < 0) return;
    if (!loadSyncToken(tokenStore)) return;
    if (onlineSyncTimer) cancelTimeout(onlineSyncTimer);
    onlineSyncTimer = scheduleTimeout(() => {
      onlineSyncTimer = null;
      void syncOnlineNow({ includePhoto: false });
    }, ms);
  }

  /**
   * @param {{ includePhoto?: boolean }} [opts]
   */
  async function pushLibraryToSync(opts = {}) {
    const token = loadSyncToken(tokenStore);
    if (!token) return { ok: false, error: 'Cole o token de sync.' };
    if (!deps.network) return { ok: false, error: 'Rede indisponível.' };
    const persisted = persist({ online: false });
    if (!persisted.ok) return persisted;
    const includePhoto = opts.includePhoto === true;
    const deleted = new Set(loadDeletedSessionIds(tokenStore));
    const lib = deps.storage.loadLibrary();
    const activeId = store.getState().session?.id;
    const ids = [];
    if (activeId) ids.push(activeId);
    for (const entry of lib.entries || []) {
      if (entry?.id && entry.id !== activeId) ids.push(entry.id);
    }
    let pushed = 0;
    for (const id of ids) {
      if (deleted.has(id)) continue;
      const session =
        id === store.getState().session?.id
          ? store.getState().session
          : deps.storage.loadSessionById(id);
      if (!session?.id) continue;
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
        });
        const body = await readSyncJson(res);
        if (loadDeletedSessionIds(tokenStore).includes(session.id)) {
          const deletedAfterPut = await flushDeletedSession(session.id);
          if (!deletedAfterPut.ok) {
            return {
              ok: false,
              error: 'Exclusão remota pendente. Tente sincronizar novamente.',
              pushed,
            };
          }
          continue;
        }
        if (!res.ok || body.ok !== true || body.id !== session.id) {
          return {
            ok: false,
            error: body.error || `Falha ao enviar (${res.status}).`,
            status: res.status,
            pushed,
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
            return {
              ok: false,
              error: saved.error || 'Não foi possível salvar a reconciliação.',
              pushed,
            };
          if (store.getState().session.id === session.id)
            store.setState({ session: deps.ensureSession(saved.session), library: saved.library });
        }
        acknowledgeDeletedMedia(session.id, envelope.deletedMedia, tokenStore);
        pushed += 1;
      } catch {
        return {
          ok: false,
          error: 'Servidor de sync não alcançado (atalho Asbuildo / Tailscale).',
          pushed,
        };
      }
    }
    return { ok: true, pushed };
  }

  /**
   * @param {{ includePhoto?: boolean }} [opts]
   */
  async function pullMissingFromSync(opts = {}) {
    const token = loadSyncToken(tokenStore);
    if (!token) return { ok: false, error: 'Cole o token de sync.' };
    const listed = await fetchSyncLibrary();
    if (!listed.ok) return listed;
    const lib = deps.storage.loadLibrary();
    const have = new Set((lib.entries || []).map((e) => e.id));
    const deleted = new Set(loadDeletedSessionIds(tokenStore));
    const missing = (listed.library?.entries || []).filter(
      (e) => e?.id && !have.has(e.id) && !deleted.has(e.id)
    );
    let pulled = 0;
    for (const entry of missing) {
      try {
        const res = await deps.network.fetchSyncSession(entry.id, {
          token,
          includePhoto: opts.includePhoto === true,
        });
        const body = await readSyncJson(res);
        if (!res.ok)
          return {
            ok: false,
            error: body.error || `Falha ao baixar (${res.status}).`,
            status: res.status,
            pulled,
          };
        const parsed = parseSessionFile(body);
        if (!parsed.ok) return { ok: false, error: parsed.error, pulled };
        if (parsed.session.id !== entry.id) {
          return { ok: false, error: 'ID recebido não corresponde ao cômodo solicitado.', pulled };
        }
        const imported = await sanitizeSessionMedia(parsed.session);
        await prepareLegacyMedia(imported);
        if (loadDeletedSessionIds(tokenStore).includes(entry.id)) continue;
        const upsert = deps.storage.upsertSessionInLibrary || deps.storage.saveSessionToLibrary;
        const saved = upsert(imported);
        if (!saved?.ok)
          return { ok: false, error: saved?.error || 'Falha ao gravar o cômodo recebido.', pulled };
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
        return {
          ok: false,
          error: 'Falha ao baixar o cômodo. Tente sincronizar novamente.',
          pulled,
        };
      }
    }
    if (pulled > 0) {
      store.setState({ library: deps.storage.loadLibrary() });
    }
    return { ok: true, pulled };
  }

  function listRecoverySnapshots() {
    return deps.storage.listSnapshotSummaries();
  }

  function deleteRecoverySnapshot(id) {
    const r = deps.storage.deleteSessionSnapshot(id);
    const token = loadSyncToken(tokenStore);
    if (r?.ok && token && deps.network?.deleteSyncSnapshot) {
      void deps.network.deleteSyncSnapshot(id, { token }).catch(() => {});
    }
    return r;
  }

  /**
   * @param {string} token
   */
  async function syncSnapshots(token) {
    if (!deps.network?.fetchSyncSnapshots || !deps.network?.putSyncSnapshot) return { ok: true };
    if (typeof deps.storage.listSessionSnapshots !== 'function') return { ok: true };
    const local = deps.storage.listSessionSnapshots();
    try {
      for (const snap of local) {
        const res = await deps.network.putSyncSnapshot(snap.id, snap, { token });
        const body = await readSyncJson(res);
        if (!res.ok || body.ok !== true || body.id !== snap.id) {
          return {
            ok: false,
            error: body.error || 'Não foi possível enviar os snapshots de recuperação.',
            status: res.status,
          };
        }
      }
      const res = await deps.network.fetchSyncSnapshots(token);
      const body = await readSyncJson(res);
      if (!res.ok || body.ok !== true || !Array.isArray(body.items)) {
        return {
          ok: false,
          error: body.error || 'Resposta inválida ao baixar snapshots de recuperação.',
          status: res.status,
        };
      }
      const merged = mergeSnapshotLists(local, body.items);
      await prepareLegacyMedia(merged);
      const saved = deps.storage.replaceSessionSnapshots(merged);
      if (saved?.ok === false)
        return {
          ok: false,
          error: saved.error || 'Não foi possível gravar snapshots de recuperação.',
        };
      return { ok: true };
    } catch {
      return {
        ok: false,
        error: 'Falha ao sincronizar snapshots de recuperação. Tente novamente.',
      };
    }
  }

  /** @param {string} token */
  async function syncCatalog(token) {
    const profiles = deps.customProfiles;
    if (!profiles || !deps.network?.fetchSyncCatalog || !deps.network?.putSyncCatalog)
      return { ok: true };
    try {
      const listed = await deps.network.fetchSyncCatalog(token);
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
    pullMissingFromSync,
    loadSyncToken: () => loadSyncToken(tokenStore),
    saveSyncToken: (token) => saveSyncToken(token, tokenStore),
  };
}
