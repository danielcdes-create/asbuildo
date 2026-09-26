import { resolveMeasureConflict } from '../../domain/measureConflicts.js';
import { composeMeasurementPhoto } from '../adapters/measurementPhotoExportAdapter.js';
import {
  createMeasurementMediaAdapter,
  blobToDataUrl,
} from '../adapters/measurementMediaAdapter.js';
import { compressPhotoDataUrl } from '../../domain/photo.js';
// @ts-check
/**
 * Revisão: checklist, auditoria, export, inclinações.
 */

import {
  runSessionAudit,
  buildMissingChecklist,
  listCeilingHeights,
  addSlope,
  removeSlope,
  displayMeasureTitle,
  canApproveTechnicalReview,
} from '../../domain/session.js';
import { listOpeningSquareProofs } from '../../domain/audit.js';
import { collectionPresentation } from '../../domain/interventionChecklist.js';
import {
  exportCadBimText,
  exportCadBimJson,
  exportHumanReport,
  exportMeasuresCsv,
  exportDxfR12,
  exportCutListText,
  exportInstallSheetsText,
  buildIllustratedReportHtml,
  buildSurveyPackText,
} from '../../domain/export.js';
import {
  buildTradeCompleteness,
  incrementSurveyRevision,
  listInterferences,
} from '../../domain/surveyDocument.js';
import { pushSessionSnapshot } from '../../domain/sessionHistory.js';
import { createSignaturePad } from '../../ui/signaturePad.js';
import { pickMaxDeltaHeightPair } from '../../domain/slope.js';
import { renderReviewStage } from '../../ui/reviewView.js';
import { wireReviewGroupNav } from '../../ui/reviewGroups.js';
import { renderPlanningZonesPanel, emptyPlanningZoneDraft } from '../../ui/planningZonesView.js';
import { renderSpatialLayoutPanel } from '../../ui/spatialLayoutView.js';
import { createPlanningZone, normalizePlanningZones } from '../../domain/planningZones.js';
import { applyChromeI18n, t } from '../../domain/i18n.js';
import { getLastBackupAt, shouldRemindBackup } from '../../domain/fieldPrefs.js';
import { ensureSettings, ensureScope, measureStepsForSession } from '../sessionHelpers.js';

/**
 * @param {import('./domShell.js').ShellApi} api
 */
export function createReviewUi(api) {
  const { $, store, getSession, escapeHtml, fmt } = api;

  const signatureCanvas = /** @type {HTMLCanvasElement|null} */ ($('signature-pad-canvas'));
  const signaturePad = signatureCanvas ? createSignaturePad({ canvas: signatureCanvas }) : null;

  /** @type {import('../../ui/planningZonesView.js').PlanningZoneDraft} */
  let planningZoneDraft = emptyPlanningZoneDraft();
  store.subscribe((state, previous) => {
    if (state.session.id === previous.session.id) return;
    resetPlanningZoneDraft();
    resetIllustratedReportState();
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
    if (api.prepareLeaveMeasure?.().blocked) return;
    const r = api.guide.openGuideAtStepId(stepId);
    if (r?.reason === 'storage_failed') {
      api.showStorageFailedMsg?.();
      return;
    }
    if (r.ok) api.setStageVisibility();
  }

  function renderMissingChecklist() {
    const wrap = $('missing-checklist');
    const summary = $('missing-checklist-summary');
    const list = $('missing-checklist-list');
    if (!wrap || !summary || !list) return;
    const cl = buildMissingChecklist(getSession(), measureStepsForSession(getSession()));
    summary.textContent = cl.summaryLine;
    wrap.classList.toggle('complete', cl.complete);
    if (!cl.actionItems.length) {
      list.innerHTML = cl.total
        ? '<li>Nada pendente — todos os pontos do escopo estão OK ou N/A.</li>'
        : '<li>Escopo sem pontos de medida.</li>';
      return;
    }
    list.innerHTML = cl.actionItems
      .map((it) => {
        const tag =
          it.kind === 'recollect' ? 'recollect' : it.kind === 'partial' ? 'partial' : 'missing';
        const label =
          it.kind === 'recollect' ? 'Recoleta' : it.kind === 'partial' ? 'Parcial' : 'Pendente';
        return `<li class="checklist-go" data-step-id="${escapeHtml(it.id)}" role="button" tabindex="0" aria-label="Abrir no guia: ${escapeHtml(it.title)}">
        <span class="tag tag-${tag}">${label}</span>
        <span class="checklist-go-title">${escapeHtml(it.title)}</span>
        <code style="font-size:0.75rem;color:var(--muted)">${escapeHtml(it.id)}</code>
        <span class="checklist-go-hint">→ ir ao guia</span>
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
    summary.textContent = trade.summaryLine;
    wrap?.classList.toggle('complete', planningReady);
    list.innerHTML = trade.items
      .map((it) => {
        const presented = collectionPresentation(
          {
            required: it.required === false ? false : true,
            emptyIsAttention: it.emptyIsAttention !== false,
            resolvedRequirement: it.resolvedRequirement,
            dispensed: it.dispensed === true,
            stale: it.stale === true,
            blocksNa: it.blocksNa === true,
          },
          it.ok ? 'ok' : 'missing',
          'Falta'
        );
        const tag = presented.kind;
        const label = presented.label;
        const go = it.stepId
          ? ` class="checklist-go" data-step-id="${escapeHtml(it.stepId)}" role="button" tabindex="0"`
          : it.intakeField
            ? ` class="checklist-go" data-intake-id="${escapeHtml(it.intakeField)}" role="button" tabindex="0"`
            : '';
        return `<li${go}><span class="tag tag-${tag}">${label}</span> <span class="checklist-go-title">${escapeHtml(it.title)}</span></li>`;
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
    const warn = $('surveyor-warning');
    if (warn) {
      const name = String(getSession().surveyorName || '').trim();
      if (!name) {
        warn.className = 'alert warn';
        warn.classList.remove('hidden');
        warn.textContent =
          'Responsável vazio — preencha “Seu nome” no Escopo para conferência entre visitas.';
      } else {
        warn.classList.add('hidden');
        warn.textContent = '';
      }
    }
  }

  function renderInterferences() {
    const tbody = $('interference-tbody');
    const empty = $('interference-empty');
    if (!tbody) return;
    const rows = listInterferences(getSession());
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
    if (!tbody) return;
    const session = getSession();
    const loc = session?.settings?.locale;
    const rows = listOpeningSquareProofs(session);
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

  function onSurveyRevisionDom() {
    const session = getSession();
    const steps = measureStepsForSession(session);
    const snapshot = {
      reportText: exportHumanReport(session, steps),
      json: exportCadBimJson(session, steps),
    };
    pushSessionSnapshot(session, {
      reason: 'survey_revision',
      description: `Antes da versão ${Number(session.surveyRevision || 1) + 1}`,
    });
    store.setState({ session: incrementSurveyRevision(session, { snapshot }) });
    api.persist();
    renderTradeCompleteness();
    api.updateAppChrome?.();
  }

  function onSurveyPackDom() {
    const session = api.syncEnsure();
    const text = buildSurveyPackText(session, measureStepsForSession(session));
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `asbuildo-levantamento-${session.roomName || session.id}-v${session.surveyRevision || 1}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function buildExportText() {
    const session = api.syncEnsure();
    const ms = measureStepsForSession(session);
    const mode = /** @type {HTMLSelectElement|null} */ ($('export-mode'))?.value || 'human';
    if (mode === 'cad') return exportCadBimText(session, ms);
    if (mode === 'json') return JSON.stringify(exportCadBimJson(session, ms), null, 2);
    if (mode === 'csv') return exportMeasuresCsv(session, ms);
    if (mode === 'dxf') return exportDxfR12(session, ms);
    if (mode === 'cutlist') return exportCutListText(session);
    if (mode === 'install') return exportInstallSheetsText(session);
    return exportHumanReport(session, ms);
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
  function resetIllustratedReportState() {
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
        store.setState({ session: next });
        api.persist();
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
        const sessionNow = getSession();
        const zones = normalizePlanningZones(sessionNow.planningZones);
        const partialRec = /** @type {Record<string, unknown>} */ (partial || {});
        const zone = createPlanningZone({
          ...partialRec,
          clearances: undefined,
          updatedAt: new Date().toISOString(),
        });
        // Preserva clearances se edição de zona existente
        const editId = typeof partialRec.id === 'string' ? partialRec.id : '';
        if (editId) {
          const prev = zones.find((z) => z.id === editId);
          if (prev) {
            const updated = createPlanningZone({
              ...prev,
              ...partialRec,
              id: prev.id,
              clearances: prev.clearances,
              updatedAt: new Date().toISOString(),
            });
            const next = zones.map((z) => (z.id === prev.id ? updated : z));
            store.setState({ session: { ...sessionNow, planningZones: next } });
          } else {
            store.setState({
              session: { ...sessionNow, planningZones: [...zones, zone] },
            });
          }
        } else {
          store.setState({
            session: { ...sessionNow, planningZones: [...zones, zone] },
          });
        }
        planningZoneDraft = emptyPlanningZoneDraft();
        api.persist();
        renderReview();
      },
      onDelete: (zoneId) => {
        const sessionNow = getSession();
        const next = normalizePlanningZones(sessionNow.planningZones).filter(
          (z) => z.id !== zoneId
        );
        store.setState({ session: { ...sessionNow, planningZones: next } });
        if (planningZoneDraft.editingId === zoneId) {
          planningZoneDraft = emptyPlanningZoneDraft();
        }
        api.persist();
        renderReview();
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
      const msg = $('report-pdf-msg');
      const win = window.open('', '_blank');
      if (!win) {
        if (msg && getSession().id === session.id) {
          msg.textContent = 'Permita pop-ups para abrir o relatório.';
          msg.classList.remove('hidden');
        }
        return;
      }
      const measurementCompositions = [];
      try {
        if (includePhoto) {
          const media = createMeasurementMediaAdapter();
          for (const p of Object.values(session.measurementPhotos || {})) {
            if (p.deleted) continue;
            const blob = await composeMeasurementPhoto(session, p.id, media);
            const compressed = await compressPhotoDataUrl(await blobToDataUrl(blob));
            if (!compressed.ok) throw new Error('Falha ao compor foto cotada.');
            measurementCompositions.push({
              id: p.id,
              dataUrl: compressed.dataUrl,
              caption: p.caption || 'Cotas de campo; imagem sem escala.',
            });
          }
        }
      } catch (error) {
        win.close();
        if (msg && getSession().id === session.id) {
          msg.textContent = error.message;
          msg.classList.remove('hidden');
        }
        return;
      }
      const html = buildIllustratedReportHtml(session, ms, {
        measurementCompositions,
        includePhoto,
        includeFloorPlan,
        includeCutList,
        includeInstallSheets,
        signature,
      });
      if (!win) {
        if (msg && getSession().id === session.id) {
          msg.className = 'alert error';
          msg.textContent = 'Pop-up bloqueado — permita pop-ups para este site e tente de novo.';
          msg.classList.remove('hidden');
        }
        return;
      }
      win.document.open();
      win.document.write(html);
      win.document.close();
      if (msg && getSession().id === session.id) {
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
    const lines = (audited.findings || []).map((f) => {
      const cls =
        f.severity === 'error' ? 'audit-err' : f.severity === 'warn' ? 'audit-warn' : 'audit-ok';
      const tag = f.severity === 'error' ? '✗' : f.severity === 'warn' ? '⚠' : f.fixed ? '✓' : '·';
      return `<div class="${cls}">${tag} ${escapeHtml(f.message)}</div>`;
    });
    panel.innerHTML =
      `<div style="margin-bottom:0.4rem;color:var(--muted)">Correções automáticas: <strong>${audited.fixedCount || 0}</strong></div>` +
      (lines.length ? lines.join('') : '<div class="audit-ok">Auditoria OK.</div>');
  }

  function renderSlopeUi() {
    const session = getSession();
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
      opt.textContent = '(meça pé-direitos no guia primeiro)';
      sel1.appendChild(opt.cloneNode(true));
      sel2.appendChild(opt);
    } else {
      for (const p of pts) {
        const o1 = document.createElement('option');
        o1.value = p.id;
        o1.textContent = `${p.label} — ${fmt(p.heightMm)}`;
        sel1.appendChild(o1);
        sel2.appendChild(o1.cloneNode(true));
      }
    }
    const list = $('slope-list');
    if (!list) return;
    const slopes = session.slopes || [];
    if (slopes.length === 0) {
      list.innerHTML =
        '<p style="color:var(--muted);font-size:0.9rem">Nenhuma inclinação registrada ainda.</p>';
      return;
    }
    let html =
      '<table><thead><tr><th>Par</th><th>Δh</th><th>i%</th><th>Razão</th><th>θ°</th><th>Direção</th><th></th></tr></thead><tbody>';
    for (const sl of slopes) {
      html += `<tr>
      <td>${escapeHtml(sl.point1Label)} ↔ ${escapeHtml(sl.point2Label)}</td>
      <td>${escapeHtml(fmt(sl.deltaHMm))}</td>
      <td>${escapeHtml(String(sl.percent))}%</td>
      <td>${escapeHtml(String(sl.ratioLabel || ''))}</td>
      <td>${escapeHtml(String(sl.degrees))}°</td>
      <td>${escapeHtml(sl.directionNote || '—')}</td>
      <td><button type="button" class="secondary slope-del" data-id="${escapeHtml(String(sl.id || ''))}" style="margin:0;padding:0.3rem 0.5rem;font-size:0.75rem">Remover</button></td>
    </tr>`;
    }
    html += '</tbody></table>';
    list.innerHTML = html;
    list.querySelectorAll('.slope-del').forEach((btn) => {
      btn.addEventListener('click', () => {
        store.setState({ session: removeSlope(getSession(), btn.getAttribute('data-id') || '') });
        api.persist();
        renderReview();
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
    panel.innerHTML = Object.values(getSession().measureConflicts || {})
      .map(
        (c) =>
          '<p class="alert warn">Conflito de medida: ' +
          escapeHtml(c.measureId) +
          ' — escolha a versão conferida.</p>' +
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

  wireReviewGroupNav($('panel-review'));

  function renderReview() {
    const session = getSession();
    const out = renderReviewStage({
      $,
      session,
      setSession: (s) => store.setState({ session: s }),
      fmt,
      escapeHtml,
      ensureSettings: () => ensureSettings(session),
      ensureScope: () => ensureScope(session),
      measureSteps: () => measureStepsForSession(getSession()),
      refreshStorageQuotaBanners: () => api.refreshStorageQuotaBanners(),
      renderMissingChecklist,
      renderAuditPanel,
      renderSlopeUi,
      renderPlanningZones,
      buildExportText,
      renderSessionPhotoStrips: () => api.renderSessionPhotoStrips(),
      displayMeasureTitle,
      openGuideAtStepId: (id) => api.openGuideAtStepId?.(id),
    });
    store.setState({ session: out.session });
    applyChromeI18n(document, out.session?.settings?.locale);
    renderSpatialLayout();
    renderBackupReminder();
    renderTradeCompleteness();
    renderInterferences();
    renderOpeningSquareProofs();
    renderMeasureConflicts();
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
    el.textContent =
      `Seus ${entryCount} ambientes existem só neste navegador — limpar os dados do site os apaga. ` +
      'Baixe um backup em Ajustes → Central de recuperação.';
    el.classList.remove('hidden');
  }

  function onAddSlope() {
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
    api.persist();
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
    msg.textContent = `Par máx/mín: Δh = ${fmt(pair.deltaHMm)}. Meça L no piso e calcule.`;
    msg.classList.remove('hidden');
  }

  return {
    openGuideAtStepId,
    renderMissingChecklist,
    buildExportText,
    onSignatureClear,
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
