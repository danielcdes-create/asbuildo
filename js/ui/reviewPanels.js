// @ts-check
import { drawingLegendHtml } from './drawingLegend.js';
import { infoTipPair } from './infoTips.js';
import {
  readReviewSectionOpen,
  renderReviewCollapsibleHtml,
  reviewNavigationKey,
  stampReviewNavKey,
} from './reviewCollapsible.js';
import { systemText, uiText } from '../domain/uiSystemText.js';
import { isFocusedProject, listFocusedProjectFrontElements } from '../domain/surveyProjects.js';
import { buildSpatialElements } from '../domain/spatialElements.js';
/**
 * Painéis da revisão: cota de storage + perímetro (D-P6 / D-S1 / D-G1).
 */

import {
  estimateAsbuildoStorage,
  evaluateStoragePressure,
  formatStorageBytes,
} from '../domain/storageQuota.js';
import { analyzePerimeterClosure } from '../domain/perimeter.js';
import {
  buildFloorPlanLayout,
  listUnpositionedOpenings,
  listPositionedOpenings,
} from '../domain/floorPlanLayout.js';
import { generateFloorPlanSvg } from '../domain/floorPlanView.js';
import {
  walkProSequence,
  resolveWallHeightMm,
  resolveFaceHeight,
  resolveFaceFreeHeight,
  formatEnvelopeOrigin,
} from '../domain/proSequence.js';
import { generateProFloorPlanSvg } from '../domain/proPlanView.js';
import {
  CATALOG_FRONT_EMPTY_REASON,
  CATALOG_PROFILE_EMPTY_REASON,
  generateCatalogProfileSvg,
  generateCatalogWallElevationSvg,
  generateProWallElevationSvg,
  generateProWallProfileSvg,
  generateWallInterferenceProfileSvg,
  listCatalogElevationSlots,
  resolveReviewCeilingHeightMm,
  resolveReviewDrawingEnvelope,
} from '../domain/proElevationView.js';
import {
  analyzeFlatnessGrid,
  generateFlatnessHeatmapSvg,
} from '../domain/geometricIntelligence.js';
import { activeSurveyProject } from '../domain/surveyProjects.js';
import {
  buildTechnicalDiagnostics,
  DIAGNOSTIC_CATEGORY_LABELS,
  DIAGNOSTIC_SEVERITY_LABELS,
} from '../domain/technicalDiagnostics.js';

/**
 * Renderiza o Painel de Diagnóstico Técnico, Envelopes Geométricos e Portão de Fabricação (§13, §18, §19, §24, §27).
 * @param {(id: string) => HTMLElement|null} $
 * @param {import('../domain/session.js').Session} session
 * @param {{ id: string, title?: string, kind?: string }[]} measureSteps
 * @param {{ escapeHtml: (s: string) => string, fmt: (mm: number|null|undefined) => string }} opts
 */
export function renderTechnicalDiagnosticsPanel($, session, measureSteps, opts) {
  const anchor = $('missing-checklist');
  const doc = anchor?.ownerDocument || (typeof document !== 'undefined' ? document : null);
  if (!anchor || !doc?.createElement) return;
  let host = $('technical-diagnostics-review');
  if (!host) {
    host = doc.createElement('section');
    host.id = 'technical-diagnostics-review';
    host.className = 'card technical-diagnostics-panel';
    anchor.before(host);
  }
  const { escapeHtml: esc, fmt } = opts;
  const loc = session.settings?.locale;
  const diag = buildTechnicalDiagnostics(session, measureSteps);
  const geo = diag.geometricIntelligence;
  const readiness = geo.readiness;
  const comp = geo.completeness;
  const envs = geo.envelopes;

  const isApproved = readiness.aptForFabrication && Boolean(readiness.approvalTrace);
  const isFrozenDoc =
    session.documentStatus === 'frozen' || Boolean(session.frozenRevisionId) || isApproved;
  const nextRevision = (Number(session.surveyRevision) || 1) + 1;
  const nonApprovalBlockers = readiness.blockers.filter(
    (b) => b.code !== 'technical_review_approval_missing'
  );
  const canSignOffNow = nonApprovalBlockers.length === 0 && !isApproved;
  const gateClass = isApproved || canSignOffNow ? 'alert success' : 'alert warn';
  const gateBadge = isApproved
    ? uiText('APROVADO PARA FABRICAÇÃO', 'APPROVED FOR FABRICATION', loc)
    : canSignOffNow
      ? uiText(
          'APTO PARA FABRICAÇÃO (aguardando assinatura formal)',
          'READY FOR FABRICATION (awaiting formal sign-off)',
          loc
        )
      : uiText('NÃO APTO PARA FABRICAÇÃO', 'NOT READY FOR FABRICATION', loc);

  const navKey = reviewNavigationKey(session);
  const wasEnvelopesOpen = readReviewSectionOpen(host, 'diag-envelopes', navKey);
  const wasFindingsOpen = readReviewSectionOpen(host, 'diag-findings', navKey);
  stampReviewNavKey(host, navKey);

  const blockerItems = readiness.blockers
    .map((b) => {
      const actionBtn = b.stepId
        ? ` <button type="button" class="secondary btn-compact diag-jump-btn" data-step-id="${esc(b.stepId)}">${esc(uiText('Ir à medida →', 'Open measure →', loc))}</button>`
        : b.intakeField
          ? ` <button type="button" class="secondary btn-compact diag-jump-btn" data-intake-id="${esc(b.intakeField)}">${esc(uiText('Ir ao escopo →', 'Open scope →', loc))}</button>`
          : '';
      return `<li>${esc(b.message)}${actionBtn}</li>`;
    })
    .join('');

  const reopenControl = isFrozenDoc
    ? `<div style="margin-top:0.5rem"><button type="button" class="secondary btn-compact" data-action="reopen-survey-revision">${esc(uiText(`Nova revisão (v${nextRevision})`, `New revision (v${nextRevision})`, loc))}</button></div>`
    : '';
  const conditionsListHtml =
    (isApproved || canSignOffNow) &&
    Array.isArray(readiness.conditions) &&
    readiness.conditions.length
      ? `<div style="margin-top:0.35rem;font-size:0.82rem"><strong>${esc(uiText('Condicionantes de detalhamento executivo:', 'Executive detailing conditions:', loc))}</strong><ul style="margin:0.2rem 0 0;padding-left:1.1rem">${readiness.conditions.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></div>`
      : '';
  const approveControls = canSignOffNow
    ? `${conditionsListHtml}<div style="margin-top:0.5rem"><button type="button" class="primary btn-compact" data-action="approve-fabrication">${esc(uiText('Registrar aprovação formal para fabricação', 'Record formal fabrication approval', loc))}</button></div>${reopenControl}`
    : isApproved
      ? `<p style="margin:0.35rem 0 0;font-size:0.84rem"><strong>${esc(uiText('Aprovação formal:', 'Formal sign-off:', loc))}</strong> ${esc(readiness.approvalTrace?.responsible || session.surveyorName || 'Responsável')} · rev. v${esc(String(readiness.approvalTrace?.surveyRevision || 1))}</p>${conditionsListHtml}${reopenControl}`
      : reopenControl;

  const obsDim = envs.observedDimensional;
  const usableRect = /** @type {{ widthMm: number, heightMm: number }|null|undefined} */ (
    envs.reconstructedGeometric?.largestUsableRectangle
  );
  const fmtPct = (/** @type {number} */ v) =>
    loc === 'en-US' ? `${v}%` : `${String(v).replace('.', ',')}%`;
  const envGridHtml =
    obsDim && (obsDim.minWidthMm != null || obsDim.minHeightMm != null)
      ? `<div class="diag-envelopes-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:0.5rem;margin:0;font-size:0.84rem">
          <div class="card" style="padding:0.55rem;margin:0"><strong>${esc(uiText('Envelope mínimo observado', 'Observed minimum envelope', loc))}</strong><div>L ${esc(fmt(obsDim.minWidthMm))} × A ${esc(fmt(obsDim.minHeightMm))}${obsDim.minCavityDepthMm != null ? ` × P ${esc(fmt(obsDim.minCavityDepthMm))}` : ''}</div></div>
          <div class="card" style="padding:0.55rem;margin:0"><strong>${esc(uiText('Envelope máximo observado', 'Observed maximum envelope', loc))}</strong><div>L ${esc(fmt(obsDim.maxWidthMm))} × A ${esc(fmt(obsDim.maxHeightMm))}</div></div>
          <div class="card" style="padding:0.55rem;margin:0"><strong>${esc(uiText('Maior retângulo útil', 'Largest usable rectangle', loc))}</strong><div>${usableRect ? `L ${esc(fmt(usableRect.widthMm))} × A ${esc(fmt(usableRect.heightMm))}` : esc(uiText('Indeterminado (esquadro fino não verificado)', 'Underdetermined (fine squareness unverified)', loc))}</div></div>
          <div class="card" style="padding:0.55rem;margin:0"><strong>${esc(uiText('Suficiência do levantamento', 'Survey sufficiency', loc))}</strong><div>Obrig.: ${esc(fmtPct(comp.mandatoryCompletenessPct))} · Críticas: ${esc(fmtPct(comp.criticalVerificationsCompletenessPct))} · Índice: ${esc(fmtPct(comp.weightedCompletenessPct))}</div></div>
        </div>`
      : '';
  const envSummaryHtml = envGridHtml
    ? renderReviewCollapsibleHtml({
        sectionKey: 'diag-envelopes',
        detailsClass: 'diag-envelopes-details',
        titleHtml: esc(
          uiText('Envelopes geométricos e suficiência', 'Geometric envelopes & sufficiency', loc)
        ),
        metaHtml: `<span class="help-rule review-collapsible-meta">${esc(
          `L ${fmt(obsDim?.minWidthMm)} × A ${fmt(obsDim?.minHeightMm)} · ${uiText('Obrig.', 'Mand.', loc)} ${fmtPct(comp.mandatoryCompletenessPct)}`
        )}</span>`,
        bodyHtml: envGridHtml,
        open: wasEnvelopesOpen,
      })
    : '';

  const aiCached = diag.aiSynthesis;
  const aiBlock = aiCached
    ? `<div class="card diag-ai-synthesis" style="padding:0.65rem;margin:0.55rem 0;border-left:3px solid var(--accent,#2563eb)">
        <strong>${esc(uiText('Síntese executiva assistida', 'Assisted executive synthesis', loc))}</strong>
        <p style="margin:0.3rem 0;font-size:0.88rem">${esc(aiCached.executiveSummary)}</p>
        ${aiCached.fabricationGuidance ? `<p style="margin:0.25rem 0;font-size:0.84rem"><strong>Fabricação:</strong> ${esc(aiCached.fabricationGuidance)}</p>` : ''}
      </div>`
    : '';
  const aiActionLabel =
    aiCached || session.aiDiagnostics
      ? uiText('Atualizar síntese executiva (IA)', 'Refresh executive synthesis (AI)', loc)
      : uiText('Gerar síntese executiva (IA)', 'Generate executive synthesis (AI)', loc);
  const aiAction = `<div style="margin:0.45rem 0"><button type="button" class="secondary btn-compact" data-action="synthesize-ai-diagnostics">${esc(aiActionLabel)}</button> <span id="ai-diagnostics-msg" role="status" class="help-rule"></span></div>`;

  const findingsHtml = diag.findings.length
    ? `<ul class="diag-findings-list" style="list-style:none;padding:0;margin:0;display:grid;gap:0.45rem">
        ${diag.findings
          .map((f) => {
            const sevLabel = DIAGNOSTIC_SEVERITY_LABELS[f.severity] || f.severity;
            const catLabel = DIAGNOSTIC_CATEGORY_LABELS[f.category] || f.category;
            const jump = f.target_step_id
              ? `<button type="button" class="secondary btn-compact diag-jump-btn" data-step-id="${esc(f.target_step_id)}">${esc(uiText('Abrir etapa →', 'Open step →', loc))}</button>`
              : '';
            return `<li class="card diag-finding-item" data-severity="${esc(f.severity)}" style="padding:0.6rem;margin:0">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap">
                <strong>[${esc(sevLabel)} · ${esc(catLabel)}] ${esc(f.title)}</strong>
                ${jump}
              </div>
              <p style="margin:0.25rem 0;font-size:0.86rem">${esc(f.description)}</p>
              <div style="font-size:0.82rem;color:var(--muted)"><strong>Impacto:</strong> ${esc(f.potential_impact)} · <strong>Ação:</strong> ${esc(f.recommended_action)}</div>
            </li>`;
          })
          .join('')}
      </ul>`
    : `<p class="help-rule" style="margin:0">${esc(uiText('Nenhum alerta técnico relevante identificado até o momento.', 'No relevant technical alerts identified yet.', loc))}</p>`;

  const findingsDetailsHtml = renderReviewCollapsibleHtml({
    sectionKey: 'diag-findings',
    detailsClass: 'diag-findings-details',
    titleHtml: esc(
      uiText(
        `Achados e recomendações técnicas (${diag.findings.length})`,
        `Technical findings & recommendations (${diag.findings.length})`,
        loc
      )
    ),
    bodyHtml: findingsHtml,
    open: wasFindingsOpen,
  });

  host.innerHTML = `
    <h3 style="margin-top:0">${esc(uiText('Diagnóstico técnico e aptidão para fabricação', 'Technical diagnostics & fabrication readiness', loc))}</h3>
    <div class="${gateClass}" role="status" data-fabrication-status="${esc(readiness.status)}">
      <strong>${esc(gateBadge)}:</strong> ${esc(readiness.labelPtBr)}
      ${blockerItems ? `<ul style="margin:0.35rem 0 0;padding-left:1.15rem;font-size:0.85rem">${blockerItems}</ul>` : ''}
      ${approveControls}
    </div>
    ${aiBlock}
    ${aiAction}
    ${envSummaryHtml}
    ${findingsDetailsHtml}
  `;
}

/**
 * @param {unknown} s
 */
function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Tema atual das SVGs do Modo Profissional — 'sun' espelha o Modo sol
 * (body.sun-mode, alto contraste pra leitura sob sol de obra), onde a
 * paleta escura fixa das plantas/elevações ficava ilegível (achado P3-3 da
 * auditoria de UX). `document` pode não existir em teste puro de domínio —
 * mesma guarda já usada em js/domain/photo.js/js/ui/photoThumbs.js.
 * @returns {'dark'|'sun'}
 */
function currentSvgTheme() {
  return typeof document !== 'undefined' && document.body?.classList.contains('sun-mode')
    ? 'sun'
    : 'dark';
}

/**
 * @param {HTMLElement|null} el
 * @param {Storage|null|undefined} [store]
 */
export function renderStorageQuotaBanner(el, store) {
  if (!el) return;
  const est = estimateAsbuildoStorage(store);
  const pressure = evaluateStoragePressure(est.bytes);
  if (pressure.level === 'ok') {
    el.classList.add('hidden');
    el.innerHTML = '';
    el.className = 'alert hidden';
    return;
  }
  el.classList.remove('hidden');
  el.className = pressure.level === 'hard' ? 'alert error' : 'alert warn';
  const actions = pressure.actions.map((a) => `<li>${escapeHtml(a)}</li>`).join('');
  el.innerHTML = `<strong>Armazenamento:</strong> ${escapeHtml(pressure.message)}
    <span style="display:block;margin-top:0.35rem;font-size:0.85rem">Uso estimado: ${formatStorageBytes(pressure.bytes)} · ${est.keys} chave(s)${est.photoHeavyKeys ? ` · ${est.photoHeavyKeys} com foto/pesado` : ''}</span>
    <ul style="margin:0.4rem 0 0;padding-left:1.2rem;font-size:0.85rem">${actions}</ul>`;
}

/**
 * @param {HTMLElement|null} el
 * @param {import('../domain/session.js').Session} session
 */
export function renderPerimeterPanel(el, session) {
  if (!el) return;
  if (isFocusedProject(session)) {
    el.innerHTML = '';
    el.classList.add('hidden');
    return;
  }
  const proWalls = (session.proSequence || []).filter((it) => it.kind === 'wall');
  if (proWalls.length) {
    renderProPerimeterPanel(el, session, proWalls);
    return;
  }
  const report = analyzePerimeterClosure(session);
  const warn = report.alerts.filter((a) => a.severity === 'warn');
  el.classList.remove('hidden');
  if (report.wallCount === 0) {
    el.className = 'alert hidden';
    el.innerHTML = '';
    el.classList.add('hidden');
    return;
  }
  el.className = report.ok && warn.length === 0 ? 'alert success' : 'alert warn';
  const pairs =
    report.oppositePairs.length > 0
      ? `<ul style="margin:0.35rem 0 0;padding-left:1.2rem;font-size:0.85rem">${report.oppositePairs
          .map(
            (p) =>
              `<li>${escapeHtml(p.a)} ${p.aMm} mm ↔ ${escapeHtml(p.b)} ${p.bMm} mm (Δ ${p.deltaMm} mm) ${p.ok ? '✓' : '⚠'}</li>`
          )
          .join('')}</ul>`
      : '';
  const alerts =
    report.alerts.length > 0
      ? `<ul style="margin:0.35rem 0 0;padding-left:1.2rem;font-size:0.85rem">${report.alerts
          .map((a) => `<li>${escapeHtml(a.message)}</li>`)
          .join('')}</ul>`
      : '';
  el.innerHTML = `<strong>Perímetro:</strong> ${escapeHtml(report.summaryLine)}${pairs}${alerts}`;
}

/**
 * Fechamento de perímetro do Modo Profissional — mesma vitrine do painel
 * antigo (analyzePerimeterClosure), mas lendo walkProSequence (ângulos
 * reais, N paredes) em vez de wallQuantity/wall_N_length.
 * @param {HTMLElement} el
 * @param {import('../domain/session.js').Session} session
 * @param {import('../domain/proSequence.js').ProWallItem[]} proWalls
 */
function renderProPerimeterPanel(el, session, proWalls) {
  const walk = walkProSequence(session);
  el.classList.remove('hidden');
  if (walk.open) {
    el.className = 'alert success';
    const gap =
      walk.openGapMm != null
        ? `vão de integração ${Math.round(walk.openGapMm)} mm`
        : 'vão de integração';
    el.innerHTML = `<strong>Percurso (Modo Profissional):</strong> ${proWalls.length} parede(s), ambiente aberto — ${escapeHtml(gap)}.`;
    return;
  }
  if (!walk.closed) {
    el.className = 'alert warn';
    el.innerHTML = `<strong>Percurso (Modo Profissional):</strong> ${proWalls.length} parede(s), em andamento no guia.`;
    return;
  }
  const gapOk = walk.closeGapMm != null && walk.closeGapMm <= walk.toleranceMm;
  el.className = gapOk && !walk.selfIntersections.length ? 'alert success' : 'alert warn';
  const gapText =
    walk.closeGapMm == null
      ? 'sem paredes suficientes com leitura pra calcular o fechamento.'
      : `desvio de fechamento ${Math.round(walk.closeGapMm)} mm (tolerância ${Math.round(walk.toleranceMm)} mm)${gapOk ? ' ✓' : ' ⚠'}.`;
  const crossWarning = walk.selfIntersections.length
    ? `<div>⚠ O percurso se cruza — confira o sentido de giro de alguma parede.</div>`
    : '';
  el.innerHTML = `<strong>Perímetro (Modo Profissional):</strong> ${proWalls.length} parede(s), fechado — ${escapeHtml(gapText)}${crossWarning}`;
}

/**
 * Planta 2D à escala, gerada do as-built (não é CAD editável). Porta/janela/
 * pilar aparecem como lista ao lado — o guia não coleta qual parede.
 * @param {HTMLElement|null} el
 * @param {import('../domain/session.js').Session} session
 * @param {{ id: string, title?: string, kind?: string }[]} measureSteps
 */
export function renderFloorPlanPanel(el, session, measureSteps) {
  if (!el) return;
  const legend = el.ownerDocument?.getElementById('review-drawing-legend');
  if (legend) legend.innerHTML = drawingLegendHtml(session.settings?.locale);
  const proWalls = isFocusedProject(session)
    ? []
    : (session.proSequence || []).filter((it) => it.kind === 'wall');
  if (proWalls.length) {
    el.innerHTML = generateProFloorPlanSvg(walkProSequence(session), {
      theme: currentSvgTheme(),
      spatial: buildSpatialElements(session),
    });
    return;
  }
  const layout = buildFloorPlanLayout(session);
  const project = activeSurveyProject(session);
  if (project?.kind === 'wall' && (!layout.ok || layout.shape !== 'envelope')) {
    el.innerHTML = `<p class="help-rule" data-wall-plan-dispensed="1">${escapeHtml(
      uiText(
        'Parede ou painel sobreposto sem profundidade de cavidade: planta horizontal dispensada (projeção do rodapé e desaprumo aparecem na Elevação Frontal e no Perfil Lateral Esquemático abaixo).',
        'Overlay wall or panel without cavity depth: horizontal floor plan omitted (baseboard projection and plumb appear in the Front Elevation and Schematic Side Profile below).',
        session.settings?.locale
      )
    )}</p>`;
    return;
  }
  const openings = listUnpositionedOpenings(session, measureSteps);
  const positioned = listPositionedOpenings(session, measureSteps);
  el.innerHTML = generateFloorPlanSvg(layout, openings, {
    positioned,
    theme: currentSvgTheme(),
    locale: session.settings?.locale,
  });
}

/**
 * Vista frontal de elevação. Com paredes no percurso, desenha cada parede.
 * Sem percurso, desenha o retângulo medido e não posiciona vão sem parede
 * hospedeira. Sempre visível; empty state honesto quando falta geometria.
 * @param {HTMLElement|null} el
 * @param {import('../domain/session.js').Session} session
 */
export function renderProElevationsPanel(el, session) {
  if (!el) return;
  el.classList.remove('hidden');
  el.removeAttribute?.('hidden');
  const theme = currentSvgTheme();
  const proWalls = isFocusedProject(session)
    ? []
    : (session.proSequence || []).filter((it) => it.kind === 'wall');
  const loc = session.settings?.locale;
  if (proWalls.length) {
    const walk = walkProSequence(session);
    const withHeight = proWalls.filter((w) => resolveWallHeightMm(session, w) != null);
    const withoutHeight = proWalls.filter((w) => resolveWallHeightMm(session, w) == null);
    const originLines = proWalls
      .map((w) => {
        const h = resolveFaceHeight(session, w);
        const free = resolveFaceFreeHeight(session, w);
        const origin = formatEnvelopeOrigin(h.origin);
        const heightTxt = h.valueMm != null ? `${h.valueMm} mm` : '—';
        const freeTxt = free.valueMm != null ? `; altura livre ${free.valueMm} mm` : '';
        return `Parede ${w.order}: ${heightTxt} (${origin})${freeTxt}`;
      })
      .join(' · ');
    const originTip = infoTipPair(
      'info-review-envelope-origin',
      uiText('Ajuda: origem do pé-direito', 'Help: ceiling height source', loc),
      `<span data-envelope-origin="1">${escapeHtml(originLines)}</span>`
    );
    const originBlock = `<div class="label-with-info"><span>${escapeHtml(uiText('Origem das alturas', 'Height sources', loc))}</span>${originTip.btn}</div>${originTip.panel}`;
    if (!withHeight.length) {
      el.innerHTML = `${originBlock}<p class="alert warn">${escapeHtml(
        uiText(
          `Vista frontal indisponível: falta o pé-direito padrão do ambiente (ou um pé-direito próprio por parede). Meça no guia para gerar ${proWalls.length === 1 ? 'a elevação' : `as ${proWalls.length} elevações`}.`,
          `Front elevation unavailable: missing room default ceiling height (or wall-specific height). Measure it in the guide to render ${proWalls.length === 1 ? 'the elevation' : `all ${proWalls.length} elevations`}.`,
          loc
        )
      )}</p>`;
      return;
    }
    const svgs = withHeight
      .map(
        (wall) =>
          `<div class="pro-elevation-card">${generateProWallElevationSvg(session, wall, walk, { theme })}</div>`
      )
      .join('');
    const missingLine = withoutHeight.length
      ? `<p class="help-rule">${escapeHtml(
          uiText(
            `Sem elevação ainda: ${withoutHeight.map((w) => `Parede ${w.order}`).join(', ')} (falta pé-direito).`,
            `Elevation pending: ${withoutHeight.map((w) => `Wall ${w.order}`).join(', ')} (missing ceiling height).`,
            loc
          )
        )}</p>`
      : '';
    el.innerHTML = `${originBlock}<div class="pro-elevations-grid">${svgs}</div>${missingLine}`;
    return;
  }
  const env = resolveReviewDrawingEnvelope(session);
  const heightMm = env.heightMm ?? resolveReviewCeilingHeightMm(session);
  const slots = listCatalogElevationSlots(session).filter((s) => s.mm != null);
  if (env.kind !== 'room') {
    if (env.lengthMm == null || heightMm == null) {
      el.innerHTML = `<p class="help-rule" data-catalog-front-empty="1">${escapeHtml(systemText(CATALOG_FRONT_EMPTY_REASON, session.settings?.locale))}</p>`;
      return;
    }
    const flatness = analyzeFlatnessGrid(session);
    const flatnessCard =
      flatness.measuredCount > 0
        ? `<div class="pro-elevation-card" data-flatness-card="1">${generateFlatnessHeatmapSvg(flatness, { theme })}</div>`
        : '';
    el.innerHTML = `<div class="pro-elevations-grid"><div class="pro-elevation-card">${generateCatalogWallElevationSvg(
      { n: 1, mm: env.lengthMm, label: env.label },
      heightMm,
      {
        theme,
        elements: /** @type {any} */ (listFocusedProjectFrontElements(session)),
      }
    )}</div>${flatnessCard}</div>`;
    return;
  }
  if (!slots.length || heightMm == null) {
    el.innerHTML = `<p class="help-rule" data-catalog-front-empty="1">${escapeHtml(systemText(CATALOG_FRONT_EMPTY_REASON, session.settings?.locale))}</p>`;
    return;
  }
  const svgs = slots
    .map(
      (slot) =>
        `<div class="pro-elevation-card">${generateCatalogWallElevationSvg(slot, heightMm, { theme })}</div>`
    )
    .join('');
  const unplacedTip = infoTipPair(
    'info-catalog-unplaced',
    uiText('Ajuda: vãos na vista frontal', 'Help: openings in front view', loc),
    `<span data-catalog-opening-unplaced="1">${escapeHtml(
      uiText(
        'Porta e janela não entram neste desenho: um vão sem parede hospedeira não fica posicionado.',
        'Doors and windows are omitted here: an opening without a host wall is not positioned.',
        loc
      )
    )}</span>`
  );
  el.innerHTML = `<div class="pro-elevations-grid">${svgs}</div>
    <div class="label-with-info" style="margin-top:0.35rem"><span>${escapeHtml(uiText('Sobre vãos nesta vista', 'About openings in this view', loc))}</span>${unplacedTip.btn}</div>${unplacedTip.panel}`;
}

/**
 * Vista de perfil (Y altura × Z profundidade). No Profissional usa
 * projeção/peça com profundidade; fora dele, empty state honesto.
 * @param {HTMLElement|null} el
 * @param {import('../domain/session.js').Session} session
 */
export function renderProfileElevationsPanel(el, session) {
  if (!el) return;
  el.classList.remove('hidden');
  el.removeAttribute?.('hidden');
  const theme = currentSvgTheme();
  const loc = session.settings?.locale;
  const proWalls = isFocusedProject(session)
    ? []
    : (session.proSequence || []).filter((it) => it.kind === 'wall');
  if (proWalls.length) {
    const walk = walkProSequence(session);
    const withHeight = proWalls.filter((w) => resolveWallHeightMm(session, w) != null);
    if (!withHeight.length) {
      el.innerHTML = `<p class="alert warn">${escapeHtml(
        uiText(
          'Vista de perfil indisponível: falta o pé-direito da parede ou o padrão do ambiente.',
          'Profile view unavailable: missing wall ceiling height or room default.',
          loc
        )
      )}</p>`;
      return;
    }
    const svgs = withHeight
      .map(
        (wall) =>
          `<div class="pro-profile-card">${generateProWallProfileSvg(session, wall, walk, { theme })}</div>`
      )
      .join('');
    el.innerHTML = `<div class="pro-elevations-grid">${svgs}</div>`;
    return;
  }
  const env = resolveReviewDrawingEnvelope(session);
  if (env.heightMm == null || env.depthMm == null) {
    const schematicWallProfile = generateWallInterferenceProfileSvg(session, { theme });
    if (schematicWallProfile) {
      el.innerHTML = `<div class="pro-elevations-grid"><div class="pro-profile-card">${schematicWallProfile}</div></div>`;
      return;
    }
    el.innerHTML = `<p class="help-rule" data-catalog-profile-empty="1">${escapeHtml(systemText(CATALOG_PROFILE_EMPTY_REASON, session.settings?.locale))}</p>`;
    return;
  }
  el.innerHTML = `<div class="pro-elevations-grid"><div class="pro-profile-card">${generateCatalogProfileSvg(
    env,
    { theme }
  )}</div></div>`;
}
