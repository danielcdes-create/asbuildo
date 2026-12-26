// @ts-check
/**
 * View do estágio revisão / export (D-P6).
 */

import { formatLinear, fromMm } from '../domain/units.js';
import { sinkAssemblyReports, sinkAssembliesReportHtml } from '../domain/sinkAssemblyReport.js';
import { isCustomMeasureId } from '../domain/measureIds.js';
import { getMeasureRole, listFilledElementGroups } from '../domain/dimensions.js';
import { unitLegend } from '../domain/units.js';
import { enabledModuleSet } from '../domain/profiles.js';
import { listFloorLevelResults, listWallPlumbResults } from '../domain/audit.js';
import { formatFloorLevelReport, formatWallPlumbReport } from '../domain/plumb.js';
import { computeDesignDelta } from '../domain/designCompare.js';
import { formatSafeReadingLine, instrumentLabel } from '../domain/export.js';
import {
  renderPerimeterPanel,
  renderFloorPlanPanel,
  renderProElevationsPanel,
  renderProfileElevationsPanel,
  renderTechnicalDiagnosticsPanel,
} from './reviewPanels.js';
import {
  readReviewSectionOpen,
  renderReviewCollapsibleHtml,
  reviewNavigationKey,
  stampReviewNavKey,
} from './reviewCollapsible.js';
import { renderRoomBoxPanel } from './intakeView.js';
import { suggestHorizontalLFromWalls } from '../domain/geometryHints.js';
import { formatWorkUnitInput } from '../domain/units.js';
import {
  listReviewPendencies,
  listReviewAlerts,
  resolveRawReviewAlert,
} from '../domain/measureField.js';
import { buildPhotoEvidenceCoverage } from '../domain/photoEvidenceCoverage.js';
import {
  activeSurveyProject,
  isFocusedProject,
  projectReportContext,
} from '../domain/surveyProjects.js';
import { t, tMeasureLabel } from '../domain/i18n.js';
import { systemText, uiText } from '../domain/uiSystemText.js';
import { resolveCanonicalMeasurement } from '../domain/validationEngine.js';

export { renderTechnicalDiagnosticsPanel };

function photoStepSectionLabel(step, english) {
  const raw = String(step?.id || '');
  const idx = raw.indexOf('::');
  if (idx >= 0) {
    const key = raw.slice(idx + 2);
    if (/^(width|height|depth)_/.test(key)) {
      return english ? 'Wall dimensions' : 'Dimensões do trecho';
    }
    if (/^electrical_/.test(key)) {
      return english ? 'Electrical and data points' : 'Pontos elétricos';
    }
    if (/^(opening|obstacle)_/.test(key)) {
      return english ? 'Doors, windows and obstacles' : 'Portas, janelas e obstáculos';
    }
    if (/^(flatness|back_depth)_/.test(key)) {
      return english ? '3×3 surface grid and back depth' : 'Grade 3×3 e fundo';
    }
    return english ? 'Conditions and supports' : 'Condições e apoios do trecho';
  }
  return step?.section || (english ? 'Steps' : 'Etapas');
}

export function renderPhotoEvidenceCoverage($, session, measureSteps, opts = {}) {
  const host = $('photo-evidence-groups');
  const summary = $('photo-evidence-summary');
  const countBadge = $('photo-evidence-count');
  const empty = $('photo-evidence-empty');
  if (!host) return;
  const report = buildPhotoEvidenceCoverage(session, measureSteps);
  if (countBadge) countBadge.textContent = `(${report.rows.length})`;
  const english = session?.settings?.locale === 'en-US';
  const widePhotoCount = Array.isArray(session?.widePhotos)
    ? session.widePhotos.length
    : session?.widePhotoDataUrl
      ? 1
      : 0;
  if (summary) {
    const generalPhotoNote =
      widePhotoCount > 0 && report.covered === 0
        ? english
          ? ` · ${widePhotoCount} general session ${widePhotoCount === 1 ? 'photo' : 'photos'} recorded (step link optional)`
          : ` · ${widePhotoCount} foto${widePhotoCount === 1 ? ' geral registrada' : 's gerais registradas'} no escopo (vínculo por etapa opcional)`
        : '';
    summary.textContent =
      (english
        ? report.required
          ? `${report.required} restriction without a photo · ${report.recommended} recommended · ${report.covered} covered`
          : `${report.covered} covered ${report.covered === 1 ? 'step' : 'steps'} · ${report.recommended} recommended`
        : report.required
          ? `${report.required} ${report.required === 1 ? 'restrição' : 'restrições'} sem foto · ${report.recommended} ${report.recommended === 1 ? 'recomendação' : 'recomendações'} · ${report.covered} coberta${report.covered === 1 ? '' : 's'}`
          : `${report.covered} etapa${report.covered === 1 ? '' : 's'} com cobertura · ${report.recommended} ${report.recommended === 1 ? 'recomendação' : 'recomendações'}`) +
      generalPhotoNote;
    summary.classList.toggle('measure-pending', report.required > 0);
  }
  const labels = english
    ? { required: 'Evidence needed', recommended: 'Recommended', covered: 'Covered' }
    : { required: 'Prova necessária', recommended: 'Recomendado', covered: 'Coberta' };

  const buildRowItem = (row) => {
    const li = document.createElement('li');
    li.dataset.state = row.state;
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.stepId = row.stepId;
    const tag = document.createElement('span');
    tag.className = 'photo-evidence-tag';
    tag.textContent = labels[row.state];
    const copy = document.createElement('span');
    const title = document.createElement('strong');
    title.textContent = opts.displayMeasureTitle
      ? opts.displayMeasureTitle({ id: row.stepId, title: row.title }, session.measures[row.stepId])
      : row.title;
    const detail = document.createElement('small');
    detail.textContent = english
      ? row.state === 'required'
        ? 'Restriction without a linked photo.'
        : row.state === 'recommended'
          ? row.photoCount
            ? `Partial coverage: ${row.photoCount}/${row.recommendedCount} views.`
            : `${row.recommendedCount} ${row.recommendedCount === 1 ? 'view is' : 'views are'} recommended.`
          : `${row.photoCount} linked ${row.photoCount === 1 ? 'photo' : 'photos'}.`
      : row.detail;
    copy.append(title, detail);
    button.append(tag, copy);
    button.addEventListener('click', () => opts.openGuideAtStepId?.(row.stepId));
    li.append(button);
    return li;
  };

  const navigationKey = reviewNavigationKey(session);
  const prevOpen =
    host.dataset.navigationKey === navigationKey
      ? new Set(
          [...host.querySelectorAll('details[data-evidence-group][open]')].map((el) =>
            el.getAttribute('data-evidence-group')
          )
        )
      : new Set();
  host.dataset.navigationKey = navigationKey;
  host.replaceChildren();
  if (empty) {
    empty.hidden = report.rows.length > 0;
    empty.textContent = english
      ? widePhotoCount > 0
        ? `No individual step requires a linked photo right now (${widePhotoCount} general session ${widePhotoCount === 1 ? 'photo is' : 'photos are'} recorded; step coverage counts photos linked per step).`
        : 'No collected step requires photo review at this time.'
      : widePhotoCount > 0
        ? `Nenhuma etapa individual exige foto vinculada neste momento (${widePhotoCount} foto${widePhotoCount === 1 ? ' geral da sessão registrada' : 's gerais da sessão registradas'}; a cobertura por etapa contabiliza fotos vinculadas a cada medição).`
        : 'Nenhuma etapa coletada exige conferência fotográfica neste momento.';
  }

  const stepMap = new Map((measureSteps || []).map((st) => [st.id, st]));
  /** @type {Map<string, typeof report.rows>} */
  const bySection = new Map();
  for (const row of report.rows) {
    const label = photoStepSectionLabel(stepMap.get(row.stepId) || { id: row.stepId }, english);
    const rows = bySection.get(label);
    if (rows) rows.push(row);
    else bySection.set(label, [row]);
  }

  for (const [label, rows] of bySection) {
    const details = document.createElement('details');
    details.className = 'photo-evidence-group free-guide-section';
    details.dataset.evidenceGroup = label;
    details.classList.toggle(
      'has-pendency',
      rows.some((row) => row.state === 'required')
    );
    details.open = prevOpen.has(label);

    const heading = document.createElement('summary');
    heading.textContent = `${label} `;
    const count = document.createElement('span');
    count.className = 'free-guide-section-count';
    count.textContent = `(${rows.length})`;
    heading.append(count);

    const list = document.createElement('ul');
    list.className = 'photo-evidence-list';
    list.append(...rows.map(buildRowItem));
    details.append(heading, list);
    host.append(details);
  }
}

/**
 * Painel de pendências no topo da revisão (Fase 2/3).
 * @param {(id: string) => HTMLElement|null} $
 * @param {import('../domain/session.js').Session} session
 * @param {{ id: string, title?: string, required?: boolean, section?: string }[]} measureSteps
 * @param {{ escapeHtml: (s: string) => string, openGuideAtStepId?: (id: string) => void, displayMeasureTitle?: Function }} opts
 */
export function renderReviewPendenciesPanel($, session, measureSteps, opts) {
  const navKey = reviewNavigationKey(session);
  const sinkReport = $('sink-review-report');
  if (sinkReport) {
    const openSinkKeys =
      sinkReport.dataset?.reviewNavKey === navKey &&
      typeof sinkReport.querySelectorAll === 'function'
        ? new Set(
            [...sinkReport.querySelectorAll('details[data-review-section][open]')].map((el) =>
              el.getAttribute('data-review-section')
            )
          )
        : new Set();
    sinkReport.innerHTML = isFocusedProject(session)
      ? ''
      : sinkAssembliesReportHtml(session, opts.escapeHtml, (mm) =>
          formatLinear(mm, { ...session.settings, applyPrecision: false, preserveSubMm: true })
        );
    if (openSinkKeys.size > 0 && typeof sinkReport.querySelectorAll === 'function') {
      sinkReport.querySelectorAll('details[data-review-section]').forEach((el) => {
        if (openSinkKeys.has(el.getAttribute('data-review-section'))) {
          /** @type {HTMLDetailsElement} */ (el).open = true;
        }
      });
    }
    stampReviewNavKey(sinkReport, navKey);
  }
  const list = $('review-pendencies-list');
  const summary = $('review-pendencies-summary');
  const countEl = $('review-pendencies-count');
  const emptyEl = $('review-pendencies-empty');
  if (!list) return;
  const pend = listReviewPendencies(session, measureSteps);
  if (countEl) countEl.textContent = `(${pend.length})`;
  const locale = session.settings?.locale;
  const emptyCollection = !Object.values(session.measures || {}).some(
    (entry) => entry?.asBuiltMm != null || entry?.notApplicable || entry?.status === 'absent'
  );
  const sinkIncomplete = isFocusedProject(session)
    ? 0
    : sinkAssemblyReports(session).filter(({ report }) => !report.complete).length;
  const pendingCount = t(
    pend.length === 1 ? 'review.pendingCountOne' : 'review.pendingCount',
    locale,
    { count: String(pend.length) }
  );
  if (summary) {
    summary.classList.toggle(
      'measure-pending',
      emptyCollection || pend.length > 0 || sinkIncomplete > 0
    );
    summary.textContent = emptyCollection
      ? (pend.length ? pendingCount + ' · ' : '') + t('review.emptyCollection', locale)
      : pend.length === 0 && !sinkIncomplete
        ? t('review.completeCollection', locale)
        : pendingCount +
          (sinkIncomplete
            ? locale === 'en-US'
              ? ` · ${sinkIncomplete} INCOMPLETE sink assembly(s)`
              : ` · ${sinkIncomplete} conjunto(s) de pia INCOMPLETO(S)`
            : '');
  }
  if (emptyEl) {
    emptyEl.hidden = pend.length > 0;
    emptyEl.textContent =
      pend.length > 0
        ? ''
        : emptyCollection
          ? t('review.emptyCollection', locale)
          : t('review.completeCollection', locale);
  }
  list.innerHTML = '';
  const kindLabel =
    locale === 'en-US'
      ? {
          recollect: 'Recollect',
          later: 'Measure later',
          unmeasured: 'NOT MEASURED',
          missing: 'Pending',
        }
      : {
          recollect: 'Recoletar',
          later: 'Medir depois',
          unmeasured: 'NÃO MEDIDO',
          missing: 'Pendente',
        };
  // No mobile, listar as 25 pendências aqui triplicava a mesma informação
  // (este painel + "O que falta" + tabela — achado N5 do
  // PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE). Este painel vira o resumo de ação
  // rápida (5 primeiras); a lista exaustiva continua sendo o checklist
  // "O que falta" logo abaixo, alcançável pelo link.
  const MAX_QUICK_PENDENCIES = 5;
  for (const p of pend.slice(0, MAX_QUICK_PENDENCIES)) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.stepId = p.id;
    const title = opts.displayMeasureTitle
      ? opts.displayMeasureTitle({ id: p.id, title: p.title }, session.measures[p.id])
      : p.title;
    btn.innerHTML = `<span class="pend-kind">${opts.escapeHtml(kindLabel[p.kind] || p.kind)}</span> ${opts.escapeHtml(title)}`;
    btn.addEventListener('click', () => {
      if (typeof opts.openGuideAtStepId === 'function') opts.openGuideAtStepId(p.id);
    });
    li.appendChild(btn);
    list.appendChild(li);
  }
  if (pend.length > MAX_QUICK_PENDENCIES) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'review-pendencies-see-all';
    btn.textContent = t('review.seeAllPending', locale, { count: String(pend.length) });
    btn.addEventListener('click', () => {
      const mc = document.getElementById('missing-checklist');
      const mcDetails = /** @type {HTMLDetailsElement|null} */ (
        mc?.querySelector?.('details.review-collapsible-details')
      );
      if (mcDetails) mcDetails.open = true;
      mc?.scrollIntoView({ block: 'start' });
    });
    li.appendChild(btn);
    list.appendChild(li);
  }
}

/**
 * Seção dedicada de Alertas não-bloqueantes na revisão (FIX-C1):
 * corresponde 1:1 ao card superior `COM ALERTA` e oferece ações rápidas
 * (`Manter referência`, `Descartar leitura`, `Recoletar`).
 * @param {(id: string) => HTMLElement|null} $
 * @param {import('../domain/session.js').Session} session
 * @param {{ id: string, title?: string, required?: boolean, section?: string }[]} measureSteps
 * @param {{
 *   escapeHtml: (s: string) => string,
 *   fmt: (mm: number|null|undefined) => string,
 *   openGuideAtStepId?: (id: string) => void,
 *   keepAlertReference?: (id: string) => void,
 *   discardAlertMeasure?: (id: string) => void,
 *   displayMeasureTitle?: Function,
 * }} opts
 */
export function renderReviewAlertsPanel($, session, measureSteps, opts) {
  const anchor = $('review-pendencies');
  const doc = anchor?.ownerDocument || (typeof document !== 'undefined' ? document : null);
  let section = $('review-alerts');
  if (!section && anchor && typeof anchor.after === 'function' && doc?.createElement) {
    section = doc.createElement('section');
    section.id = 'review-alerts';
    section.className = 'review-alerts card review-collapsible';
    section.setAttribute('aria-labelledby', 'review-alerts-heading');
    anchor.after(section);
  }
  if (!section) return;
  section.className = 'review-alerts card review-collapsible';
  const alerts = listReviewAlerts(session, measureSteps);
  if (!alerts.length) {
    section.hidden = true;
    section.classList?.add?.('hidden');
    section.innerHTML = '';
    stampReviewNavKey(section, '');
    return;
  }
  const navKey = reviewNavigationKey(session);
  const wasOpen = readReviewSectionOpen(section, 'review-alerts', navKey);
  stampReviewNavKey(section, navKey);
  section.hidden = false;
  section.classList?.remove?.('hidden');
  const locale = session?.settings?.locale;
  const english = locale === 'en-US';
  const kindBadge = english
    ? {
        conflict: 'Conflict',
        unmeasured: 'Not measured',
        recollect: 'High spread',
        spread_accepted: 'Spread accepted',
        design_delta: 'Design Δ',
        out_of_reference: 'Out of reference',
      }
    : {
        conflict: 'Conflito',
        unmeasured: 'Não medido',
        recollect: 'Dispersão alta',
        spread_accepted: 'Dispersão aceita',
        design_delta: 'Δ projeto',
        out_of_reference: 'Fora da referência',
      };
  const headingText = english ? `Alerts (${alerts.length})` : `Alertas (${alerts.length})`;
  const metaText = english ? 'Optional · non-blocking' : 'Informativos · não bloqueantes';
  const subtitleText = english
    ? 'Technical/metrological warnings (optional items do not block approval or fabrication).'
    : 'Avisos técnicos/metrológicos (itens opcionais são informativos e não bloqueiam aprovação nem fabricação).';
  section.innerHTML = renderReviewCollapsibleHtml({
    sectionKey: 'review-alerts',
    titleHtml: `<h3 id="review-alerts-heading">${opts.escapeHtml(headingText)}</h3>`,
    metaHtml: `<span class="help-rule review-collapsible-meta">${opts.escapeHtml(metaText)}</span>`,
    bodyHtml: `<p class="help-rule" style="margin-top:0">${opts.escapeHtml(subtitleText)}</p><ul id="review-alerts-list" class="review-alerts-list"></ul>`,
    open: wasOpen,
  });
  const ul = section.querySelector('#review-alerts-list');
  if (!ul || !doc?.createElement) return;
  for (const item of alerts) {
    const li = doc.createElement('li');
    li.className = 'review-alert-item';
    li.dataset.stepId = item.id;
    const entry = session?.measures?.[item.id];
    const title = opts.displayMeasureTitle
      ? opts.displayMeasureTitle({ id: item.id, title: item.title }, entry)
      : item.title;
    const metaParts = [];
    if (item.optional) metaParts.push(english ? 'Optional' : 'Opcional');
    if (item.valueMm != null) metaParts.push(opts.fmt(item.valueMm));
    if (item.spreadMm != null && item.kind === 'recollect') {
      metaParts.push((english ? 'spread ' : 'amplitude ') + opts.fmt(item.spreadMm));
    }
    const headerDiv = doc.createElement('div');
    headerDiv.className = 'review-alert-main';
    headerDiv.innerHTML = `<span class="review-alert-badge">${opts.escapeHtml(kindBadge[item.kind] || item.kind)}</span><span class="review-alert-title"><strong>${opts.escapeHtml(title)}</strong>${metaParts.length ? ` <small>(${opts.escapeHtml(metaParts.join(' · '))})</small>` : ''}</span>`;
    const actionsDiv = doc.createElement('div');
    actionsDiv.className = 'review-alert-actions';

    if (typeof opts.keepAlertReference === 'function' && item.kind !== 'conflict') {
      const keepBtn = doc.createElement('button');
      keepBtn.type = 'button';
      keepBtn.className = 'secondary btn-compact';
      keepBtn.dataset.alertAction = 'keep';
      keepBtn.dataset.stepId = item.id;
      keepBtn.textContent = english ? 'Keep reference' : 'Manter referência';
      keepBtn.addEventListener('click', () => opts.keepAlertReference?.(item.id));
      actionsDiv.appendChild(keepBtn);
    }
    if (typeof opts.openGuideAtStepId === 'function') {
      const recolBtn = doc.createElement('button');
      recolBtn.type = 'button';
      recolBtn.className = 'secondary btn-compact';
      recolBtn.dataset.alertAction = 'recollect';
      recolBtn.dataset.stepId = item.id;
      recolBtn.textContent = english ? 'Recollect' : 'Recoletar';
      recolBtn.addEventListener('click', () => opts.openGuideAtStepId?.(item.id));
      actionsDiv.appendChild(recolBtn);
    }
    if (typeof opts.discardAlertMeasure === 'function' && item.kind !== 'conflict') {
      const discardBtn = doc.createElement('button');
      discardBtn.type = 'button';
      discardBtn.className = 'ghost-danger btn-compact';
      discardBtn.dataset.alertAction = 'discard';
      discardBtn.dataset.stepId = item.id;
      discardBtn.textContent = english ? 'Discard reading' : 'Descartar leitura';
      discardBtn.addEventListener('click', () => opts.discardAlertMeasure?.(item.id));
      actionsDiv.appendChild(discardBtn);
    }

    li.appendChild(headerDiv);
    li.appendChild(actionsDiv);
    ul.appendChild(li);
  }
}

/**
 * @typedef {object} ReviewViewCtx
 * @property {(id: string) => HTMLElement|null} $
 * @property {import('../domain/session.js').Session} session
 * @property {(s: import('../domain/session.js').Session) => void} [setSession]
 * @property {(mm: number|null|undefined) => string} fmt
 * @property {(str: string) => string} escapeHtml
 * @property {() => void} ensureSettings
 * @property {() => void} ensureScope
 * @property {() => import('../domain/guide.js').GuideStep[]} measureSteps
 * @property {() => void} refreshStorageQuotaBanners
 * @property {() => void} renderMissingChecklist
 * @property {() => void} renderAuditPanel
 * @property {() => void} renderSlopeUi
 * @property {() => void} [renderPlanningZones]
 * @property {() => string} buildExportText
 * @property {() => void} renderSessionPhotoStrips
 * @property {(session: object) => { session: object, findings: object[], fixedCount: number }} [runSessionAudit]
 * @property {() => void} [persist]
 * @property {(session: object, measureSteps: object[]) => object[]} [listCeilingHeights] - não usado hoje pela implementação (mantido no tipo por compat)
 * @property {() => object} [ensureSettingsReturn] - não usado hoje pela implementação (mantido no tipo por compat)
 * @property {(step: { id: string, title?: string }, entry: object|null|undefined) => string} [displayMeasureTitle]
 * @property {(stepId: string) => void} [openGuideAtStepId]
 * @property {(stepId: string) => void} [keepAlertReference]
 * @property {(stepId: string) => void} [discardAlertMeasure]
 * @property {(stepId: string, input: string) => string} [saveDesignMeasure]
 */

/**
 * @param {ReviewViewCtx} ctx
 * @returns {{ session: import('../domain/session.js').Session }}
 */
export function renderReviewStage(ctx) {
  const session = ctx.session;
  const { $, escapeHtml, fmt } = ctx;
  ctx.ensureSettings();
  ctx.ensureScope();
  const s = session.settings;

  const legend = $('unit-legend-review');
  if (legend)
    legend.textContent =
      unitLegend(s) +
      ` · Projeto: ${projectReportContext(session).projectName}. ` +
      projectReportContext(session).warnings.join(' ');

  ctx.refreshStorageQuotaBanners();
  const currentSteps = ctx.measureSteps();
  renderReviewPendenciesPanel($, session, currentSteps, {
    escapeHtml,
    openGuideAtStepId: ctx.openGuideAtStepId,
    displayMeasureTitle: ctx.displayMeasureTitle,
  });
  renderReviewAlertsPanel($, session, currentSteps, {
    escapeHtml,
    fmt,
    openGuideAtStepId: ctx.openGuideAtStepId,
    keepAlertReference: ctx.keepAlertReference,
    discardAlertMeasure: ctx.discardAlertMeasure,
    displayMeasureTitle: ctx.displayMeasureTitle,
  });
  renderPhotoEvidenceCoverage($, session, ctx.measureSteps(), {
    openGuideAtStepId: ctx.openGuideAtStepId,
    displayMeasureTitle: ctx.displayMeasureTitle,
  });
  renderPerimeterPanel($('perimeter-panel'), session);
  renderFloorPlanPanel($('floor-plan-panel'), session, ctx.measureSteps());
  renderProElevationsPanel($('pro-elevations-panel'), session);
  renderProfileElevationsPanel($('review-profile-elevations'), session);
  ctx.renderPlanningZones?.();
  renderRoomBoxPanel($('room-box-review'), session, s, fmt);
  renderTechnicalDiagnosticsPanel($, session, ctx.measureSteps(), {
    escapeHtml,
    fmt,
  });
  ctx.renderMissingChecklist();

  const tbody = $('review-body');
  const allMeasureSteps = ctx.measureSteps();
  let kpiCollected = 0;
  let kpiPending = 0;
  let kpiApplicable = 0;
  let kpiAlert = 0;
  let kpiStepPhotos = 0;
  /** @type {Set<string>} */
  const wallKeys = new Set();
  const proSeq = Array.isArray(session.proSequence) ? session.proSequence : [];
  /** @type {Map<string, string>} */
  const measureToWallMap = new Map();
  for (const item of proSeq) {
    if (!item || typeof item !== 'object') continue;
    if (item.kind === 'wall' && typeof item.order === 'number') {
      const wKey = `P${item.order}`;
      if (item.lengthMeasureId) measureToWallMap.set(item.lengthMeasureId, wKey);
      if (item.heightMeasureId) measureToWallMap.set(item.heightMeasureId, wKey);
    } else if (item.kind === 'opening' && item.hostWallId) {
      const hostWall = proSeq.find((w) => w && w.kind === 'wall' && w.id === item.hostWallId);
      if (hostWall && typeof hostWall.order === 'number') {
        const wKey = `P${hostWall.order}`;
        if (item.offsetMeasureId) measureToWallMap.set(item.offsetMeasureId, wKey);
        if (item.endOffsetMeasureId) measureToWallMap.set(item.endOffsetMeasureId, wKey);
        for (const dimId of Object.values(item.dimMeasureIds || {})) {
          if (typeof dimId === 'string') measureToWallMap.set(dimId, wKey);
        }
      }
    }
  }

  const activeAlertIds = new Set(listReviewAlerts(session, allMeasureSteps).map((a) => a.id));

  if (tbody) {
    tbody.setAttribute?.('role', 'rowgroup');
    const parentTable = tbody.parentElement;
    if (parentTable) {
      parentTable.setAttribute?.('role', 'table');
      parentTable.querySelector?.('thead')?.setAttribute?.('role', 'rowgroup');
    }
    tbody.innerHTML = '';
    for (const m of allMeasureSteps) {
      const e = session.measures[m.id];
      const rm = resolveCanonicalMeasurement(session, m.id, m);
      if (Array.isArray(e?.attachments) && e.attachments.length > 0) {
        kpiStepPhotos += e.attachments.length;
      }
      const tr = document.createElement('tr');
      tr.setAttribute?.('role', 'row');
      const role = getMeasureRole(m.id);
      let status = systemText('Pendente', s.locale);
      let statusKind = 'pending';
      let asBuilt = '—';
      let safe = '—';
      let stats = '—';
      const delta = computeDesignDelta(e, s.designToleranceMm ?? 5);
      const design = delta.designMm != null ? fmt(delta.designMm) : '—';
      let deltaTxt = '—';
      if (delta.comparable && delta.deltaMm != null) {
        const sign = delta.deltaMm > 0 ? '+' : '';
        deltaTxt = `${sign}${fmt(delta.deltaMm)}`;
        if (delta.exceedsTolerance) deltaTxt += ' !';
      }
      const disp = ctx.displayMeasureTitle ? ctx.displayMeasureTitle(m, e) : m.title;
      const title = `${disp}${role.axis && !isCustomMeasureId(m.id) ? ` [${tMeasureLabel(m.id, role.label, s.locale)}/${role.axis}]` : ''}`;
      const hasConflict = Object.values(session.measureConflicts || {}).some(
        (c) => c.measureId === m.id
      );
      const hasConfirmedFunction =
        !e?.needsRecollect &&
        e?.status === 'ok' &&
        typeof e?.pointFunction === 'string' &&
        Boolean(e.pointFunction.trim());

      const notApplicable = rm.statuses.collection_status === 'not_applicable';
      const complementary = rm.statuses.collection_status === 'not_collected';
      if (!notApplicable) kpiApplicable += 1;
      if (notApplicable) {
        status = rm.applicability.dispensed
          ? uiText('Dispensada no escopo', 'Outside scope', s.locale)
          : systemText('N/A (ausente)', s.locale);
        statusKind = 'na';
        stats = e?.notes?.slice(0, 40) || '—';
      } else if (complementary) {
        status =
          rm.applicability.classification === 'optional'
            ? uiText('Opcional · não coletada', 'Optional · not collected', s.locale)
            : uiText('Recomendada · não coletada', 'Recommended · not collected', s.locale);
        statusKind = 'na';
      } else if (hasConflict) {
        status = systemText('CONFLITO / CONFLICT', s.locale);
        statusKind = 'danger';
        stats = systemText('Resolva as versões na revisão.', s.locale);
        deltaTxt = '—';
      } else if (e?.status === 'unmeasured') {
        status = systemText('NÃO MEDIDO', s.locale);
        statusKind = 'warn';
        stats =
          (e.unmeasuredReason || '') +
          ' · ' +
          (e.evidenceRef || systemText('Foto anexada', s.locale));
      } else if (e?.measureLater || e?.status === 'later') {
        status = systemText('Medir depois', s.locale);
        statusKind = 'pending';
        stats = e.notes ? e.notes.slice(0, 40) : systemText('pendência de campo', s.locale);
      } else if (e?.needsRecollect) {
        status = systemText('Recoleta', s.locale);
        statusKind = 'warn';
        stats = e.minMm != null ? `${fmt(e.minMm)} – ${fmt(e.maxMm)}` : '—';
      } else if (hasConfirmedFunction) {
        status = 'OK';
        statusKind = 'ok';
        asBuilt =
          e?.pointFunction === 'unidentified'
            ? uiText('Não identificada', 'Unidentified', s.locale)
            : (e?.pointFunction || '').trim();
        safe = uiText('Validação semântica', 'Semantic validation', s.locale);
        stats = uiText('Informação qualitativa', 'Qualitative info', s.locale);
      } else if (e?.asBuiltMm != null) {
        const rawAlert = resolveRawReviewAlert(session, m);
        if (rawAlert?.acknowledged) {
          status = uiText('OK (ref. mantida)', 'OK (ref. kept)', s.locale);
          statusKind = 'ok';
        } else if (rm.statuses.conformity_status === 'out_of_reference') {
          status = rm.consolidatedStatus.labelPtBr;
          statusKind = 'warn';
        } else {
          status = 'OK';
          statusKind = 'ok';
        }
        asBuilt = fmt(e.asBuiltMm);
        safe = formatSafeReadingLine(e, m.id, s, session.settings?.locale);
        stats = `${fmt(e.meanMm)} · ${fmt(e.minMm)}–${fmt(e.maxMm)}`;
      }
      const isCollected =
        !notApplicable &&
        !hasConflict &&
        e?.status !== 'unmeasured' &&
        e?.status !== 'later' &&
        !e?.measureLater &&
        !e?.needsRecollect &&
        (e?.asBuiltMm != null || hasConfirmedFunction);
      const isMandatoryPending = !notApplicable && !complementary && !isCollected;
      const hasAlert = !notApplicable && !isMandatoryPending && activeAlertIds.has(m.id);
      const rowBucket = isMandatoryPending
        ? 'pending'
        : hasAlert
          ? 'alert'
          : isCollected
            ? 'collected'
            : notApplicable || complementary
              ? 'reference'
              : 'pending';
      if (hasAlert) kpiAlert += 1;
      if (isCollected) kpiCollected += 1;
      else if (rowBucket === 'pending') kpiPending += 1;

      const directWallMatch =
        measureToWallMap.get(m.id) ||
        (() => {
          const mw = String(m.id || '').match(/^(?:pro_)?wall_(\d+)_/);
          if (mw) return `P${mw[1]}`;
          const hw = String(e?.hostWallId || '').match(/^prow_(\d+)$/);
          return hw ? `P${hw[1]}` : '';
        })();
      if (directWallMatch) wallKeys.add(directWallMatch);

      const setCellMeta = (cell, col, key) => {
        cell?.setAttribute?.('role', 'cell');
        if (cell?.dataset) {
          cell.dataset.col = col;
          cell.dataset.label = t(key, s.locale);
        }
      };
      const td0 = document.createElement('td');
      setCellMeta(td0, 'point', 'table.review.pointLabel');
      const faceTag = e?.face === 'int' ? ' [Int]' : e?.face === 'ext' ? ' [Ext]' : '';
      if (
        typeof ctx.openGuideAtStepId === 'function' &&
        typeof document.createElement === 'function'
      ) {
        const jumpBtn = document.createElement('button');
        jumpBtn.type = 'button';
        jumpBtn.className = 'ghost review-row-step-btn';
        jumpBtn.dataset.stepId = m.id;
        jumpBtn.style.cssText =
          'display:inline-flex;align-items:center;min-height:44px;padding:0;margin:0;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer;text-decoration:underline;text-underline-offset:2px';
        jumpBtn.textContent = title + faceTag;
        jumpBtn.addEventListener('click', () => ctx.openGuideAtStepId?.(m.id));
        td0.appendChild(jumpBtn);
      } else {
        td0.textContent = title + faceTag;
      }
      const tdDesign = document.createElement('td');
      setCellMeta(tdDesign, 'design', 'table.review.design');
      if (
        ctx.saveDesignMeasure &&
        session.documentStatus !== 'frozen' &&
        !notApplicable &&
        rm.geometricRole !== 'qualitative'
      ) {
        const input = document.createElement('input');
        input.type = 'text';
        input.inputMode = 'decimal';
        input.className = 'review-design-input';
        if (input.dataset) input.dataset.measureId = m.id;
        input.placeholder = '—';
        const designLabel = uiText('Cota de projeto', 'Design dimension', s.locale);
        input.setAttribute('aria-label', `${designLabel} (${s.unit}) — ${disp}`);
        input.value =
          delta.designMm == null
            ? ''
            : new Intl.NumberFormat(s.locale, {
                useGrouping: false,
                maximumFractionDigits: 6,
              }).format(fromMm(delta.designMm, s.unit));
        /** @type {{ kind: 'design'|'step'|'id', key: string } | null} */
        let pendingNextFocus = null;
        input.addEventListener('focusout', (ev) => {
          const rel = /** @type {HTMLElement|null} */ (
            /** @type {FocusEvent} */ (ev).relatedTarget
          );
          if (rel?.dataset?.measureId) {
            pendingNextFocus = { kind: 'design', key: rel.dataset.measureId };
          } else if (rel?.dataset?.stepId && rel.classList?.contains('review-row-step-btn')) {
            pendingNextFocus = { kind: 'step', key: rel.dataset.stepId };
          } else if (rel?.id) {
            pendingNextFocus = { kind: 'id', key: rel.id };
          } else {
            pendingNextFocus = null;
          }
        });
        input.addEventListener('input', () => input.setCustomValidity(''));
        input.addEventListener('change', () => {
          const targetHint = pendingNextFocus || { kind: 'design', key: m.id };
          const error = ctx.saveDesignMeasure?.(m.id, input.value) || '';
          input.setCustomValidity(error);
          if (error) {
            input.reportValidity();
            return;
          }
          const doc = tbody.ownerDocument;
          if (
            doc &&
            (!doc.activeElement || doc.activeElement === doc.body || !doc.activeElement.isConnected)
          ) {
            if (targetHint.kind === 'design') {
              const found = [...tbody.querySelectorAll('.review-design-input')].find(
                (el) => /** @type {HTMLElement} */ (el).dataset?.measureId === targetHint.key
              );
              /** @type {HTMLElement|undefined} */ (found)?.focus?.({ preventScroll: true });
            } else if (targetHint.kind === 'step') {
              const found = [...tbody.querySelectorAll('.review-row-step-btn')].find(
                (el) => /** @type {HTMLElement} */ (el).dataset?.stepId === targetHint.key
              );
              /** @type {HTMLElement|undefined} */ (found)?.focus?.({ preventScroll: true });
            } else if (targetHint.kind === 'id') {
              doc.getElementById(targetHint.key)?.focus?.({ preventScroll: true });
            }
          }
        });
        input.addEventListener('keydown', (event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            input.blur();
          }
        });
        tdDesign.append(input);
      } else {
        tdDesign.textContent = design;
      }
      const td1 = document.createElement('td');
      setCellMeta(td1, 'asBuilt', 'table.review.asBuilt');
      td1.textContent = asBuilt;
      const tdDelta = document.createElement('td');
      setCellMeta(tdDelta, 'delta', 'table.review.delta');
      tdDelta.textContent = deltaTxt;
      if (delta.exceedsTolerance) {
        tdDelta.style.color = 'var(--warn, #b45309)';
        tdDelta.style.fontWeight = '600';
        if (tdDelta.dataset) tdDelta.dataset.deltaState = 'warn';
      } else if (delta.designMm != null && tdDelta.dataset) {
        tdDelta.dataset.deltaState = 'ok';
      }
      const tdReadings = document.createElement('td');
      setCellMeta(tdReadings, 'readings', 'table.review.readings');
      tdReadings.textContent =
        e && e.reading1 != null && e.reading2 != null && e.reading3 != null
          ? `${fmt(e.reading1)} · ${fmt(e.reading2)} · ${fmt(e.reading3)}`
          : '—';
      const tdSpread = document.createElement('td');
      setCellMeta(tdSpread, 'spread', 'table.review.spread');
      tdSpread.textContent =
        e?.spreadMm != null
          ? `${fmt(e.spreadMm)}${e.spreadAccepted ? uiText(' (aceito)', ' (accepted)', s.locale) : ''}`
          : '—';
      if (e?.spreadAccepted) {
        tdSpread.style.color = 'var(--warn, #b45309)';
        tdSpread.style.fontWeight = '600';
      }
      const td2 = document.createElement('td');
      setCellMeta(td2, 'safe', 'table.review.safe');
      td2.textContent = safe;
      if (e?.asBuiltMm != null && rm.explanation && typeof td2.appendChild === 'function') {
        const expDetails = document.createElement('details');
        expDetails.className = 'calc-explain';
        expDetails.style.cssText = 'margin-top:0.2rem;font-size:0.76rem;color:var(--muted)';
        expDetails.innerHTML = `<summary style="cursor:pointer;display:inline-flex;align-items:center;min-height:44px;min-width:44px">${escapeHtml(uiText('Como calculamos', 'How calculated', s.locale))}</summary><div>${escapeHtml(rm.explanation.roleLabel)} · ${escapeHtml(rm.explanation.ruleApplied)} (${escapeHtml(rm.explanation.observationsText)})</div>`;
        td2.appendChild(expDetails);
      }
      const td3 = document.createElement('td');
      setCellMeta(td3, 'stats', 'table.review.stats');
      td3.textContent = stats;
      const tdInstrument = document.createElement('td');
      setCellMeta(tdInstrument, 'instrument', 'table.review.instrument');
      tdInstrument.textContent = instrumentLabel(e?.instrument, s.locale) || '—';
      const td4 = document.createElement('td');
      setCellMeta(td4, 'status', 'table.review.status');
      td4.textContent = status;
      if (td4.dataset) td4.dataset.statusKind = statusKind;
      if (tr.dataset) {
        tr.dataset.rowBucket = rowBucket;
        tr.dataset.rowWall = directWallMatch;
        tr.dataset.rowSearch = `${title} ${faceTag} ${status}`.toLowerCase();
      }
      tr.append(td0, tdDesign, td1, tdDelta, tdReadings, tdSpread, td2, td3, tdInstrument, td4);
      tbody.appendChild(tr);
    }
  } else {
    for (const m of allMeasureSteps) {
      const e = session.measures[m.id];
      const rm = resolveCanonicalMeasurement(session, m.id, m);
      if (Array.isArray(e?.attachments)) kpiStepPhotos += e.attachments.length;
      if (rm.statuses.collection_status === 'not_applicable') continue;
      kpiApplicable += 1;
      const hasConfirmedFunction =
        !e?.needsRecollect &&
        e?.status === 'ok' &&
        typeof e?.pointFunction === 'string' &&
        Boolean(e.pointFunction.trim());
      const hasAlert = activeAlertIds.has(m.id);
      const isCollected =
        !e?.needsRecollect &&
        e?.status !== 'unmeasured' &&
        (e?.asBuiltMm != null || hasConfirmedFunction);
      if (hasAlert) kpiAlert += 1;
      if (isCollected) kpiCollected += 1;
      else if (!hasAlert && rm.statuses.collection_status !== 'not_collected') kpiPending += 1;
    }
  }

  // FIX-C1: Fonte única de verdade entre cards KPI superiores e painéis Pendências / Alertas
  kpiPending = listReviewPendencies(session, allMeasureSteps).length;
  kpiAlert = listReviewAlerts(session, allMeasureSteps).length;

  const measuresSummary = $('review-measures-summary');
  if (measuresSummary) {
    measuresSummary.textContent = uiText(
      `${kpiCollected}/${kpiApplicable} coletadas`,
      `${kpiCollected}/${kpiApplicable} collected`,
      s.locale
    );
  }

  const kpiStrip = $('review-kpi-strip');
  if (kpiStrip) {
    const wideCount = Array.isArray(session.widePhotos)
      ? session.widePhotos.length
      : session.widePhotoDataUrl
        ? 1
        : 0;
    const totalPhotos = wideCount + kpiStepPhotos;
    kpiStrip.innerHTML = `
      <div class="review-kpi-card" data-kpi="collected">
        <span class="review-kpi-label">${escapeHtml(uiText('Coletadas', 'Collected', s.locale))}</span>
        <strong class="review-kpi-value">${kpiCollected}<small>/${kpiApplicable}</small></strong>
      </div>
      <div class="review-kpi-card" data-kpi="pending">
        <span class="review-kpi-label">${escapeHtml(uiText('Pendentes', 'Pending', s.locale))}</span>
        <strong class="review-kpi-value">${kpiPending}</strong>
      </div>
      <div class="review-kpi-card${kpiAlert > 0 ? ' is-warn' : ''}" data-kpi="alert">
        <span class="review-kpi-label">${escapeHtml(uiText('Com alerta', 'Alerts', s.locale))}</span>
        <strong class="review-kpi-value">${kpiAlert}</strong>
      </div>
      <div class="review-kpi-card" data-kpi="photos">
        <span class="review-kpi-label">${escapeHtml(uiText('Fotos registradas', 'Recorded photos', s.locale))}</span>
        <strong class="review-kpi-value">${totalPhotos}</strong>
      </div>`;
  }

  const wallSelect = /** @type {HTMLSelectElement|null} */ ($('review-table-wall-filter'));
  if (wallSelect && typeof wallSelect.querySelectorAll === 'function') {
    const prevVal = wallSelect.value || '';
    const sortedWalls = [...wallKeys].sort(
      (a, b) => Number(a.replace(/\D+/g, '')) - Number(b.replace(/\D+/g, ''))
    );
    wallSelect.innerHTML =
      `<option value="">${escapeHtml(uiText('Todas as paredes', 'All walls', s.locale))}</option>` +
      sortedWalls
        .map(
          (wk) =>
            `<option value="${escapeHtml(wk)}"${wk === prevVal ? ' selected' : ''}>${escapeHtml(uiText('Parede', 'Wall', s.locale))} ${escapeHtml(wk.slice(1))}</option>`
        )
        .join('');
    wallSelect.hidden = sortedWalls.length === 0;
  }

  const boxes = $('element-boxes');
  if (boxes) {
    const ms = ctx.measureSteps();
    const groups = listFilledElementGroups(session.measures, s, {
      allowedMeasureIds: new Set(ms.map((m) => m.id)),
      enabledModules: enabledModuleSet(session.surveyScope),
    });
    const boxesCount = $('element-boxes-count');
    if (boxesCount) boxesCount.textContent = `(${groups.length})`;
    if (!groups.length) {
      boxes.innerHTML = `<p style="color:var(--muted);font-size:0.9rem">${escapeHtml(systemText('Nenhum elemento com dimensões no escopo atual ainda.', s.locale))}</p>`;
    } else {
      boxes.innerHTML = groups
        .map((g) => {
          const derived =
            Array.isArray(g.derivedLines) && g.derivedLines.length
              ? `<ul style="margin:0.4rem 0 0;padding-left:1.1rem;color:var(--accent);font-size:0.85rem">
          ${g.derivedLines.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}
        </ul>`
              : '';
          return `<div class="card" style="margin:0.5rem 0;padding:0.75rem">
        <strong>${escapeHtml(g.label)}</strong>: ${escapeHtml(g.compact)}
        <ul style="margin:0.35rem 0 0;padding-left:1.1rem;color:var(--muted);font-size:0.9rem">
          ${g.labeled.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}
        </ul>
        ${derived}
        <div style="font-size:0.8rem;color:var(--muted);margin-top:0.35rem">${escapeHtml(g.legend)}${
          g.frontNote ? ` · ${escapeHtml(g.frontNote)}` : ''
        }</div>
      </div>`;
        })
        .join('');
    }
  }

  const rd = $('review-desc');
  if (rd) rd.textContent = session.basicDescription;
  const lsl = $('label-slope-L');
  if (lsl)
    lsl.textContent = uiText(
      `Distância horizontal L entre os pontos (${s.unit})`,
      `Horizontal distance L between points (${s.unit})`,
      s.locale
    );
  $('slope-L')?.setAttribute(
    'aria-label',
    uiText(
      `Distância no chão entre ponto 1 e 2, em ${s.unit}`,
      `Floor distance between points 1 and 2, in ${s.unit}`,
      s.locale
    )
  );

  // D-G2: sugerir L no formulário de inclinação do teto
  renderSlopeSuggestL($('suggest-l-slope'), session, fmt, escapeHtml);

  ctx.renderAuditPanel();
  // Achado #11 da auditoria de fluidez: mostrar o cabeçalho + painel de um
  // módulo DESLIGADO (só com uma frase muted dentro) é peso morto visível
  // na maioria dos levantamentos — o perfil padrão já vem com os dois
  // desligados. Esconde a seção inteira (título + info + painel) quando o
  // módulo não está ligado neste escopo, em vez de renderizar "desligado".
  $('floor-level-section')?.classList.toggle(
    'hidden',
    !session.surveyScope?.modules?.floor_levelness
  );
  $('wall-plumb-section')?.classList.toggle('hidden', !wallPlumbSectionShouldShow(session));
  renderFloorLevelPanelDom($('floor-level-panel'), session, fmt, escapeHtml, $);
  renderWallPlumbPanelDom($('wall-plumb-panel'), session, fmt, escapeHtml, $);
  ctx.renderSlopeUi();
  const exportEl = /** @type {HTMLTextAreaElement|null} */ ($('export-text'));
  if (exportEl) exportEl.value = ctx.buildExportText();
  ctx.renderSessionPhotoStrips();

  return { session };
}

/**
 * @param {HTMLElement|null} panel
 * @param {import('../domain/session.js').Session} session
 * @param {(mm: number) => string} fmt
 * @param {(s: string) => string} escapeHtml
 */
function renderFloorLevelPanelDom(panel, session, fmt, escapeHtml, $) {
  if (!panel) return;
  const qty = session.surveyScope?.quantities?.floor_pair || 1;
  const rows = listFloorLevelResults(session.measures || {}, qty);
  const complete = rows.filter((r) => r.complete);
  const countEl =
    $?.('floor-level-count') || panel.ownerDocument?.getElementById?.('floor-level-count');
  if (countEl) countEl.textContent = `(${complete.length})`;
  if (!session.surveyScope?.modules?.floor_levelness) {
    panel.innerHTML =
      '<p style="color:var(--muted);font-size:0.9rem">Módulo Desnível de piso desligado neste levantamento.</p>';
    return;
  }
  if (complete.length === 0) {
    panel.innerHTML =
      '<p style="color:var(--muted);font-size:0.9rem">Nenhum par completo (h1 + h2 + L). Meça no guia no módulo Desnível de piso.</p>';
    return;
  }
  panel.innerHTML = complete
    .map((row) => {
      const r = row.result;
      const flag =
        r?.exceedsTransverse || r?.exceedsLongitudinal || r?.abruptClass === 'tratar_como_degrau';
      const report = formatFloorLevelReport(r, {
        point1Label: `Par ${row.n} · A`,
        point2Label: 'B',
      });
      return `<div class="plumb-card${flag ? ' flag' : ''}">
        <div class="plumb-title">Par piso ${escapeHtml(String(row.n))}</div>
        <div class="plumb-meta">h1=${escapeHtml(fmt(row.h1Mm))} · h2=${escapeHtml(fmt(row.h2Mm))} · L=${escapeHtml(fmt(row.lengthMm))}</div>
        <pre style="margin:0.4rem 0 0;white-space:pre-wrap;font-family:inherit;font-size:0.85rem">${escapeHtml(report)}</pre>
      </div>`;
    })
    .join('');
}

/**
 * Seção visível se o módulo está ligado **ou** há desaprumo Pro completo
 * (`pro_wall_N_plumb_*` — o módulo wall_plumb fica off no Pro).
 * @param {import('../domain/session.js').Session} session
 */
function wallPlumbSectionShouldShow(session) {
  const focused = isFocusedProject(session);
  const activeProjId = focused ? activeSurveyProject(session).id : 'whole';
  const qty = session.surveyScope?.quantities?.wall_plumb || 1;
  const rows = listWallPlumbResults(session.measures || {}, qty, {
    session,
    activeProjectId: activeProjId,
  });
  if (focused) {
    return rows.some((r) => r.complete && r.source === 'target');
  }
  if (session.surveyScope?.modules?.wall_plumb) return true;
  return rows.some((r) => r.complete && r.source === 'pro');
}

/**
 * @param {HTMLElement|null} panel
 * @param {import('../domain/session.js').Session} session
 * @param {(mm: number) => string} fmt
 * @param {(s: string) => string} escapeHtml
 */
export function renderWallPlumbPanelDom(panel, session, fmt, escapeHtml, $) {
  if (!panel) return;
  const focused = isFocusedProject(session);
  const activeProjId = focused ? activeSurveyProject(session).id : 'whole';
  const qty = session.surveyScope?.quantities?.wall_plumb || 1;
  const rows = listWallPlumbResults(session.measures || {}, qty, {
    session,
    activeProjectId: activeProjId,
  });
  const complete = rows.filter(
    (r) =>
      r.complete &&
      (focused
        ? r.source === 'target'
        : session.surveyScope?.modules?.wall_plumb || r.source === 'pro')
  );
  const countEl =
    $?.('wall-plumb-count') || panel.ownerDocument?.getElementById?.('wall-plumb-count');
  if (countEl) countEl.textContent = `(${complete.length})`;
  if (
    !focused &&
    !session.surveyScope?.modules?.wall_plumb &&
    !complete.some((r) => r.source === 'pro')
  ) {
    panel.innerHTML =
      '<p style="color:var(--muted);font-size:0.9rem">Módulo Desnível de parede (desaprumo) desligado neste levantamento.</p>';
    return;
  }
  if (complete.length === 0) {
    panel.innerHTML =
      '<p style="color:var(--muted);font-size:0.9rem">Nenhum desaprumo completo (Δx + H). Meça no guia no módulo Desnível de parede.</p>';
    return;
  }
  panel.innerHTML = complete
    .map((row) => {
      const r = row.result;
      const flag = r?.exceedsMmPerM || r?.exceedsAbs;
      const wallLabel =
        row.source === 'pro'
          ? `Parede ${row.n}`
          : row.source === 'target'
            ? activeSurveyProject(session).name || `Alvo ${row.n}`
            : `Pano ${row.n}`;
      const report = formatWallPlumbReport(r, {
        wallLabel,
        directionNote: row.notes || undefined,
      });
      return `<div class="plumb-card${flag ? ' flag' : ''}">
        <div class="plumb-title">Desaprumo ${escapeHtml(wallLabel)}</div>
        <div class="plumb-meta">Δx=${escapeHtml(fmt(row.deltaXMm))} · H=${escapeHtml(fmt(row.heightMm))} · <strong>${escapeHtml(String(r.mmPerM))} mm/m</strong></div>
        <pre style="margin:0.4rem 0 0;white-space:pre-wrap;font-family:inherit;font-size:0.85rem">${escapeHtml(report)}</pre>
      </div>`;
    })
    .join('');
}

/**
 * @param {HTMLElement|null} el
 * @param {import('../domain/session.js').Session} session
 * @param {(mm: number) => string} fmt
 * @param {(s: string) => string} escapeHtml
 */
function renderSlopeSuggestL(el, session, fmt, escapeHtml) {
  if (!el) return;
  const unit = session?.settings?.unit || 'mm';
  const locale = session?.settings?.locale || 'pt-BR';
  const sug = suggestHorizontalLFromWalls(session);
  if (!sug.ok) {
    el.className = 'help-rule';
    el.textContent = systemText(sug.message, locale);
    return;
  }
  el.className = 'help-rule';
  el.innerHTML = `${escapeHtml(uiText(`Preencher L com parede medida (unidade ${unit}):`, `Fill L from a measured wall (unit ${unit}):`, locale))}
      ${sug.suggestions
        .slice(0, 3)
        .map((s) => {
          const wallMatch = String(s.wallId || '').match(/(?:^|_)wall_(\d+)/);
          const wallLabel = wallMatch
            ? `${uiText('Parede', 'Wall', locale)} ${wallMatch[1]}`
            : s.wallId;
          return `<button type="button" class="secondary slope-suggest-l" data-mm="${s.mm}" style="margin:0.15rem;padding:0.3rem 0.5rem;font-size:0.75rem">${escapeHtml(fmt(s.mm))} (${escapeHtml(wallLabel)})</button>`;
        })
        .join('')}`;
  el.querySelectorAll('.slope-suggest-l').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mm = Number(btn.getAttribute('data-mm'));
      const slopeL = /** @type {HTMLInputElement|null} */ (document.getElementById('slope-L'));
      if (slopeL && Number.isFinite(mm)) {
        // Mesma unidade do label slope-L / parseUserLinear no addSlope
        slopeL.value = formatWorkUnitInput(mm, { unit, locale });
        slopeL.focus();
      }
    });
  });
}
