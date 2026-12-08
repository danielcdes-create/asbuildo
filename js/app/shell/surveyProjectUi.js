// @ts-check
import { surveyProjectText } from '../../domain/surveyProjectI18n.js';
import { confirmDialog } from '../../ui/appModal.js';
import {
  activeSurveyProject,
  addSurveyProject,
  archiveSurveyProject,
  completeSurveyProject,
  isRealSurveyProject,
  listSurveyProjects,
  projectLifecycleStatus,
  reopenSurveyProject,
  selectSurveyProject,
  restoreSurveyProject,
  updateSurveyProject,
  PROJECT_KINDS,
  projectSteps,
  sharedMeasurementSignature,
  projectReviewWarnings,
  applyIntervention,
  applyInterventionPreset,
} from '../../domain/surveyProjects.js';
import {
  effectiveElectricalCount,
  scopeControlsToIntervention,
} from '../../domain/interventionChecklist.js';
import { stepsForSession } from '../sessionHelpers.js';
import { patchSurveyDocument } from '../../domain/surveyDocument.js';
import {
  renderScopeContextSummaryHtml,
  renderSurveyProjectPanelHtml,
  surveyProjectStatusBadgeHtml,
} from '../../ui/surveyProjectView.js';

export function createSurveyProjectUi(api) {
  const { $, getSession, store, escapeHtml: esc } = api;
  const tr = (text) => surveyProjectText(text, getSession().settings?.locale);
  let contextSetupExpandedForId = null;

  function hasRecordedPointEvidence(rec) {
    if (!rec || typeof rec !== 'object') return false;
    if (rec.measureLater || rec.status === 'later') return false;
    return Boolean(
      rec.asBuiltMm != null ||
      rec.notApplicable === true ||
      rec.status === 'absent' ||
      rec.status === 'unmeasured' ||
      (typeof rec.pointFunction === 'string' && rec.pointFunction.trim().length > 0) ||
      [rec.reading1, rec.reading2, rec.reading3].some(
        (v) => typeof v === 'number' && Number.isFinite(v)
      )
    );
  }

  function formatPointMetrics(session, project) {
    const focused = projectSteps(session, project);
    const activeSteps = focused || stepsForSession({ ...session, activeProjectId: 'whole' });
    const plannedCount = activeSteps.length;
    const collectedCount = activeSteps.filter((st) =>
      hasRecordedPointEvidence(session.measures?.[st.id])
    ).length;
    const pendingCount = Math.max(0, plannedCount - collectedCount);
    return `${plannedCount} ${tr('pontos previstos')} · ${collectedCount} ${tr('pontos coletados')} · ${pendingCount} ${tr('pendentes')}`;
  }

  function renderScopeContextSummary(session, p, hasProject, projects, live) {
    const summaryEl = $('scope-context-summary');
    const setupEl = $('scope-context-setup');
    const roomTrim = String(session.roomName || '').trim();
    const shouldCollapseSetup = hasProject || (Boolean(roomTrim) && projects.length > 0);
    const showSetup = !shouldCollapseSetup || contextSetupExpandedForId === session.id;

    if (setupEl) {
      setupEl.hidden = !showSetup;
      setupEl.classList.toggle('hidden', !showSetup);
    }
    if (!summaryEl) return;
    if (!shouldCollapseSetup) {
      summaryEl.hidden = true;
      summaryEl.classList.add('hidden');
      summaryEl.innerHTML = '';
      return;
    }

    const workMeta = api.activeProjectMeta?.() || { id: null, name: '' };
    summaryEl.hidden = false;
    summaryEl.classList.remove('hidden');
    summaryEl.innerHTML = renderScopeContextSummaryHtml({
      session,
      project: p,
      hasProject,
      liveCount: live.length,
      showSetup,
      workName: workMeta.name || '',
      tr,
      esc,
    });

    $('btn-scope-manage-projects')?.addEventListener('click', () => {
      if (api.openHomeAtCurrentRoom) api.openHomeAtCurrentRoom();
      else api.openHomeView?.();
    });
    $('btn-scope-edit-context')?.addEventListener('click', () => {
      contextSetupExpandedForId = contextSetupExpandedForId === session.id ? null : session.id;
      renderScopeContextSummary(
        getSession(),
        activeSurveyProject(getSession()),
        isRealSurveyProject(getSession()),
        projects,
        live
      );
    });
  }

  /**
   * @param {any} next
   * @param {string} [focus]
   * @param {boolean} [redraw]
   * @param {any} [persistOpts]
   */
  function commit(next, focus, redraw = true, persistOpts = undefined) {
    if (api.prepareLeaveMeasure?.().blocked) return false;
    const draft = api.intakeDraft.persistIntakeDraftNow();
    if (draft?.ok === false) return false;
    const previous = store.getState();
    store.setState({
      session: next,
      stepIndex: 0,
      guideListSubview: 'menu',
      proPendingAction: null,
      proActiveCreationQueue: null,
    });
    const result = api.persist(persistOpts);
    if (!result?.ok) {
      store.setState(previous);
      if ($('survey-project-message'))
        $('survey-project-message').textContent = tr(
          'Não foi possível salvar. Exporte um backup antes de sair.'
        );
      return false;
    }
    if (redraw) renderSurveyProjects();
    api.updateAppChrome();
    if (focus && redraw) $(focus)?.focus();
    return true;
  }

  /** @type {{ sessionId: string | null, kind: string, newName: string, open: boolean | null }} */
  let createProjectDraft = { sessionId: null, kind: '', newName: '', open: null };

  function renderSurveyProjects() {
    const host = $('survey-project-panel');
    if (!host) return;
    const session = getSession(),
      p = activeSurveyProject(session),
      steps = projectSteps(session);
    const projects = listSurveyProjects(session, { includeArchived: true });
    const live = projects.filter((row) => !row.archived);
    const hasProject = isRealSurveyProject(session, p);
    const hasWhole = projects.some((row) => row.id === 'whole');
    const shared = Object.entries(session.measures || {}).filter(
      ([id]) => !id.startsWith('target_')
    );
    const roomSteps = stepsForSession({ ...session, activeProjectId: 'whole' });

    if (createProjectDraft.sessionId !== session.id || hasProject) {
      createProjectDraft = { sessionId: session.id, kind: '', newName: '', open: null };
    } else {
      const prevKindEl = /** @type {HTMLSelectElement|null} */ ($('survey-project-kind'));
      const prevNameEl = /** @type {HTMLInputElement|null} */ ($('survey-project-new-name'));
      const prevDetails = /** @type {HTMLDetailsElement|null} */ ($('survey-project-create'));
      if (prevKindEl?.value) createProjectDraft.kind = prevKindEl.value;
      if (prevNameEl) createProjectDraft.newName = prevNameEl.value;
      if (prevDetails) createProjectDraft.open = Boolean(prevDetails.open);
    }

    renderScopeContextSummary(session, p, hasProject, projects, live);

    delete host.dataset.goalTouched;
    host.innerHTML = renderSurveyProjectPanelHtml({
      session,
      project: p,
      steps,
      projects,
      hasProject,
      hasWhole,
      shared,
      roomSteps,
      pointMetricsText: hasProject ? formatPointMetrics(session, p) : '',
      fmt: api.fmt,
      tr,
      esc,
    });

    /**
     * @param {any} changes
     * @param {string} [focus]
     * @param {any} [persistOpts]
     */
    const patch = (changes, focus, persistOpts = undefined) => {
      if (!commit(updateSurveyProject(getSession(), changes), focus, false, persistOpts)) return;
      const cur = getSession();
      const saved = activeSurveyProject(cur);
      if ($('survey-project-installation'))
        $('survey-project-installation').checked = saved.installationVerified;
      const option = $('survey-project-select')?.selectedOptions?.[0];
      if (option) option.textContent = saved.name;
      const headingName = host.querySelector('.survey-project-editor-heading strong');
      if (headingName) headingName.textContent = saved.name;
      const status = projectLifecycleStatus(cur, saved);
      const statusNode = host.querySelector('.survey-project-editor-bar .survey-project-status');
      if (statusNode) {
        statusNode.outerHTML = surveyProjectStatusBadgeHtml(
          status,
          Boolean(saved.archived),
          tr,
          esc
        );
      }
      const lifecycleButton = host.querySelector(
        '.survey-project-editor-actions .survey-project-complete, .survey-project-editor-actions .survey-project-reopen'
      );
      if (lifecycleButton) {
        lifecycleButton.classList.toggle('survey-project-complete', status !== 'completed');
        lifecycleButton.classList.toggle('survey-project-reopen', status === 'completed');
        lifecycleButton.textContent = tr(status === 'completed' ? 'Reabrir' : 'Concluir');
      }
      const warnEl = $('survey-project-warnings');
      if (warnEl) {
        const nextWarn = projectReviewWarnings(cur).join(' ');
        warnEl.textContent = nextWarn;
        warnEl.classList.toggle('hidden', !nextWarn);
      }
      if ($('survey-project-point-summary')) {
        $('survey-project-point-summary').textContent = formatPointMetrics(cur, saved);
      }
      renderScopeContextSummary(
        cur,
        saved,
        isRealSurveyProject(cur, saved),
        listSurveyProjects(cur, { includeArchived: true }),
        listSurveyProjects(cur, { includeArchived: false })
      );
    };
    const syncGoalCards = (selectedKind) => {
      host.querySelectorAll('.breeze-goal-card[data-goal-kind]').forEach((card) => {
        const k = card.getAttribute('data-goal-kind');
        const active = k === selectedKind;
        card.classList.toggle('is-selected', active);
        card.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    };
    host.querySelectorAll('.breeze-goal-card[data-goal-kind]').forEach((card) => {
      card.addEventListener('click', () => {
        if (/** @type {HTMLButtonElement} */ (card).disabled) return;
        host.dataset.goalTouched = '1';
        const nextKind = card.getAttribute('data-goal-kind') || '';
        const sel = /** @type {HTMLSelectElement|null} */ ($('survey-project-kind'));
        if (sel && nextKind) {
          sel.value = nextKind;
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        }
      });
    });
    $('survey-project-kind')?.addEventListener('change', () => {
      host.dataset.goalTouched = '1';
      const name = /** @type {HTMLInputElement|null} */ ($('survey-project-new-name'));
      const kind = /** @type {HTMLSelectElement|null} */ ($('survey-project-kind'))?.value || '';
      createProjectDraft.kind = kind;
      if (kind) syncGoalCards(kind);
      if (name && kind && !name.value.trim()) name.placeholder = tr(PROJECT_KINDS[kind]);
    });
    $('survey-project-new-name')?.addEventListener('input', (ev) => {
      createProjectDraft.newName = /** @type {HTMLInputElement} */ (ev.currentTarget).value || '';
    });
    $('survey-project-create')?.addEventListener('toggle', (ev) => {
      createProjectDraft.open = Boolean(/** @type {HTMLDetailsElement} */ (ev.currentTarget).open);
    });
    if (!hasProject && createProjectDraft.sessionId === session.id) {
      const sel = /** @type {HTMLSelectElement|null} */ ($('survey-project-kind'));
      const nameEl = /** @type {HTMLInputElement|null} */ ($('survey-project-new-name'));
      const detailsEl = /** @type {HTMLDetailsElement|null} */ ($('survey-project-create'));
      if (
        sel &&
        createProjectDraft.kind &&
        !(createProjectDraft.kind === 'room' && hasWhole) &&
        Object.prototype.hasOwnProperty.call(PROJECT_KINDS, createProjectDraft.kind)
      ) {
        sel.value = createProjectDraft.kind;
        syncGoalCards(createProjectDraft.kind);
        if (nameEl && !createProjectDraft.newName.trim()) {
          nameEl.placeholder = tr(PROJECT_KINDS[createProjectDraft.kind]);
        }
      }
      if (nameEl && createProjectDraft.newName) {
        nameEl.value = createProjectDraft.newName;
      }
      if (detailsEl && createProjectDraft.open !== null) {
        detailsEl.open = createProjectDraft.open;
      }
    }
    const openProject = (id) => {
      let next = getSession();
      const archived = next.surveyProjects.find((row) => row.id === id)?.archived;
      if (archived) next = restoreSurveyProject(next, id);
      if (!commit(selectSurveyProject(next, id), 'survey-project-name')) return;
      api.renderIntake();
    };
    $('survey-project-select').onchange = (event) => {
      openProject(event.target.value);
      $('survey-project-select')?.focus();
    };
    host.querySelectorAll('.survey-project-open').forEach((btn) => {
      btn.addEventListener('click', () => openProject(btn.getAttribute('data-project-id')));
    });
    host.querySelectorAll('.survey-project-complete, .survey-project-reopen').forEach((btn) =>
      btn.addEventListener('click', () => {
        try {
          const session = getSession();
          const id = btn.getAttribute('data-project-id');
          const wasCompleted = projectLifecycleStatus(session, id) === 'completed';
          const change = wasCompleted ? reopenSurveyProject : completeSurveyProject;
          const next = change(session, id);
          if (commit(next)) {
            api.renderIntake();
            if (!wasCompleted && $('survey-project-message')) {
              const scoped = id === next.activeProjectId ? next : selectSurveyProject(next, id);
              const openMandatory = (projectSteps(scoped) || []).filter((st) => {
                if (st.kind && st.kind !== 'measure') return false;
                if (st.required === false || st.dispensed) return false;
                const e = scoped.measures?.[st.id];
                return !(
                  e &&
                  ((e.status === 'ok' && !e.needsRecollect) ||
                    e.notApplicable ||
                    e.status === 'absent')
                );
              }).length;
              $('survey-project-message').textContent =
                openMandatory > 0
                  ? tr(
                      `Coleta marcada como concluída com ${openMandatory} item(ns) obrigatório(s) em aberto. Atenção: conclusão de campo não equivale à aprovação técnica para fabricação.`
                    )
                  : tr(
                      'Coleta de campo marcada como concluída. Para liberar corte/produção, conclua a revisão técnica na aba Revisar.'
                    );
            }
          }
        } catch (error) {
          $('survey-project-message').textContent = tr(
            error instanceof Error ? error.message : String(error)
          );
        }
      })
    );
    host.querySelectorAll('.survey-project-restore').forEach((btn) => {
      btn.addEventListener('click', () => {
        try {
          if (!commit(restoreSurveyProject(getSession(), btn.getAttribute('data-project-id'))))
            return;
          api.renderIntake();
        } catch (e) {
          $('survey-project-message').textContent = e instanceof Error ? e.message : String(e);
        }
      });
    });
    host.querySelectorAll('.survey-project-archive-one').forEach((btn) => {
      btn.addEventListener('click', () => {
        try {
          if (!commit(archiveSurveyProject(getSession(), btn.getAttribute('data-project-id'))))
            return;
          api.renderIntake();
        } catch (e) {
          $('survey-project-message').textContent = e instanceof Error ? e.message : String(e);
        }
      });
    });
    host.querySelectorAll('[data-count-target]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-count-target') || '';
        const input = /** @type {HTMLInputElement|null} */ ($(targetId));
        if (!input) return;
        const delta = Number(btn.getAttribute('data-count-delta')) || 0;
        const next = Math.max(0, Math.min(12, (Number(input.value) || 0) + delta));
        input.value = String(next);
        const out = $(`${targetId}-value`);
        if (out) out.textContent = String(next);
        input.dispatchEvent(new Event('change', { bubbles: true }));
      });
    });

    async function applyScopeCountChange(el, key) {
      const originSession = getSession();
      const originSessionId = originSession.id;
      const originSessionEpoch = store.getState().sessionEpoch;
      const originWipeEpoch = store.getState().wipeEpoch || 0;
      const curProj = activeSurveyProject(originSession);
      const originProjectId = curProj.id;
      const prevCount =
        key === 'electricalCount' ? effectiveElectricalCount(curProj) : Number(curProj[key] || 0);
      const nextCount = Math.max(0, Math.min(12, Math.floor(Number(el.value) || 0)));
      const previewSession = updateSurveyProject(originSession, { [key]: nextCount });
      const beforeSteps = projectSteps(originSession, curProj) || [];
      const afterProj = activeSurveyProject(previewSession);
      const afterSteps = projectSteps(previewSession, afterProj) || [];
      const afterIds = new Set(afterSteps.map((s) => s.id));
      const addedSteps = afterSteps.filter((s) => !beforeSteps.some((b) => b.id === s.id));
      const removedSteps = beforeSteps.filter((s) => !afterIds.has(s.id));
      const measuredRemoved = removedSteps.filter((s) =>
        hasRecordedPointEvidence(originSession.measures?.[s.id])
      );

      if (measuredRemoved.length > 0) {
        const sample = measuredRemoved
          .map((s) => s.title || s.id)
          .slice(0, 3)
          .join(', ');
        const ok = await confirmDialog(
          `Reduzir escopo deste projeto?\n\nEsta alteração deixará de exigir ${measuredRemoved.length} ponto(s) que já possuem leitura registrada (${sample}).\n\nO histórico de medições será preservado sem exclusão caso voltem ao escopo.`,
          {
            title: 'Confirmar alteração de escopo',
            confirmLabel: 'Confirmar redução',
            cancelLabel: 'Manter escopo',
          }
        );
        const liveState = store.getState();
        const liveSession = getSession();
        if (
          liveState.wipeInProgress ||
          (liveState.wipeEpoch || 0) !== originWipeEpoch ||
          liveSession.id !== originSessionId ||
          liveState.sessionEpoch !== originSessionEpoch ||
          activeSurveyProject(liveSession).id !== originProjectId
        ) {
          return;
        }
        if (!ok) {
          el.value = String(prevCount);
          const out = $(`${el.id}-value`);
          if (out) out.textContent = String(prevCount);
          return;
        }
      }

      if (key === 'electricalCount') {
        commit(updateSurveyProject(getSession(), { [key]: nextCount }), el.id);
      } else {
        patch({ [key]: nextCount }, el.id);
      }
      const msgEl = $('survey-project-message');
      if (msgEl && (addedSteps.length > 0 || removedSteps.length > 0)) {
        const parts = [];
        if (addedSteps.length > 0) parts.push(`+${addedSteps.length} ponto(s) adicionado(s)`);
        if (removedSteps.length > 0)
          parts.push(
            `${removedSteps.length} ponto(s) ocultado(s)${measuredRemoved.length > 0 ? ' (medições preservadas)' : ''}`
          );
        msgEl.textContent = `Escopo atualizado: ${parts.join(' · ')}.`;
      }
    }

    /** @type {Map<string, ReturnType<typeof setTimeout>>} */
    const inputTimers = new Map();
    for (const [id, key] of [
      ['name', 'name'],
      ['notes', 'notes'],
      ['ceiling', 'ceiling'],
      ['mounting', 'mounting'],
      ['openings', 'openingCount'],
      ['obstacles', 'obstacleCount'],
      ['electrical', 'electricalCount'],
    ]) {
      const el = $(`survey-project-${id}`);
      if (el) {
        const flushDeferredChrome = () => {
          const pending = inputTimers.get(key);
          if (!pending) return;
          clearTimeout(pending);
          inputTimers.delete(key);
          api.refreshStorageQuotaBanners();
          api.renderLibraryPanel();
          void api.library?.syncOnlineNow?.({ includePhoto: false });
        };
        el.onchange = () => {
          const hadPending = inputTimers.has(key);
          flushDeferredChrome();
          if (!hadPending) {
            if (['openingCount', 'obstacleCount', 'electricalCount'].includes(key)) {
              void applyScopeCountChange(/** @type {HTMLInputElement} */ (el), key);
              return;
            }
            patch({ [key]: el.value }, el.id);
          }
        };
        if (['name', 'notes'].includes(key)) {
          el.onblur = () => {
            flushDeferredChrome();
          };
          el.oninput = () => {
            patch({ [key]: el.value }, el.id, { online: false, lightweight: true });
            const prev = inputTimers.get(key);
            if (prev) clearTimeout(prev);
            const startWipe = store.getState().wipeEpoch || 0;
            const timer = setTimeout(() => {
              inputTimers.delete(key);
              if ((store.getState().wipeEpoch || 0) !== startWipe) return;
              api.refreshStorageQuotaBanners();
              api.renderLibraryPanel();
              void api.library?.syncOnlineNow?.({ includePhoto: false });
            }, 250);
            /** @type {any} */ (timer)?.unref?.();
            inputTimers.set(key, timer);
          };
        }
      }
    }
    const datumOriginEl = /** @type {HTMLInputElement|null} */ ($('survey-project-datum-origin'));
    if (datumOriginEl) {
      /** @type {ReturnType<typeof setTimeout> | null} */
      let datumTimer = null;
      const flushDatum = () => {
        if (!datumTimer) return;
        clearTimeout(datumTimer);
        datumTimer = null;
        api.refreshStorageQuotaBanners();
        api.renderLibraryPanel();
        void api.library?.syncOnlineNow?.({ includePhoto: false });
      };
      datumOriginEl.onchange = () => {
        const hadPending = Boolean(datumTimer);
        flushDatum();
        if (!hadPending) {
          commit(
            patchSurveyDocument(getSession(), { datum: { originNote: datumOriginEl.value } }),
            datumOriginEl.id
          );
        }
      };
      datumOriginEl.onblur = () => {
        flushDatum();
      };
      datumOriginEl.oninput = () => {
        commit(
          patchSurveyDocument(getSession(), { datum: { originNote: datumOriginEl.value } }),
          datumOriginEl.id,
          false,
          { online: false, lightweight: true }
        );
        if (datumTimer) clearTimeout(datumTimer);
        const startWipe = store.getState().wipeEpoch || 0;
        datumTimer = setTimeout(() => {
          datumTimer = null;
          if ((store.getState().wipeEpoch || 0) !== startWipe) return;
          api.refreshStorageQuotaBanners();
          api.renderLibraryPanel();
          void api.library?.syncOnlineNow?.({ includePhoto: false });
        }, 250);
        /** @type {any} */ (datumTimer)?.unref?.();
      };
    }
    $('survey-project-reviewed')?.addEventListener('click', () =>
      patch({ reviewedShared: sharedMeasurementSignature(getSession()) }, 'survey-project-reviewed')
    );
    $('survey-project-installation')?.addEventListener('change', (e) =>
      patch({ installationVerified: e.target.checked }, 'survey-project-installation')
    );
    const saveIntervention = () => {
      if (!$('lev-placement')) return;
      commit(
        applyIntervention(
          getSession(),
          scopeControlsToIntervention({
            placement: $('lev-placement').value,
            sides: $('lev-sides').value,
            top: $('lev-top').value,
            support: $('lev-support').value,
            column: Boolean($('lev-column')?.checked),
            shelves: Boolean($('lev-shelves')?.checked),
            installMethod: $('lev-install').value,
            electrical: $('lev-electrical').value,
            baseboardPresent: $('lev-bb-present').value,
            baseboardAction: $('lev-bb-action').value,
            baseboardInterference: $('lev-bb-inter').value,
          })
        ),
        'lev-placement'
      );
    };
    for (const id of [
      'lev-placement',
      'lev-sides',
      'lev-top',
      'lev-support',
      'lev-column',
      'lev-shelves',
      'lev-install',
      'lev-electrical',
      'lev-bb-present',
      'lev-bb-action',
      'lev-bb-inter',
    ]) {
      $(id)?.addEventListener('change', saveIntervention);
    }
    host.querySelectorAll('[data-lev-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const presetId = btn.getAttribute('data-lev-preset') || '';
        if (!presetId) return;
        commit(applyInterventionPreset(getSession(), presetId), 'lev-placement');
      });
    });
    const addBtn = $('survey-project-add');
    if (addBtn) {
      addBtn.onclick = () => {
        try {
          const kind = $('survey-project-kind').value;
          const typed = $('survey-project-new-name').value;
          if (
            !commit(
              addSurveyProject(getSession(), {
                name: typed.trim() || PROJECT_KINDS[kind],
                kind,
              })
            )
          )
            return;
          api.renderIntake();
          $('survey-project-name')?.focus();
        } catch (e) {
          $('survey-project-message').textContent = e instanceof Error ? e.message : String(e);
        }
      };
    }
    $('survey-project-archive')?.addEventListener('click', () => {
      try {
        if (!commit(archiveSurveyProject(getSession(), activeSurveyProject(getSession()).id)))
          return;
        api.renderIntake();
        $('survey-project-select')?.focus();
      } catch (e) {
        $('survey-project-message').textContent = e instanceof Error ? e.message : String(e);
      }
    });
    const kind = $('location-kind');
    if (kind) {
      kind.value = session.locationKind || 'room';
      kind.onchange = () => {
        if (!commit({ ...getSession(), locationKind: kind.value })) return;
        api.renderIntake();
        kind.focus();
      };
    }
    const roomLabel = document.querySelector('label[for="room-name"]');
    if (roomLabel)
      roomLabel.textContent =
        session.locationKind === 'work'
          ? tr('Nome desta coleta (obrigatório)')
          : tr('Nome do cômodo (obrigatório)');
    document.body.classList.toggle('focused-survey-project', Boolean(steps));
  }
  return { renderSurveyProjects };
}
