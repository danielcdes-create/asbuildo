// @ts-check
/**
 * Biblioteca de ambientes, recuperação, import/export de sessão, multi-aba.
 */

import { createSessionWithFirstRunDefaults } from '../sessionHelpers.js';
import {
  archiveSurveyProject,
  beginSurveyProject,
  completeSurveyProject,
  listSurveyProjects,
  reopenSurveyProject,
  PROJECT_KINDS,
  restoreSurveyProject,
  selectSurveyProject,
} from '../../domain/surveyProjects.js';
import { pushSessionSnapshot, restoreSessionSnapshot } from '../../domain/sessionHistory.js';
import { renderRecoveryCenterHtml, renderRevisitDiffHtml } from '../../ui/recoveryView.js';
import { diffSessionMeasures, summarizeRevisitDiff } from '../../domain/sessionRevisit.js';
import { measureStepsForSession } from '../sessionHelpers.js';
import { closePhotoAnnotator } from '../../ui/photoAnnotator.js';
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
import { confirmDialog, confirmThen, promptDialog } from '../../ui/appModal.js';
import { isTauriNativeRuntime, tauriExportBlob } from '../adapters/tauriNativeBridge.js';

/** Prefill ao encadear "Nova obra" → "Novo cômodo" (efêmero). */
/** @type {{ id: string, name: string }|null} */
let pendingNewProject = null;
/** Só a obra gravada agora por confirmNewProjectName sai no cancelamento. */
let pendingCreatedByConfirm = false;

/**
 * @param {{ id: string, name: string }|null} project
 * @param {boolean} createdNow
 */
function setPendingDraft(project, createdNow) {
  pendingNewProject = project;
  pendingCreatedByConfirm = Boolean(createdNow && project);
}

/** Ícones SVG inline (sem dependência de emoji; tema escuro; offline). */
const ICON = {
  project:
    '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 20V6.5A1.5 1.5 0 0 1 5.5 5H10l2 2h6.5A1.5 1.5 0 0 1 20 8.5V20a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1Zm2-1.5h12v-9H11.2l-2-2H6.5v11Z"/></svg>',
  loose:
    '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 4h7l4 4v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm7 1.5V9h3.5L14 5.5ZM8.5 12h7v1.5h-7V12Zm0 3.5h7V17h-7v-1.5Z"/></svg>',
  room: '<svg class="ui-icon ui-icon--sm" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 20V9.5L12 4l8 5.5V20h-6.5v-6h-3v6H4Zm2-1.5h2.5V13H15v5.5H18v-8.2l-6-4.1-6 4.1v8.2Z"/></svg>',
  plus: '<svg class="ui-icon ui-icon--sm" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6V5Z"/></svg>',
  photo:
    '<svg class="ui-icon ui-icon--sm" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 5h4l1.2-1.5A1 1 0 0 1 10 3h4a1 1 0 0 1 .8.5L16 5h4a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm8 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm0-1.5a3 3 0 1 1 0-6 3 3 0 0 1 0 6Z"/></svg>',
  chevron:
    '<svg class="ui-icon ui-icon--xs" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9.5 6.5 15 12l-5.5 5.5-1.4-1.4L12.2 12 8.1 7.9z"/></svg>',
};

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

  function stageLabel(stage, loc) {
    if (stage === 'review') return t('library.stage.review', loc);
    if (stage === 'guided_measure') return t('library.stage.guide', loc);
    return t('library.stage.intake', loc);
  }

  /**
   * "última edição" em texto curto (pt-BR) — só apresentação de card,
   * sem chave de i18n nova (achado: novo texto de UI fica em pt-BR fixo).
   * @param {string|null|undefined} iso
   * @returns {string}
   */
  function relativeUpdatedAt(iso) {
    const t0 = iso ? Date.parse(iso) : NaN;
    if (!Number.isFinite(t0)) return '';
    const diffMs = Date.now() - t0;
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return uiText('editado agora', 'edited just now', locale());
    if (diffMin < 60)
      return uiText(`editado há ${diffMin} min`, `edited ${diffMin} min ago`, locale());
    const diffH = Math.floor(diffMin / 60);
    if (diffH < 24) return uiText(`editado há ${diffH} h`, `edited ${diffH} h ago`, locale());
    const diffD = Math.floor(diffH / 24);
    if (diffD === 1) return uiText('editado ontem', 'edited yesterday', locale());
    if (diffD < 7) return uiText(`editado há ${diffD} dias`, `edited ${diffD} days ago`, locale());
    const d = new Date(t0);
    return uiText(
      `editado em ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`,
      `edited on ${d.toLocaleDateString('en-US')}`,
      locale()
    );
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

  function surveyStatusLabel(status) {
    if (status === 'completed') return uiText('Concluído', 'Completed', locale());
    if (status === 'in_progress') return uiText('Em andamento', 'In progress', locale());
    return uiText('Iniciado', 'Started', locale());
  }

  /**
   * @param {import('../../domain/sessionLibrary.js').LibraryEntry} entry
   * @param {import('../../domain/surveyProjects.js').SurveyProject[]} rows
   */
  function renderSurveyAdminHtml(entry, rows) {
    const items = rows
      .map((row) => {
        const name = row.name;
        const kinds = /** @type {Record<string, string>} */ (PROJECT_KINDS);
        const kind = tr(kinds[row.kind] || '');
        const showKind =
          kind && name.toLocaleLowerCase().trim() !== kind.toLocaleLowerCase().trim();
        const archived = row.archived ? tr(' (arquivado)') : '';
        const archiveBtn =
          row.id !== 'whole' && !row.archived
            ? html`<button
                type="button"
                class="secondary library-archive-survey"
                data-session-id="${escapeHtml(entry.id)}"
                data-project-id="${escapeHtml(row.id)}"
                data-project-name="${escapeHtml(name)}"
              >
                Arquivar
              </button>`
            : '';
        const restoreBtn = row.archived
          ? html`<button
              type="button"
              class="secondary library-restore-survey"
              data-session-id="${escapeHtml(entry.id)}"
              data-project-id="${escapeHtml(row.id)}"
            >
              Restaurar
            </button>`
          : '';
        const status = row.status;
        const lifecycleBtn = row.archived
          ? ''
          : html`<button
              type="button"
              class="secondary ${status === 'completed' ? 'library-reopen-survey' : 'library-complete-survey'}"
              data-session-id="${escapeHtml(entry.id)}"
              data-project-id="${escapeHtml(row.id)}"
            >
              ${escapeHtml(uiText(status === 'completed' ? 'Reabrir' : 'Concluir', status === 'completed' ? 'Reopen' : 'Complete', locale()))}
            </button>`;
        return html`<li class="library-survey-project${row.archived ? ' is-archived' : ''}">
          <div class="library-survey-project-main">
            <button
              type="button"
              class="secondary library-open-survey"
              data-session-id="${escapeHtml(entry.id)}"
              data-project-id="${escapeHtml(row.id)}"
            >
              ${escapeHtml(name)}${escapeHtml(archived)}
            </button>
            ${showKind ? html`<span class="library-survey-kind">${escapeHtml(kind)}</span>` : ''}
            ${
              row.id === 'whole'
                ? html`<span class="library-survey-description"
                    >${escapeHtml(uiText('Medidas gerais do local', 'General measurements of this location', locale()))}</span
                  >`
                : ''
            }
            <span class="library-survey-status" data-status="${escapeHtml(status)}"
              >${escapeHtml(surveyStatusLabel(status))}</span
            >
          </div>
          <div class="library-survey-actions">${lifecycleBtn}${archiveBtn}${restoreBtn}</div>
        </li>`;
      })
      .join('');
    return html`<p class="library-survey-heading">
        ${escapeHtml(uiText('Projetos de coleta', 'Survey projects', locale()))}
      </p>
      <ul
        class="library-survey-projects"
        aria-label="${escapeHtml(uiText('Projetos de', 'Projects at', locale()))} ${escapeHtml(entry.title)}"
      >
        ${items || html`<li class="library-survey-empty">${escapeHtml(uiText('Nenhum projeto iniciado.', 'No project started.', locale()))}</li>`}
        <li>
          <button
            type="button"
            class="secondary library-add-survey"
            data-session-id="${escapeHtml(entry.id)}"
          >
            ${escapeHtml(tr('+ Novo projeto'))}
          </button>
        </li>
      </ul>`;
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
    const source = readEntrySession(entry);
    if (!source) return uiText('Local', 'Location', locale());
    return source.locationKind === 'work'
      ? uiText('Coleta geral', 'General survey', locale())
      : tr('Cômodo');
  }

  /**
   * HTML de um item da lista de ambientes.
   * @param {import('../../domain/sessionLibrary.js').LibraryEntry} e
   * @param {string|null} activeId
   * @param {string|undefined} loc
   */
  function renderLibraryItemHtml(e, activeId, loc) {
    const active = e.id === activeId;
    const stage = stageLabel(e.stage, loc);
    const openAria = t('library.btn.openAria', loc, { title: e.title });
    const menuId = html`library-actions-${encodeURIComponent(e.id)}`;
    const menuButtonId = html`${menuId}-trigger`;
    const pid = e.profileId || 'essential';
    const profileLabel = isBuiltinProfileId(pid)
      ? t(`profiles.profile.${pid}.label`, loc)
      : resolveProfileDef(pid, api.listCustomProfiles?.())?.label || pid;
    const updated = relativeUpdatedAt(e.updatedAt);
    const pts = Math.max(0, Math.trunc(Number(e.measureCount) || 0));
    const surveyRows = surveyRowsForEntry(e);
    const projectCount = surveyRows.filter((row) => !row.archived).length;
    const photoBit = e.hasPhoto
      ? html`<span class="library-card-flag" aria-label="Com foto">${ICON.photo}</span>`
      : '';
    return html`<div class="library-card${active ? ' active' : ''}" data-id="${escapeHtml(e.id)}">
      <div class="library-card-main">
        <span class="library-card-icon" aria-hidden="true">${ICON.room}</span>
        <div class="library-card-text">
          <div class="library-card-identity">
            <span class="library-entity-label">${escapeHtml(locationLabelForEntry(e))}</span>
            <strong class="library-card-title">${escapeHtml(e.title)}</strong>
          </div>
          <span class="library-card-profile">${escapeHtml(profileLabel)}</span>
        </div>
      </div>
      <p class="library-card-meta">
        <span class="library-card-pts"
          >${pts}
          ${uiText(pts === 1 ? 'ponto' : 'pontos', pts === 1 ? 'point' : 'points', loc)}</span
        >
        <span>
          · ${projectCount}
          ${uiText(projectCount === 1 ? 'projeto de coleta' : 'projetos de coleta', projectCount === 1 ? 'survey project' : 'survey projects', loc)}</span
        >
        <span class="library-card-dot" aria-hidden="true">·</span>
        <span>${escapeHtml(stage)}</span>
        ${photoBit}
        ${updated ? html`<span class="library-card-dot" aria-hidden="true">·</span><span>${escapeHtml(updated)}</span>` : ''}
      </p>
      ${renderSurveyAdminHtml(e, surveyRows)}
      <div class="library-card-actions">
        <button
          type="button"
          class="${active ? '' : 'secondary '}library-open"
          data-id="${escapeHtml(e.id)}"
          aria-label="${escapeHtml(active ? html`${t('library.btn.continue', loc)}: ${e.title}` : openAria)}"
        >
          ${escapeHtml(t(active ? 'library.btn.continue' : 'library.btn.open', loc))}
        </button>
        ${active ? html`<span class="badge ok">${escapeHtml(t('library.badge.active', loc))}</span>` : ''}
        <div class="library-card-menu">
          <button
            type="button"
            id="${escapeHtml(menuButtonId)}"
            class="secondary library-card-menu-btn"
            data-id="${escapeHtml(e.id)}"
            aria-haspopup="menu"
            aria-controls="${escapeHtml(menuId)}"
            aria-expanded="false"
            aria-label="${escapeHtml(t('library.btn.moreActionsAria', loc, { title: e.title }))}"
          >
            ⋯
          </button>
          <div
            id="${escapeHtml(menuId)}"
            class="library-card-menu-list hidden"
            role="menu"
            aria-labelledby="${escapeHtml(menuButtonId)}"
            hidden
          >
            <button
              type="button"
              role="menuitem"
              tabindex="-1"
              class="library-rename"
              data-id="${escapeHtml(e.id)}"
              aria-label="${escapeHtml(t('library.btn.renameAria', loc))}"
            >
              ✎ ${escapeHtml(t('library.btn.renameAria', loc))}
            </button>
            <button
              type="button"
              role="menuitem"
              tabindex="-1"
              class="library-move-project"
              data-id="${escapeHtml(e.id)}"
              aria-label="${escapeHtml(t('library.btn.moveProjectAria', loc))}"
            >
              ${escapeHtml(t('library.btn.moveProject', loc))}
            </button>
            <button
              type="button"
              role="menuitem"
              tabindex="-1"
              class="danger library-del"
              data-id="${escapeHtml(e.id)}"
              aria-label="${escapeHtml(t('library.btn.deleteAria', loc))}"
            >
              ✕ Excluir
            </button>
          </div>
        </div>
      </div>
    </div>`;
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
  }

  /**
   * Prompt: mover ambiente para projeto existente / novo / sem projeto.
   * @param {string} entryId
   */
  async function onMoveToProject(entryId) {
    const loc = locale();
    const move = (projectId, projectName) => {
      const result = library.setEntryProject(entryId, projectId, projectName);
      if (!result?.ok) {
        showLibraryMsg('error', t('library.msg.saveFailed', loc));
        return;
      }
      showLibraryMsg(
        'success',
        projectId
          ? t('library.msg.movedProject', loc, { name: projectName })
          : t('library.msg.clearedProject', loc)
      );
      api.updateAppChrome?.();
      renderLibraryPanel();
    };
    const libraryState = store.getState().library;
    const projects = listProjects(libraryState);
    const optionLines = projects.map((p, i) => `${i + 1} = ${p.name} (${p.count})`).join('\n');
    const optionsText =
      optionLines || (loc === 'en-US' ? '(no projects yet)' : '(nenhum projeto ainda)');
    const raw = await promptDialog(
      t('library.prompt.moveProject', loc, { options: optionsText }),
      projects.length ? '1' : 'N'
    );
    if (raw == null) return;
    const choice = String(raw).trim();
    if (choice === '0' || choice === '') {
      move(null, null);
      return;
    }
    const upper = choice.toUpperCase();
    if (upper === 'N' || upper === 'NOVO' || upper === 'NEW') {
      const name = await promptDialog(t('library.prompt.newProject', loc), '');
      if (name == null) return;
      const trimmed = String(name).trim();
      if (!trimmed) return;
      const pid = ctx.storage.createProjectId ? ctx.storage.createProjectId() : createProjectId();
      move(pid, trimmed);
      return;
    }
    const num = Number(choice);
    if (Number.isInteger(num) && num >= 1 && num <= projects.length) {
      const p = projects[num - 1];
      move(p.id, p.name);
      return;
    }
    // Aceita nome direto se corresponder a um projeto existente
    const byName = projects.find(
      (p) => p.name.toLowerCase() === choice.toLowerCase() || p.id === choice
    );
    if (byName) {
      move(byName.id, byName.name);
    }
  }

  /**
   * Fluxo "Nova obra": abre diálogo (ou encadeia se name já veio).
   * @param {{ name?: string }|null} [opts]
   */
  function beginNewProjectFlow(opts = null) {
    setPendingDraft(null, false);
    if (opts?.name && String(opts.name).trim()) {
      const project = { id: createProjectId(), name: String(opts.name).trim() };
      setPendingDraft(project, false);
      api.openNewEnvironmentDialog?.({
        projectId: project.id,
        projectName: project.name,
      });
      return;
    }
    api.openNewProjectDialog?.();
  }

  /**
   * Confirma nome da obra e prepara pending para o próximo cômodo.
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
    return { ok: true, project: pendingNewProject };
  }

  /**
   * Renomeia projeto (todas as entradas com o mesmo projectId).
   * @param {string} projectId
   * @param {string} currentName
   */
  async function onRenameProject(projectId, currentName) {
    const loc = locale();
    const name = await promptDialog(t('library.prompt.renameProject', loc), currentName || '');
    if (name == null) return;
    const trimmed = String(name).trim();
    if (!trimmed) return;
    const renamed = library.renameProject(projectId, trimmed);
    store.setState({ library: renamed.library });
    const count = (renamed.library.entries || []).filter((e) => e.projectId === projectId).length;
    showLibraryMsg(
      'success',
      t('library.msg.projectRenamed', loc, { name: trimmed, count: String(count) })
    );
    renderLibraryPanel();
  }

  /**
   * Export consolidado: concatena relatórios humanos dos ambientes do projeto.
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
      const sess = ctx.storage.loadSessionById(e.id);
      if (!sess) continue;
      const report = exportHumanReport(sess, measureStepsForSession(sess));
      parts.push(
        `### ${e.title || e.id}\n${t('report.session', loc) || 'Sessão'}: ${sess.id}\n\n${report}`
      );
    }
    if (!parts.length) {
      showLibraryMsg('error', t('library.msg.projectExportEmpty', loc));
      return;
    }
    const header = [
      uiText(`Asbuildo — projeto: ${projectName}`, `Asbuildo — project: ${projectName}`, loc),
      uiText(`${parts.length} ambiente(s)`, `${parts.length} room(s)`, loc),
      new Date().toISOString(),
      '',
    ].join('\n');
    const text = `${header}\n${parts.join('\n\n==========\n\n')}\n`;
    try {
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const safe = String(projectName || 'projeto')
        .replace(/[^\w\-]+/g, '_')
        .slice(0, 40);
      const fileName = `asbuildo-projeto-${safe}.txt`;
      if (isTauriNativeRuntime()) {
        const exported = await tauriExportBlob(blob, fileName);
        if (!exported?.ok) {
          if (!exported?.cancelled) {
            showLibraryMsg('error', exported?.error || t('library.msg.projectExportFail', loc));
          }
          return;
        }
      } else {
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
      }
      showLibraryMsg(
        'success',
        t('library.msg.projectExportOk', loc, {
          name: projectName,
          count: String(parts.length),
        })
      );
    } catch {
      showLibraryMsg('error', t('library.msg.projectExportFail', loc));
    }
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
      const want = selId || prev || pendingNewProject?.id || '';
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
    const entries = libraryState.entries || [];
    const loc = locale();
    const active = entries.find((e) => e.id === libraryState.activeId);
    if (meta) {
      if (entries.length === 0) {
        // Mantém chave i18n library.meta.empty (gate residual-gallery-i18n).
        meta.textContent = t('library.meta.empty', loc);
      } else {
        meta.textContent =
          uiText(
            html`${entries.length} ${entries.length === 1 ? 'local' : 'locais'}`,
            html`${entries.length} location${entries.length === 1 ? '' : 's'}`,
            loc
          ) +
          (active ? html`${uiText(' · ativo: ', ' · active: ', loc)}${active.title || '—'}` : '');
      }
    }
    fillProjectSelects(active?.projectId || null);
    renderRecoveryCenter();
    if (entries.length === 0 && !(libraryState.projects || []).length) {
      list.innerHTML = html`<div class="library-empty-state">
        <div class="library-empty-art" aria-hidden="true">
          <img src="assets/ui/empty-home.svg" alt="" width="280" height="160" decoding="async" />
        </div>
        <p class="library-empty-title">Comece pela obra</p>
        <ol class="library-empty-steps" aria-label="Passos para começar">
          <li><span class="library-empty-step-n">1</span> Crie a obra</li>
          <li><span class="library-empty-step-n">2</span> Adicione o primeiro cômodo</li>
          <li><span class="library-empty-step-n">3</span> Abra a coleta e meça</li>
        </ol>
      </div>`;
      restoreMenuFocus();
      return;
    }
    const searchQuery = String(
      /** @type {HTMLInputElement|null} */ ($('library-search'))?.value || ''
    )
      .trim()
      .toLowerCase();
    const statusFilter =
      /** @type {HTMLSelectElement|null} */ ($('library-status-filter'))?.value || 'all';
    const filteredEntries = entries.filter((e) => {
      if (searchQuery) {
        const hay = `${e.title || ''} ${e.projectName || ''}`.toLowerCase();
        if (!hay.includes(searchQuery)) return false;
      }
      if (
        statusFilter === 'intake' ||
        statusFilter === 'guided_measure' ||
        statusFilter === 'review'
      ) {
        return (e.stage || 'intake') === statusFilter;
      }
      if (statusFilter === 'completed') {
        const rows = surveyRowsForEntry(e).filter((r) => !r.archived);
        return rows.length > 0 && rows.every((r) => r.status === 'completed');
      }
      if (statusFilter === 'in_progress') {
        const rows = surveyRowsForEntry(e).filter((r) => !r.archived);
        return rows.length === 0 || rows.some((r) => r.status !== 'completed');
      }
      return true;
    });
    const noProjectLabel = tr('Avulsos (sem obra)');
    const groups = groupEntriesByProject(filteredEntries, {
      noProjectLabel,
      projects: searchQuery || statusFilter !== 'all' ? [] : libraryState.projects,
    });
    // Obras nomeadas primeiro; avulsos por último
    const ordered = [...groups.filter((g) => g.projectId), ...groups.filter((g) => !g.projectId)];
    list.innerHTML = ordered
      .map((g) => {
        const isNamed = Boolean(g.projectId);
        const name = g.projectName || noProjectLabel;
        const countLabel = uiText(
          html`${g.entries.length} ${g.entries.length === 1 ? 'local' : 'locais'}`,
          html`${g.entries.length} location${g.entries.length === 1 ? '' : 's'}`,
          loc
        );
        const icon = isNamed ? ICON.project : ICON.loose;
        const headerActions = isNamed
          ? html`<div class="library-project-actions">
              <button
                type="button"
                class="secondary library-add-room-to-project btn-with-icon"
                data-project-id="${escapeHtml(g.projectId || '')}"
                data-project-name="${escapeHtml(name)}"
              >
                ${ICON.plus}<span>Cômodo</span>
              </button>
              <button
                type="button"
                class="secondary library-rename-project"
                data-project-id="${escapeHtml(g.projectId || '')}"
                data-project-name="${escapeHtml(name)}"
              >
                Renomear
              </button>
              <button
                type="button"
                class="secondary library-export-project"
                data-project-id="${escapeHtml(g.projectId || '')}"
                data-project-name="${escapeHtml(name)}"
              >
                Exportar
              </button>
              ${
                g.entries.length
                  ? ''
                  : html`<button
                      type="button"
                      class="secondary danger library-delete-project"
                      data-project-id="${escapeHtml(g.projectId || '')}"
                      data-project-name="${escapeHtml(name)}"
                    >
                      Excluir obra
                    </button>`
              }
            </div>`
          : html`<div class="library-project-actions">
              <button type="button" class="secondary library-add-room-loose btn-with-icon">
                ${ICON.plus}<span>Cômodo avulso</span>
              </button>
            </div>`;
        return html`<div
          class="library-project-group${isNamed ? '' : ' library-project-group--loose'}"
          data-project-id="${escapeHtml(g.projectId || '')}"
        >
          <div class="library-project-header">
            <p class="library-project-title">
              <span class="library-project-icon" aria-hidden="true">${icon}</span>
              <span class="library-project-identity">
                <span class="library-entity-label"
                  >${escapeHtml(isNamed ? tr('Obra') : uiText('Sem obra', 'No property', loc))}</span
                >
                <span class="library-project-name">${escapeHtml(name)}</span>
              </span>
              <span class="library-project-meta">${escapeHtml(countLabel)}</span>
            </p>
            ${headerActions}
          </div>
          <div class="library-room-grid">
            ${g.entries.map((e) => renderLibraryItemHtml(e, libraryState.activeId, loc)).join('')}
          </div>
        </div>`;
      })
      .join('');

    list.querySelectorAll('.library-add-room-to-project').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.getAttribute('data-project-id') || '';
        const pname = btn.getAttribute('data-project-name') || '';
        if (pid) {
          setPendingDraft({ id: pid, name: pname }, false);
          api.openNewEnvironmentDialog?.({ projectId: pid, projectName: pname });
        }
      });
    });
    list.querySelectorAll('.library-add-room-loose').forEach((btn) => {
      btn.addEventListener('click', () => {
        setPendingDraft(null, false);
        api.openNewEnvironmentDialog?.({ projectId: '' });
      });
    });
    list.querySelectorAll('.library-rename-project').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.getAttribute('data-project-id');
        const pname = btn.getAttribute('data-project-name') || '';
        if (pid) onRenameProject(pid, pname);
      });
    });
    list.querySelectorAll('.library-delete-project').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const pid = btn.getAttribute('data-project-id');
        const pname = btn.getAttribute('data-project-name') || 'obra';
        if (!pid) return;
        if (
          !(await confirmDialog(
            uiText(
              html`Excluir a obra vazia “${pname}”? Os cômodos não são apagados.`,
              html`Delete empty property “${pname}”? Rooms are kept.`,
              locale()
            )
          ))
        )
          return;
        store.setState({ library: ctx.storage.deleteLibraryProject(pid) });
        renderLibraryPanel();
      });
    });
    list.querySelectorAll('.library-export-project').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.getAttribute('data-project-id');
        const pname = btn.getAttribute('data-project-name') || '';
        if (pid) onExportProject(pid, pname);
      });
    });
    list.querySelectorAll('.library-open').forEach((btn) => {
      btn.addEventListener('click', () => openLibrarySession(btn.getAttribute('data-id')));
    });
    list.querySelectorAll('.library-card-menu').forEach((container) => {
      const btn = /** @type {HTMLButtonElement} */ (
        container.querySelector('.library-card-menu-btn')
      );
      const menu = /** @type {HTMLElement} */ (container.querySelector('.library-card-menu-list'));
      const items = /** @type {HTMLButtonElement[]} */ (
        Array.from(menu.querySelectorAll('[role="menuitem"]'))
      );
      function openMenu(index = 0) {
        closeAllLibraryCardMenus();
        menu.classList.remove('hidden');
        menu.removeAttribute('hidden');
        btn.setAttribute('aria-expanded', 'true');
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
          // Devolve o ponto de partida antes do Tab nativo seguir pela página.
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
    list.querySelectorAll('.library-rename').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-id');
        const cur = libraryState.entries.find((e) => e.id === id);
        const title = await promptDialog(tr('Nome do cômodo:'), cur?.title || '');
        if (title == null) return;
        const trimmed = String(title).trim();
        if (!trimmed) return;
        store.setState({ library: ctx.storage.renameLibraryEntry(id, trimmed) });
        // Se for o cômodo ativo, sincroniza roomName no body
        if (id === getSession()?.id) {
          store.setState({ session: setRoomName(getSession(), trimmed) });
          api.persist();
        } else {
          library.scheduleOnlineSync?.();
        }
        renderLibraryPanel();
        api.updateAppChrome?.();
      });
    });
    list.querySelectorAll('.library-move-project').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        if (id) void onMoveToProject(id);
      });
    });
    list.querySelectorAll('.library-del').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-id');
        const cur = libraryState.entries.find((e) => e.id === id);
        if (
          !(await confirmDialog(
            t('library.confirm.delete', locale(), {
              title: cur?.title || id || '',
            })
          ))
        ) {
          return;
        }
        if (api.prepareLeaveMeasure?.().blocked) return;
        intakeDraft.persistIntakeDraftNow();
        library.deleteLibraryEntry(id);
        api.renderIntake();
        api.setStageVisibility();
        renderLibraryPanel();
      });
    });
    list.querySelectorAll('.library-open-survey').forEach((btn) => {
      btn.addEventListener('click', () => {
        openRoomOnProject(btn.getAttribute('data-session-id'), btn.getAttribute('data-project-id'));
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
    list.querySelectorAll('.library-restore-survey').forEach((btn) => {
      btn.addEventListener('click', () => {
        restoreRoomProject(
          btn.getAttribute('data-session-id'),
          btn.getAttribute('data-project-id')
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
          if (sessionId && projectId)
            writeRoomProject(sessionId, (session) => change(session, projectId));
        })
      );
    }
    list.querySelectorAll('.library-add-survey').forEach((btn) => {
      btn.addEventListener('click', () => {
        openRoomForNewProject(btn.getAttribute('data-session-id'));
      });
    });
    restoreMenuFocus();
  }

  /**
   * @param {string|null} sessionId
   * @param {string|null} projectId
   */
  function openRoomOnProject(sessionId, projectId) {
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
  }

  /**
   * @param {string|null} sessionId
   * @param {string|null} projectId
   */
  function restoreRoomProject(sessionId, projectId) {
    if (!sessionId || !projectId) return;
    writeRoomProject(sessionId, (session) => restoreSurveyProject(session, projectId));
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
    }
    renderLibraryPanel();
  }

  /**
   * @param {string|null} sessionId
   */
  function openRoomForNewProject(sessionId) {
    if (!sessionId) return;
    if (api.prepareLeaveMeasure?.().blocked) return;
    if (intakeDraft.persistIntakeDraftNow()?.ok === false) return;
    if (getSession()?.id !== sessionId) {
      const opened = library.openLibrarySession(sessionId);
      if (!opened.ok) {
        showStorageError(opened.error);
        return;
      }
      closePhotoAnnotator();
      api.resetIllustratedReportState?.();
    }
    api.renderIntake();
    api.closeHomeView();
    const details = /** @type {HTMLDetailsElement|null} */ ($('survey-project-create'));
    if (details) details.open = true;
    $('survey-project-new-name')?.focus();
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
    const r = library.onStorageSync(ev);
    if (!r) return;
    if (r.kind === 'same_session') {
      banners.showMultiTabBanner(r.banner);
      if (r.session.stage !== r.prevStage) api.setStageVisibility();
      else if (r.session.stage === 'intake') api.renderIntake();
      else if (r.session.stage === 'guided_measure') api.renderGuideStep();
      else if (r.session.stage === 'review') api.renderReview();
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

  async function onDownloadLibraryBackup() {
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
    setPendingDraft(null, false);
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
      if (!quiet) showSyncMsg('error', errText);
      return { ok: false, error: errText };
    }
    const statusEl = $('sync-status');
    const r = await library.fetchSyncStatus();
    if (!r.ok) {
      if (silentIfUnauthenticated) return r;
      if (statusEl)
        statusEl.textContent = systemError(r.error || t('sync.msg.fail', locale()), locale());
      if (!quiet) showSyncMsg('error', r.error || t('sync.msg.fail', locale()));
      return r;
    }
    if (silentIfUnauthenticated && !r.syncEnabled) return r;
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
    if (r.syncEnabled) {
      const listed = await library.fetchSyncLibrary();
      if (listed.ok) fillRemoteSelect(listed.library);
      if (quiet && library.syncOnlineNow) {
        const online = await library.syncOnlineNow({ includePhoto: false });
        if (online?.ok && online.syncEnabled) {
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
        }
      }
    }
    if (!quiet) showSyncMsg('success', r.listenHint || statusText);
    return r;
  }

  async function onSyncPush() {
    const tokenInput = /** @type {HTMLInputElement|null} */ ($('sync-token'));
    const savedToken = persistManualSyncToken(tokenInput);
    if (!savedToken.ok) {
      const errText = savedToken.error || t('sync.msg.fail', locale());
      showSyncMsg('error', errText);
      return { ok: false, error: errText };
    }
    const r = await library.pushActiveToSync({ includePhoto: includePhotoChecked() });
    if (!r.ok) {
      showSyncMsg('error', r.error || t('sync.msg.fail', locale()));
      return r;
    }
    showSyncMsg(
      r.partial ? 'warn' : 'success',
      t(r.partial ? 'sync.msg.partialMedia' : 'sync.msg.pushed', locale())
    );
    void onSyncStatus();
    return r;
  }

  /**
   * @param {'new'|'merge'} mode
   */
  async function onSyncPull(mode) {
    const tokenInput = /** @type {HTMLInputElement|null} */ ($('sync-token'));
    const savedToken = persistManualSyncToken(tokenInput);
    if (!savedToken.ok) {
      const errText = savedToken.error || t('sync.msg.fail', locale());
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
      showSyncMsg('error', r.error || t('sync.msg.fail', locale()));
      return r;
    }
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
  }

  /**
   * @param {{ runInitialSync?: boolean }} [panelOpts]
   */
  function bindSyncPanel(panelOpts = {}) {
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
    renderRecoveryCenter,
    renderLibraryPanel,
    fillProjectSelects,
    activeProjectMeta,
    openLibrarySession,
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
    setPendingNewProject: (p) => {
      const pending = pendingNewProject;
      const dropFresh = !p && pendingCreatedByConfirm && pending?.id;
      if (dropFresh) {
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
