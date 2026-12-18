// @ts-check
/**
 * Biblioteca de ambientes, recuperação, import/export de sessão, multi-aba.
 */

import {
  getDefaultMeasurementMediaAdapter,
  sha256Bytes,
} from '../adapters/measurementMediaAdapter.js';
import { createSessionWithFirstRunDefaults } from '../sessionHelpers.js';
import {
  activeSurveyProject,
  addSurveyProject,
  archiveSurveyProject,
  beginSurveyProject,
  completeSurveyProject,
  countSurveyProjectMeasures,
  deleteSurveyProject,
  duplicateSurveyProject,
  isRealSurveyProject,
  listSurveyProjects,
  projectDocStateToSessionPatch,
  reopenSurveyProject,
  PROJECT_KINDS,
  restoreSurveyProject,
  selectSurveyProject,
  updateSurveyProject,
} from '../../domain/surveyProjects.js';
import { pushSessionSnapshot, restoreSessionSnapshot } from '../../domain/sessionHistory.js';
import { renderRecoveryCenterHtml, renderRevisitDiffHtml } from '../../ui/recoveryView.js';
import { diffSessionMeasures, summarizeRevisitDiff } from '../../domain/sessionRevisit.js';
import { measureStepsForSession } from '../sessionHelpers.js';
import { closePhotoOverlayEditors as closePhotoAnnotator } from '../../ui/photoOverlayEditor.js';
import { t, localizeGuideStep } from '../../domain/i18n.js';
import { systemHtml, systemText, systemError, uiText } from '../../domain/uiSystemText.js';
import {
  groupEntriesByProject,
  listProjects,
  createProjectId,
} from '../../domain/sessionLibrary.js';
import { setRoomName, setSurveyProfile } from '../../domain/session.js';
import { profileIsInertInPro } from '../../domain/guide.js';
import {
  inferProfileFromRoomName,
  isBuiltinProfileId,
  resolveProfileDef,
} from '../../domain/profiles.js';
import { exportHumanReport } from '../../domain/export.js';
import { shouldSuggestExpertMode, setLastBackupAt } from '../../domain/fieldPrefs.js';
import {
  alertDialog,
  confirmDialog,
  confirmThen,
  formDialog,
  promptDialog,
} from '../../ui/appModal.js';
import {
  HIERARCHY_ICON as ICON,
  buildCreateSurveyProjectDialogSpec,
  buildDeleteRoomConfirmSpec,
  buildDeleteSurveyProjectConfirmSpec,
  buildDeleteWorkConfirmSpec,
  buildDuplicateSurveyProjectDialogSpec,
  buildEditRoomDialogSpec,
  buildMoveRoomDialogSpec,
  buildMoveSurveyProjectDialogSpec,
  computeHomeChromeDescriptor,
  formatHierarchyReportEnvelope,
  renderHierarchyEmptyStateHtml,
  renderRoomContextMenuHtml,
  renderSurveyProjectCardHtml as renderSurveyProjectCardView,
  renderWorkCardHtml as renderWorkCardView,
} from '../../ui/hierarchyView.js';
import { isTauriNativeRuntime, tauriExportBlob } from '../adapters/tauriNativeBridge.js';

/** Prefill ao encadear "Nova obra" → "Novo cômodo" (efêmero). */
/** @type {{ id: string, name: string }|null} */
let pendingNewProject = null;
/** Só a obra gravada agora por confirmNewProjectName sai no cancelamento do primeiro cômodo. */
let pendingCreatedByConfirm = false;

/**
 * @param {{ id: string, name: string }|null} project
 * @param {boolean} [createdNow]
 */
function setPendingDraft(project, createdNow = false) {
  pendingNewProject = project;
  pendingCreatedByConfirm = Boolean(createdNow && project);
}

/**
 * @param {import('./domShell.js').ShellApi} api
 * @param {{ deferInitialSync?: boolean }} [opts]
 */
export function createLibraryUi(api, opts = {}) {
  const { $, store, library, intakeDraft, ctx, banners, escapeHtml, getSession, fmt } = api;

  function locale() {
    return getSession()?.settings?.locale;
  }
  const tr = (text) => systemText(text, locale());
  const html = (strings, ...values) => systemHtml(locale())(strings, ...values);
  function showStorageError(text) {
    banners.showStorageError(systemError(text || tr('Não foi possível salvar.'), locale()));
  }

  /**
   * Estado de navegação hierárquica progressiva:
   * - 'works': Tela de Obras
   * - 'rooms': Tela de Cômodos da Obra (workId='' representa Avulsos)
   * - 'projects': Tela de Projetos de Coleta do Cômodo
   * @type {{ level: 'works'|'rooms'|'projects', workId: string|null, roomId: string|null }}
   */
  let homeNav = { level: 'works', workId: null, roomId: null };
  /** @type {'saved'|'synced'|'pending'|'error'} */
  let syncOperationalState = 'saved';

  /**
   * @param {'saved'|'synced'|'pending'|'error'} [nextState]
   */
  function updateOperationalSyncIndicator(nextState) {
    if (nextState) syncOperationalState = nextState;
    const badge = $('home-sync-badge');
    if (!badge) return;
    const loc = locale();
    badge.setAttribute('data-sync-state', syncOperationalState);
    if (syncOperationalState === 'synced') {
      badge.textContent = uiText('✓ Sincronizado', '✓ Synced', loc);
    } else if (syncOperationalState === 'pending') {
      badge.textContent = uiText('↻ Sincronização pendente', '↻ Sync pending', loc);
    } else if (syncOperationalState === 'error') {
      badge.textContent = uiText('⚠ Falha na sincronização', '⚠ Sync failed', loc);
    } else {
      badge.textContent = uiText('✓ Salvo neste aparelho', '✓ Saved on this device', loc);
    }
  }

  function markSyncPendingIfConfigured() {
    if (library.loadSyncToken?.()) updateOperationalSyncIndicator('pending');
  }

  function getHomeRoute() {
    return { ...homeNav };
  }

  /**
   * @param {{ level?: 'works'|'rooms'|'projects', workId?: string|null, roomId?: string|null }|null|undefined} next
   * @param {{ render?: boolean }} [navOpts]
   */
  function setHomeRoute(next, navOpts = {}) {
    const level =
      next?.level === 'projects' ? 'projects' : next?.level === 'rooms' ? 'rooms' : 'works';
    const workId = level === 'works' ? null : typeof next?.workId === 'string' ? next.workId : '';
    const roomId =
      level === 'projects' && typeof next?.roomId === 'string' && next.roomId.trim()
        ? next.roomId.trim()
        : null;
    homeNav = {
      level: roomId ? 'projects' : level === 'projects' ? 'rooms' : level,
      workId,
      roomId,
    };
    if (navOpts.render !== false) {
      renderLibraryPanel();
      api.syncHashFromState?.();
    }
  }

  /**
   * Sobe um nível na hierarquia Obra › Cômodo › Projeto.
   * @returns {boolean} true se subiu um nível interno; false se já está na raiz (Obras).
   */
  function stepUpHomeHierarchy() {
    if (homeNav.level === 'projects') {
      setHomeRoute({ level: 'rooms', workId: homeNav.workId ?? '', roomId: null });
      return true;
    }
    if (homeNav.level === 'rooms') {
      setHomeRoute({ level: 'works', workId: null, roomId: null });
      return true;
    }
    return false;
  }

  /**
   * Garante consistência entre homeNav e o estado atual da biblioteca.
   * @param {import('../../domain/sessionLibrary.js').SessionLibrary} libraryState
   */
  function normalizeHomeNav(libraryState) {
    const entries = libraryState.entries || [];
    const works = libraryState.projects || [];
    if (homeNav.level === 'projects') {
      const room = entries.find((e) => e.id === homeNav.roomId);
      if (!room) {
        homeNav = { level: 'rooms', workId: homeNav.workId ?? '', roomId: null };
      } else {
        homeNav = {
          level: 'projects',
          workId: room.projectId || '',
          roomId: room.id,
        };
      }
    }
    if (homeNav.level === 'rooms') {
      const wid = homeNav.workId ?? '';
      if (wid) {
        const exists = works.some((w) => w.id === wid) || entries.some((e) => e.projectId === wid);
        if (!exists) homeNav = { level: 'works', workId: null, roomId: null };
      } else {
        const hasLoose = entries.some((e) => !e.projectId);
        if (!hasLoose) homeNav = { level: 'works', workId: null, roomId: null };
      }
    }
  }

  // Fecha o menu "⋯" de card ao clicar fora dele — wiring único (não por
  // render, senão cada refresh da lista acumularia mais um listener global).
  if (typeof document !== 'undefined') {
    document.addEventListener('click', (ev) => {
      const target = /** @type {HTMLElement} */ (ev.target);
      if (!target.closest?.('.library-card-menu')) closeAllLibraryCardMenus();
    });
    document.addEventListener('focusin', (ev) => {
      const target = /** @type {HTMLElement} */ (ev.target);
      if (!target.closest?.('.library-card-menu')) closeAllLibraryCardMenus();
    });
  }

  function renderRecoveryCenter() {
    const host = $('recovery-list');
    if (!host) return;
    // Zera o diff de revisita a cada refresh da Central de recuperação: a
    // comparação é contra a sessão ativa no momento do clique, então trocar
    // de ambiente (abrir outro da biblioteca, restaurar snapshot, novo
    // ambiente, importar arquivo — todos chamam renderIntake→
    // renderLibraryPanel→esta função) deixaria um diff de outra sessão
    // visível e desatualizado se não fosse limpo aqui.
    const diffPanel = $('recovery-diff-panel');
    if (diffPanel) diffPanel.innerHTML = '';
    const summaries = library.listRecoverySnapshots();
    host.innerHTML = renderRecoveryCenterHtml(summaries, {
      locale: locale(),
      lastReindex: store.getState().lastReindexSummary,
    });
    host.querySelectorAll('.recovery-restore').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-snap-id');
        if (id) onRestoreSnapshotAsNew(id);
      });
    });
    host.querySelectorAll('.recovery-delete').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-snap-id');
        if (!id) return;
        if (!(await confirmDialog(t('library.confirm.deleteSnapshot', locale())))) return;
        const r = library.deleteRecoverySnapshot(id);
        if (!r.ok) {
          showStorageError(r.error || t('library.msg.deleteSnapshotFail', locale()));
          return;
        }
        renderRecoveryCenter();
      });
    });
    host.querySelectorAll('.recovery-compare').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-snap-id');
        if (id) onCompareSnapshot(id);
      });
    });
  }

  /**
   * Compara um snapshot (visita antiga) com a coleta atual e renderiza o
   * diff em #recovery-diff-panel (revisita — DATA-04/sessionRevisit.js).
   * @param {string} snapshotId
   */
  function onCompareSnapshot(snapshotId) {
    const oldSession = restoreSessionSnapshot(snapshotId, undefined);
    if (!oldSession) {
      showStorageError('Snapshot corrompido ou ausente.');
      return;
    }
    const newSession = getSession();
    const steps = measureStepsForSession(newSession);
    const toleranceMm = newSession?.settings?.designToleranceMm ?? 5;
    const rows = diffSessionMeasures(oldSession, newSession, steps, toleranceMm).map((row) => {
      const step = steps.find((item) => item.id === row.id);
      const customLabel =
        newSession.measures?.[row.id]?.customLabel || oldSession.measures?.[row.id]?.customLabel;
      return step && !customLabel
        ? { ...row, title: localizeGuideStep(step, locale()).title }
        : row;
    });
    const summary = summarizeRevisitDiff(rows);
    const panel = $('recovery-diff-panel');
    if (panel) panel.innerHTML = renderRevisitDiffHtml(rows, summary, { fmt, locale: locale() });
  }

  /**
   * A partir do 3º ambiente sem Modo experiente ligado, sugere 1× (§6.3 da
   * UX spec) — checa a contagem real da biblioteca após a ação.
   */
  function maybeSuggestExpertMode() {
    const count = (store.getState().library?.entries || []).length;
    if (shouldSuggestExpertMode(count)) banners.showExpertModeSuggestBanner?.();
  }

  /**
   * @param {'success'|'error'|'warn'} kind
   * @param {string} text
   */
  function showLibraryMsg(kind, text) {
    const homePanel = $('panel-home');
    const homeVisible = Boolean(
      homePanel && !homePanel.hidden && !homePanel.classList.contains('hidden')
    );
    const msg =
      (homeVisible ? $('home-session-msg') : null) ||
      $('intake-session-msg') ||
      $('session-file-msg') ||
      $('copy-msg');
    if (!msg) return;
    msg.className = `alert ${kind === 'error' ? 'error' : kind === 'warn' ? 'error' : 'success'}`;
    msg.textContent = kind === 'error' ? systemError(text, locale()) : text;
    msg.classList.remove('hidden');
  }

  /**
   * Projetos de coleta do cômodo: memória da sessão ativa, índice ou corpo salvo.
   * @param {import('../../domain/sessionLibrary.js').LibraryEntry} entry
   */
  function surveyRowsForEntry(entry) {
    return listSurveyProjects(readEntrySession(entry) || entry, { includeArchived: true });
  }

  /** Read the body without hydrating or repairing a saved session. */
  function readEntrySession(entry) {
    let source = getSession()?.id === entry.id ? getSession() : null;
    if (!source) {
      try {
        const raw = ctx.storage.readSessionRaw(entry.id);
        const parsed = raw ? JSON.parse(raw) : null;
        const body = parsed?.session ?? parsed;
        if (
          body &&
          typeof body === 'object' &&
          !Array.isArray(body) &&
          (!body.id || body.id === entry.id)
        )
          source = body;
      } catch {
        // An unavailable body cannot establish whether this is a room or a general survey.
      }
    }
    return source;
  }

  function locationLabelForEntry(entry) {
    if (entry?.locationKind === 'work') {
      return uiText('Coleta geral', 'General survey', locale());
    }
    const source = readEntrySession(entry);
    if (!source) return tr('Cômodo');
    return source.locationKind === 'work'
      ? uiText('Coleta geral', 'General survey', locale())
      : tr('Cômodo');
  }

  function profileLabelForEntry(entry, loc) {
    const pid = entry.profileId || 'essential';
    return isBuiltinProfileId(pid)
      ? t(`profiles.profile.${pid}.label`, loc)
      : resolveProfileDef(pid, api.listCustomProfiles?.())?.label || pid;
  }

  /** Fecha qualquer menu "⋯" de card aberto (documento inteiro). */
  function closeAllLibraryCardMenus() {
    document.querySelectorAll('.library-card-menu-list:not(.hidden)').forEach((el) => {
      el.classList.add('hidden');
      el.setAttribute('hidden', '');
    });
    document.querySelectorAll('.library-card-menu-btn[aria-expanded="true"]').forEach((btn) => {
      btn.setAttribute('aria-expanded', 'false');
    });
    document.body?.classList?.remove('has-open-context-menu');
  }

  /**
   * Baixa relatório em texto puro (Web ou Tauri nativo).
   * @param {string} text
   * @param {string} fileName
   */
  async function downloadTextReport(text, fileName) {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    if (isTauriNativeRuntime()) {
      const exported = await tauriExportBlob(blob, fileName);
      if (!exported?.ok) {
        return { ok: false, cancelled: Boolean(exported?.cancelled), error: exported?.error };
      }
      return { ok: true };
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    const revokeTimer = setTimeout(() => URL.revokeObjectURL(url), 4000);
    /** @type {any} */ (revokeTimer)?.unref?.();
    return { ok: true };
  }

  /**
   * Modal estruturado: mover cômodo para outra obra (ou Avulso / Nova obra).
   * @param {string} entryId
   */
  async function onMoveToProject(entryId) {
    const loc = locale();
    const libraryState = store.getState().library || ctx.storage.loadLibrary();
    const entry = (libraryState.entries || []).find((e) => e.id === entryId);
    if (!entry) return;
    const works = listProjects(libraryState, { includeArchived: true });
    const res = await formDialog(buildMoveRoomDialogSpec(entry, works, loc));
    if (!res) return;
    let targetId = String(res.targetWorkId || '');
    /** @type {string|null} */
    let targetName = null;
    if (targetId === '__new__') {
      targetName = String(res.newWorkName || '').trim();
      if (!targetName) return;
      targetId = ctx.storage.createProjectId ? ctx.storage.createProjectId() : createProjectId();
    } else if (targetId) {
      const found = works.find((w) => w.id === targetId);
      targetName = found?.name || targetId;
    } else {
      targetId = '';
    }
    const result = library.setEntryProject(entryId, targetId || null, targetName);
    if (!result?.ok) {
      showLibraryMsg('error', t('library.msg.saveFailed', loc));
      return;
    }
    markSyncPendingIfConfigured();
    if (homeNav.level === 'projects' && homeNav.roomId === entryId) {
      homeNav = { level: 'projects', workId: targetId || '', roomId: entryId };
    }
    showLibraryMsg(
      'success',
      targetId
        ? t('library.msg.movedProject', loc, { name: targetName || targetId })
        : t('library.msg.clearedProject', loc)
    );
    api.renderIntake?.();
    api.updateAppChrome?.();
    renderLibraryPanel();
  }

  /**
   * Modal estruturado: editar nome, tipologia e abrangência do cômodo.
   * @param {string} entryId
   */
  async function onEditRoom(entryId) {
    const loc = locale();
    const libraryState = store.getState().library || ctx.storage.loadLibrary();
    const cur = (libraryState.entries || []).find((e) => e.id === entryId);
    if (!cur) return;
    const source = readEntrySession(cur);
    const curProfileId = cur.profileId || source?.surveyScope?.profileId || 'generic';
    const curLocationKind =
      cur.locationKind === 'work' || source?.locationKind === 'work' ? 'work' : 'room';
    const customList = api.listCustomProfiles?.() || [];
    const res = await formDialog(
      buildEditRoomDialogSpec({
        curTitle: cur.title || '',
        curProfileId,
        curLocationKind,
        customList,
        loc,
      })
    );
    if (!res) return;
    const updated = library.updateEntryRoom(entryId, {
      title: String(res.title || '').trim(),
      profileId: String(res.profileId || curProfileId),
      locationKind: res.locationKind === 'work' ? 'work' : 'room',
    });
    if (!updated?.ok) {
      showLibraryMsg('error', t('library.msg.saveFailed', loc));
      return;
    }
    markSyncPendingIfConfigured();
    api.renderIntake?.();
    renderLibraryPanel();
    api.updateAppChrome?.();
  }

  /**
   * Arquivar ou restaurar cômodo.
   * @param {string} entryId
   * @param {boolean} nextArchived
   */
  function onArchiveRoom(entryId, nextArchived) {
    const loc = locale();
    const res = library.updateEntryRoom(entryId, { archived: nextArchived });
    if (!res?.ok) {
      showLibraryMsg('error', t('library.msg.saveFailed', loc));
      return;
    }
    markSyncPendingIfConfigured();
    showLibraryMsg(
      'success',
      nextArchived
        ? uiText(
            'Cômodo arquivado. Seus projetos e medições permanecem preservados.',
            'Room archived. Its projects and measurements remain preserved.',
            loc
          )
        : uiText('Cômodo restaurado.', 'Room restored.', loc)
    );
    renderLibraryPanel();
    api.updateAppChrome?.();
  }

  /**
   * Exclusão de cômodo com confirmação proporcional ao impacto.
   * @param {string} id
   */
  async function onDeleteRoom(id) {
    const loc = locale();
    const libraryState = store.getState().library || ctx.storage.loadLibrary();
    const cur = (libraryState.entries || []).find((e) => e.id === id);
    const title = cur?.title || id;
    const impact = library.inspectRoomImpact?.(id) || {
      projectCount: 0,
      measureCount: 0,
    };
    const delSpec = buildDeleteRoomConfirmSpec(title, impact, loc);
    if (!(await confirmDialog(delSpec.message, delSpec.options))) {
      return;
    }
    if (api.prepareLeaveMeasure?.().blocked) return;
    intakeDraft.persistIntakeDraftNow();
    library.deleteLibraryEntry(id);
    markSyncPendingIfConfigured();
    if (homeNav.level === 'projects' && homeNav.roomId === id) {
      homeNav = { level: 'rooms', workId: cur?.projectId || '', roomId: null };
    }
    api.renderIntake();
    api.setStageVisibility();
    renderLibraryPanel();
  }

  /**
   * Projeta o estado documental e o projeto ativo para exportação isolada sem vazar
   * revisão/aprovação de irmãos nem reviver projetos arquivados.
   * @param {any} sess
   * @param {any} proj
   */
  function scopeSessionToProjectForExport(sess, proj) {
    if (!proj) return sess;
    if (!proj.archived) {
      return selectSurveyProject(sess, proj.id);
    }
    return {
      ...sess,
      ...projectDocStateToSessionPatch(proj),
      activeProjectId: proj.id,
      surveyProjects: sess.surveyProjects.map((row) =>
        row.id === proj.id ? { ...row, archived: false } : row
      ),
    };
  }

  /**
   * Exportar dados de um cômodo (todos os projetos de coleta daquele cômodo).
   * @param {string} entryId
   */
  async function onExportRoom(entryId) {
    const loc = locale();
    const sess = getSession()?.id === entryId ? getSession() : ctx.storage.loadSessionById(entryId);
    if (!sess) {
      showLibraryMsg('error', tr('Cômodo não encontrado.'));
      return;
    }
    const projects = listSurveyProjects(sess, { includeArchived: false });
    /** @type {string[]} */
    const sections = [];
    if (projects.length > 0) {
      for (const proj of projects) {
        const scoped = scopeSessionToProjectForExport(sess, proj);
        const rep = exportHumanReport(scoped, measureStepsForSession(scoped));
        sections.push(`### Projeto: ${proj.name}\n\n${rep}`);
      }
    } else {
      sections.push(exportHumanReport(sess, measureStepsForSession(sess)));
    }
    const roomTitle = sess.roomName || entryId;
    const env = formatHierarchyReportEnvelope('room', {
      title: roomTitle,
      workName: sess.workName,
      body: sections.join('\n\n==========\n\n'),
      loc,
    });
    const dl = await downloadTextReport(env.content, env.fileName);
    if (!dl.ok) {
      if (!dl.cancelled)
        showLibraryMsg('error', dl.error || t('library.msg.projectExportFail', loc));
      return;
    }
    showLibraryMsg(
      'success',
      uiText(
        `Relatório do cômodo “${roomTitle}” exportado.`,
        `Report for room “${roomTitle}” exported.`,
        loc
      )
    );
  }

  /**
   * Fluxo "Nova obra": abre diálogo (ou encadeia se name já veio).
   * @param {{ name?: string }|null} [opts]
   */
  function beginNewProjectFlow(opts = null) {
    setPendingDraft(null);
    if (opts?.name && String(opts.name).trim()) {
      const project = { id: createProjectId(), name: String(opts.name).trim() };
      store.setState({
        library: ctx.storage.ensureLibraryProject(project.id, project.name),
      });
      setPendingDraft(project);
      api.openNewEnvironmentDialog?.({
        projectId: project.id,
        projectName: project.name,
      });
      return;
    }
    api.openNewProjectDialog?.();
  }

  /**
   * Confirma nome da obra (permite obra vazia sem exigir cômodo simultâneo).
   * @param {string} projectName
   */
  function confirmNewProjectName(projectName) {
    const trimmed = String(projectName || '').trim();
    if (!trimmed) return { ok: false, reason: 'name_required' };
    const project = { id: createProjectId(), name: trimmed };
    setPendingDraft(project, true);
    store.setState({
      library: ctx.storage.ensureLibraryProject(project.id, trimmed),
    });
    markSyncPendingIfConfigured();
    library.scheduleOnlineSync?.();
    return { ok: true, project };
  }

  /**
   * Renomeia obra (atualiza catálogo + entradas + corpos salvos).
   * @param {string} projectId
   * @param {string} currentName
   */
  async function onRenameProject(projectId, currentName) {
    const loc = locale();
    const name = await promptDialog(t('library.prompt.renameProject', loc), currentName || '', {
      title: t('library.btn.renameProject', loc),
      locale: loc,
    });
    if (name == null) return;
    const trimmed = String(name).trim();
    if (!trimmed) return;
    const renamed = library.renameProject(projectId, trimmed);
    store.setState({ library: renamed.library });
    markSyncPendingIfConfigured();
    const count = (renamed.library.entries || []).filter((e) => e.projectId === projectId).length;
    showLibraryMsg(
      'success',
      t('library.msg.projectRenamed', loc, { name: trimmed, count: String(count) })
    );
    api.renderIntake?.();
    api.updateAppChrome?.();
    renderLibraryPanel();
  }

  /**
   * Arquivar ou restaurar obra.
   * @param {string} projectId
   * @param {string} projectName
   * @param {boolean} nextArchived
   */
  function onArchiveWork(projectId, projectName, nextArchived) {
    const loc = locale();
    const res = library.archiveProject?.(projectId, nextArchived);
    if (!res?.ok) {
      showLibraryMsg('error', t('library.msg.saveFailed', loc));
      return;
    }
    markSyncPendingIfConfigured();
    showLibraryMsg(
      'success',
      nextArchived
        ? uiText(`Obra “${projectName}” arquivada.`, `Property “${projectName}” archived.`, loc)
        : uiText(`Obra “${projectName}” restaurada.`, `Property “${projectName}” restored.`, loc)
    );
    renderLibraryPanel();
  }

  /**
   * Exclusão em cascata de obra com confirmação proporcional ao impacto (§5.1).
   * @param {string} projectId
   * @param {string} projectName
   */
  async function onDeleteWork(projectId, projectName) {
    const loc = locale();
    const impact = library.inspectWorkImpact?.(projectId) || {
      roomCount: 0,
      projectCount: 0,
      measureCount: 0,
    };
    const delSpec = buildDeleteWorkConfirmSpec(projectName, impact, loc);
    if (!(await confirmDialog(delSpec.message, delSpec.options))) {
      return;
    }
    if (api.prepareLeaveMeasure?.().blocked) return;
    intakeDraft.persistIntakeDraftNow();
    const libBeforeWorkDel = store.getState().library || ctx.storage.loadLibrary();
    for (const entry of libBeforeWorkDel.entries || []) {
      if (entry.projectId !== projectId) continue;
      const roomSess =
        getSession()?.id === entry.id ? getSession() : ctx.storage.loadSessionById(entry.id);
      if (roomSess) {
        pushSessionSnapshot(roomSess, { reason: 'before_delete_work' });
      }
    }
    const res = await library.deleteProjectCascade(projectId);
    if (!res?.ok) {
      showLibraryMsg('error', res?.error || t('library.msg.saveFailed', loc));
      return;
    }
    markSyncPendingIfConfigured();
    if (homeNav.workId === projectId) {
      homeNav = { level: 'works', workId: null, roomId: null };
    }
    api.renderIntake?.();
    api.setStageVisibility?.();
    renderLibraryPanel();
    api.updateAppChrome?.();
    showLibraryMsg(
      'success',
      uiText(`Obra “${projectName}” excluída.`, `Property “${projectName}” deleted.`, loc)
    );
  }

  /**
   * Export consolidado: concatena relatórios humanos dos ambientes da obra.
   * @param {string} projectId
   * @param {string} projectName
   */
  async function onExportProject(projectId, projectName) {
    const loc = locale();
    const libraryState = store.getState().library;
    const entries = (libraryState.entries || []).filter((e) => e.projectId === projectId);
    /** @type {string[]} */
    const parts = [];
    for (const e of entries) {
      const sess = getSession()?.id === e.id ? getSession() : ctx.storage.loadSessionById(e.id);
      if (!sess) continue;
      const roomProjects = listSurveyProjects(sess, { includeArchived: false });
      if (roomProjects.length > 0) {
        const subSections = roomProjects.map((proj) => {
          const scoped = scopeSessionToProjectForExport(sess, proj);
          return `#### Projeto: ${proj.name}\n\n${exportHumanReport(scoped, measureStepsForSession(scoped))}`;
        });
        parts.push(
          `### ${e.title || e.id}\n${t('report.session', loc) || 'Sessão'}: ${sess.id}\n\n${subSections.join('\n\n----------\n\n')}`
        );
      } else {
        const report = exportHumanReport(sess, measureStepsForSession(sess));
        parts.push(
          `### ${e.title || e.id}\n${t('report.session', loc) || 'Sessão'}: ${sess.id}\n\n${report}`
        );
      }
    }
    if (!parts.length) {
      showLibraryMsg('error', t('library.msg.projectExportEmpty', loc));
      return;
    }
    const env = formatHierarchyReportEnvelope('work', {
      title: projectName,
      count: parts.length,
      body: parts.join('\n\n==========\n\n'),
      loc,
    });
    const dl = await downloadTextReport(env.content, env.fileName);
    if (!dl.ok) {
      if (!dl.cancelled)
        showLibraryMsg('error', dl.error || t('library.msg.projectExportFail', loc));
      return;
    }
    showLibraryMsg(
      'success',
      t('library.msg.projectExportOk', loc, {
        name: projectName,
        count: String(parts.length),
      })
    );
  }

  /**
   * Criar novo projeto de coleta dentro do cômodo via modal estruturado.
   * @param {string|null} sessionId
   */
  async function onCreateSurveyProjectModal(sessionId) {
    if (!sessionId) return;
    const loc = locale();
    const live = getSession();
    const session = live?.id === sessionId ? live : ctx.storage.loadSessionById(sessionId);
    if (!session) {
      showLibraryMsg('error', tr('Cômodo não encontrado.'));
      return;
    }
    const existing = listSurveyProjects(session, { includeArchived: true });
    const hasWhole = existing.some((r) => r.id === 'whole');
    const kinds = /** @type {Record<string, string>} */ (PROJECT_KINDS);
    const res = await formDialog(
      buildCreateSurveyProjectDialogSpec(session.roomName || '', hasWhole, loc)
    );
    if (!res) return;
    const chosenKind = String(res.kind || (hasWhole ? 'wall' : 'room'));
    const chosenName = String(res.name || '').trim() || kinds[chosenKind] || 'Projeto';
    let createdId = null;
    writeRoomProject(sessionId, (s) => {
      const next = addSurveyProject(s, { name: chosenName, kind: chosenKind });
      createdId = next.activeProjectId;
      return next;
    });
    markSyncPendingIfConfigured();
    if (res.openNow && createdId) {
      openRoomOnProject(sessionId, createdId, { forceStage: 'intake' });
    }
  }

  /**
   * Renomear projeto de coleta.
   * @param {string|null} sessionId
   * @param {string|null} projectId
   * @param {string} currentName
   */
  async function onRenameSurveyProject(sessionId, projectId, currentName) {
    if (!sessionId || !projectId) return;
    const loc = locale();
    const nextName = await promptDialog(
      uiText('Novo nome do projeto de coleta:', 'New survey project name:', loc),
      currentName || '',
      { title: uiText('Renomear projeto', 'Rename project', loc), locale: loc }
    );
    if (nextName == null) return;
    const trimmed = String(nextName).trim();
    if (!trimmed) return;
    writeRoomProject(sessionId, (s) => {
      const prevActive = s.activeProjectId;
      const selected = selectSurveyProject(s, projectId);
      const updated = updateSurveyProject(selected, { name: trimmed });
      return prevActive &&
        prevActive !== projectId &&
        (updated.surveyProjects || []).some((r) => r.id === prevActive && !r.archived)
        ? selectSurveyProject(updated, prevActive)
        : updated;
    });
    markSyncPendingIfConfigured();
  }

  /**
   * Duplicar projeto de coleta distinguindo escopo vs cópia de medições (§4.3).
   * @param {string|null} sessionId
   * @param {string|null} projectId
   * @param {string} currentName
   */
  async function onDuplicateSurveyProjectModal(sessionId, projectId, currentName) {
    if (!sessionId || !projectId) return;
    const loc = locale();
    const live = getSession();
    const session = live?.id === sessionId ? live : ctx.storage.loadSessionById(sessionId);
    if (!session) return;
    const row = listSurveyProjects(session, { includeArchived: true }).find(
      (r) => r.id === projectId
    );
    if (!row || row.id === 'whole') {
      await alertDialog(
        uiText(
          'O Levantamento completo é único por cômodo. Crie um projeto específico (parede, nicho, pia, cortina ou persiana) para levantamentos adicionais.',
          'Full survey is unique per room. Create a focused project (wall, niche, sink, curtain or blind) for additional surveys.',
          loc
        ),
        { title: uiText('Duplicar projeto', 'Duplicate project', loc), locale: loc }
      );
      return;
    }
    const mCount = countSurveyProjectMeasures(session, projectId).measureCount;
    const res = await formDialog(buildDuplicateSurveyProjectDialogSpec(currentName, mCount, loc));
    if (!res) return;
    const epoch = store.getState().wipeEpoch;
    const original =
      getSession()?.id === sessionId ? getSession() : ctx.storage.loadSessionById(sessionId);
    if (!original) return;
    const copies = new Map();
    const media = getDefaultMeasurementMediaAdapter();
    const staged = [];
    try {
      const next = duplicateSurveyProject(original, projectId, {
        name: String(res.name || '').trim(),
        includeMeasures: res.copyMode === 'with_measures',
        assetCopies: copies,
      });
      for (const [id, sourceId] of copies) {
        const source = await media.getAsset(sessionId, sourceId);
        const metadata = next.measurementPhotoAssets[id];
        if (
          !source?.blob ||
          (await sha256Bytes(await source.blob.arrayBuffer())) !== metadata.sha256
        ) {
          throw new Error(
            uiText(
              'Arquivo original da foto indisponível.',
              'The original photo file is unavailable.',
              loc
            )
          );
        }
        if (epoch !== store.getState().wipeEpoch) return;
        staged.push(id);
        await media.putAsset(sessionId, metadata, source.blob);
      }
      if (epoch !== store.getState().wipeEpoch) return;
      if (
        !writeRoomProject(sessionId, (current) => {
          if (JSON.stringify(current) !== JSON.stringify(original)) {
            throw new Error(
              uiText(
                'O cômodo mudou durante a cópia. Tente novamente.',
                'The room changed during the copy. Try again.',
                loc
              )
            );
          }
          return next;
        })
      ) {
        for (const id of staged) await media.deleteAsset(sessionId, id).catch(() => {});
        return;
      }
    } catch (error) {
      for (const id of staged) await media.deleteAsset(sessionId, id).catch(() => {});
      showStorageError(error instanceof Error ? error.message : String(error));
      return;
    }
    markSyncPendingIfConfigured();
    showLibraryMsg(
      'success',
      uiText('Projeto duplicado com sucesso.', 'Project duplicated successfully.', loc)
    );
  }

  /**
   * Mover projeto de coleta para outro cômodo com aviso geométrico e proveniência (§4.3).
   * @param {string|null} sessionId
   * @param {string|null} projectId
   * @param {string} currentName
   */
  async function onMoveSurveyProjectModal(sessionId, projectId, currentName) {
    if (!sessionId || !projectId) return;
    const loc = locale();
    if (projectId === 'whole') {
      await alertDialog(
        uiText(
          'O Levantamento completo armazena a geometria compartilhada deste cômodo. Para mover o cômodo inteiro entre obras, use “Mover para outra obra…” no menu do cômodo.',
          'Full survey stores the shared geometry of this room. To move the entire room between properties, use “Move to another property…” in the room menu.',
          loc
        ),
        { title: uiText('Mover projeto', 'Move project', loc), locale: loc }
      );
      return;
    }
    const libraryState = store.getState().library || ctx.storage.loadLibrary();
    const otherRooms = (libraryState.entries || []).filter((e) => e.id !== sessionId);
    if (otherRooms.length === 0) {
      await alertDialog(
        uiText(
          'Não há outro cômodo cadastrado para receber este projeto. Crie primeiro o cômodo de destino.',
          'There is no other room available to receive this project. Create the destination room first.',
          loc
        ),
        { title: uiText('Mover projeto', 'Move project', loc), locale: loc }
      );
      return;
    }
    const live = getSession();
    const session = live?.id === sessionId ? live : ctx.storage.loadSessionById(sessionId);
    if (!session) return;
    const mCount = countSurveyProjectMeasures(session, projectId).measureCount;
    const res = await formDialog(
      buildMoveSurveyProjectDialogSpec(currentName, otherRooms, mCount, loc)
    );
    if (!res) return;
    if (api.prepareLeaveMeasure?.().blocked) return;
    intakeDraft.persistIntakeDraftNow();
    const moved = await library.moveProjectBetweenRooms(
      sessionId,
      String(res.targetSessionId),
      projectId,
      {
        confirmedWithMeasures: mCount === 0 || res.confirmMeasures === true,
      }
    );
    if (!moved?.ok) {
      showLibraryMsg('error', moved?.error || t('library.msg.saveFailed', loc));
      return;
    }
    markSyncPendingIfConfigured();
    api.renderIntake?.();
    api.updateAppChrome?.();
    renderLibraryPanel();
    const destRoom = otherRooms.find((r) => r.id === String(res.targetSessionId));
    showLibraryMsg(
      'success',
      uiText(
        `Projeto “${currentName}” movido para “${destRoom?.title || 'destino'}”.`,
        `Project “${currentName}” moved to “${destRoom?.title || 'destination'}”.`,
        loc
      )
    );
  }

  /**
   * Exportar um único projeto de coleta individualmente (§4.3).
   * @param {string|null} sessionId
   * @param {string|null} projectId
   */
  async function onExportSingleSurveyProject(sessionId, projectId) {
    if (!sessionId || !projectId) return;
    const loc = locale();
    const sess =
      getSession()?.id === sessionId ? getSession() : ctx.storage.loadSessionById(sessionId);
    if (!sess) {
      showLibraryMsg('error', tr('Cômodo não encontrado.'));
      return;
    }
    const proj = listSurveyProjects(sess, { includeArchived: true }).find(
      (r) => r.id === projectId
    );
    if (!proj) return;
    const scoped = scopeSessionToProjectForExport(sess, proj);
    const report = exportHumanReport(scoped, measureStepsForSession(scoped));
    const env = formatHierarchyReportEnvelope('survey', {
      title: proj.name,
      workName: sess.workName,
      roomName: sess.roomName || sessionId,
      body: report,
      loc,
    });
    const dl = await downloadTextReport(env.content, env.fileName);
    if (!dl.ok) {
      if (!dl.cancelled)
        showLibraryMsg('error', dl.error || t('library.msg.projectExportFail', loc));
      return;
    }
    showLibraryMsg(
      'success',
      uiText(`Projeto “${proj.name}” exportado.`, `Project “${proj.name}” exported.`, loc)
    );
  }

  /**
   * Excluir projeto de coleta com confirmação proporcional e tombstone sincronizável (§4.3, §5.1).
   * @param {string|null} sessionId
   * @param {string|null} projectId
   * @param {string} projectName
   */
  async function onDeleteSurveyProject(sessionId, projectId, projectName) {
    if (!sessionId || !projectId) return;
    const loc = locale();
    const live = getSession();
    const session = live?.id === sessionId ? live : ctx.storage.loadSessionById(sessionId);
    if (!session) return;
    const mCount = countSurveyProjectMeasures(session, projectId).measureCount;
    const delSpec = buildDeleteSurveyProjectConfirmSpec(projectId, projectName, mCount, loc);
    if (!(await confirmDialog(delSpec.message, delSpec.options))) {
      return;
    }
    pushSessionSnapshot(session, { reason: 'before_delete_survey_project' });
    writeRoomProject(sessionId, (s) => deleteSurveyProject(s, projectId));
    markSyncPendingIfConfigured();
    api.updateAppChrome?.();
    showLibraryMsg(
      'success',
      uiText(`Projeto “${projectName}” excluído.`, `Project “${projectName}” deleted.`, loc)
    );
  }

  /**
   * Preenche selects de obra (intake + diálogo de novo cômodo).
   * @param {string|null|undefined} selectedId
   */
  function fillProjectSelects(selectedId) {
    const libraryState = store.getState().library || ctx.storage.loadLibrary();
    const projects = listProjects(libraryState);
    const selId = typeof selectedId === 'string' ? selectedId : '';
    for (const selectId of ['intake-project-select', 'new-env-project']) {
      const sel = /** @type {HTMLSelectElement|null} */ ($(selectId));
      if (!sel) continue;
      const prev = sel.value;
      sel.innerHTML = '';
      const optNone = document.createElement('option');
      optNone.value = '';
      optNone.textContent = tr('Avulso (sem obra)');
      sel.appendChild(optNone);
      for (const p of projects) {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.name;
        sel.appendChild(opt);
      }
      const pending = pendingNewProject;
      if (pending && !projects.some((p) => p.id === pending.id)) {
        const opt = document.createElement('option');
        opt.value = pending.id;
        opt.textContent = pending.name;
        sel.appendChild(opt);
      }
      const want = typeof selectedId === 'string' ? selId : prev || pendingNewProject?.id || '';
      if (want && [...sel.options].some((o) => o.value === want)) sel.value = want;
      else sel.value = '';
    }
    const intakeSelect = /** @type {HTMLSelectElement|null} */ ($('intake-project-select'));
    renderScopeWorkChips(projects, intakeSelect?.value || '');
  }

  /**
   * Obras recentes em toque único. O select fica só como espelho do valor.
   * @param {Array<{ id: string, name: string }>} projects
   * @param {string} selectedId
   */
  function renderScopeWorkChips(projects, selectedId) {
    const host = $('scope-work-chips');
    if (!host) return;
    host.replaceChildren();
    const chosen = selectedId || '';
    const addChip = (id, name) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'scope-choice scope-work-chip';
      btn.textContent = name;
      btn.dataset.workId = id;
      btn.setAttribute('aria-pressed', String(chosen === id));
      btn.addEventListener('click', () => {
        const sel = /** @type {HTMLSelectElement|null} */ ($('intake-project-select'));
        if (!sel) return;
        sel.value = id;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        host.querySelectorAll('.scope-work-chip').forEach((chip) => {
          const button = /** @type {HTMLButtonElement} */ (chip);
          button.setAttribute('aria-pressed', String(button.dataset.workId === id));
        });
      });
      host.appendChild(btn);
    };
    addChip('', tr('Avulso'));
    for (const project of projects) addChip(project.id, project.name);
    const pending = pendingNewProject;
    if (pending && !projects.some((project) => project.id === pending.id)) {
      addChip(pending.id, pending.name);
    }
  }

  /**
   * Obra do cômodo ativo (índice da biblioteca).
   * @returns {{ id: string|null, name: string }}
   */
  function activeProjectMeta() {
    const libraryState = store.getState().library || ctx.storage.loadLibrary();
    const activeId = libraryState.activeId || getSession()?.id;
    const entry = (libraryState.entries || []).find((e) => e.id === activeId);
    if (entry?.projectId) {
      return {
        id: entry.projectId,
        name: String(entry.projectName || entry.projectId).trim() || tr('Obra'),
      };
    }
    return { id: null, name: tr('Avulso') };
  }

  /**
   * Vincula abertura/teclado padronizados para todos os menus "⋯" dentro de `root`.
   * @param {HTMLElement} root
   */
  function wireContextMenus(root) {
    root.querySelectorAll('.library-card-menu').forEach((container) => {
      const btnEl = /** @type {HTMLButtonElement|null} */ (
        container.querySelector('.library-card-menu-btn')
      );
      const menuEl = /** @type {HTMLElement|null} */ (
        container.querySelector('.library-card-menu-list')
      );
      if (!btnEl || !menuEl) return;
      const btn = btnEl;
      const menu = menuEl;
      const items = /** @type {HTMLButtonElement[]} */ (
        Array.from(menu.querySelectorAll('[role="menuitem"]'))
      );
      function openMenu(index = 0) {
        closeAllLibraryCardMenus();
        menu.classList.remove('hidden', 'drop-up');
        menu.removeAttribute('hidden');
        if (typeof window !== 'undefined' && window.innerWidth >= 600) {
          const rect = btn.getBoundingClientRect();
          const menuH = menu.offsetHeight || 300;
          if (rect.bottom + menuH + 16 > window.innerHeight && rect.top > menuH + 16) {
            menu.classList.add('drop-up');
          }
        }
        btn.setAttribute('aria-expanded', 'true');
        document.body?.classList?.add('has-open-context-menu');
        items[index]?.focus();
      }
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const willOpen = menu.classList.contains('hidden');
        closeAllLibraryCardMenus();
        if (willOpen) openMenu();
      });
      container.addEventListener('keydown', (ev) => {
        const key = /** @type {KeyboardEvent} */ (ev).key;
        const expanded = btn.getAttribute('aria-expanded') === 'true';
        if (key === 'Escape' && expanded) {
          ev.preventDefault();
          ev.stopPropagation();
          closeAllLibraryCardMenus();
          btn.focus();
        } else if (key === 'Tab' && expanded) {
          closeAllLibraryCardMenus();
          btn.focus();
        } else if (key === 'ArrowDown' || key === 'ArrowUp') {
          ev.preventDefault();
          const index = items.indexOf(/** @type {HTMLButtonElement} */ (document.activeElement));
          if (!expanded || index < 0) {
            openMenu(key === 'ArrowUp' ? items.length - 1 : 0);
          } else {
            const delta = key === 'ArrowDown' ? 1 : -1;
            items[(index + delta + items.length) % items.length]?.focus();
          }
        } else if (expanded && (key === 'Home' || key === 'End')) {
          ev.preventDefault();
          items[key === 'Home' ? 0 : items.length - 1]?.focus();
        }
      });
      menu.addEventListener(
        'click',
        () => {
          closeAllLibraryCardMenus();
          btn.focus();
        },
        true
      );
    });
  }

  /**
   * Cartão de Cômodo (sem contagem de pontos, sem "início", sem "editado agora", sem ícone de câmera).
   * @param {import('../../domain/sessionLibrary.js').LibraryEntry} e
   * @param {string|null} activeId
   * @param {string|undefined} loc
   * @param {{ showWorkBadge?: boolean }} [cardOpts]
   */
  function renderRoomCardHtml(e, activeId, loc, cardOpts = {}) {
    const active = e.id === activeId;
    const menuId = html`library-actions-${encodeURIComponent(e.id)}`;
    const menuButtonId = html`${menuId}-trigger`;
    const profileLabel = profileLabelForEntry(e, loc);
    const surveyRows = surveyRowsForEntry(e);
    const projectCount = surveyRows.filter((row) => !row.archived).length;
    const countText = `${projectCount} ${uiText(projectCount === 1 ? 'projeto de coleta' : 'projetos de coleta', projectCount === 1 ? 'survey project' : 'survey projects', loc)}`;
    const workPrefix = cardOpts.showWorkBadge
      ? html`<span class="library-card-work-pill"
          >${escapeHtml(e.projectName || tr('Avulso'))}</span
        >`
      : '';
    const archivedPill = e.archived
      ? html`<span class="library-survey-status" data-status="archived"
          ><span aria-hidden="true">▣</span>
          ${escapeHtml(uiText('Arquivado', 'Archived', loc))}</span
        >`
      : '';
    return html`<div
      class="library-card${active ? ' active' : ''}${e.archived ? ' is-archived' : ''}"
      data-id="${escapeHtml(e.id)}"
    >
      <div class="library-card-row">
        <button
          type="button"
          class="library-card-nav library-open-room library-open"
          data-id="${escapeHtml(e.id)}"
          data-work-id="${escapeHtml(e.projectId || '')}"
          aria-label="${escapeHtml(uiText(`Abrir projetos de ${e.title}`, `Open projects of ${e.title}`, loc))}"
        >
          <span class="library-card-icon" aria-hidden="true">${ICON.room}</span>
          <span class="library-card-text">
            <span class="library-card-identity">
              <span class="library-entity-label">${escapeHtml(locationLabelForEntry(e))}</span>
              ${workPrefix}
            </span>
            <strong class="library-card-title">${escapeHtml(e.title)}</strong>
            <span class="library-card-meta">
              <span class="library-card-profile">${escapeHtml(profileLabel)}</span>
              <span class="library-card-dot" aria-hidden="true">·</span>
              <span>${escapeHtml(countText)}</span>
            </span>
          </span>
          <span class="library-card-chevron" aria-hidden="true">${ICON.chevron}</span>
        </button>
        <div class="library-card-actions">
          ${active ? html`<span class="entity-open-pill"><span aria-hidden="true">●</span> ${escapeHtml(uiText('Aberto', 'Open', loc))}</span>` : ''}
          ${archivedPill} ${renderRoomContextMenuHtml(e, menuId, menuButtonId, loc, escapeHtml)}
        </div>
      </div>
    </div>`;
  }

  function renderWorkCardHtml(g, activeEntry, workCatalogMap, loc) {
    return renderWorkCardView(g, activeEntry, workCatalogMap, loc, escapeHtml);
  }

  function renderSurveyProjectCardHtml(entry, row, isOpenHere, loc) {
    return renderSurveyProjectCardView(entry, row, isOpenHere, loc, escapeHtml);
  }

  /**
   * Sincroniza cabeçalho, breadcrumb e ação primária contextual da Home.
   */
  function syncHomeChrome(libraryState, loc) {
    const heading = $('home-heading');
    const kicker = $('home-kicker');
    const breadcrumb = $('home-breadcrumb');
    const backBtn = $('btn-home-back');
    const btnNewWork = $('btn-new-project');
    const btnNewRoom = $('btn-new-environment');
    let btnNewSurvey = $('btn-new-survey-project-here');
    const actionsBar = $('home-primary-actions');

    if (!btnNewSurvey && actionsBar) {
      const created = document.createElement('button');
      created.type = 'button';
      created.id = 'btn-new-survey-project-here';
      created.className = 'btn-with-icon hidden';
      created.hidden = true;
      created.innerHTML = `${ICON.plus}<span>${escapeHtml(uiText('Novo projeto', 'New project', loc))}</span>`;
      created.addEventListener('click', () => {
        if (homeNav.roomId) void onCreateSurveyProjectModal(homeNav.roomId);
      });
      actionsBar.appendChild(created);
      btnNewSurvey = created;
    } else if (btnNewSurvey) {
      const span = btnNewSurvey.querySelector('span');
      if (span) span.textContent = uiText('Novo projeto', 'New project', loc);
    }

    const works = libraryState.projects || [];
    const entries = libraryState.entries || [];
    const wid = homeNav.workId ?? '';
    const workName = wid
      ? works.find((w) => w.id === wid)?.name ||
        entries.find((e) => e.projectId === wid)?.projectName ||
        wid
      : tr('Avulsos (sem obra)');
    const roomEntry = homeNav.roomId ? entries.find((e) => e.id === homeNav.roomId) : null;

    const desc = computeHomeChromeDescriptor({
      level: homeNav.level,
      wid,
      workName,
      roomTitle: roomEntry?.title || tr('Cômodo'),
      roomLocationLabel: roomEntry ? locationLabelForEntry(roomEntry) : tr('Cômodo'),
      loc,
      escapeHtml,
    });
    if (heading) heading.textContent = desc.heading;
    if (kicker) {
      kicker.textContent = desc.kicker;
      kicker.hidden = !desc.kicker;
      kicker.classList.toggle('hidden', !desc.kicker);
    }
    if (backBtn) backBtn.textContent = desc.backLabel;
    if (breadcrumb) {
      breadcrumb.innerHTML = desc.breadcrumbHtml;
      breadcrumb.hidden = !desc.breadcrumbHtml;
      breadcrumb.classList.toggle('hidden', !desc.breadcrumbHtml);
    }
    if (btnNewWork) {
      btnNewWork.hidden = !desc.showNewWork;
      btnNewWork.classList.toggle('hidden', !desc.showNewWork);
      btnNewWork.classList.remove('secondary');
    }
    if (btnNewRoom) {
      btnNewRoom.hidden = !desc.showNewRoom;
      btnNewRoom.classList.toggle('hidden', !desc.showNewRoom);
      btnNewRoom.classList.toggle('secondary', desc.newRoomSecondary);
    }
    if (btnNewSurvey) {
      btnNewSurvey.hidden = !desc.showNewSurvey;
      btnNewSurvey.classList.toggle('hidden', !desc.showNewSurvey);
      btnNewSurvey.classList.remove('secondary');
    }

    breadcrumb?.querySelectorAll('[data-nav-level]').forEach((el) => {
      el.addEventListener('click', () => {
        const lvl = el.getAttribute('data-nav-level');
        if (lvl === 'works') setHomeRoute({ level: 'works', workId: null, roomId: null });
        else if (lvl === 'rooms')
          setHomeRoute({
            level: 'rooms',
            workId: el.getAttribute('data-work-id') || '',
            roomId: null,
          });
      });
    });
  }

  function renderLibraryPanel() {
    const list = $('library-list');
    const meta = $('library-meta');
    if (!list) return;
    const focusedMenuId = list.contains(document.activeElement)
      ? document.activeElement?.closest('.library-card-menu')?.querySelector('button')?.id
      : null;
    function restoreMenuFocus() {
      if (!focusedMenuId) return;
      const target = $(focusedMenuId) || list?.querySelector('button');
      target?.focus({ preventScroll: true });
    }
    store.setState({ library: ctx.storage.loadLibrary() });
    const libraryState = store.getState().library;
    normalizeHomeNav(libraryState);
    const entries = libraryState.entries || [];
    const worksCatalog = libraryState.projects || [];
    const workCatalogMap = new Map(worksCatalog.map((w) => [w.id, w]));
    const loc = locale();
    const active = entries.find((e) => e.id === libraryState.activeId) || null;

    syncHomeChrome(libraryState, loc);
    updateOperationalSyncIndicator();
    fillProjectSelects(
      homeNav.level === 'rooms' ? (homeNav.workId ?? '') : active?.projectId || null
    );
    renderRecoveryCenter();

    const includeArchived =
      /** @type {HTMLSelectElement|null} */ ($('library-status-filter'))?.value === 'archived';
    const statusFilter =
      /** @type {HTMLSelectElement|null} */ ($('library-status-filter'))?.value || 'all';
    const searchQuery = String(
      /** @type {HTMLInputElement|null} */ ($('library-search'))?.value || ''
    )
      .trim()
      .toLowerCase();

    if (entries.length === 0 && worksCatalog.length === 0) {
      if (meta) meta.textContent = t('library.meta.empty', loc);
      list.innerHTML = renderHierarchyEmptyStateHtml('welcome', loc, escapeHtml);
      restoreMenuFocus();
      return;
    }

    const roomMatchesFilter = (e) => {
      if (!includeArchived && e.archived) return false;
      if (statusFilter === 'completed') {
        const rows = surveyRowsForEntry(e).filter((r) => !r.archived);
        if (rows.length > 0) return rows.every((r) => r.status === 'completed');
        return e.stage === 'review' && (e.measureCount || 0) > 0;
      }
      if (statusFilter === 'in_progress') {
        const rows = surveyRowsForEntry(e).filter((r) => !r.archived);
        if (rows.length > 0) return rows.some((r) => r.status !== 'completed');
        return e.stage !== 'intake' || (e.measureCount || 0) > 0 || Boolean(e.hasPhoto);
      }
      return true;
    };

    if (homeNav.level === 'works') {
      const visibleEntries = entries.filter(roomMatchesFilter);
      const allGroups = groupEntriesByProject(visibleEntries, {
        noProjectLabel: tr('Avulsos (sem obra)'),
        projects: worksCatalog,
        includeArchivedWorks: includeArchived,
      });
      const orderedGroups = [
        ...allGroups.filter((g) => g.projectId),
        ...allGroups.filter((g) => !g.projectId),
      ].filter((g) => {
        if (!searchQuery) return true;
        const gName = (g.projectName || '').toLowerCase();
        if (gName.includes(searchQuery)) return true;
        return g.entries.some((e) => {
          const projs = surveyRowsForEntry(e)
            .map((p) => p.name)
            .join(' ');
          return `${e.title || ''} ${projs}`.toLowerCase().includes(searchQuery);
        });
      });

      const namedCount = orderedGroups.filter((g) => g.projectId).length;
      const looseEntryCount = orderedGroups
        .filter((g) => !g.projectId)
        .reduce((acc, g) => acc + g.entries.length, 0);
      if (meta) {
        meta.textContent =
          uiText(
            `${namedCount} ${namedCount === 1 ? 'obra' : 'obras'}`,
            `${namedCount} ${namedCount === 1 ? 'property' : 'properties'}`,
            loc
          ) +
          (looseEntryCount > 0
            ? uiText(
                ` · ${looseEntryCount} ${looseEntryCount === 1 ? 'cômodo avulso' : 'cômodos avulsos'}`,
                ` · ${looseEntryCount} standalone ${looseEntryCount === 1 ? 'room' : 'rooms'}`,
                loc
              )
            : '');
      }

      const matchingRoomsOnSearch = searchQuery
        ? visibleEntries.filter((e) => {
            const projs = surveyRowsForEntry(e)
              .map((p) => p.name)
              .join(' ');
            return `${e.title || ''} ${e.projectName || ''} ${projs}`
              .toLowerCase()
              .includes(searchQuery);
          })
        : [];

      const worksHtml = orderedGroups
        .map((g) => renderWorkCardHtml(g, active, workCatalogMap, loc))
        .join('');
      const searchRoomsHtml =
        matchingRoomsOnSearch.length > 0
          ? html`<div class="library-search-rooms-section">
              <h3 class="library-section-subhead">
                ${escapeHtml(uiText('Cômodos encontrados', 'Matching rooms', loc))}
              </h3>
              <div class="library-room-grid">
                ${matchingRoomsOnSearch
                  .map((e) =>
                    renderRoomCardHtml(e, libraryState.activeId, loc, { showWorkBadge: true })
                  )
                  .join('')}
              </div>
            </div>`
          : '';

      list.innerHTML =
        worksHtml || searchRoomsHtml
          ? `${worksHtml}${searchRoomsHtml}`
          : renderHierarchyEmptyStateHtml('no_works_match', loc, escapeHtml);
    } else if (homeNav.level === 'rooms') {
      const wid = homeNav.workId ?? '';
      const workEntries = entries
        .filter((e) => (wid ? e.projectId === wid : !e.projectId))
        .filter(roomMatchesFilter)
        .filter((e) => {
          if (!searchQuery) return true;
          const projs = surveyRowsForEntry(e)
            .map((p) => p.name)
            .join(' ');
          return `${e.title || ''} ${projs}`.toLowerCase().includes(searchQuery);
        });

      if (meta) {
        meta.textContent = uiText(
          `${workEntries.length} ${workEntries.length === 1 ? 'cômodo' : 'cômodos'}`,
          `${workEntries.length} ${workEntries.length === 1 ? 'room' : 'rooms'}`,
          loc
        );
      }

      if (workEntries.length === 0) {
        list.innerHTML = renderHierarchyEmptyStateHtml(
          searchQuery ? 'no_rooms_match' : 'empty_work',
          loc,
          escapeHtml
        );
      } else {
        list.innerHTML = html`<div class="library-room-grid">
          ${workEntries.map((e) => renderRoomCardHtml(e, libraryState.activeId, loc)).join('')}
        </div>`;
      }
    } else {
      const roomEntry = entries.find((e) => e.id === homeNav.roomId);
      if (!roomEntry) {
        homeNav = { level: 'works', workId: null, roomId: null };
        renderLibraryPanel();
        return;
      }
      const allRows = surveyRowsForEntry(roomEntry);
      const visibleRows = allRows
        .filter((row) => (includeArchived ? true : !row.archived))
        .filter((row) => {
          if (statusFilter === 'completed') return row.status === 'completed';
          if (statusFilter === 'in_progress') return row.status !== 'completed' && !row.archived;
          return true;
        })
        .filter((row) => {
          if (!searchQuery) return true;
          return `${row.name || ''} ${PROJECT_KINDS[row.kind] || ''}`
            .toLowerCase()
            .includes(searchQuery);
        });

      const liveSession = getSession();
      const activeProjId =
        liveSession?.id === roomEntry.id && isRealSurveyProject(liveSession)
          ? activeSurveyProject(liveSession).id
          : null;

      if (meta) {
        meta.textContent = `${profileLabelForEntry(roomEntry, loc)} · ${uiText(
          `${visibleRows.length} ${visibleRows.length === 1 ? 'projeto de coleta' : 'projetos de coleta'}`,
          `${visibleRows.length} ${visibleRows.length === 1 ? 'survey project' : 'survey projects'}`,
          loc
        )}`;
      }

      if (visibleRows.length === 0) {
        list.innerHTML = renderHierarchyEmptyStateHtml('empty_room', loc, escapeHtml);
      } else {
        list.innerHTML = html`<ul
          class="library-survey-projects"
          aria-label="${escapeHtml(uiText('Projetos de', 'Projects at', loc))} ${escapeHtml(roomEntry.title)}"
        >
          ${visibleRows
            .map((row) => renderSurveyProjectCardHtml(roomEntry, row, activeProjId === row.id, loc))
            .join('')}
        </ul>`;
      }
    }

    wireContextMenus(list);

    list.querySelectorAll('.library-open-work').forEach((btn) => {
      btn.addEventListener('click', () => {
        const wid = btn.getAttribute('data-work-id') ?? '';
        setHomeRoute({ level: 'rooms', workId: wid, roomId: null });
      });
    });
    list.querySelectorAll('.library-open-room').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rid = btn.getAttribute('data-id') || '';
        const wid = btn.getAttribute('data-work-id') ?? '';
        if (rid) setHomeRoute({ level: 'projects', workId: wid, roomId: rid });
      });
    });
    list.querySelectorAll('.library-add-room-to-project').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.getAttribute('data-project-id') || '';
        const pname = btn.getAttribute('data-project-name') || '';
        if (pid) {
          setPendingDraft({ id: pid, name: pname });
          api.openNewEnvironmentDialog?.({ projectId: pid, projectName: pname });
        }
      });
    });
    list.querySelectorAll('.library-add-room-loose').forEach((btn) => {
      btn.addEventListener('click', () => {
        setPendingDraft(null);
        api.openNewEnvironmentDialog?.({ projectId: '' });
      });
    });
    list.querySelectorAll('.library-rename-project').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.getAttribute('data-project-id');
        const pname = btn.getAttribute('data-project-name') || '';
        if (pid) void onRenameProject(pid, pname);
      });
    });
    list.querySelectorAll('.library-archive-work').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.getAttribute('data-project-id');
        const pname = btn.getAttribute('data-project-name') || '';
        const curArch = btn.getAttribute('data-archived') === '1';
        if (pid) onArchiveWork(pid, pname, !curArch);
      });
    });
    list.querySelectorAll('.library-delete-project').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.getAttribute('data-project-id');
        const pname = btn.getAttribute('data-project-name') || 'obra';
        if (pid) void onDeleteWork(pid, pname);
      });
    });
    list.querySelectorAll('.library-export-project').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.getAttribute('data-project-id');
        const pname = btn.getAttribute('data-project-name') || '';
        if (pid) void onExportProject(pid, pname);
      });
    });
    list.querySelectorAll('.library-rename').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        if (id) void onEditRoom(id);
      });
    });
    list.querySelectorAll('.library-move-project').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        if (id) void onMoveToProject(id);
      });
    });
    list.querySelectorAll('.library-export-room').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        if (id) void onExportRoom(id);
      });
    });
    list.querySelectorAll('.library-archive-room').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        const curArch = btn.getAttribute('data-archived') === '1';
        if (id) onArchiveRoom(id, !curArch);
      });
    });
    list.querySelectorAll('.library-del').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        if (id) void onDeleteRoom(id);
      });
    });
    list.querySelectorAll('.library-open-survey').forEach((btn) => {
      btn.addEventListener('click', () => {
        openRoomOnProject(btn.getAttribute('data-session-id'), btn.getAttribute('data-project-id'));
      });
    });
    list.querySelectorAll('.library-edit-survey-scope').forEach((btn) => {
      btn.addEventListener('click', () => {
        openRoomOnProject(
          btn.getAttribute('data-session-id'),
          btn.getAttribute('data-project-id'),
          { forceStage: 'intake' }
        );
      });
    });
    list.querySelectorAll('.library-rename-survey').forEach((btn) => {
      btn.addEventListener('click', () => {
        void onRenameSurveyProject(
          btn.getAttribute('data-session-id'),
          btn.getAttribute('data-project-id'),
          btn.getAttribute('data-project-name') || ''
        );
      });
    });
    list.querySelectorAll('.library-duplicate-survey').forEach((btn) => {
      btn.addEventListener('click', () => {
        void onDuplicateSurveyProjectModal(
          btn.getAttribute('data-session-id'),
          btn.getAttribute('data-project-id'),
          btn.getAttribute('data-project-name') || 'Projeto'
        );
      });
    });
    list.querySelectorAll('.library-move-survey').forEach((btn) => {
      btn.addEventListener('click', () => {
        void onMoveSurveyProjectModal(
          btn.getAttribute('data-session-id'),
          btn.getAttribute('data-project-id'),
          btn.getAttribute('data-project-name') || 'Projeto'
        );
      });
    });
    list.querySelectorAll('.library-export-survey').forEach((btn) => {
      btn.addEventListener('click', () => {
        void onExportSingleSurveyProject(
          btn.getAttribute('data-session-id'),
          btn.getAttribute('data-project-id')
        );
      });
    });
    list.querySelectorAll('.library-archive-survey').forEach((btn) => {
      btn.addEventListener('click', () => {
        archiveRoomProject(
          btn.getAttribute('data-session-id'),
          btn.getAttribute('data-project-id'),
          btn.getAttribute('data-project-name') || 'projeto'
        );
      });
    });
    list.querySelectorAll('.library-whole-archive-info').forEach((btn) => {
      btn.addEventListener('click', () => {
        void alertDialog(
          uiText(
            'O “Levantamento completo” guarda a geometria geral compartilhada deste cômodo (paredes, diagonais e pé-direito de referência), por isso não é arquivado separadamente do cômodo.\n\nVocê pode concluí-lo, reabri-lo, arquivar o cômodo inteiro ou, se desejar limpar suas medidas gerais, usar “Excluir projeto…”.',
            'The “Full survey” stores the shared geometry of this room (walls, diagonals and reference ceiling height), so it is not archived separately from the room.\n\nYou can complete it, reopen it, archive the room itself, or use “Delete project…” to clear its general measurements.',
            loc
          ),
          {
            title: uiText('Levantamento completo do cômodo', 'Room full survey', loc),
            locale: loc,
          }
        );
      });
    });
    list.querySelectorAll('.library-restore-survey').forEach((btn) => {
      btn.addEventListener('click', () => {
        restoreRoomProject(
          btn.getAttribute('data-session-id'),
          btn.getAttribute('data-project-id')
        );
      });
    });
    list.querySelectorAll('.library-delete-survey').forEach((btn) => {
      btn.addEventListener('click', () => {
        void onDeleteSurveyProject(
          btn.getAttribute('data-session-id'),
          btn.getAttribute('data-project-id'),
          btn.getAttribute('data-project-name') || 'Projeto'
        );
      });
    });
    const lifecycleActions = /** @type {Array<[string, typeof completeSurveyProject]>} */ ([
      ['.library-complete-survey', completeSurveyProject],
      ['.library-reopen-survey', reopenSurveyProject],
    ]);
    for (const [selector, change] of lifecycleActions) {
      list.querySelectorAll(selector).forEach((btn) =>
        btn.addEventListener('click', () => {
          const sessionId = btn.getAttribute('data-session-id');
          const projectId = btn.getAttribute('data-project-id');
          if (sessionId && projectId) {
            writeRoomProject(sessionId, (session) => change(session, projectId));
            markSyncPendingIfConfigured();
          }
        })
      );
    }
    list.querySelectorAll('.library-add-survey').forEach((btn) => {
      btn.addEventListener('click', () => {
        void onCreateSurveyProjectModal(btn.getAttribute('data-session-id'));
      });
    });
    restoreMenuFocus();
  }

  /**
   * @param {string|null} sessionId
   * @param {string|null} projectId
   * @param {{ forceStage?: 'intake'|'guided_measure'|'review' }} [openOpts]
   */
  function openRoomOnProject(sessionId, projectId, openOpts = {}) {
    if (!sessionId || !projectId) return;
    if (api.prepareLeaveMeasure?.().blocked) return;
    if (intakeDraft.persistIntakeDraftNow()?.ok === false) return;
    const live = getSession();
    const session = live?.id === sessionId ? live : ctx.storage.loadSessionById(sessionId);
    if (!session) {
      showLibraryMsg('error', 'Cômodo não encontrado.');
      return;
    }
    const row = (session.surveyProjects || []).find((p) => p.id === projectId);
    if (row) {
      try {
        let next = session;
        if (row.archived) next = restoreSurveyProject(next, projectId);
        if (next.activeProjectId !== projectId) next = selectSurveyProject(next, projectId);
        if (openOpts.forceStage) next = { ...next, stage: openOpts.forceStage };
        if (live?.id === sessionId) {
          const previous = store.getState();
          store.setState({
            session: next,
            stepIndex: 0,
            guideListSubview: 'menu',
            proPendingAction: null,
            proActiveCreationQueue: null,
          });
          const saved = api.persist();
          if (!saved?.ok) {
            store.setState(previous);
            showStorageError(saved?.error || 'Não foi possível salvar.');
            return;
          }
          closePhotoAnnotator();
        } else {
          const saved = ctx.storage.upsertSessionInLibrary(next);
          if (!saved.ok) {
            showStorageError(saved.error || 'Não foi possível salvar.');
            return;
          }
          const opened = library.openLibrarySession(sessionId);
          if (!opened.ok) {
            showStorageError(opened.error);
            return;
          }
          closePhotoAnnotator();
          api.resetIllustratedReportState?.();
        }
      } catch (e) {
        showLibraryMsg(
          'error',
          e instanceof Error ? e.message : 'Não foi possível abrir o projeto.'
        );
        return;
      }
    } else {
      showLibraryMsg('error', 'Não foi possível abrir o projeto.');
      return;
    }
    api.renderIntake();
    api.closeHomeView();
    renderLibraryPanel();
  }

  /**
   * @param {string|null} sessionId
   * @param {string|null} projectId
   * @param {string} name
   */
  async function archiveRoomProject(sessionId, projectId, name) {
    if (!sessionId || !projectId) return;
    if (
      !(await confirmDialog(
        uiText(
          `Arquivar “${name}”? O cômodo, a obra e os outros projetos permanecem. As medidas deste projeto ficam guardadas.`,
          `Archive “${name}”? The room, property and other projects are kept. This project's measurements remain stored.`,
          locale()
        )
      ))
    ) {
      return;
    }
    writeRoomProject(sessionId, (session) => archiveSurveyProject(session, projectId));
    markSyncPendingIfConfigured();
  }

  /**
   * @param {string|null} sessionId
   * @param {string|null} projectId
   */
  function restoreRoomProject(sessionId, projectId) {
    if (!sessionId || !projectId) return;
    writeRoomProject(sessionId, (session) => restoreSurveyProject(session, projectId));
    markSyncPendingIfConfigured();
  }

  /**
   * @param {string} sessionId
   * @param {(session: import('../../domain/session.js').Session) => import('../../domain/session.js').Session} change
   */
  function writeRoomProject(sessionId, change) {
    if (api.prepareLeaveMeasure?.().blocked) return;
    if (intakeDraft.persistIntakeDraftNow()?.ok === false) return;
    const live = getSession();
    const session = live?.id === sessionId ? live : ctx.storage.loadSessionById(sessionId);
    if (!session) {
      showLibraryMsg('error', 'Cômodo não encontrado.');
      return;
    }
    let next;
    try {
      next = change(session);
    } catch (e) {
      showLibraryMsg(
        'error',
        e instanceof Error ? e.message : 'Não foi possível atualizar o projeto.'
      );
      return;
    }
    if (live?.id === sessionId) {
      const previous = store.getState();
      const switched = next.activeProjectId !== live.activeProjectId;
      store.setState({
        session: next,
        ...(switched
          ? {
              stepIndex: 0,
              guideListSubview: 'menu',
              proPendingAction: null,
              proActiveCreationQueue: null,
            }
          : {}),
      });
      const saved = api.persist();
      if (!saved?.ok) {
        store.setState(previous);
        showStorageError(saved?.error || 'Não foi possível salvar.');
        return;
      }
      api.renderIntake();
    } else {
      const saved = ctx.storage.upsertSessionInLibrary(next);
      if (!saved.ok) {
        showStorageError(saved.error || 'Não foi possível salvar.');
        return;
      }
      store.setState({ library: ctx.storage.loadLibrary() });
      library.scheduleOnlineSync?.();
    }
    renderLibraryPanel();
    return true;
  }

  function openLibrarySession(id) {
    if (api.prepareLeaveMeasure?.().blocked) return;
    if (intakeDraft.persistIntakeDraftNow()?.ok === false) return;
    if (id && id === getSession()?.id) {
      api.closeHomeView();
      return;
    }
    const r = library.openLibrarySession(id);
    if (!r.ok) {
      showStorageError(r.error);
      return;
    }
    api.resetIllustratedReportState?.();
    // Fecha o anotador de fotos ao trocar de sessão: diferente do lightbox,
    // o overlay do anotador não trava o fundo (inert) enquanto aberto — se
    // ficasse aberto com um onSave pendente e o usuário trocasse de sessão
    // (o fundo continua clicável), "Salvar marcação" gravaria a foto anotada
    // na sessão NOVA em vez da sessão de origem (vazamento entre clientes,
    // achado real da revisão final). Fechar aqui invalida esse onSave.
    closePhotoAnnotator();
    api.renderIntake();
    api.closeHomeView();
    renderLibraryPanel();
    const msg = $('intake-session-msg');
    if (msg) {
      msg.className = 'alert success';
      msg.textContent = t('library.msg.opened', locale(), { title: r.title });
      msg.classList.remove('hidden');
    }
    maybeSuggestExpertMode();
  }

  async function onRestoreSnapshotAsNew(snapshotId) {
    intakeDraft.persistIntakeDraftNow();
    const r = await library.onRestoreSnapshotAsNew(snapshotId);
    if (!r.ok) {
      if (!r.cancelled) showStorageError(r.error);
      return;
    }
    api.resetIllustratedReportState?.();
    // Fecha o anotador de fotos ao trocar de sessão: diferente do lightbox,
    // o overlay do anotador não trava o fundo (inert) enquanto aberto — se
    // ficasse aberto com um onSave pendente e o usuário trocasse de sessão
    // (o fundo continua clicável), "Salvar marcação" gravaria a foto anotada
    // na sessão NOVA em vez da sessão de origem (vazamento entre clientes,
    // achado real da revisão final). Fechar aqui invalida esse onSave.
    closePhotoAnnotator();
    api.renderIntake();
    api.setStageVisibility();
    renderLibraryPanel();
    const msg = $('intake-session-msg');
    if (msg) {
      msg.className = r.partial || r.warning ? 'alert warn' : 'alert success';
      msg.textContent =
        r.partial || r.warning
          ? t('library.msg.partialMedia', locale())
          : t('library.msg.snapshotRestored', locale(), { title: r.title });
      msg.classList.remove('hidden');
    }
  }

  function onReindexLibrary() {
    intakeDraft.persistIntakeDraftNow();
    const loc = locale();
    return confirmThen(
      uiText(
        'Reindexar biblioteca?\n\nCorpos órfãos voltam ao índice; entradas sem corpo são removidas. Um backup do índice é gravado antes.',
        'Reindex library?\n\nOrphan bodies return to the index; entries without a body are removed. The index is backed up first.',
        loc
      ),
      (ok) => {
        if (!ok) return;
        const raw = library.onReindexLibrary({ confirmed: true });
        const applyResult = (r) => {
          if (!r?.ok) {
            if (!r?.cancelled) showStorageError(r?.error);
            return;
          }
          api.renderIntake();
          api.setStageVisibility();
          renderLibraryPanel();
          const msg = $('intake-session-msg');
          if (msg) {
            msg.className = 'alert success';
            msg.textContent = r.message || '';
            msg.classList.remove('hidden');
          }
        };
        if (raw && typeof (/** @type {any} */ (raw).then) === 'function') {
          return /** @type {Promise<any>} */ (raw).then(applyResult);
        }
        applyResult(raw);
      }
    );
  }

  function onStorageSync(ev) {
    const beforeSessionId = getSession()?.id || null;
    const beforeMeasureId =
      store.getState().guideListSubview === 'form'
        ? $('guide-step-view')?.dataset?.measureId || null
        : null;
    const domDrafts =
      beforeMeasureId && typeof api.captureUnsavedDomDrafts === 'function'
        ? api.captureUnsavedDomDrafts()
        : null;
    const activeEl = /** @type {HTMLInputElement|HTMLTextAreaElement|null} */ (
      typeof document !== 'undefined' ? document.activeElement : null
    );
    const activeId = activeEl?.id || '';
    const isEditingMeasureField =
      store.getState().guideListSubview === 'form' &&
      [
        'r1',
        'r2',
        'r3',
        'design-mm',
        'measure-notes',
        'station-mm',
        'plumb-base-height',
        'plumb-position-x',
        'plumb-start-height',
        'plumb-end-height',
      ].includes(activeId);
    const savedActiveVal = isEditingMeasureField ? activeEl?.value : null;
    const savedMeasureId = isEditingMeasureField
      ? activeEl?.dataset?.measureId || $('guide-step-view')?.dataset?.measureId || null
      : null;

    const r = library.onStorageSync(ev);
    if (!r) return;
    if (r.kind === 'same_session') {
      banners.showMultiTabBanner(r.banner);
      if (r.session.stage !== r.prevStage) api.setStageVisibility();
      else if (r.session.stage === 'intake') api.renderIntake();
      else if (r.session.stage === 'guided_measure') {
        api.renderGuideStep();
        const afterMeasureId = $('guide-step-view')?.dataset?.measureId || null;
        if (
          domDrafts &&
          r.session.id === beforeSessionId &&
          beforeMeasureId &&
          afterMeasureId === beforeMeasureId &&
          typeof api.restoreUnsavedDomDrafts === 'function'
        ) {
          api.restoreUnsavedDomDrafts(domDrafts);
        } else if (isEditingMeasureField && typeof savedActiveVal === 'string') {
          const restoredEl = /** @type {HTMLInputElement|HTMLTextAreaElement|null} */ ($(activeId));
          const currentMeasureId =
            restoredEl?.dataset?.measureId || $('guide-step-view')?.dataset?.measureId || null;
          if (restoredEl && (!savedMeasureId || savedMeasureId === currentMeasureId)) {
            restoredEl.value = savedActiveVal;
          }
        }
      } else if (r.session.stage === 'review') api.renderReview();
    } else {
      renderLibraryPanel();
    }
  }

  /**
   * @param {File|null|undefined} file
   * @param {'new'|'replace'|'merge'} [mode]
   */
  async function onImportSessionFile(file, mode = 'new') {
    if (!file) return;
    const r = await library.importSessionFile(file, {
      mode,
      persistIntakeDraftNow: () => intakeDraft.persistIntakeDraftNow(),
    });
    const msg = $('session-file-msg') || $('intake-session-msg') || $('copy-msg');
    const loc = locale();
    if (!r.ok) {
      if (r.cancelled) return;
      if (msg) {
        msg.className = 'alert error';
        msg.textContent = systemError(r.error || t('library.msg.importFail', loc), loc);
        msg.classList.remove('hidden');
      }
      return;
    }
    api.resetIllustratedReportState?.();
    // Fecha o anotador de fotos ao trocar de sessão: diferente do lightbox,
    // o overlay do anotador não trava o fundo (inert) enquanto aberto — se
    // ficasse aberto com um onSave pendente e o usuário trocasse de sessão
    // (o fundo continua clicável), "Salvar marcação" gravaria a foto anotada
    // na sessão NOVA em vez da sessão de origem (vazamento entre clientes,
    // achado real da revisão final). Fechar aqui invalida esse onSave.
    closePhotoAnnotator();
    api.renderIntake();
    api.setStageVisibility();
    if (msg) {
      msg.className = r.partial || r.warning ? 'alert warn' : 'alert success';
      const summary = r.summary || '';
      msg.textContent =
        r.mode === 'merge'
          ? t('library.msg.importMerge', loc, { summary })
          : r.mode === 'replace'
            ? t('library.msg.importReplace', loc, { summary })
            : t('library.msg.importNew', loc);
      if (r.partial || r.warning) msg.textContent += ' ' + t('library.msg.partialMedia', loc);
      msg.classList.remove('hidden');
    }
    renderLibraryPanel();
  }

  /** Mensagem inline da área de backup (Central de recuperação). */
  function showBackupMsg(kind, text) {
    const msg = $('backup-msg');
    if (!msg) return;
    msg.className = kind === 'success' ? 'alert success' : 'alert error';
    msg.textContent = kind === 'success' ? text : systemError(text, locale());
    msg.classList.remove('hidden');
  }

  let backupBusy = false;
  async function onDownloadLibraryBackup() {
    if (backupBusy) return { ok: false, busy: true };
    backupBusy = true;
    const backupBtn = /** @type {HTMLButtonElement|null} */ (
      $('btn-backup-download') || $('btn-download-library-backup')
    );
    if (backupBtn) {
      backupBtn.disabled = true;
      backupBtn.setAttribute('aria-busy', 'true');
    }
    try {
      const includeMedia =
        /** @type {HTMLInputElement|null} */ ($('backup-include-media'))?.checked === true;
      let r = await library.downloadLibraryBackup({ includeMedia });
      if (!r?.ok && r?.partialAvailable) {
        const confirmMsg = uiText(
          `${r.error}\n\nDeseja exportar um backup parcial apenas com os ambientes legíveis? O carimbo de backup completo anterior será mantido.`,
          `${r.error}\n\nDo you want to export a partial backup with only readable rooms? The previous full backup timestamp will be preserved.`,
          locale()
        );
        if (!(await confirmDialog(confirmMsg))) {
          showBackupMsg('error', r.error || 'Falha ao gerar o backup.');
          return r;
        }
        r = await library.downloadLibraryBackup({ includeMedia, allowPartial: true });
      }
      if (!r?.ok) {
        if (r?.cancelled) return r;
        showBackupMsg('error', r?.error || 'Falha ao gerar o backup.');
        return r;
      }
      if (r.partial) {
        showBackupMsg(
          'error',
          r.warning ||
            uiText(
              `Backup parcial com ${r.count} ambiente(s). Ambientes ilegíveis ficaram de fora.`,
              `Partial backup with ${r.count} room(s). Unreadable rooms were omitted.`,
              locale()
            )
        );
        return r;
      }
      setLastBackupAt(new Date().toISOString());
      $('backup-reminder')?.classList.add('hidden');
      showBackupMsg(
        'success',
        uiText(
          `Backup com ${r.count} ambiente(s) baixado${includeMedia ? ' (com fotos)' : ' (sem fotos)'}. Guarde o arquivo fora deste aparelho.`,
          `Backup with ${r.count} room(s) downloaded${includeMedia ? ' (with photos)' : ' (without photos)'}. Keep the file outside this device.`,
          locale()
        )
      );
      return r;
    } finally {
      backupBusy = false;
      if (backupBtn) {
        backupBtn.disabled = false;
        backupBtn.removeAttribute('aria-busy');
      }
    }
  }

  /** @param {File|null|undefined} file */
  async function onRestoreLibraryBackup(file) {
    if (!file) return;
    const r = await library.restoreLibraryBackup(file);
    if (!r.ok) {
      showBackupMsg('error', r.error || 'Falha ao restaurar o backup.');
      return r;
    }
    if (r.background) {
      renderLibraryPanel();
      showBackupMsg(
        'success',
        uiText(
          `${r.restored} ambiente(s) restaurados na biblioteca.`,
          `${r.restored} room(s) restored in the library.`,
          locale()
        )
      );
      return r;
    }
    api.resetIllustratedReportState?.();
    closePhotoAnnotator();
    api.renderIntake();
    api.setStageVisibility();
    renderLibraryPanel();
    const base = uiText(
      `${r.restored} de ${r.total} ambiente(s) restaurados como novos — nada foi sobrescrito.`,
      `${r.restored} of ${r.total} room(s) restored as new — nothing was overwritten.`,
      locale()
    );
    if ((r.photoStripped ?? 0) > 0) {
      // Cota do navegador estourou no meio: os ambientes entraram, mas sem as
      // fotos. Dizer "restaurado" em verde e omitir isso seria enganoso.
      showBackupMsg(
        'error',
        base +
          ' ' +
          uiText(
            `Atenção: em ${r.photoStripped} deles as FOTOS não couberam no espaço do navegador e foram removidas. Libere espaço (apague ambientes antigos) e restaure de novo se precisar das fotos.`,
            `Warning: photos in ${r.photoStripped} room(s) exceeded browser storage and were removed. Free space (delete old rooms) and restore again if you need the photos.`,
            locale()
          )
      );
      return r;
    }
    showBackupMsg('success', base);
    return r;
  }

  async function onDownloadSession(includePhoto = false) {
    const loc = locale();
    if (includePhoto && !(await confirmDialog(t('library.confirm.downloadMedia', loc)))) {
      return;
    }
    const r = await library.downloadSessionFile({ includePhoto });
    return finish(r);
    function finish(r) {
      if (r?.cancelled) return r;
      const msg = $('session-file-msg') || $('intake-session-msg') || $('copy-msg');
      if (!msg) return r;
      msg.className = r?.ok ? 'alert success' : 'alert error';
      msg.textContent = r?.ok
        ? includePhoto
          ? t('library.msg.downloadedMedia', loc)
          : t('library.msg.downloadedSafe', loc)
        : systemError(r?.error || t('library.msg.downloadFail', loc), loc);
      msg.classList.remove('hidden');
      return r;
    }
  }

  /**
   * Abre o diálogo de nome obrigatório (+ chips). Confirmação destrutiva
   * do ambiente atual só depois de um nome válido.
   */
  async function onNewSession() {
    if (typeof api.openNewEnvironmentDialog === 'function') {
      api.openNewEnvironmentDialog();
      return;
    }
    const name = await promptDialog(t('library.prompt.envName', locale()), '');
    if (name == null) return;
    const trimmed = String(name).trim();
    if (!trimmed) {
      showLibraryMsg('error', t('library.msg.envNameRequired', locale()));
      return;
    }
    createNewEnvironmentWithName(trimmed);
  }

  /**
   * Cria sessão nova com nome de cômodo, obra opcional e objetivo do projeto.
   * A coleta é sempre Profissional.
   * @param {string} roomName
   * @param {{
   *   projectId?: string|null,
   *   projectName?: string|null,
   *   projectKind?: string|null,
   *   surveyProjectName?: string|null,
   * }} [projectOpts]
   */
  function createNewEnvironmentWithName(roomName, projectOpts = {}) {
    const trimmed = String(roomName || '').trim();
    if (!trimmed) {
      showLibraryMsg('error', t('library.msg.envNameRequired', locale()));
      return { ok: false, reason: 'name_required' };
    }
    if (api.prepareLeaveMeasure?.().blocked) return { ok: false, reason: 'autosave_blocked' };
    if (intakeDraft.persistIntakeDraftNow()?.ok === false)
      return { ok: false, reason: 'storage_failed' };
    const previous = store.getState();
    const session = getSession();
    const alreadyIndexed = Boolean(
      (previous.library?.entries || []).some((e) => e.id === session?.id)
    );
    const hasCurrentContent = Boolean(
      session &&
      (alreadyIndexed ||
        String(session.roomName || '').trim() ||
        String(session.basicDescription || '').trim() ||
        session.widePhotoDataUrl ||
        (Array.isArray(session.widePhotos) && session.widePhotos.length > 0) ||
        (Array.isArray(session.proSequence) && session.proSequence.length > 0) ||
        Object.keys(session.measures || {}).length > 0)
    );
    if (session?.id && hasCurrentContent) {
      try {
        pushSessionSnapshot(session, { reason: 'before_new_environment' });
      } catch {
        /* ignore */
      }
      const savedCurrent = ctx.storage.saveSessionToLibrary(session);
      if (savedCurrent?.ok === false) {
        showStorageError(savedCurrent.error || 'Não foi possível salvar.');
        return { ok: false, reason: 'storage_failed' };
      }
    }
    const fresh = createSessionWithFirstRunDefaults();
    fresh.settings = {
      ...fresh.settings,
      locale: session?.settings?.locale === 'en-US' ? 'en-US' : 'pt-BR',
    };
    const kindRaw = projectOpts.projectKind;
    const projectKind =
      typeof kindRaw === 'string' && Object.hasOwn(PROJECT_KINDS, kindRaw) ? kindRaw : null;
    let withName = setRoomName(
      {
        ...fresh,
        basicDescription: '',
        guideViewMode: 'pro',
      },
      trimmed
    );
    if (projectKind) {
      withName = beginSurveyProject(
        withName,
        projectKind,
        projectOpts.surveyProjectName || PROJECT_KINDS[projectKind]
      );
      withName = { ...withName, guideViewMode: 'pro' };
    }
    // Levantamento de cômodo ou parede + perfil inerte (ex. essential): sobe
    // em generic para o intake não abrir com 0 pontos fora da planta.
    // Nicho, pia, cortina e persiana medem os campos do próprio projeto.
    const roomLike = !projectKind || projectKind === 'room' || projectKind === 'wall';
    const inferredProfile = roomLike ? inferProfileFromRoomName(trimmed) : null;
    if (inferredProfile && isBuiltinProfileId(inferredProfile)) {
      withName = setSurveyProfile(withName, inferredProfile);
    } else if (roomLike && profileIsInertInPro(withName.surveyScope?.profileId)) {
      withName = setSurveyProfile(withName, 'generic');
    }
    // Work and project identity are committed together with the new location.
    const pid =
      (typeof projectOpts.projectId === 'string' && projectOpts.projectId.trim()) ||
      pendingNewProject?.id ||
      '';
    const pname =
      (typeof projectOpts.projectName === 'string' && projectOpts.projectName.trim()) ||
      pendingNewProject?.name ||
      '';
    withName = { ...withName, workId: pid || null, workName: pid ? pname || pid : '' };
    store.setState({ session: withName, stepIndex: 0, lastStorageError: null });
    const saved = api.persist();
    if (!saved?.ok) {
      store.setState(previous);
      showStorageError(saved?.error || 'Não foi possível salvar.');
      return { ok: false, reason: 'storage_failed' };
    }
    setPendingDraft(null);
    api.resetIllustratedReportState?.();
    closePhotoAnnotator();
    api.renderIntake();
    api.applyCaptureModeToIntake?.('pro');
    api.closeHomeView();
    api.updateAppChrome?.();
    maybeSuggestExpertMode();
    return { ok: true };
  }

  /**
   * Troca a obra do cômodo ativo a partir do select do intake.
   * @param {string} projectId
   * @param {string} [projectName]
   */
  function assignActiveRoomToProject(projectId, projectName) {
    const session = getSession();
    if (!session?.id) return;
    const pid = String(projectId || '').trim();
    if (!pid) {
      store.setState({
        library: ctx.storage.setLibraryEntryProject(session.id, null, null),
      });
    } else {
      const projects = listProjects(store.getState().library || ctx.storage.loadLibrary());
      const known = projects.find((p) => p.id === pid);
      const pname = String(projectName || known?.name || '').trim() || pid;
      store.setState({
        library: ctx.storage.setLibraryEntryProject(session.id, pid, pname),
      });
    }
    const entry = store.getState().library.entries.find((e) => e.id === session.id);
    store.setState({
      session: {
        ...getSession(),
        workId: entry?.projectId || null,
        workName: entry?.projectName || '',
      },
    });
    api.persist();
    renderLibraryPanel();
    api.updateAppChrome?.();
  }

  function showSyncMsg(kind, text) {
    const msg = $('sync-msg') || $('home-session-msg');
    if (!msg) return;
    msg.className =
      kind === 'success' ? 'alert success' : kind === 'warn' ? 'alert warn' : 'alert error';
    msg.textContent = kind === 'error' ? systemError(text, locale()) : text;
    msg.classList.remove('hidden');
    msg.removeAttribute('hidden');
  }

  function includePhotoChecked() {
    return /** @type {HTMLInputElement|null} */ ($('sync-include-photo'))?.checked === true;
  }

  function selectedRemoteId() {
    return String(/** @type {HTMLSelectElement|null} */ ($('sync-remote-id'))?.value || '').trim();
  }

  /**
   * @param {{ entries?: Array<{ id: string, title?: string, projectName?: string }> }|null|undefined} libraryPayload
   */
  function fillRemoteSelect(libraryPayload) {
    const sel = /** @type {HTMLSelectElement|null} */ ($('sync-remote-id'));
    if (!sel) return;
    const prev = sel.value;
    const entries = libraryPayload?.entries || [];
    sel.innerHTML = '';
    if (entries.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = t('sync.remoteEmpty', locale());
      sel.appendChild(opt);
      return;
    }
    for (const e of entries) {
      const opt = document.createElement('option');
      opt.value = e.id;
      const title = e.title || e.id;
      opt.textContent = e.projectName ? `${title} · ${e.projectName}` : title;
      sel.appendChild(opt);
    }
    if (prev && [...sel.options].some((o) => o.value === prev)) sel.value = prev;
  }

  /**
   * @param {HTMLInputElement|null} tokenInput
   * @returns {{ ok: boolean, error?: string }}
   */
  function persistManualSyncToken(tokenInput) {
    if (!tokenInput) return { ok: true };
    const raw = tokenInput.value.trim();
    if (!raw) {
      const existing = library.loadSyncToken?.() || '';
      if (existing) tokenInput.value = existing;
      else library.saveSyncToken?.('');
      return { ok: true };
    }
    const res = library.saveSyncToken?.(raw);
    if (res && res.ok === false) return res;
    return { ok: true };
  }

  /**
   * @param {{ quiet?: boolean, silentIfUnauthenticated?: boolean }} [opts]
   */
  async function onSyncStatus(opts = {}) {
    const quiet = opts.quiet === true;
    const silentIfUnauthenticated = opts.silentIfUnauthenticated === true;
    const tokenInput = /** @type {HTMLInputElement|null} */ ($('sync-token'));
    const savedBefore = persistManualSyncToken(tokenInput);
    if (!savedBefore.ok) {
      const statusEl = $('sync-status');
      const errText = savedBefore.error || t('sync.msg.fail', locale());
      if (statusEl) statusEl.textContent = systemError(errText, locale());
      updateOperationalSyncIndicator('error');
      if (!quiet) showSyncMsg('error', errText);
      return { ok: false, error: errText };
    }
    const statusEl = $('sync-status');
    const r = await library.fetchSyncStatus();
    if (!r.ok) {
      if (!silentIfUnauthenticated) updateOperationalSyncIndicator('error');
      if (silentIfUnauthenticated) return r;
      if (statusEl)
        statusEl.textContent = systemError(r.error || t('sync.msg.fail', locale()), locale());
      if (!quiet) showSyncMsg('error', r.error || t('sync.msg.fail', locale()));
      return r;
    }
    if (silentIfUnauthenticated && !r.syncEnabled) {
      updateOperationalSyncIndicator('saved');
      return r;
    }
    const loc = locale();
    if (tokenInput && r.syncEnabled && r.sessionAuth && !tokenInput.value) {
      tokenInput.placeholder = t('sync.tokenAutoPlaceholder', loc);
    }
    const statusText = r.syncEnabled
      ? t(r.sessionAuth ? 'sync.status.sessionAuth' : 'sync.status.on', loc, {
          count: String(r.entryCount ?? 0),
        })
      : t('sync.status.off', loc);
    if (statusEl) statusEl.textContent = statusText;
    updateOperationalSyncIndicator(r.syncEnabled ? 'synced' : 'saved');
    if (r.syncEnabled) {
      const listed = await library.fetchSyncLibrary();
      if (listed.ok) fillRemoteSelect(listed.library);
      if (quiet && library.syncOnlineNow) {
        const online = await library.syncOnlineNow({ includePhoto: false });
        if (online?.ok && online.syncEnabled) {
          updateOperationalSyncIndicator('synced');
          if (online.pulled > 0) renderLibraryPanel();
          if (statusEl) {
            statusEl.textContent = t('sync.status.online', loc, {
              count: String(online.entryCount ?? r.entryCount ?? 0),
              pushed: String(online.pushed ?? 0),
              pulled: String(online.pulled ?? 0),
            });
          }
          const listedAfter = await library.fetchSyncLibrary();
          if (listedAfter.ok) fillRemoteSelect(listedAfter.library);
        } else if (online && !online.ok) {
          updateOperationalSyncIndicator('error');
        }
      }
    }
    if (!quiet) showSyncMsg('success', r.listenHint || statusText);
    return r;
  }

  let syncActionBusy = false;
  function setSyncButtonsDisabled(disabled) {
    for (const id of [
      'btn-sync-status',
      'btn-sync-push',
      'btn-sync-pull-new',
      'btn-sync-pull-merge',
    ]) {
      const btn = /** @type {HTMLButtonElement|null} */ ($(id));
      if (btn) btn.disabled = disabled;
    }
  }

  async function onSyncPush() {
    if (syncActionBusy) return { ok: false, busy: true };
    syncActionBusy = true;
    setSyncButtonsDisabled(true);
    try {
      const tokenInput = /** @type {HTMLInputElement|null} */ ($('sync-token'));
      const savedToken = persistManualSyncToken(tokenInput);
      if (!savedToken.ok) {
        const errText = savedToken.error || t('sync.msg.fail', locale());
        updateOperationalSyncIndicator('error');
        showSyncMsg('error', errText);
        return { ok: false, error: errText };
      }
      const r = await library.pushActiveToSync({ includePhoto: includePhotoChecked() });
      if (!r.ok) {
        updateOperationalSyncIndicator('error');
        showSyncMsg('error', r.error || t('sync.msg.fail', locale()));
        return r;
      }
      updateOperationalSyncIndicator('synced');
      showSyncMsg(
        r.partial ? 'warn' : 'success',
        t(r.partial ? 'sync.msg.partialMedia' : 'sync.msg.pushed', locale())
      );
      void onSyncStatus({ quiet: true });
      return r;
    } finally {
      syncActionBusy = false;
      setSyncButtonsDisabled(false);
    }
  }

  /**
   * @param {'new'|'merge'} mode
   */
  async function onSyncPull(mode) {
    if (syncActionBusy) return { ok: false, busy: true };
    syncActionBusy = true;
    setSyncButtonsDisabled(true);
    try {
      const tokenInput = /** @type {HTMLInputElement|null} */ ($('sync-token'));
      const savedToken = persistManualSyncToken(tokenInput);
      if (!savedToken.ok) {
        const errText = savedToken.error || t('sync.msg.fail', locale());
        updateOperationalSyncIndicator('error');
        showSyncMsg('error', errText);
        return { ok: false, error: errText };
      }
      if (mode === 'merge' && !(await confirmDialog(t('sync.confirm.merge', locale())))) {
        return { ok: false, cancelled: true };
      }
      const r = await library.pullFromSync({
        mode,
        remoteId: selectedRemoteId(),
        includePhoto: includePhotoChecked(),
      });
      if (!r.ok) {
        updateOperationalSyncIndicator('error');
        showSyncMsg('error', r.error || t('sync.msg.fail', locale()));
        return r;
      }
      updateOperationalSyncIndicator('synced');
      api.resetIllustratedReportState?.();
      closePhotoAnnotator();
      api.renderIntake();
      api.setStageVisibility();
      renderLibraryPanel();
      showSyncMsg(
        r.partial ? 'warn' : 'success',
        r.partial
          ? t('sync.msg.partialMedia', locale())
          : mode === 'merge'
            ? t('sync.msg.pulledMerge', locale())
            : t('sync.msg.pulledNew', locale())
      );
      return r;
    } finally {
      syncActionBusy = false;
      setSyncButtonsDisabled(false);
    }
  }

  /**
   * @param {{ runInitialSync?: boolean }} [panelOpts]
   */
  function bindSyncPanel(panelOpts = {}) {
    const openSyncBtn = $('btn-home-open-sync-settings');
    if (openSyncBtn && openSyncBtn.dataset.bound !== '1') {
      openSyncBtn.dataset.bound = '1';
      openSyncBtn.addEventListener('click', () => {
        if (api.openSettingsToSync) api.openSettingsToSync();
        else api.openSettingsPanel?.();
      });
    }
    const tokenInput = /** @type {HTMLInputElement|null} */ ($('sync-token'));
    if (!tokenInput || tokenInput.dataset.syncBound === '1') return;
    tokenInput.dataset.syncBound = '1';
    const saved = library.loadSyncToken?.() || '';
    if (saved && !tokenInput.value) tokenInput.value = saved;
    const persistToken = () => library.saveSyncToken?.(tokenInput.value);
    tokenInput.addEventListener('change', persistToken);
    tokenInput.addEventListener('blur', persistToken);
    $('btn-sync-status')?.addEventListener('click', () => {
      void onSyncStatus();
    });
    if (panelOpts.runInitialSync !== false) {
      if (saved) {
        void onSyncStatus({ quiet: true });
      } else if (
        typeof window !== 'undefined' &&
        (window.location?.protocol === 'http:' || window.location?.protocol === 'https:')
      ) {
        void onSyncStatus({ quiet: true, silentIfUnauthenticated: true });
      }
    }
    $('btn-sync-push')?.addEventListener('click', () => {
      void onSyncPush();
    });
    $('btn-sync-pull-new')?.addEventListener('click', () => {
      void onSyncPull('new');
    });
    $('btn-sync-pull-merge')?.addEventListener('click', () => {
      void onSyncPull('merge');
    });
    const libSearch = $('library-search');
    if (libSearch && libSearch.dataset.bound !== '1') {
      libSearch.dataset.bound = '1';
      libSearch.addEventListener('input', () => renderLibraryPanel());
    }
    const libFilter = $('library-status-filter');
    if (libFilter && libFilter.dataset.bound !== '1') {
      libFilter.dataset.bound = '1';
      libFilter.addEventListener('change', () => renderLibraryPanel());
    }
  }

  bindSyncPanel({ runInitialSync: !opts.deferInitialSync });

  return {
    getHomeRoute,
    setHomeRoute,
    stepUpHomeHierarchy,
    updateOperationalSyncIndicator,
    renderRecoveryCenter,
    renderLibraryPanel,
    fillProjectSelects,
    activeProjectMeta,
    openLibrarySession,
    openRoomOnProject,
    onRestoreSnapshotAsNew,
    onCompareSnapshot,
    onReindexLibrary,
    onStorageSync,
    onImportSessionFile,
    onDownloadSession,
    onDownloadLibraryBackup,
    onRestoreLibraryBackup,
    onNewSession,
    createNewEnvironmentWithName,
    beginNewProjectFlow,
    confirmNewProjectName,
    assignActiveRoomToProject,
    getPendingNewProject: () => pendingNewProject,
    commitPendingNewProject: () => {
      setPendingDraft(null, false);
    },
    setPendingNewProject: (p) => {
      const pending = pendingNewProject;
      const dropFresh = Boolean(!p && pendingCreatedByConfirm && pending?.id);
      if (dropFresh && pending) {
        const libraryState = store.getState().library || ctx.storage.loadLibrary();
        const hasRoom = (libraryState.entries || []).some(
          (entry) => entry.projectId === pending.id
        );
        if (!hasRoom) {
          store.setState({ library: ctx.storage.deleteLibraryProject(pending.id) });
        }
      }
      setPendingDraft(p, false);
      if (dropFresh) {
        fillProjectSelects('');
        renderLibraryPanel();
      }
    },
    onSyncStatus,
    onSyncPush,
    onSyncPull,
    bindSyncPanel,
  };
}
