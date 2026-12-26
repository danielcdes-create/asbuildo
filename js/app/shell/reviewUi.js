// @ts-check
import { resolveMeasureConflict } from '../../domain/measureConflicts.js';
import { buildSurveyZip } from '../../domain/surveyZip.js';
import { composeMeasurementPhoto } from '../adapters/measurementPhotoExportAdapter.js';
import {
  getDefaultMeasurementMediaAdapter,
  blobToDataUrl,
} from '../adapters/measurementMediaAdapter.js';
import { compressPhotoDataUrl } from '../../domain/photo.js';
import {
  isTauriNativeRuntime,
  tauriExportBlob,
  tauriPresentIllustratedReport,
} from '../adapters/tauriNativeBridge.js';
/**
 * Revisão: checklist, auditoria, export, inclinações.
 */

import {
  runSessionAudit,
  setDesignMeasure,
  discardMeasureReadings,
  buildMissingChecklist,
  listCeilingHeights,
  addSlope,
  removeSlope,
  displayMeasureTitle,
  canApproveTechnicalReview,
  evaluateSession,
} from '../../domain/session.js';
import { resolveSpreadToleranceMm } from '../../domain/consensus.js';
import { acknowledgeReviewAlert } from '../../domain/measureField.js';
import { LEGACY_REPEAT_CRITERION_MM } from '../../domain/validationEngine.js';
import { instrumentLabel } from '../../domain/export.js';
import { listOpeningSquareProofs } from '../../domain/audit.js';
import { collectionPresentation } from '../../domain/interventionChecklist.js';
import {
  exportCadBimText,
  exportCadBimJson,
  exportHumanReport,
  exportMeasuresCsv,
  exportDxfR12,
  encodeAnsi1252Bytes,
  exportCutListText,
  exportInstallSheetsText,
  buildIllustratedReportHtml,
  buildSurveyPackText,
  isHorizontalFloorPlanDispensed,
} from '../../domain/export.js';
import {
  buildTradeCompleteness,
  incrementSurveyRevision,
  invalidateFrozenDocument,
  reopenSurveyRevision,
  listInterferences,
} from '../../domain/surveyDocument.js';
import { activeSurveyProject, isFocusedProject } from '../../domain/surveyProjects.js';
import { pushSessionSnapshot } from '../../domain/sessionHistory.js';
import { createSignaturePad } from '../../ui/signaturePad.js';
import { closePhotoOverlayEditors } from '../../ui/photoOverlayEditor.js';
import { pickMaxDeltaHeightPair } from '../../domain/slope.js';
import { renderReviewStage } from '../../ui/reviewView.js';
import { wireReviewGroupNav } from '../../ui/reviewGroups.js';
import {
  collapseAllReviewSections,
  syncAllReviewInfoPanelSlots,
  wireReviewCollapsibles,
} from '../../ui/reviewCollapsible.js';
import { renderPlanningZonesPanel, emptyPlanningZoneDraft } from '../../ui/planningZonesView.js';
import { renderSpatialLayoutPanel } from '../../ui/spatialLayoutView.js';
import {
  createPlanningZone,
  normalizePlanningZones,
  removePlanningZone,
} from '../../domain/planningZones.js';
import { applyChromeI18n, t, localizeGuideStep } from '../../domain/i18n.js';
import { parseUserLinear } from '../../domain/units.js';
import { systemText, systemHtml, systemError, uiText } from '../../domain/uiSystemText.js';
import { getLastBackupAt, shouldRemindBackup } from '../../domain/fieldPrefs.js';
import { hasAiPhotoConsent } from '../../domain/privacy.js';
import { ensureSettings, ensureScope, measureStepsForSession } from '../sessionHelpers.js';
import { approveSessionForFabrication } from '../../domain/geometricIntelligence.js';
import {
  attachAiDiagnosticsToSession,
  buildAiDiagnosticsPromptPayload,
  buildTechnicalDiagnostics,
} from '../../domain/technicalDiagnostics.js';

/**
 * @param {import('./domShell.js').ShellApi} api
 */
export function createReviewUi(api) {
  const { $, store, getSession, escapeHtml, fmt } = api;
  const loc = () => getSession().settings?.locale;
  const titleFor = (step, entry) => displayMeasureTitle(localizeGuideStep(step, loc()), entry);

  const signatureCanvas = /** @type {HTMLCanvasElement|null} */ ($('signature-pad-canvas'));
  const signaturePad = signatureCanvas ? createSignaturePad({ canvas: signatureCanvas }) : null;

  /** @type {import('../../ui/planningZonesView.js').PlanningZoneDraft} */
  let planningZoneDraft = emptyPlanningZoneDraft();
  let aiDiagBusy = false;
  store.subscribe((state, previous) => {
    const curScopeKey = `${state.session.id}::${state.session.activeProjectId || 'whole'}`;
    const prevScopeKey = `${previous.session.id}::${previous.session.activeProjectId || 'whole'}`;
    if (curScopeKey === prevScopeKey) return;
    const sameRoomDiffProject = state.session.id === previous.session.id;
    collapseAllReviewSections($('panel-review'));
    resetPlanningZoneDraft();
    closePhotoOverlayEditors();
    closeReportPreviewDialog({ restoreFocus: false });
    if (!sameRoomDiffProject) resetIllustratedReportState();
    reviewTableFilter = 'all';
    reviewTableQuery = '';
    reviewTableWall = '';
    const searchInput = /** @type {HTMLInputElement|null} */ ($('review-table-search'));
    if (searchInput) searchInput.value = '';
    const wallSelect = /** @type {HTMLSelectElement|null} */ ($('review-table-wall-filter'));
    if (wallSelect) wallSelect.value = '';
    for (const id of ['slope-L', 'slope-dir']) {
      const input = /** @type {HTMLInputElement|null} */ ($(id));
      if (input) input.value = '';
    }
    for (const id of ['slope-msg', 'copy-msg']) {
      const message = $(id);
      if (message) {
        message.textContent = '';
        message.classList.add('hidden');
      }
    }
  });

  function openGuideAtStepId(stepId) {
    if (api.prepareLeaveMeasure?.().blocked) return { ok: false, reason: 'leave_blocked' };
    const r = api.guide.openGuideAtStepId(stepId);
    if (r?.reason === 'storage_failed') {
      api.showStorageFailedMsg?.();
      return r;
    }
    if (r.ok) api.setStageVisibility();
    return r;
  }

  function renderMissingChecklist() {
    const wrap = $('missing-checklist');
    const summary = $('missing-checklist-summary');
    const list = $('missing-checklist-list');
    if (!wrap || !summary || !list) return;
    const cl = buildMissingChecklist(getSession(), measureStepsForSession(getSession()));
    summary.textContent = cl.total
      ? systemText(cl.summaryLine, loc())
      : systemText('Escopo sem pontos de medida.', loc());
    wrap.classList.toggle('complete', cl.total > 0 && cl.complete);
    if (!cl.actionItems.length) {
      list.innerHTML = cl.total
        ? `<li>${escapeHtml(systemText('Nada pendente — todos os pontos do escopo estão OK ou N/A.', loc()))}</li>`
        : `<li>${escapeHtml(systemText('Escopo sem pontos de medida.', loc()))}</li>`;
      return;
    }
    list.innerHTML = cl.actionItems
      .map((it) => {
        const tag =
          it.kind === 'recollect' ? 'recollect' : it.kind === 'partial' ? 'partial' : 'missing';
        const label = systemText(
          it.kind === 'recollect' ? 'Recoleta' : it.kind === 'partial' ? 'Parcial' : 'Pendente',
          loc()
        );
        const title = titleFor({ id: it.id, title: it.title }, getSession().measures[it.id]);
        const openAriaPrefix = uiText('Abrir no guia:', 'Open in guide:', loc());
        return `<li class="checklist-go" data-step-id="${escapeHtml(it.id)}" role="button" tabindex="0" aria-label="${escapeHtml(openAriaPrefix)} ${escapeHtml(it.title)}">
        <span class="tag tag-${tag}">${escapeHtml(label)}</span>
        <span class="checklist-go-title">${escapeHtml(title)}</span>
        <span class="checklist-go-hint">${uiText('→ ir ao guia', '→ open guide', loc())}</span>
      </li>`;
      })
      .join('');
    list.querySelectorAll('.checklist-go').forEach((el) => {
      const go = () => openGuideAtStepId(el.getAttribute('data-step-id') || '');
      el.addEventListener('click', go);
      el.addEventListener('keydown', (ev) => {
        const key = /** @type {KeyboardEvent} */ (ev).key;
        if (key === 'Enter' || key === ' ') {
          ev.preventDefault();
          go();
        }
      });
    });
  }

  function renderTradeCompleteness() {
    const summary = $('trade-completeness-summary');
    const list = $('trade-completeness-list');
    const wrap = $('trade-completeness');
    if (!summary || !list) return;
    const session = getSession();
    const trade = buildTradeCompleteness(session, measureStepsForSession(session));
    const gate = canApproveTechnicalReview(session);
    const planningReady = Boolean(trade.planningReady && gate.ok);
    summary.textContent = systemText(trade.summaryLine, loc());
    wrap?.classList.toggle('complete', planningReady);
    const doc = wrap?.ownerDocument || globalThis.document;
    if (wrap && doc?.createElement) {
      let criteria = $('technical-criteria-review');
      if (!criteria) {
        criteria = doc.createElement('section');
        criteria.id = 'technical-criteria-review';
        const bodyHost =
          typeof wrap.querySelector === 'function'
            ? wrap.querySelector('.review-collapsible-body') || wrap
            : wrap;
        bodyHost.append(criteria);
      }
      const loc = session.settings?.locale;
      const rules = evaluateSession(session).rules.filter(
        (rule) => rule.ruleId === 'repeat_amplitude' && rule.status !== 'not_applicable'
      );
      criteria.hidden = !rules.length;
      criteria.innerHTML =
        `<h4>${escapeHtml(t('review.criteria', loc))}</h4>` +
        rules
          .map((rule) => {
            const id = rule.inputIds[0] || '';
            const entry = id ? session.measures[id] : undefined;
            const step = measureStepsForSession(session).find((item) => item.id === id) || {
              id,
              title: id,
            };
            const title = titleFor(step, entry);
            const acquisition = t('review.acquisition', loc, {
              tol: String(
                entry?.acquisitionCriterion?.toleranceMm ??
                  resolveSpreadToleranceMm(
                    session.settings?.toleranceMm ?? session.toleranceMm,
                    entry?.instrument
                  )
              ),
              instrument:
                instrumentLabel(entry?.instrument, loc) || (loc === 'en-US' ? 'default' : 'padrão'),
            });
            const technical = t('review.legacyCriterion', loc, {
              tol: String(LEGACY_REPEAT_CRITERION_MM),
            });
            const action = t(
              rule.status === 'fail'
                ? 'review.repeatFail'
                : rule.status === 'pass'
                  ? 'review.repeatPass'
                  : 'review.repeatInsufficient',
              loc,
              { spread: String(entry?.spreadMm ?? '—') }
            );
            return `<p data-measure-id="${escapeHtml(id)}"><strong>${escapeHtml(title)}</strong><br>${escapeHtml(acquisition)} ${escapeHtml(technical)}<br>${escapeHtml(action)}</p>`;
          })
          .join('');
    }
    list.innerHTML = trade.items
      .map((it) => {
        const presented = collectionPresentation(
          {
            required: it.required === false ? false : true,
            emptyIsAttention: it.emptyIsAttention !== false,
            resolvedRequirement: it.resolvedRequirement,
            collectionTier: it.collectionTier,
            dispensed: it.dispensed === true,
            stale: it.stale === true,
            blocksNa: it.blocksNa === true,
          },
          it.ok ? 'ok' : 'missing',
          'Falta'
        );
        const tag = presented.kind;
        const label = systemText(presented.label, loc());
        const go = it.stepId
          ? ` class="checklist-go" data-step-id="${escapeHtml(it.stepId)}" role="button" tabindex="0"`
          : it.intakeField
            ? ` class="checklist-go" data-intake-id="${escapeHtml(it.intakeField)}" role="button" tabindex="0"`
            : '';
        return `<li${go}><span class="tag tag-${tag}">${escapeHtml(label)}</span> <span class="checklist-go-title">${escapeHtml(systemText(it.title, loc()))}</span></li>`;
      })
      .join('');
    list.querySelectorAll('.checklist-go').forEach((el) => {
      const go = () => {
        const intakeId = el.getAttribute('data-intake-id');
        if (intakeId) {
          api.openIntakeField?.(intakeId);
          return;
        }
        openGuideAtStepId(el.getAttribute('data-step-id') || '');
      };
      el.addEventListener('click', go);
      el.addEventListener('keydown', (event) => {
        if (['Enter', ' '].includes(/** @type {KeyboardEvent} */ (event).key)) {
          event.preventDefault();
          go();
        }
      });
    });
    const revBtn = $('btn-survey-revision');
    if (revBtn) {
      const isFrozenDoc = session.documentStatus === 'frozen' || Boolean(session.frozenRevisionId);
      const nextRev = (Number(session.surveyRevision) || 1) + 1;
      const revSpan = revBtn.querySelector('span');
      const label = isFrozenDoc
        ? uiText(`Nova revisão (v${nextRev})`, `New revision (v${nextRev})`, loc())
        : t('review.newRevision', loc());
      if (revSpan) revSpan.textContent = label;
      else revBtn.textContent = label;
    }
    const warn = $('surveyor-warning');
    if (warn) {
      const name = String(getSession().surveyorName || '').trim();
      if (!name) {
        warn.className = 'alert warn';
        warn.classList.remove('hidden');
        warn.textContent = t('review.surveyorMissing', session.settings?.locale);
      } else {
        warn.classList.add('hidden');
        warn.textContent = '';
      }
    }
  }

  function renderInterferences() {
    const tbody = $('interference-tbody');
    const empty = $('interference-empty');
    const countEl = $('interference-count');
    if (!tbody) return;
    const rows = listInterferences(getSession());
    if (countEl) countEl.textContent = `(${rows.length})`;
    tbody.innerHTML = rows
      .map(
        (row) =>
          `<tr><td>${escapeHtml(row.title)}</td><td>${escapeHtml(row.hostWallId || '—')}</td><td>${row.asBuiltMm != null ? escapeHtml(fmt(row.asBuiltMm)) : '—'}</td><td>${row.photoCount}</td></tr>`
      )
      .join('');
    if (empty) empty.classList.toggle('hidden', rows.length > 0);
  }

  function renderOpeningSquareProofs() {
    const tbody = $('opening-square-tbody');
    const empty = $('opening-square-empty');
    const countEl = $('opening-square-count');
    if (!tbody) return;
    const session = getSession();
    const loc = session?.settings?.locale;
    const rows = listOpeningSquareProofs(session);
    if (countEl) countEl.textContent = `(${rows.length})`;
    tbody.innerHTML = rows
      .map((row) => {
        let verdict = t('openingSquare.partial', loc);
        if (row.squareOk === true) verdict = t('openingSquare.ok', loc);
        else if (row.squareOk === false) verdict = t('openingSquare.warn', loc);
        return `<tr><td>${escapeHtml(row.title)}</td><td>${row.d1Mm != null ? escapeHtml(fmt(row.d1Mm)) : '—'}</td><td>${row.d2Mm != null ? escapeHtml(fmt(row.d2Mm)) : '—'}</td><td>${row.spreadMm != null ? escapeHtml(fmt(row.spreadMm)) : '—'}</td><td>${escapeHtml(verdict)}</td></tr>`;
      })
      .join('');
    if (empty) empty.classList.toggle('hidden', rows.length > 0);
  }

  function onReopenSurveyRevisionDom() {
    const session = getSession();
    const steps = measureStepsForSession(session);
    const snapshot = {
      reportText: exportHumanReport(session, steps),
      json: JSON.parse(JSON.stringify(exportCadBimJson(session, steps))),
    };
    const nextRev = Number(session.surveyRevision || 1) + 1;
    pushSessionSnapshot(session, {
      reason: 'reopen_survey_revision',
      description: `Antes da revisão v${nextRev}`,
    });
    store.setState({
      session: reopenSurveyRevision(session, { snapshot, reason: 'manual_reopen_revision' }),
    });
    if (api.persist()?.ok === false) {
      store.setState({ session });
      api.showStorageFailedMsg?.();
      return;
    }
    if (session.stage === 'guided_measure') {
      api.setStageVisibility?.();
      api.renderGuidePanel?.();
    } else renderReview();
    api.renderScopeControls?.();
    api.updateAppChrome?.();
  }

  function onSurveyRevisionDom() {
    const session = getSession();
    if (session.documentStatus === 'frozen' || Boolean(session.frozenRevisionId)) {
      onReopenSurveyRevisionDom();
      return;
    }
    const steps = measureStepsForSession(session);
    const snapshot = {
      reportText: exportHumanReport(session, steps),
      json: JSON.parse(JSON.stringify(exportCadBimJson(session, steps))),
    };
    pushSessionSnapshot(session, {
      reason: 'survey_revision',
      description: `Antes da versão ${Number(session.surveyRevision || 1) + 1}`,
    });
    store.setState({ session: incrementSurveyRevision(session, { snapshot }) });
    if (api.persist()?.ok === false) {
      store.setState({ session });
      api.showStorageFailedMsg?.();
      return;
    }
    if (typeof api.refreshStorageQuotaBanners === 'function') {
      renderReview();
    } else {
      renderTradeCompleteness();
    }
    api.updateAppChrome?.();
  }

  let surveyPackBusy = false;
  async function onSurveyPackDom(individual = false) {
    if (surveyPackBusy) return { ok: false, busy: true };
    surveyPackBusy = true;
    const btn = /** @type {HTMLButtonElement|null} */ (
      $(individual ? 'btn-download-export' : 'btn-survey-pack')
    );
    const copyMsg = $('copy-msg');
    if (btn) {
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
    }
    try {
      const session = api.syncEnsure();
      const steps = measureStepsForSession(session);
      const format = selectedExportFormat();
      const entry = individual ? exportEntry(session, steps, format) : null;
      const dxfDispensed = isHorizontalFloorPlanDispensed(session);
      const applicableModes = Object.keys(exportFormats).filter(
        (mode) => !(dxfDispensed && mode === 'dxf')
      );
      const zipEntries = entry
        ? null
        : [
            ...applicableModes.map((mode) => exportEntry(session, steps, mode)),
            { name: 'conferencia-do-levantamento.txt', text: buildSurveyPackText(session, steps) },
          ];
      if (entry && (!entry.text || !entry.text.trim())) {
        throw new Error(`Conteúdo vazio ao gerar ${entry.name}.`);
      }
      if (zipEntries) {
        const emptyItem = zipEntries.find((item) => !item.text || !item.text.trim());
        if (emptyItem) {
          throw new Error(`Conteúdo vazio ao empacotar ${emptyItem.name}.`);
        }
      }
      const blob = entry
        ? new Blob([entry.bytes ? /** @type {BlobPart} */ (entry.bytes) : entry.text], {
            type: entry.mime,
          })
        : buildSurveyZip(/** @type {NonNullable<typeof zipEntries>} */ (zipEntries));
      const rawRoom =
        String(session.roomName || session.id || 'levantamento')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^\w\-]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 40) || 'levantamento';
      const activeProj = activeSurveyProject(session);
      const rawProj =
        isFocusedProject(session) && activeProj?.name
          ? '-' +
            (String(activeProj.name)
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .replace(/[^\w\-]+/g, '_')
              .replace(/^_+|_+$/g, '')
              .slice(0, 32) || activeProj.id)
          : '';
      const prefix = `asbuildo-levantamento-${rawRoom}${rawProj}-v${session.surveyRevision || 1}`;
      const fileName = entry ? `${prefix}-${entry.name}` : `${prefix}.zip`;
      if (isTauriNativeRuntime()) {
        const res = await tauriExportBlob(blob, fileName, { share: true }).catch((e) => ({
          ok: false,
          error: e instanceof Error ? e.message : String(e),
        }));
        if (copyMsg) {
          if (res && 'cancelled' in res && res.cancelled) {
            copyMsg.textContent = '';
            copyMsg.classList.add('hidden');
          } else if (!res?.ok) {
            copyMsg.style.color = 'var(--danger)';
            copyMsg.textContent =
              res?.error ||
              uiText(
                'Não foi possível salvar o pacote do levantamento.',
                'Could not save the survey package.',
                loc()
              );
            copyMsg.classList.remove('hidden');
            copyMsg.removeAttribute('hidden');
          } else {
            const savedPath = 'path' in res && res.path ? res.path : fileName;
            copyMsg.style.color = 'var(--ok)';
            copyMsg.textContent = uiText(
              `Arquivo salvo em ${savedPath}`,
              `File saved to ${savedPath}`,
              loc()
            );
            copyMsg.classList.remove('hidden');
            copyMsg.removeAttribute('hidden');
          }
        }
        return res;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.rel = 'noopener';
      document.body?.appendChild?.(a);
      a.click();
      a.remove?.();
      if (copyMsg) {
        copyMsg.style.color = 'var(--ok)';
        copyMsg.textContent = uiText(
          `Arquivo baixado: ${fileName}`,
          `File downloaded: ${fileName}`,
          loc()
        );
        copyMsg.classList.remove('hidden');
        copyMsg.removeAttribute('hidden');
      }
      const revokeTimer = setTimeout(() => URL.revokeObjectURL(url), 60_000);
      /** @type {any} */ (revokeTimer)?.unref?.();
      return { ok: true, fileName };
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      if (copyMsg) {
        copyMsg.style.color = 'var(--danger)';
        copyMsg.textContent = error;
        copyMsg.classList.remove('hidden');
        copyMsg.removeAttribute('hidden');
      }
      return { ok: false, error };
    } finally {
      surveyPackBusy = false;
      if (btn) {
        btn.disabled = false;
        btn.removeAttribute('aria-busy');
      }
    }
  }

  /** @type {Record<string, {
   * name: string,
   * mime: string,
   * render: (session: import('../../domain/session.js').Session, steps: ReturnType<typeof measureStepsForSession>) => string
   * }>} */
  const exportFormats = {
    human: { name: 'relatorio.txt', mime: 'text/plain', render: exportHumanReport },
    csv: { name: 'medidas.csv', mime: 'text/csv', render: exportMeasuresCsv },
    dxf: { name: 'planta.dxf', mime: 'application/dxf', render: exportDxfR12 },
    cad: { name: 'cad-bim.txt', mime: 'text/plain', render: exportCadBimText },
    json: {
      name: 'cad-bim.json',
      mime: 'application/json',
      render: (session, steps) => JSON.stringify(exportCadBimJson(session, steps), null, 2),
    },
    cutlist: {
      name: 'lista-de-corte.txt',
      mime: 'text/plain',
      render: (session) => exportCutListText(session),
    },
    install: {
      name: 'fichas-de-instalacao.txt',
      mime: 'text/plain',
      render: (session) => exportInstallSheetsText(session),
    },
  };

  function selectedExportFormat() {
    return /** @type {HTMLSelectElement|null} */ ($('export-mode'))?.value || 'human';
  }

  /**
   * @param {import('../../domain/session.js').Session} session
   * @param {ReturnType<typeof measureStepsForSession>} steps
   * @param {string} mode
   */
  function exportEntry(session, steps, mode) {
    const format = Object.hasOwn(exportFormats, mode) ? exportFormats[mode] : exportFormats.human;
    const text = format.render(session, steps);
    if (mode === 'dxf') {
      return {
        name: format.name,
        mime: format.mime,
        text,
        bytes: encodeAnsi1252Bytes(text),
        utf8: false,
      };
    }
    if (mode === 'csv') {
      return {
        name: format.name,
        mime: 'text/csv;charset=utf-8',
        text,
        bytes: new TextEncoder().encode('\uFEFF' + text),
        utf8: true,
      };
    }
    return { name: format.name, mime: format.mime, text };
  }

  function buildExportText() {
    const session = api.syncEnsure();
    return exportEntry(session, measureStepsForSession(session), selectedExportFormat()).text;
  }

  function onSignatureClear() {
    signaturePad?.clear();
  }

  /**
   * Zera rascunho do formulário de zonas de projeto ao trocar de sessão
   * (mesmo ponto único que evita vazamento de anotador/assinatura/IA).
   */
  function resetPlanningZoneDraft() {
    planningZoneDraft = emptyPlanningZoneDraft();
  }

  /**
   * Zera assinatura + opções do relatório ilustrado ao trocar de sessão
   * (abrir outro ambiente da biblioteca, restaurar snapshot, novo ambiente,
   * importar arquivo) — sem isto, a tinta desenhada e os checkboxes de um
   * cliente vazariam para o relatório de outro (achado da revisão adversarial
   * ao implementar esta função: nada limpava esse estado ao trocar de sessão).
   */
  /** @type {HTMLElement | null} */
  let reportPreviewOpenerEl = null;

  /**
   * @param {{ restoreFocus?: boolean }} [opts]
   */
  function closeReportPreviewDialog(opts = {}) {
    if (typeof document === 'undefined') return;
    const existing = /** @type {HTMLDialogElement|null} */ (
      document.getElementById('report-preview-dialog')
    );
    const opener = reportPreviewOpenerEl;
    reportPreviewOpenerEl = null;
    if (!existing) return;
    try {
      if (existing.open && typeof existing.close === 'function') existing.close();
    } catch {
      /* ignore */
    }
    existing.remove();
    if (opts.restoreFocus !== false) {
      const fallbackBtn = /** @type {HTMLElement|null} */ ($('btn-preview-report-pdf'));
      const target = opener && opener.isConnected ? opener : fallbackBtn;
      if (target && !(/** @type {any} */ (target).disabled)) {
        target.focus?.({ preventScroll: true });
      }
    }
  }

  function resetIllustratedReportState() {
    closeReportPreviewDialog();
    signaturePad?.clear();
    const photosEl = /** @type {HTMLInputElement|null} */ ($('report-include-photos'));
    if (photosEl) photosEl.checked = false;
    const floorPlanEl = /** @type {HTMLInputElement|null} */ ($('report-include-floorplan'));
    if (floorPlanEl) floorPlanEl.checked = true;
    const cutListEl = /** @type {HTMLInputElement|null} */ ($('report-include-cutlist'));
    if (cutListEl) cutListEl.checked = false;
    const installEl = /** @type {HTMLInputElement|null} */ ($('report-include-install'));
    if (installEl) installEl.checked = false;
    const signerNameEl = /** @type {HTMLInputElement|null} */ ($('signature-signer-name'));
    if (signerNameEl) signerNameEl.value = '';
    const msg = $('report-pdf-msg');
    if (msg) {
      msg.textContent = '';
      msg.classList.add('hidden');
    }
  }

  function renderSpatialLayout() {
    renderSpatialLayoutPanel($('spatial-layout-panel'), {
      session: getSession(),
      escapeHtml,
      onSession: (next) => {
        if (api.allowSurveyEdit?.() === false) return;
        const prev = getSession();
        const nextInvalidated =
          next !== prev ? invalidateFrozenDocument(next, 'spatial_layout') : next;
        store.setState({ session: nextInvalidated });
        const saved = api.persist();
        if (saved?.ok === false) {
          store.setState({ session: prev });
          api.banners?.showStorageError?.(saved.error);
          return;
        }
        renderSpatialLayout();
        renderPlanningZones();
      },
    });
  }

  function renderPlanningZones() {
    const session = getSession();
    renderPlanningZonesPanel($('planning-zones-panel'), {
      session,
      measureSteps: measureStepsForSession(session),
      fmt,
      escapeHtml,
      draft: planningZoneDraft,
      onDraftChange: (d) => {
        planningZoneDraft = d;
        renderPlanningZones();
      },
      onSave: (partial) => {
        if (api.allowSurveyEdit?.() === false) return;
        const sessionNow = getSession();
        const activeProjId = activeSurveyProject(sessionNow)?.id || 'whole';
        const prevDraft = planningZoneDraft;
        const zones = normalizePlanningZones(sessionNow.planningZones);
        const partialRec = /** @type {Record<string, unknown>} */ (partial || {});
        const zone = createPlanningZone({
          ...partialRec,
          projectId:
            typeof partialRec.projectId === 'string' && partialRec.projectId.trim()
              ? partialRec.projectId.trim()
              : activeProjId,
          clearances: undefined,
          updatedAt: new Date().toISOString(),
        });
        // Preserva clearances se edição de zona existente
        const editId = typeof partialRec.id === 'string' ? partialRec.id : '';
        if (editId) {
          const prev = zones.find((z) => z.id === editId);
          if (prev) {
            const nextKind =
              typeof partialRec.kind === 'string' && partialRec.kind ? partialRec.kind : prev.kind;
            const updated = createPlanningZone({
              ...prev,
              ...partialRec,
              id: prev.id,
              projectId: prev.projectId || activeProjId,
              clearances: nextKind !== prev.kind ? undefined : prev.clearances,
              updatedAt: new Date().toISOString(),
            });
            const next = zones.map((z) => (z.id === prev.id ? updated : z));
            const nextRemoved = (sessionNow.planningZoneRemovedIds || []).filter(
              (id) => id !== updated.id
            );
            store.setState({
              session: invalidateFrozenDocument(
                {
                  ...sessionNow,
                  planningZones: next,
                  planningZoneRemovedIds: nextRemoved,
                },
                'planning_zone',
                { projectId: updated.projectId || activeProjId }
              ),
            });
          } else {
            const nextRemoved = (sessionNow.planningZoneRemovedIds || []).filter(
              (id) => id !== zone.id
            );
            store.setState({
              session: invalidateFrozenDocument(
                {
                  ...sessionNow,
                  planningZones: [...zones, zone],
                  planningZoneRemovedIds: nextRemoved,
                },
                'planning_zone',
                { projectId: zone.projectId || activeProjId }
              ),
            });
          }
        } else {
          const nextRemoved = (sessionNow.planningZoneRemovedIds || []).filter(
            (id) => id !== zone.id
          );
          store.setState({
            session: invalidateFrozenDocument(
              {
                ...sessionNow,
                planningZones: [...zones, zone],
                planningZoneRemovedIds: nextRemoved,
              },
              'planning_zone',
              { projectId: zone.projectId || activeProjId }
            ),
          });
        }
        planningZoneDraft = emptyPlanningZoneDraft();
        const saved = api.persist();
        if (saved?.ok === false) {
          store.setState({ session: sessionNow });
          planningZoneDraft = prevDraft;
          api.banners?.showStorageError?.(saved.error);
          return;
        }
        renderReview();
      },
      onDelete: (zoneId) => {
        if (api.allowSurveyEdit?.() === false) return;
        const sessionNow = getSession();
        const prevDraft = planningZoneDraft;
        pushSessionSnapshot(sessionNow, { reason: 'remove_planning_zone' });
        store.setState({ session: removePlanningZone(sessionNow, zoneId) });
        if (planningZoneDraft.editingId === zoneId) {
          planningZoneDraft = emptyPlanningZoneDraft();
        }
        const saved = api.persist();
        if (saved?.ok === false) {
          store.setState({ session: sessionNow });
          planningZoneDraft = prevDraft;
          api.banners?.showStorageError?.(saved.error);
          return;
        }
        const originSessionId = sessionNow.id;
        const originSessionEpoch = store.getState().sessionEpoch;
        const originWipeEpoch = store.getState().wipeEpoch || 0;
        renderReview();
        api.toast?.showUndoToast?.({
          message: uiText('Zona de projeto removida.', 'Planning zone removed.', loc()),
          onUndo: () => {
            const live = store.getState();
            if (
              live.wipeInProgress ||
              (live.wipeEpoch || 0) !== originWipeEpoch ||
              live.session?.id !== originSessionId ||
              live.sessionEpoch !== originSessionEpoch
            ) {
              return;
            }
            store.setState({ session: sessionNow });
            planningZoneDraft = prevDraft;
            api.persist();
            renderReview();
          },
        });
      },
      onEdit: (zoneId) => {
        const z = normalizePlanningZones(getSession().planningZones).find((x) => x.id === zoneId);
        if (!z) return;
        planningZoneDraft = {
          editingId: z.id,
          kind: z.kind,
          label: z.label || '',
          widthIds: [...(z.widthIds || [])],
          heightIds: [...(z.heightIds || [])],
          depthIds: [...(z.depthIds || [])],
          plumbRef: z.plumbRef,
          floorPairRef: z.floorPairRef,
          obstacleIds: [...(z.obstacleIds || [])],
          hostFaceId: z.hostFaceId || null,
          hostOpeningId: z.hostOpeningId || null,
          hostFaceIds: [...(z.hostFaceIds || [])],
          hostOpeningIds: [...(z.hostOpeningIds || [])],
          hostPanelId: z.hostPanelId || null,
          hostSegmentId: z.hostSegmentId || null,
          notes: z.notes || '',
        };
        renderPlanningZones();
      },
      onCancelEdit: () => {
        planningZoneDraft = emptyPlanningZoneDraft();
        renderPlanningZones();
      },
    });
  }

  /**
   * Monta o HTML completo do relatório ilustrado A4 a partir das opções atuais da tela.
   * @param {() => boolean} isStillValid
   * @param {{ omitPrintToolbar?: boolean }} [buildOpts]
   * @returns {Promise<{ ok: true, html: string, session: import('../../domain/session.js').Session } | { ok: false, aborted?: boolean, error?: string }>}
   */
  async function assembleIllustratedReportFromForm(isStillValid, buildOpts = {}) {
    const session = api.syncEnsure();
    const ms = measureStepsForSession(session);
    const includePhoto =
      /** @type {HTMLInputElement|null} */ ($('report-include-photos'))?.checked || false;
    const includeFloorPlan =
      /** @type {HTMLInputElement|null} */ ($('report-include-floorplan'))?.checked !== false;
    const includeCutList =
      /** @type {HTMLInputElement|null} */ ($('report-include-cutlist'))?.checked === true;
    const includeInstallSheets =
      /** @type {HTMLInputElement|null} */ ($('report-include-install'))?.checked === true;
    const signerNameEl = /** @type {HTMLInputElement|null} */ ($('signature-signer-name'));
    const signerName = (signerNameEl?.value || '').trim();
    /** @type {{ dataUrl: string, signerName?: string } | null} */
    let signature = null;
    if (signaturePad && !signaturePad.isEmpty()) {
      const dataUrl = signaturePad.toDataUrl();
      if (dataUrl) signature = { dataUrl, signerName };
    }
    const focused = isFocusedProject(session);
    const activeProj = activeSurveyProject(session);
    const targetPrefix = focused && activeProj ? `target_${activeProj.id}::` : '';
    const legacyTargetPrefix = focused && activeProj ? `target_${activeProj.id}_` : '';
    const matchesActiveProjectPhoto = (/** @type {any} */ p) => {
      const stepRef = String(p?.ownerStepId || p?.measureId || '');
      if (!stepRef) return true;
      if (focused) {
        return stepRef.startsWith(targetPrefix) || stepRef.startsWith(legacyTargetPrefix);
      }
      return !stepRef.startsWith('target_');
    };
    const measurementCompositions = [];
    try {
      if (includePhoto) {
        const media = getDefaultMeasurementMediaAdapter();
        for (const p of Object.values(session.measurementPhotos || {})) {
          if (p.deleted || !matchesActiveProjectPhoto(p)) continue;
          if (!isStillValid()) return { ok: false, aborted: true };
          const blob = await composeMeasurementPhoto(session, p.id, media);
          const compressed = await compressPhotoDataUrl(await blobToDataUrl(blob));
          if (!compressed.ok) throw new Error('Falha ao compor foto cotada.');
          measurementCompositions.push({
            id: p.id,
            ownerStepId: p.ownerStepId || p.measureId || '',
            dataUrl: compressed.dataUrl,
            caption: p.caption || 'Cotas de campo; imagem sem escala.',
          });
        }
      }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
    if (!isStillValid()) return { ok: false, aborted: true };
    const html = buildIllustratedReportHtml(session, ms, {
      measurementCompositions,
      includePhoto,
      includeFloorPlan,
      includeCutList,
      includeInstallSheets,
      signature,
      omitPrintToolbar: Boolean(buildOpts.omitPrintToolbar),
    });
    return { ok: true, html, session };
  }

  let reportPreviewBusy = false;
  async function onPreviewIllustratedReport() {
    if (reportPreviewBusy || typeof document === 'undefined' || !document.body) return;
    reportPreviewBusy = true;
    const previewBtn = /** @type {HTMLButtonElement|null} */ ($('btn-preview-report-pdf'));
    const capturedOpener =
      document.activeElement instanceof HTMLElement ? document.activeElement : previewBtn;
    if (previewBtn) {
      previewBtn.disabled = true;
      previewBtn.setAttribute('aria-busy', 'true');
    }
    try {
      const startSession = getSession();
      const originId = startSession.id;
      const originProjId = startSession.activeProjectId || 'whole';
      const startWipe = store.getState().wipeEpoch || 0;
      const isStillValid = () =>
        getSession().id === originId &&
        (getSession().activeProjectId || 'whole') === originProjId &&
        (store.getState().wipeEpoch || 0) === startWipe;
      const msg = $('report-pdf-msg');
      const built = await assembleIllustratedReportFromForm(isStillValid, {
        omitPrintToolbar: true,
      });
      if (!built.ok) {
        if (!built.aborted && built.error && msg && isStillValid()) {
          msg.className = 'alert error';
          msg.textContent = systemError(built.error, loc());
          msg.classList.remove('hidden');
        }
        return;
      }
      closeReportPreviewDialog({ restoreFocus: false });
      reportPreviewOpenerEl = capturedOpener;
      if (previewBtn) {
        previewBtn.disabled = false;
        previewBtn.removeAttribute('aria-busy');
      }
      const rev = Number(built.session.surveyRevision) || 1;
      const dialog = document.createElement('dialog');
      dialog.id = 'report-preview-dialog';
      dialog.className = 'app-modal report-preview-modal';
      dialog.setAttribute('aria-labelledby', 'report-preview-title');

      const panel = document.createElement('div');
      panel.className = 'app-modal-panel';

      const header = document.createElement('div');
      header.className = 'report-preview-header';

      const titleGroup = document.createElement('div');
      titleGroup.className = 'report-preview-title-group';
      const titleEl = document.createElement('h3');
      titleEl.id = 'report-preview-title';
      titleEl.textContent = uiText(
        'Preview — Relatório Ilustrado (A4)',
        'Preview — Illustrated Report (A4)',
        loc()
      );
      const revPill = document.createElement('span');
      revPill.className = 'report-preview-rev-pill';
      revPill.textContent = uiText(`Revisão v${rev}`, `Revision v${rev}`, loc());
      titleGroup.append(titleEl, revPill);

      const closeTopBtn = document.createElement('button');
      closeTopBtn.type = 'button';
      closeTopBtn.className = 'secondary btn-compact';
      closeTopBtn.id = 'btn-report-preview-close';
      closeTopBtn.textContent = uiText('Fechar', 'Close', loc());
      closeTopBtn.addEventListener('click', () => closeReportPreviewDialog());
      header.append(titleGroup, closeTopBtn);

      const sheetWrap = document.createElement('div');
      sheetWrap.className = 'report-preview-sheet-wrap';
      const frame = document.createElement('iframe');
      frame.className = 'report-preview-frame';
      frame.setAttribute('sandbox', '');
      frame.setAttribute(
        'aria-label',
        uiText('Folha A4 do relatório ilustrado', 'Illustrated report A4 sheet', loc())
      );
      frame.srcdoc = built.html;
      sheetWrap.append(frame);

      const actions = document.createElement('div');
      actions.className = 'app-modal-actions';
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'secondary';
      cancelBtn.textContent = uiText('Voltar à revisão', 'Back to review', loc());
      cancelBtn.addEventListener('click', () => closeReportPreviewDialog());

      const printCtaBtn = document.createElement('button');
      printCtaBtn.type = 'button';
      printCtaBtn.id = 'btn-report-preview-download';
      printCtaBtn.textContent = uiText(
        'Baixar / Imprimir PDF (A4)',
        'Download / Print PDF (A4)',
        loc()
      );
      printCtaBtn.addEventListener('click', () => {
        closeReportPreviewDialog();
        void onDownloadIllustratedReport();
      });
      actions.append(cancelBtn, printCtaBtn);

      panel.append(header, sheetWrap, actions);
      dialog.append(panel);
      dialog.addEventListener('click', (ev) => {
        if (ev.target === dialog) closeReportPreviewDialog();
      });
      dialog.addEventListener('close', () => {
        const opener = reportPreviewOpenerEl;
        reportPreviewOpenerEl = null;
        dialog.remove();
        const fallbackBtn = /** @type {HTMLElement|null} */ ($('btn-preview-report-pdf'));
        const target = opener && opener.isConnected ? opener : fallbackBtn;
        if (target && !(/** @type {any} */ (target).disabled)) {
          target.focus?.({ preventScroll: true });
        }
      });
      document.body.append(dialog);
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    } finally {
      reportPreviewBusy = false;
      if (previewBtn) {
        previewBtn.disabled = false;
        previewBtn.removeAttribute('aria-busy');
      }
    }
  }

  let reportDownloadBusy = false;
  async function onDownloadIllustratedReport() {
    if (reportDownloadBusy) return;
    reportDownloadBusy = true;
    const btn = /** @type {HTMLButtonElement|null} */ ($('btn-download-report-pdf'));
    if (btn) {
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
    }
    try {
      const session = api.syncEnsure();
      const msg = $('report-pdf-msg');
      const originId = session.id;
      const startWipe = store.getState().wipeEpoch || 0;
      const isStillValid = () =>
        getSession().id === originId && (store.getState().wipeEpoch || 0) === startWipe;
      const nativeRuntime = isTauriNativeRuntime();
      const win = nativeRuntime ? null : window.open('', '_blank');
      const closeWinSafely = () => {
        try {
          if (win && !win.closed) win.close();
        } catch {
          /* ignore */
        }
      };
      const downloadHtmlFallback = async (reportHtml) => {
        const standaloneHtml = String(reportHtml || '').replace(
          /<button\b[^>]*\bno-print\b[^>]*>[\s\S]*?<\/button>\s*/i,
          ''
        );
        const safeRoom = String(session.roomName || session.id || 'levantamento')
          .replace(/[^\w\-]+/g, '_')
          .slice(0, 40);
        const fileName = `asbuildo-relatorio-${safeRoom}.html`;
        const blob = new Blob([standaloneHtml], { type: 'text/html;charset=utf-8' });
        if (nativeRuntime) {
          const exported = await tauriExportBlob(blob, fileName).catch(
            /** @returns {{ ok: boolean, cancelled?: boolean, error?: string }} */
            (e) => ({
              ok: false,
              error: e instanceof Error ? e.message : String(e),
            })
          );
          if (!exported?.ok) {
            if (!exported?.cancelled && msg && isStillValid()) {
              msg.className = 'alert error';
              msg.textContent = systemError(exported?.error || 'Falha ao salvar relatório.', loc());
              msg.classList.remove('hidden');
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
          const revokeTimer = setTimeout(() => URL.revokeObjectURL(url), 60_000);
          /** @type {any} */ (revokeTimer)?.unref?.();
        }
        if (msg && isStillValid()) {
          msg.className = 'alert success';
          msg.textContent = uiText(
            'Pop-up bloqueado — relatório baixado como arquivo HTML.',
            'Pop-up blocked — report downloaded as an HTML file.',
            loc()
          );
          msg.classList.remove('hidden');
        }
      };
      const built = await assembleIllustratedReportFromForm(isStillValid);
      if (!built.ok) {
        closeWinSafely();
        if (!built.aborted && built.error && msg && isStillValid()) {
          msg.className = 'alert error';
          msg.textContent = systemError(built.error, loc());
          msg.classList.remove('hidden');
        }
        return;
      }
      const html = built.html;
      if (nativeRuntime) {
        const res = await tauriPresentIllustratedReport(
          `Asbuildo — ${session.roomName || session.id || 'Relatório'}`,
          html
        );
        if (res?.ok === false) {
          if (msg && isStillValid()) {
            msg.className = 'alert error';
            msg.textContent = systemError(
              res.error ||
                uiText(
                  'Não foi possível abrir o relatório ilustrado.',
                  'Could not open the illustrated report.',
                  loc()
                ),
              loc()
            );
            msg.classList.remove('hidden');
          }
          return;
        }
        if (msg && isStillValid()) {
          msg.className = 'alert success';
          msg.textContent = uiText(
            'Relatório ilustrado aberto na impressão / PDF nativa.',
            'Illustrated report opened in native print / PDF.',
            loc()
          );
          msg.classList.remove('hidden');
        }
        return;
      }
      if (!win || win.closed) {
        await downloadHtmlFallback(html);
        return;
      }
      try {
        win.document.open();
        win.document.write(html);
        win.document.close();
        const printBtn = win.document.querySelector?.('button.no-print');
        printBtn?.addEventListener?.('click', () => {
          try {
            win.focus?.();
            win.print?.();
          } catch {
            /* ignore */
          }
        });
        const autoPrintTimer = setTimeout(() => {
          try {
            if (!win.closed) {
              win.focus?.();
              win.print?.();
            }
          } catch {
            /* ignore */
          }
        }, 250);
        /** @type {any} */ (autoPrintTimer)?.unref?.();
      } catch {
        closeWinSafely();
        await downloadHtmlFallback(html);
        return;
      }
      if (msg && isStillValid()) {
        msg.classList.add('hidden');
        msg.textContent = '';
      }
    } finally {
      reportDownloadBusy = false;
      if (btn) {
        btn.disabled = false;
        btn.removeAttribute('aria-busy');
      }
    }
  }

  function renderAuditPanel() {
    const panel = $('audit-panel');
    if (!panel) return;
    const audited = runSessionAudit(getSession());
    store.setState({ session: audited.session });
    if (audited.fixedCount > 0) api.persist();
    const warnErrCount = (audited.findings || []).filter(
      (f) => f.severity === 'error' || f.severity === 'warn'
    ).length;
    const auditSummary = $('audit-summary');
    if (auditSummary) {
      auditSummary.textContent =
        warnErrCount > 0
          ? uiText(
              `${warnErrCount} ${warnErrCount === 1 ? 'atenção' : 'atenções'} · ${audited.fixedCount || 0} ${audited.fixedCount === 1 ? 'correção' : 'correções'}`,
              `${warnErrCount} ${warnErrCount === 1 ? 'warning' : 'warnings'} · ${audited.fixedCount || 0} ${audited.fixedCount === 1 ? 'fix' : 'fixes'}`,
              loc()
            )
          : audited.fixedCount > 0
            ? uiText(
                `${audited.fixedCount} ${audited.fixedCount === 1 ? 'correção automática' : 'correções automáticas'}`,
                `${audited.fixedCount} auto-${audited.fixedCount === 1 ? 'fix' : 'fixes'}`,
                loc()
              )
            : systemText('Auditoria OK.', loc());
    }
    const lines = (audited.findings || []).map((f) => {
      const cls =
        f.severity === 'error' ? 'audit-err' : f.severity === 'warn' ? 'audit-warn' : 'audit-ok';
      const tag = f.severity === 'error' ? '✗' : f.severity === 'warn' ? '⚠' : f.fixed ? '✓' : '·';
      return `<div class="${cls}">${tag} ${escapeHtml(systemText(f.message, loc()))}</div>`;
    });
    panel.innerHTML =
      `<div style="margin-bottom:0.4rem;color:var(--muted)">${uiText('Correções automáticas:', 'Automatic corrections:', loc())} <strong>${audited.fixedCount || 0}</strong></div>` +
      (lines.length
        ? lines.join('')
        : `<div class="audit-ok">${systemText('Auditoria OK.', loc())}</div>`);
  }

  function renderSlopeUi() {
    const session = getSession();
    const tr = (text) => systemText(text, loc());
    const markup = systemHtml(loc());
    ensureSettings(session);
    const pts = listCeilingHeights(session, measureStepsForSession(session));
    const sel1 = /** @type {HTMLSelectElement|null} */ ($('slope-p1'));
    const sel2 = /** @type {HTMLSelectElement|null} */ ($('slope-p2'));
    if (!sel1 || !sel2) return;
    sel1.innerHTML = '';
    sel2.innerHTML = '';
    if (pts.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = tr('(meça pé-direitos no guia primeiro)');
      sel1.appendChild(opt.cloneNode(true));
      sel2.appendChild(opt);
    } else {
      for (const p of pts) {
        const o1 = document.createElement('option');
        o1.value = p.id;
        o1.textContent = `${titleFor({ id: p.id, kind: 'measure', title: p.label }, session.measures[p.id])} — ${fmt(p.heightMm)}`;
        sel1.appendChild(o1);
        sel2.appendChild(o1.cloneNode(true));
      }
    }
    const list = $('slope-list');
    const slopes = session.slopes || [];
    const slopeCountEl = $('ceiling-slope-count');
    if (slopeCountEl) slopeCountEl.textContent = `(${slopes.length})`;
    if (!list) return;
    if (slopes.length === 0) {
      list.innerHTML = markup`<p style="color:var(--muted);font-size:0.9rem">Nenhuma inclinação registrada ainda.</p>`;
      return;
    }
    let html = markup`<table><thead><tr><th>Par</th><th>Δh</th><th>i%</th><th>Razão</th><th>θ°</th><th>Direção</th><th></th></tr></thead><tbody>`;
    for (const sl of slopes) {
      html += `<tr>
      <td>${escapeHtml(sl.point1Label)} ↔ ${escapeHtml(sl.point2Label)}</td>
      <td>${escapeHtml(fmt(sl.deltaHMm))}</td>
      <td>${escapeHtml(String(sl.percent))}%</td>
      <td>${escapeHtml(String(sl.ratioLabel || ''))}</td>
      <td>${escapeHtml(String(sl.degrees))}°</td>
      <td>${escapeHtml(sl.directionNote || '—')}</td>
      <td><button type="button" class="secondary slope-del" data-id="${escapeHtml(String(sl.id || ''))}">${escapeHtml(tr('Remover'))}</button></td>
    </tr>`;
    }
    html += '</tbody></table>';
    list.innerHTML = html;
    list.querySelectorAll('.slope-del').forEach((btn) => {
      btn.addEventListener('click', () => {
        const prev = getSession();
        pushSessionSnapshot(prev, { reason: 'remove_slope' });
        store.setState({ session: removeSlope(prev, btn.getAttribute('data-id') || '') });
        const saved = api.persist();
        if (saved?.ok === false) {
          store.setState({ session: prev });
          api.banners?.showStorageError?.(saved.error);
          return;
        }
        const originSessionId = prev.id;
        const originSessionEpoch = store.getState().sessionEpoch;
        const originWipeEpoch = store.getState().wipeEpoch || 0;
        renderReview();
        api.toast?.showUndoToast?.({
          message: uiText('Inclinação removida.', 'Slope removed.', loc()),
          onUndo: () => {
            const live = store.getState();
            if (
              live.wipeInProgress ||
              (live.wipeEpoch || 0) !== originWipeEpoch ||
              live.session?.id !== originSessionId ||
              live.sessionEpoch !== originSessionEpoch
            ) {
              return;
            }
            store.setState({ session: prev });
            api.persist();
            renderReview();
          },
        });
      });
    });
  }

  function renderMeasureConflicts() {
    const anchor = $('missing-checklist');
    if (!anchor) return;
    let panel = $('measure-conflicts');
    if (!panel) {
      panel = document.createElement('section');
      panel.id = 'measure-conflicts';
      anchor.before(panel);
    }
    const curSess = getSession();
    const activeProjId = activeSurveyProject(curSess)?.id || 'whole';
    const focused = isFocusedProject(curSess);
    const conflicts = Object.values(curSess.measureConflicts || {}).filter((c) =>
      focused
        ? String(c?.measureId || '').startsWith(`target_${activeProjId}::`) ||
          String(c?.measureId || '').startsWith(`target_${activeProjId}_`)
        : !String(c?.measureId || '').startsWith('target_')
    );
    panel.hidden = !conflicts.length;
    panel.classList.toggle('hidden', !conflicts.length);
    panel.innerHTML = conflicts
      .map(
        (c) =>
          '<p class="alert warn">' +
          escapeHtml(
            uiText(
              `Conflito de medida: ${c.measureId} — escolha a versão conferida.`,
              `Measurement conflict: ${c.measureId} — select the verified version.`,
              loc()
            )
          ) +
          '</p>' +
          c.variants
            .map(
              (m, i) =>
                '<button type="button" data-conflict="' +
                escapeHtml(c.id) +
                '" data-variant="' +
                i +
                '">' +
                escapeHtml(
                  [m.reading1, m.reading2, m.reading3].join(' / ') +
                    ' mm · ' +
                    (m.face || '') +
                    ' · ' +
                    (m.notes || '') +
                    ' · ' +
                    (m.updatedAt || '')
                ) +
                '</button>'
            )
            .join('')
      )
      .join('');
    panel.querySelectorAll('button').forEach((button) =>
      button.addEventListener('click', () => {
        const previous = getSession();
        store.setState({
          session: resolveMeasureConflict(
            getSession(),
            button.getAttribute('data-conflict'),
            Number(button.getAttribute('data-variant'))
          ),
        });
        if (api.persist()?.ok === false) {
          store.setState({ session: previous });
          api.showStorageFailedMsg?.();
          return;
        }
        renderReview();
      })
    );
  }

  let reviewTableFilter = 'all';
  let reviewTableQuery = '';
  let reviewTableWall = '';

  function applyReviewTableFilters() {
    const tbody = $('review-body');
    const toolbar = $('review-table-toolbar');
    if (!tbody || typeof tbody.querySelectorAll !== 'function') return;
    const rows = /** @type {HTMLTableRowElement[]} */ ([...tbody.querySelectorAll('tr')]);
    let countAll = 0;
    let countCollected = 0;
    let countPending = 0;
    let countAlert = 0;
    let visibleCount = 0;
    const q = reviewTableQuery.trim().toLowerCase();

    for (const row of rows) {
      if (row.id === 'review-table-empty-row') continue;
      countAll += 1;
      const bucket = row.dataset?.rowBucket || 'pending';
      if (bucket === 'collected') countCollected += 1;
      else if (bucket === 'alert') countAlert += 1;
      else if (bucket === 'pending') countPending += 1;

      const matchBucket =
        reviewTableFilter === 'all' ||
        (reviewTableFilter === 'collected' && bucket === 'collected') ||
        (reviewTableFilter === 'pending' && bucket === 'pending') ||
        (reviewTableFilter === 'alert' && bucket === 'alert');
      const matchWall = !reviewTableWall || (row.dataset?.rowWall || '') === reviewTableWall;
      const hay = row.dataset?.rowSearch || (row.textContent || '').toLowerCase();
      const matchQuery = !q || hay.includes(q);
      const show = matchBucket && matchWall && matchQuery;
      row.hidden = !show;
      row.classList.toggle('hidden', !show);
      if (show) visibleCount += 1;
    }

    if (toolbar) {
      toolbar.querySelectorAll('[data-review-filter]').forEach((btn) => {
        const key = btn.getAttribute('data-review-filter') || 'all';
        const active = key === reviewTableFilter;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        const badge = btn.querySelector('[data-filter-count]');
        if (badge) {
          const n =
            key === 'collected'
              ? countCollected
              : key === 'pending'
                ? countPending
                : key === 'alert'
                  ? countAlert
                  : countAll;
          badge.textContent = String(n);
        }
      });
    }

    let emptyRow = /** @type {HTMLTableRowElement|null} */ (
      tbody.querySelector('#review-table-empty-row')
    );
    if (visibleCount === 0 && countAll > 0) {
      if (!emptyRow) {
        emptyRow = document.createElement('tr');
        emptyRow.id = 'review-table-empty-row';
        const td = document.createElement('td');
        td.colSpan = 10;
        td.className = 'review-table-empty-cell';
        emptyRow.appendChild(td);
        tbody.appendChild(emptyRow);
      }
      const td = emptyRow.querySelector('td');
      if (td) {
        td.textContent = uiText(
          'Nenhuma medida corresponde ao filtro atual.',
          'No measurements match the current filter.',
          loc()
        );
      }
      emptyRow.hidden = false;
      emptyRow.classList.remove('hidden');
    } else if (emptyRow) {
      emptyRow.hidden = true;
      emptyRow.classList.add('hidden');
    }
  }

  function wireReviewTableToolbar() {
    const toolbar = $('review-table-toolbar');
    if (!toolbar || toolbar.getAttribute('data-wired') === '1') return;
    toolbar.setAttribute('data-wired', '1');
    toolbar.querySelectorAll('[data-review-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        reviewTableFilter = btn.getAttribute('data-review-filter') || 'all';
        applyReviewTableFilters();
      });
    });
    const search = /** @type {HTMLInputElement|null} */ ($('review-table-search'));
    search?.addEventListener('input', () => {
      reviewTableQuery = search.value || '';
      applyReviewTableFilters();
    });
    const wallSel = /** @type {HTMLSelectElement|null} */ ($('review-table-wall-filter'));
    wallSel?.addEventListener('change', () => {
      reviewTableWall = wallSel.value || '';
      applyReviewTableFilters();
    });
  }

  wireReviewGroupNav($('panel-review'), () => {
    api.syncHashFromState?.();
  });
  wireReviewCollapsibles($('panel-review'));
  wireReviewTableToolbar();

  function wireDiagnosticsAndDrawingNav() {
    const diagPanel = $('technical-diagnostics-review');
    if (diagPanel && typeof diagPanel.querySelectorAll === 'function') {
      diagPanel.querySelectorAll('[data-step-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const stepId = btn.getAttribute('data-step-id') || '';
          if (stepId) openGuideAtStepId(stepId);
        });
      });
      diagPanel.querySelectorAll('[data-intake-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const intakeId = btn.getAttribute('data-intake-id') || '';
          if (intakeId) api.openIntakeField?.(intakeId);
        });
      });
      const approveBtn = diagPanel.querySelector('[data-action="approve-fabrication"]');
      approveBtn?.addEventListener('click', () => {
        const current = getSession();
        const res = approveSessionForFabrication(current, {
          responsible: current.surveyorName,
          renderSnapshot: (approved) => {
            const steps = measureStepsForSession(approved);
            return {
              reportText: exportHumanReport(approved, steps),
              json: JSON.parse(JSON.stringify(exportCadBimJson(approved, steps))),
            };
          },
          justification: 'Revisão executiva completa conferida e liberada na revisão técnica.',
        });
        if (!res.ok) {
          const copyMsg = $('copy-msg');
          if (copyMsg) {
            copyMsg.style.color = 'var(--danger)';
            copyMsg.textContent =
              res.reason === 'responsible_and_justification_required'
                ? uiText(
                    'Informe o responsável em Escopo antes de aprovar a revisão.',
                    'Enter the responsible person in Scope before approval.',
                    loc()
                  )
                : uiText(
                    'Ainda existem pendências obrigatórias antes de aprovar para fabricação.',
                    'Mandatory items are still pending before approving for fabrication.',
                    loc()
                  );
            copyMsg.classList.remove('hidden');
            copyMsg.removeAttribute('hidden');
          }
          return;
        }
        pushSessionSnapshot(current, { reason: 'approve_fabrication' });
        store.setState({
          session: /** @type {import('../../domain/session.js').Session} */ (res.session),
        });
        if (api.persist()?.ok === false) {
          store.setState({ session: current });
          api.showStorageFailedMsg?.();
          return;
        }
        renderReview();
        api.renderScopeControls?.();
        api.updateAppChrome?.();
      });
      const reopenBtn = diagPanel.querySelector('[data-action="reopen-survey-revision"]');
      reopenBtn?.addEventListener('click', () => {
        onReopenSurveyRevisionDom();
      });
      const aiBtn = /** @type {HTMLButtonElement|null} */ (
        diagPanel.querySelector('[data-action="synthesize-ai-diagnostics"]')
      );
      const synthesisShortcut = $('btn-review-synthesis');
      if (synthesisShortcut) {
        synthesisShortcut.onclick = () => {
          $('review-tab-check')?.click();
          diagPanel.scrollIntoView({ block: 'start' });
          aiBtn?.click();
        };
      }
      if (aiBtn) aiBtn.disabled = aiDiagBusy;
      aiBtn?.addEventListener('click', async () => {
        if (aiDiagBusy) return;
        const origin = store.getState();
        const isStale = () => {
          const live = store.getState();
          return (
            live.wipeInProgress ||
            live.wipeEpoch !== origin.wipeEpoch ||
            live.sessionEpoch !== origin.sessionEpoch
          );
        };
        if (isStale()) return;
        const msgEl = $('ai-diagnostics-msg');
        if (!hasAiPhotoConsent()) {
          const granted = api.privacyAi?.ensureAiPhotoConsent
            ? await Promise.resolve(
                api.privacyAi.ensureAiPhotoConsent({
                  message: uiText(
                    'Autoriza enviar à xAI as dimensões, pendências e o estado desta revisão para gerar uma síntese? Este pedido não inclui imagens.',
                    'Send the dimensions, pending items and review status to xAI to produce a summary? This request includes no images.',
                    loc()
                  ),
                })
              )
            : false;
          if (isStale() || aiDiagBusy) return;
          if (!granted || !granted.ok || !granted.granted) {
            if (msgEl) {
              msgEl.textContent = uiText(
                'Envio cancelado: autorize o uso opcional de IA para solicitar a síntese externa.',
                'Submission cancelled: authorize optional AI usage to request external synthesis.',
                loc()
              );
            }
            return;
          }
        }
        aiDiagBusy = true;
        const current = getSession();
        const steps = measureStepsForSession(current);
        const diag = buildTechnicalDiagnostics(current, steps);
        const payload = buildAiDiagnosticsPromptPayload(diag, current, {
          includeIdentifiers: false,
        });
        if (aiBtn) aiBtn.disabled = true;
        if (msgEl)
          msgEl.textContent = uiText('Consultando síntese…', 'Generating synthesis…', loc());
        try {
          const token = api.library?.loadSyncToken?.() || '';
          const resp = await api.ctx?.network?.fetchAiDiagnostics?.(
            { diagnostics: payload },
            { token }
          );
          const data = resp ? await resp.json().catch(() => ({})) : {};
          if (isStale()) return;
          if (!resp?.ok || !data?.ok || !data?.executiveSummary) {
            if (msgEl) {
              msgEl.textContent =
                data?.error ||
                uiText(
                  'Síntese IA indisponível neste momento (diagnóstico determinístico permanece completo).',
                  'AI synthesis unavailable right now (deterministic diagnostics remain complete).',
                  loc()
                );
            }
            return;
          }
          const latest = getSession();
          const latestDiag = buildTechnicalDiagnostics(latest, measureStepsForSession(latest));
          if (latest.id !== current.id || latestDiag.inputHash !== diag.inputHash) {
            if (msgEl)
              msgEl.textContent = uiText(
                'O levantamento mudou. Atualize a síntese com as medidas atuais.',
                'The survey changed. Refresh the synthesis using the current measurements.',
                loc()
              );
            return;
          }
          const updated = attachAiDiagnosticsToSession(latest, diag, data);
          store.setState({ session: updated });
          const saved = api.persist();
          if (saved?.ok === false) {
            store.setState({ session: latest });
            api.banners?.showStorageError?.(saved.error);
            if (msgEl)
              msgEl.textContent = uiText(
                'Não foi possível salvar a síntese.',
                'Could not save the synthesis.',
                loc()
              );
            return;
          }
          aiDiagBusy = false;
          renderReview();
        } catch {
          if (msgEl) {
            msgEl.textContent = uiText(
              'Sem conexão com o servidor de IA — diagnóstico determinístico ativo.',
              'AI server unreachable — deterministic diagnostics active.',
              loc()
            );
          }
        } finally {
          aiDiagBusy = false;
          if (aiBtn) aiBtn.disabled = false;
          const liveBtn = /** @type {HTMLButtonElement|null} */ (
            $('technical-diagnostics-review')?.querySelector?.(
              '[data-action="synthesize-ai-diagnostics"]'
            ) ?? null
          );
          if (liveBtn) liveBtn.disabled = false;
        }
      });
    }

    const frontPanel = $('pro-elevations-panel');
    if (frontPanel && typeof frontPanel.querySelectorAll === 'function') {
      frontPanel.querySelectorAll('[data-step-id]').forEach((el) => {
        /** @type {HTMLElement} */ (el).style.cursor = 'pointer';
        el.addEventListener('click', () => {
          const stepId = el.getAttribute('data-step-id') || '';
          if (stepId) openGuideAtStepId(stepId);
        });
      });
    }
  }

  /**
   * @param {string} stepId
   * @param {string} input
   */
  function saveReviewDesignMeasure(stepId, input) {
    const current = getSession();
    if (current.documentStatus === 'frozen')
      return uiText(
        'Abra uma nova revisão para editar a cota.',
        'Open a new revision to edit the dimension.',
        loc()
      );
    const parsed = input.trim() ? parseUserLinear(input, current.settings) : null;
    if (parsed && (!parsed.ok || parsed.mm < 0)) {
      return uiText(
        'Informe uma cota de projeto válida.',
        'Enter a valid design dimension.',
        loc()
      );
    }
    const next = setDesignMeasure(current, stepId, parsed?.mm ?? null);
    if (next === current) return '';
    store.setState({ session: next });
    const saved = api.persist();
    if (saved?.ok === false) {
      store.setState({ session: current });
      api.banners?.showStorageError?.(saved.error);
      return uiText('Não foi possível salvar a cota.', 'Could not save the dimension.', loc());
    }
    renderReview();
    return '';
  }

  function keepAlertReference(stepId) {
    if (api.allowSurveyEdit?.() === false) return;
    const prev = getSession();
    const ack = acknowledgeReviewAlert(prev, stepId, measureStepsForSession(prev));
    if (!ack.ok) return;
    const originSessionId = prev.id;
    const originSessionEpoch = store.getState().sessionEpoch;
    const originWipeEpoch = store.getState().wipeEpoch || 0;
    store.setState({ session: ack.session });
    if (api.persist()?.ok === false) {
      store.setState({ session: prev });
      return;
    }
    pushSessionSnapshot(prev);
    renderReview();
    api.toast?.showUndoToast?.({
      message: uiText(
        'Referência mantida na revisão.',
        'Reference kept in review.',
        prev.settings?.locale
      ),
      onUndo: () => {
        const live = store.getState();
        if (
          live.wipeInProgress ||
          (live.wipeEpoch || 0) !== originWipeEpoch ||
          live.session?.id !== originSessionId ||
          live.sessionEpoch !== originSessionEpoch
        ) {
          return;
        }
        store.setState({ session: prev });
        if (api.persist()?.ok === false) store.setState({ session: live.session });
        renderReview();
      },
    });
  }

  function discardAlertMeasure(stepId) {
    if (api.allowSurveyEdit?.() === false) return;
    const prev = getSession();
    if (!prev.measures?.[stepId]) return;
    const originSessionId = prev.id;
    const originSessionEpoch = store.getState().sessionEpoch;
    const originWipeEpoch = store.getState().wipeEpoch || 0;
    const nextSession = discardMeasureReadings(prev, stepId);
    store.setState({ session: nextSession });
    if (api.persist()?.ok === false) {
      store.setState({ session: prev });
      return;
    }
    pushSessionSnapshot(prev);
    renderReview();
    api.toast?.showUndoToast?.({
      message: uiText('Leitura descartada.', 'Reading discarded.', prev.settings?.locale),
      onUndo: () => {
        const live = store.getState();
        if (
          live.wipeInProgress ||
          (live.wipeEpoch || 0) !== originWipeEpoch ||
          live.session?.id !== originSessionId ||
          live.sessionEpoch !== originSessionEpoch
        ) {
          return;
        }
        store.setState({ session: prev });
        if (api.persist()?.ok === false) store.setState({ session: live.session });
        renderReview();
      },
    });
  }

  function syncExportFormatAvailability(session) {
    const sel = /** @type {HTMLSelectElement|null} */ ($('export-mode'));
    if (!sel || typeof sel.querySelector !== 'function') return;
    const dxfOpt = /** @type {HTMLOptionElement|null} */ (sel.querySelector('option[value="dxf"]'));
    if (!dxfOpt) return;
    const dispensed = isHorizontalFloorPlanDispensed(session);
    dxfOpt.disabled = dispensed;
    dxfOpt.hidden = dispensed;
    if (dispensed && sel.value === 'dxf') {
      sel.value = 'human';
    }
  }

  function renderReview() {
    const session = getSession();
    syncExportFormatAvailability(session);
    const out = renderReviewStage({
      $,
      session,
      setSession: (s) => store.setState({ session: s }),
      fmt,
      escapeHtml,
      ensureSettings: () => ensureSettings(session),
      ensureScope: () => ensureScope(session),
      measureSteps: () => measureStepsForSession(getSession()),
      refreshStorageQuotaBanners: () => api.refreshStorageQuotaBanners?.(),
      renderMissingChecklist,
      renderAuditPanel,
      renderSlopeUi,
      renderPlanningZones,
      buildExportText,
      renderSessionPhotoStrips: () => api.renderSessionPhotoStrips?.(),
      displayMeasureTitle: titleFor,
      openGuideAtStepId: (id) => openGuideAtStepId(id),
      keepAlertReference,
      discardAlertMeasure,
      saveDesignMeasure: saveReviewDesignMeasure,
    });
    store.setState({ session: out.session });
    applyChromeI18n(document, out.session?.settings?.locale);
    renderSpatialLayout();
    renderBackupReminder();
    renderTradeCompleteness();
    renderInterferences();
    renderOpeningSquareProofs();
    renderMeasureConflicts();
    wireDiagnosticsAndDrawingNav();
    wireReviewCollapsibles($('panel-review'));
    syncAllReviewInfoPanelSlots($('panel-review'));
    wireReviewTableToolbar();
    applyReviewTableFilters();
  }

  /**
   * Lembrete de backup (F4.2 PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE): ≥2
   * ambientes só neste navegador e nenhum backup nos últimos 30 dias →
   * aviso não-bloqueante na revisão. Some ao baixar o backup (o handler em
   * libraryUi grava o timestamp e esconde).
   */
  function renderBackupReminder() {
    const el = $('backup-reminder');
    if (!el) return;
    const entryCount = store.getState().library?.entries?.length ?? 0;
    const remind = shouldRemindBackup({
      entryCount,
      lastBackupAt: getLastBackupAt(),
      now: Date.now(),
    });
    if (!remind) {
      el.classList.add('hidden');
      return;
    }
    el.textContent = t('review.backupReminder', getSession().settings?.locale, {
      count: String(entryCount),
    });
    el.classList.remove('hidden');
  }

  function onAddSlope() {
    if (api.allowSurveyEdit?.() === false) return;
    const session = getSession();
    const pts = listCeilingHeights(session, measureStepsForSession(session));
    const id1 = /** @type {HTMLSelectElement|null} */ ($('slope-p1'))?.value;
    const id2 = /** @type {HTMLSelectElement|null} */ ($('slope-p2'))?.value;
    const p1 = pts.find((p) => p.id === id1);
    const p2 = pts.find((p) => p.id === id2);
    const msg = $('slope-msg');
    if (!p1 || !p2 || !msg) return;
    const added = addSlope(session, {
      point1Id: p1.id,
      point2Id: p2.id,
      point1Label: p1.label,
      point2Label: p2.label,
      h1Mm: p1.heightMm,
      h2Mm: p2.heightMm,
      lengthMm: /** @type {HTMLInputElement|null} */ ($('slope-L'))?.value ?? '',
      directionNote: /** @type {HTMLInputElement|null} */ ($('slope-dir'))?.value,
    });
    if (!added.ok) {
      msg.className = 'alert error';
      msg.textContent = /** @type {{ ok: false, session: object, reason: string }} */ (
        added
      ).reason;
      msg.classList.remove('hidden');
      return;
    }
    store.setState({ session: added.session });
    if (api.persist()?.ok === false) {
      store.setState({ session });
      return;
    }
    msg.className = 'alert success';
    msg.textContent = `i = ${added.entry.percent}% · ${added.entry.ratioLabel} · θ ≈ ${added.entry.degrees}°.`;
    msg.classList.remove('hidden');
    renderReview();
  }

  function onSuggestExtremes() {
    const pts = listCeilingHeights(getSession(), measureStepsForSession(getSession()));
    const pair = pickMaxDeltaHeightPair(pts);
    const msg = $('slope-msg');
    if (!pair.ok || !msg) return;
    /** @type {HTMLSelectElement} */ ($('slope-p1')).value = pair.high.id;
    /** @type {HTMLSelectElement} */ ($('slope-p2')).value = pair.low.id;
    msg.className = 'alert success';
    msg.textContent = uiText(
      `Par máx/mín: Δh = ${fmt(pair.deltaHMm)}. Meça L no piso e calcule.`,
      `Max/min pair: Δh = ${fmt(pair.deltaHMm)}. Measure horizontal span L and calculate.`,
      loc()
    );
    msg.classList.remove('hidden');
  }

  return {
    openGuideAtStepId,
    renderMissingChecklist,
    buildExportText,
    onSignatureClear,
    onPreviewIllustratedReport,
    onDownloadIllustratedReport,
    resetIllustratedReportState,
    resetPlanningZoneDraft,
    renderAuditPanel,
    renderSlopeUi,
    renderPlanningZones,
    renderSpatialLayout,
    renderReview,
    onAddSlope,
    onSuggestExtremes,
    onSurveyRevisionDom,
    onSurveyPackDom,
    renderTradeCompleteness,
  };
}
