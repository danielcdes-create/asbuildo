// @ts-check
import { isSafeImageDataUrl } from './mediaPolicy.js';
import { drawingLegendListHtml } from './drawingPalette.js';
import {
  activeSurveyProject,
  isFocusedProject,
  projectReportContext,
  projectSteps,
} from './surveyProjects.js';
import { sinkAssembliesReportHtml } from './sinkAssemblyReport.js';
import { buildSpatialElements } from './spatialElements.js';
import {
  formatLinear,
  formatConservativeLinear,
  formatArea,
  roundingPolicySummary,
} from './units.js';
import { listFilledElementGroups, formatLabeledMeasure } from './dimensions.js';
import { formatSlopeReport, normalizeSessionSlopes } from './slope.js';
import {
  evaluatePlumbPublication,
  formatFloorLevelReport,
  formatPlumbDirectionInfo,
  formatWallPlumbReport,
  isPlumbDeviationMeasureId,
} from './plumb.js';
import { normalizeSurveyScope, clampQty, MAX_INSTANCE, COUNTABLE_KINDS } from './profiles.js';
import { listFloorLevelResults, listWallPlumbResults } from './audit.js';
import { computeDesignDelta } from './designCompare.js';
import { localizeGuideStep, tProfileLabel } from './i18n.js';
import {
  buildFloorPlanLayout,
  listUnpositionedOpenings,
  listPositionedOpenings,
} from './floorPlanLayout.js';
import {
  computeFabricationContentSignature,
  formatSurveyDocumentHeader,
} from './surveyDocument.js';
import { generateFloorPlanSvg } from './floorPlanView.js';
import { walkProSequence, interiorAngleFromTurn } from './proSequence.js';
import { generateProFloorPlanSvg } from './proPlanView.js';
import { generateProWallElevationSvg, selectViewsForSession } from './proElevationView.js';
import { rasterContentHash } from './sessionPhotos.js';
import { computeZoneFit, formatZoneReport, executablePlanningZones } from './planningZones.js';
import { buildCutList, formatCutListText, formatInstallSheetText } from './cutList.js';
import { evaluateSession, resolveCanonicalMeasurement } from './validationEngine.js';
import {
  buildTechnicalDiagnostics,
  DIAGNOSTIC_CATEGORY_LABELS,
  DIAGNOSTIC_SEVERITY_LABELS,
} from './technicalDiagnostics.js';
import { isIllustrativeAiSketchImage } from './photoOverlay.js';
import {
  sanitizePdfDeltaGlyphs,
  instrumentLabel,
  publicationSession,
  settingsOf,
  exportedMeasureStatus,
  groupOpts,
  escapeHtml,
  reportCollectionSummary,
  fmtPtDec,
  formatReportDateDisplay,
} from './exportReportSupport.js';

/**
 * Relatório ilustrado (HTML autocontido) para o cliente final: abre em nova
 * aba/janela e imprime via window.print() para salvar como PDF. Não usa
 * css/styles.css nem serviço externo — todo o CSS é inline, projeto
 * local-first.
 * @param {import('./session.js').Session} session
 * @param {import('./guide.js').GuideStep[]} steps
 * @param {{
 *   measurementCompositions?: Array<{id:string,dataUrl:string,caption:string,ownerStepId?:string}>,
 *   includePhoto?: boolean,
 *   includeFloorPlan?: boolean,
 *   includeCutList?: boolean,
 *   includeInstallSheets?: boolean,
 *   omitPrintToolbar?: boolean,
 *   signature?: { dataUrl: string, signerName?: string } | null,
 * }} [opts]
 * @returns {string}
 */
export function buildIllustratedReportHtml(session, steps, opts = {}) {
  const rawSession = session;
  session = publicationSession(session);
  steps = projectSteps(session) || steps;
  const s = settingsOf(session);
  const formatObserved = (mm) =>
    formatLinear(mm, { ...s, applyPrecision: false, preserveSubMm: true });
  const scope = normalizeSurveyScope(session.surveyScope);
  const designTol = s.designToleranceMm ?? 5;
  const measureSteps = (steps || []).filter((step) => step.kind === 'measure');
  const includePhoto = opts.includePhoto === true;
  const includeFloorPlan = opts.includeFloorPlan !== false;
  const includeCutList = opts.includeCutList === true;
  const includeInstallSheets = opts.includeInstallSheets === true;

  const projectCtx = projectReportContext(session);
  const diagnostics = buildTechnicalDiagnostics(rawSession, measureSteps);
  const geo = diagnostics.geometricIntelligence;
  const readiness = geo.readiness;
  const comp = geo.completeness;
  const envs = geo.envelopes;

  const collection = reportCollectionSummary(session, measureSteps);
  const docTitle = `${collection.hasPending ? 'COLETA COM PENDÊNCIAS · ' : ''}Relatório de Levantamento As-Built · ${escapeHtml(session.id || '')}`;
  const watermarkHtml = collection.text
    ? `<div class="${collection.hasPending ? 'watermark-banner' : 'callout ok-callout'}">${escapeHtml(collection.text)}</div>`
    : '';

  // --- Página 1: Resumo Executivo (§25.2 item 1) ---
  const notesHtml = projectCtx.notes
    ? `<p><strong>Notas do projeto:</strong> ${escapeHtml(projectCtx.notes)}</p>`
    : '';
  const nonApprovalBlockers = readiness.blockers.filter(
    (b) => b.code !== 'technical_review_approval_missing'
  );
  const fabApproved = readiness.aptForFabrication && Boolean(readiness.approvalTrace);
  const fabBadgeText = fabApproved
    ? readiness.approvalScope === 'cut_list_ready'
      ? 'APROVADA PARA FABRICAÇÃO'
      : 'APROVAÇÃO LIMITADA AO ENVELOPE AS-BUILT'
    : nonApprovalBlockers.length === 0
      ? 'APTA PARA FABRICAÇÃO (aguardando assinatura técnica)'
      : 'NÃO APTA PARA FABRICAÇÃO';
  const fabCalloutClass =
    fabApproved || nonApprovalBlockers.length === 0 ? 'callout ok-callout' : 'callout';

  const plumbCollected = geo.plumb.items.filter((p) => p.collected);
  const plumbSummary = plumbCollected.length
    ? plumbCollected
        .map((p) => `${fmtPtDec(p.maxMagnitudeMm, s.locale)} mm (${p.directionLabelPtBr})`)
        .join(' · ')
    : 'Não medido';
  const bbObs = geo.electricalAndObstacles.baseboardObstacle;
  const bbSummary = bbObs
    ? `H máx. ${fmtPtDec(bbObs.conservativeHeightMm, s.locale)} mm · proj. ${fmtPtDec(bbObs.conservativeProjectionMm, s.locale)} mm`
    : 'Não registrado';
  const frontClearSummary =
    geo.circulation.observedConservativeMm != null
      ? `${formatObserved(geo.circulation.observedConservativeMm)}`
      : 'Não medido';

  const generatedIso = new Date().toISOString();
  const revisionIssuedIso =
    rawSession.frozenIssuedAt ||
    rawSession.fabricationApproval?.approvedAt ||
    rawSession.updatedAt ||
    generatedIso;
  const conditionsHtml =
    Array.isArray(readiness.conditions) && readiness.conditions.length
      ? `<p class="muted" style="margin:0.25rem 0 0.15rem"><strong>Escopo liberado:</strong> Envelope as-built aprovado como base para detalhamento executivo — observar condicionantes obrigatórias de projeto e usinagem:</p><ul class="compact-list">${readiness.conditions
          .slice(0, 6)
          .map((c) => `<li>${escapeHtml(c)}</li>`)
          .join('')}</ul>`
      : '<p class="muted">Sem bloqueios ativos de liberação.</p>';
  const topBlockersHtml = readiness.blockers.length
    ? `<ul class="compact-list">${readiness.blockers
        .slice(0, 6)
        .map((b) => `<li>${escapeHtml(b.message)}</li>`)
        .join('')}</ul>`
    : conditionsHtml;

  const priorityRecsHtml = diagnostics.findings.length
    ? `<ul class="compact-list">${diagnostics.findings
        .filter((f) => f.severity === 'high' || f.severity === 'medium')
        .slice(0, 5)
        .map(
          (f) =>
            `<li><strong>${escapeHtml(f.title)}:</strong> ${escapeHtml(f.recommended_action)}</li>`
        )
        .join('')}</ul>`
    : '';

  const obsDim = envs.observedDimensional;
  const coverHtml = `
    <div class="exec-header">
      <h1>Relatório de Levantamento As-Built</h1>
      <p class="breadcrumb">${escapeHtml(session.workName || 'Avulso')} › ${escapeHtml(session.roomName || '')} › <strong>${escapeHtml(projectCtx.projectName)}</strong></p>
      <p class="subtitle">${escapeHtml(session.basicDescription || '')}</p>
      ${notesHtml}
      ${projectCtx.warnings.length ? `<p class="muted">${projectCtx.warnings.map(escapeHtml).join('<br>')}</p>` : ''}
      <div class="${fabCalloutClass}">
        <strong>Aptidão para fabricação: ${escapeHtml(fabBadgeText)}</strong>
        ${topBlockersHtml}
      </div>
      <div class="exec-grid">
        <div class="card">
          <h3>Identificação e revisão</h3>
          <ul class="kv">
            <li><strong>Sessão:</strong> ${escapeHtml(session.id)} · <strong>Revisão:</strong> v${escapeHtml(String(session.surveyRevision ?? 1))}</li>
            <li><strong>Início da coleta:</strong> ${escapeHtml(formatReportDateDisplay(session.createdAt, s.locale))}</li>
            <li><strong>Emissão da revisão:</strong> ${escapeHtml(formatReportDateDisplay(revisionIssuedIso, s.locale))}</li>
            <li><strong>Responsável técnico:</strong> ${escapeHtml(session.surveyorName || 'Não informado')}</li>
            <li><strong>Finalidade / Documento:</strong> ${escapeHtml(
              formatSurveyDocumentHeader(rawSession, {
                technicallyVerified: Boolean(
                  evaluateSession(rawSession).publication?.verified ||
                  (rawSession.technicalVerification?.status === 'verified' &&
                    (!rawSession.fabricationApproval?.contentSignature ||
                      rawSession.fabricationApproval.contentSignature ===
                        computeFabricationContentSignature(rawSession)))
                ),
                fabricationReady: fabApproved,
              }).replace(/\n/g, ' · ')
            )}</li>
            <li><strong>Tipologia / Perfil:</strong> ${escapeHtml(projectCtx.objective)} · ${escapeHtml(tProfileLabel(scope.profileId, scope.profileId, s.locale))}</li>
          </ul>
        </div>
        <div class="card">
          <h3>Dimensões críticas e completude</h3>
          <ul class="kv">
            <li><strong>Menor largura medida:</strong> ${escapeHtml(obsDim?.minWidthMm != null ? formatObserved(obsDim.minWidthMm) : '—')}</li>
            <li><strong>Menor altura medida:</strong> ${escapeHtml(obsDim?.minHeightMm != null ? formatObserved(obsDim.minHeightMm) : '—')}</li>
            ${obsDim?.minCavityDepthMm != null ? `<li><strong>Menor profundidade de cavidade medida:</strong> ${escapeHtml(formatObserved(obsDim.minCavityDepthMm))}</li>` : ''}
            ${isFocusedProject(session) && (obsDim?.minWidthMm != null || obsDim?.minHeightMm != null) && envs.reconstructedGeometric?.status !== 'determined' ? '<li>Encaixe retangular ainda não verificado.</li>' : ''}
            <li><strong>Maior desaprumo observado:</strong> ${escapeHtml(plumbSummary)}</li>
            <li><strong>Rodapé (interferência):</strong> ${escapeHtml(bbSummary)}</li>
            <li><strong>Espaço frontal mínimo:</strong> ${escapeHtml(frontClearSummary)}</li>
            <li><strong>Medições obrigatórias coletadas:</strong> ${comp.mandatoryDone}/${comp.mandatoryTotal}</li>
            <li><strong>Verificações técnicas críticas concluídas:</strong> ${comp.criticalDone}/${comp.criticalTotal}</li>
          </ul>
        </div>
      </div>
      ${priorityRecsHtml ? `<div class="card"><h3>Recomendações prioritárias</h3>${priorityRecsHtml}</div>` : ''}
    </div>
  `;

  // --- Representação Geométrica posicionada ANTES de tabelas extensas (§25.2 item 2, §21, §26.3) ---
  let focusedGeometryHtml = '';
  let floorPlanHtml = '';
  const focused = isFocusedProject(session);
  const proWallItems = focused
    ? []
    : (session.proSequence || []).filter((it) => it.kind === 'wall');

  if (includeFloorPlan && focused) {
    const selected = selectViewsForSession(session, { theme: 'sun', measureSteps });
    const activeViews = selected.views.filter((v) => v.applicable && v.svg);
    const dispensedNotes = selected.views
      .filter((v) => !v.applicable && v.role === 'dispensed')
      .map((v) => `<li><strong>${escapeHtml(v.title)}:</strong> ${escapeHtml(v.reason)}</li>`)
      .join('');
    if (activeViews.length) {
      focusedGeometryHtml = `
    <div class="section">
      <h2>Representação geométrica do projeto (${escapeHtml(projectCtx.projectName)})</h2>
      ${drawingLegendListHtml('sun')}
      <div class="views-stack">
        ${activeViews
          .map((v) => `<div class="card"><h3>${escapeHtml(v.title)}</h3>${v.svg}</div>`)
          .join('\n        ')}
      </div>
      ${dispensedNotes ? `<ul class="muted compact-list">${dispensedNotes}</ul>` : ''}
    </div>`;
    }
    const horizontalView = selected.views.find((v) => v.id === 'floor_plan');
    const layout = horizontalView?.applicable ? buildFloorPlanLayout(session) : null;
    if (layout?.ok) {
      const svg = generateFloorPlanSvg(layout, listUnpositionedOpenings(session, measureSteps), {
        theme: 'sun',
        width: 520,
        height: 440,
        positioned: listPositionedOpenings(session, measureSteps),
      });
      focusedGeometryHtml += `
    <div class="section">
      <h2>Planta do projeto (${escapeHtml(projectCtx.projectName)})</h2>
      ${svg}
    </div>`;
    }
  } else if (includeFloorPlan && proWallItems.length) {
    const walk = walkProSequence(session);
    const planSvg = generateProFloorPlanSvg(walk, {
      theme: 'sun',
      width: 520,
      height: 440,
      spatial: buildSpatialElements(session, walk),
    });
    const wallRowsHtml = proWallItems
      .map((wall) => {
        const seg = walk.wallSegments.find((w) => w.id === wall.id);
        const lengthText = seg ? formatLinear(seg.mm, s) : '(sem leitura ainda)';
        const angleText = `${Math.round(interiorAngleFromTurn(wall.turnDeg, wall.turnDirection))}°`;
        return `<tr><td>Parede ${wall.order}</td><td>${escapeHtml(lengthText)}</td><td>${escapeHtml(angleText)}</td></tr>`;
      })
      .join('');
    const perimeterText = formatLinear(walk.perimeterMm, s);
    const areaText = walk.areaMm2 != null ? formatArea(walk.areaMm2 / 1e6, s.locale) : '—';
    floorPlanHtml = `
    <div class="section">
      <h2>Planta à escala (Modo Profissional)</h2>
      ${planSvg}
      <table>
        <thead><tr><th>Parede</th><th>Comprimento</th><th>Ângulo do canto</th></tr></thead>
        <tbody>${wallRowsHtml}</tbody>
      </table>
      <p>Perímetro: ${escapeHtml(perimeterText)} · Área: ${escapeHtml(areaText)}</p>
    </div>`;
    const elevationSvgs = proWallItems
      .map((wall) =>
        generateProWallElevationSvg(session, wall, walk, { width: 460, height: 260, theme: 'sun' })
      )
      .join('\n');
    floorPlanHtml += `
    <div class="section">
      <h2>Elevações por parede</h2>
      ${elevationSvgs}
    </div>`;
  } else if (includeFloorPlan) {
    const layout = buildFloorPlanLayout(session);
    if (layout.ok) {
      const svg = generateFloorPlanSvg(layout, listUnpositionedOpenings(session, measureSteps), {
        theme: 'sun',
        width: 520,
        height: 440,
        positioned: listPositionedOpenings(session, measureSteps),
      });
      floorPlanHtml = `
    <div class="section">
      <h2>${layout.approximate ? 'Planta aproximada (esquemática)' : 'Planta à escala'}</h2>
      ${svg}
    </div>`;
    }
  }

  // --- Tabela Técnica Principal + Anexo Metrológico (§4, §5, §6, §7, §8, §25.2 item 3) ---
  /** @type {Array<{ itemLabel: string, readingsStr: string, meanStr: string, medianStr: string, stdStr: string, instStr: string, hasUnc: boolean, uncStr: string }>} */
  const metrologicalAnnexItems = [];
  const measureRows = measureSteps.map((stepRaw) => {
    const step = localizeGuideStep(stepRaw, s.locale);
    const m = session.measures?.[step.id];
    const rm = resolveCanonicalMeasurement(session, step.id, step);
    const itemTitle =
      m?.customLabel && String(m.customLabel).trim() ? String(m.customLabel).trim() : step.title;
    const delta = computeDesignDelta(m, designTol);
    const projetoCell = delta.designMm != null ? escapeHtml(formatObserved(delta.designMm)) : '—';

    let conservativeCell = '—';
    if (rm.statuses.collection_status === 'collected') {
      if (rm.conservative.kind === 'min_observed' && rm.conservative.valueMm != null) {
        const fc = formatConservativeLinear(
          rm.conservative.valueMm,
          rm.geometricRole || 'clearance',
          s
        );
        const quantHint =
          fc.quantizedMm != null && Math.abs(fc.quantizedMm - rm.conservative.valueMm) > 1e-6
            ? ` (piso ${fc.quantizedText})`
            : '';
        conservativeCell = escapeHtml(`${fc.exactText}${quantHint}`);
      } else if (rm.conservative.kind === 'max_observed' && rm.conservative.valueMm != null) {
        const fc = formatConservativeLinear(rm.conservative.valueMm, 'obstacle_extent', s);
        const quantHint =
          fc.quantizedMm != null && Math.abs(fc.quantizedMm - rm.conservative.valueMm) > 1e-6
            ? ` (teto ${fc.quantizedText})`
            : ' (máx. obs.)';
        conservativeCell = escapeHtml(`${fc.exactText}${quantHint}`);
      } else if (rm.conservative.kind === 'max_magnitude' && rm.conservative.valueMm != null) {
        const fc = formatConservativeLinear(rm.conservative.valueMm, 'geometric_deviation', s);
        const quantHint =
          fc.quantizedMm != null && Math.abs(fc.quantizedMm - rm.conservative.valueMm) > 1e-6
            ? ` (teto ${fc.quantizedText} · maior mag.)`
            : ' (maior mag.)';
        conservativeCell = escapeHtml(`${fc.exactText}${quantHint}`);
      } else if (rm.conservative.kind === 'semantic') {
        conservativeCell = 'Semântica';
      } else if (
        rm.geometricRole === 'position' &&
        rm.statistics.minMm != null &&
        rm.statistics.maxMm != null
      ) {
        conservativeCell =
          rm.statistics.minMm === rm.statistics.maxMm
            ? `${escapeHtml(formatObserved(rm.statistics.minMm))} <span class="nowrap">(coord.)</span>`
            : escapeHtml(
                `${formatObserved(rm.statistics.minMm)}–${formatObserved(rm.statistics.maxMm)}`
              );
      }
    }

    const spreadVal = rm.statistics.amplitudeMm ?? m?.spreadMm ?? null;
    const spreadCell = spreadVal != null ? escapeHtml(formatObserved(spreadVal)) : '—';

    let asBuiltCell = '—';
    let deltaCell = '—';
    let collectionCell = 'Pendente';
    let statusLabel;
    let rowClass = '';

    if (rm.statuses.collection_status === 'not_applicable') {
      collectionCell = 'Não aplicável';
      statusLabel = rm.applicability.dispensed ? 'Dispensada no escopo' : 'Ausente/N/A';
    } else if (rm.statuses.collection_status === 'not_collected') {
      collectionCell = 'Não coletada';
      statusLabel = rm.applicability.classification === 'optional' ? 'Opcional' : 'Recomendada';
    } else if (!m) {
      statusLabel =
        rm.applicability.classification === 'conditional'
          ? 'Confirmar aplicabilidade'
          : 'Obrigatória';
    } else if (exportedMeasureStatus(rm, m) === 'conflict') {
      collectionCell = 'Conflito';
      statusLabel = 'CONFLITO / CONFLICT';
      rowClass = ' class="warn"';
    } else if (m.status === 'unmeasured') {
      collectionCell = 'Não medida';
      statusLabel =
        'NÃO MEDIDO · ' + (m.unmeasuredReason || '') + ' · ' + (m.evidenceRef || 'Foto anexada');
      rowClass = ' class="warn"';
    } else if (m.notApplicable || m.status === 'absent') {
      statusLabel = 'Obrigatória no escopo';
    } else if (m.measureLater || m.status === 'later') {
      collectionCell = 'Medir depois';
      statusLabel = 'Medir depois';
    } else if (m.needsRecollect || m.status === 'recollect') {
      collectionCell = 'Parcial / divergente';
      statusLabel =
        rm.applicability.classification === 'optional' ? 'Retida (opcional)' : 'Recoleta';
      rowClass = ' class="warn"';
      if (m.minMm != null) {
        asBuiltCell = `${escapeHtml(formatObserved(m.minMm))} – ${escapeHtml(formatObserved(m.maxMm))}`;
      }
    } else if (rm.representative.qualitativeValue) {
      collectionCell = 'Coletada';
      statusLabel =
        rm.representative.qualitativeValue === 'unidentified' ? 'Pendente de confirmação' : 'OK';
      asBuiltCell = escapeHtml(
        rm.representative.qualitativeValue === 'unidentified'
          ? 'Função não identificada'
          : rm.representative.qualitativeValue
      );
    } else if (m.asBuiltMm == null) {
      collectionCell =
        rm.statuses.collection_status === 'partially_collected' ? 'Parcial' : 'Pendente';
      statusLabel = rm.consolidatedStatus.labelPtBr;
    } else {
      collectionCell = 'Coletada';
      const plumbPub = evaluatePlumbPublication(m, { measureId: step.id, session });
      if (rm.statuses.conformity_status === 'out_of_reference') {
        const baseOutLabel =
          plumbPub.applies && plumbPub.statusLabel ? plumbPub.statusLabel : 'Fora da referência';
        statusLabel = m.alertAcknowledgedAt ? `${baseOutLabel} (alerta reconhecido)` : baseOutLabel;
        rowClass = ' class="warn"';
      } else {
        const baseOkLabel = m.spreadAccepted ? 'OK (spread aceito)' : 'OK';
        statusLabel = m.alertAcknowledgedAt ? `${baseOkLabel} (alerta reconhecido)` : baseOkLabel;
        if (m.spreadAccepted) rowClass = ' class="warn"';
      }
      const baseCellText = m.customLabel
        ? formatObserved(m.asBuiltMm)
        : formatLabeledMeasure(
            step.id,
            m.asBuiltMm,
            { ...s, applyPrecision: false, preserveSubMm: true },
            { face: m.face }
          );
      asBuiltCell = isPlumbDeviationMeasureId(step.id)
        ? escapeHtml(
            `${baseCellText} · ${formatPlumbDirectionInfo(m.plumbDirection, m.asBuiltMm, s.locale).signedText} (${formatPlumbDirectionInfo(m.plumbDirection, m.asBuiltMm, s.locale).shortPtBr})`
          )
        : escapeHtml(baseCellText);
      if (delta.comparable && delta.deltaMm != null) {
        deltaCell = escapeHtml((delta.deltaMm > 0 ? '+' : '') + formatObserved(delta.deltaMm));
        if (delta.exceedsTolerance) rowClass = ' class="warn"';
      }
    }

    // FIX-C2: Incluir no Anexo Metrológico todas as medidas que possuam leituras numéricas registradas (inclusive retidas/recoleta)
    const numericReadings = m
      ? [m.reading1, m.reading2, m.reading3].filter(
          (v) => typeof v === 'number' && Number.isFinite(v)
        )
      : [];
    if (numericReadings.length >= 1) {
      const readingsStr = numericReadings.map((v) => formatObserved(v)).join(' / ');
      const stdStr =
        rm.statistics.stdDevMm != null
          ? `${String(rm.statistics.stdDevMm).replace('.', ',')} mm`
          : '—';
      const hasUnc =
        rm.uncertainty.uncertaintyStatus === 'evaluated' &&
        rm.uncertainty.combinedUncertaintyMm != null;
      const uncStr = hasUnc
        ? `±${String(rm.uncertainty.combinedUncertaintyMm).replace('.', ',')} mm`
        : '—';
      const retainedSuffix =
        m?.needsRecollect || m?.status === 'recollect' ? ' (retida / dispersão)' : '';
      metrologicalAnnexItems.push({
        itemLabel: itemTitle + retainedSuffix,
        readingsStr: readingsStr || '—',
        meanStr: rm.statistics.meanMm != null ? formatObserved(rm.statistics.meanMm) : '—',
        medianStr: rm.statistics.medianMm != null ? formatObserved(rm.statistics.medianMm) : '—',
        stdStr,
        instStr: instrumentLabel(m?.instrument, s.locale) || 'Não informado',
        hasUnc,
        uncStr,
      });
    }

    return {
      rowClass,
      itemTitle,
      projetoCell,
      asBuiltCell,
      deltaCell,
      hasDesign: delta.designMm != null,
      conservativeCell,
      spreadCell,
      collectionCell,
      statusLabel,
    };
  });

  const hasAnyDesignMm = measureRows.some((r) => r.hasDesign);
  const measureRowsHtml = measureRows.map((r) =>
    hasAnyDesignMm
      ? `<tr${r.rowClass}><td>${escapeHtml(r.itemTitle)}</td><td>${r.projetoCell}</td><td>${r.asBuiltCell}</td><td>${r.deltaCell}</td><td>${r.conservativeCell}</td><td>${r.spreadCell}</td><td>${escapeHtml(r.collectionCell)}</td><td>${escapeHtml(r.statusLabel)}</td></tr>`
      : `<tr${r.rowClass}><td>${escapeHtml(r.itemTitle)}</td><td>${r.projetoCell}</td><td>${r.asBuiltCell}</td><td>${r.conservativeCell}</td><td>${r.spreadCell}</td><td>${escapeHtml(r.collectionCell)}</td><td>${escapeHtml(r.statusLabel)}</td></tr>`
  );

  const measuresHtml = `
    <div class="section">
      <h2>Medidas</h2>
      <p class="muted">${hasAnyDesignMm ? 'Projeto indica a cota nominal informada. ' : 'Coluna derivada Delta omitida por ausência de cota nominal neste escopo. '}O desvio (Delta) corresponde à medida coletada menos a cota de projeto, quando ambas são comparáveis.</p>
      <p class="muted">${escapeHtml(roundingPolicySummary(s))}</p>
      <table>
        <thead>
          ${hasAnyDesignMm ? '<tr><th>Item</th><th>Projeto</th><th>Valor representativo</th><th>Delta</th><th>Referência conservadora</th><th>Variação</th><th>Coleta</th><th>Status</th></tr>' : '<tr><th>Item</th><th>Projeto</th><th>Valor representativo</th><th>Referência conservadora</th><th>Variação</th><th>Coleta</th><th>Status</th></tr>'}
        </thead>
        <tbody>
          ${measureRowsHtml.join('\n          ') || `<tr><td colspan="${hasAnyDesignMm ? 8 : 7}">(nenhuma medida)</td></tr>`}
        </tbody>
      </table>
    </div>
  `;

  const hasAnyEvaluatedUncertainty = metrologicalAnnexItems.some((it) => it.hasUnc);
  const metrologicalAnnexRows = metrologicalAnnexItems.map((it) =>
    hasAnyEvaluatedUncertainty
      ? `<tr><td>${escapeHtml(it.itemLabel)}</td><td>${escapeHtml(it.readingsStr)}</td><td>${escapeHtml(it.meanStr)}</td><td>${escapeHtml(it.medianStr)}</td><td>${escapeHtml(it.stdStr)}</td><td>${escapeHtml(it.instStr)}</td><td>${escapeHtml(it.uncStr)}</td></tr>`
      : `<tr><td>${escapeHtml(it.itemLabel)}</td><td>${escapeHtml(it.readingsStr)}</td><td>${escapeHtml(it.meanStr)}</td><td>${escapeHtml(it.medianStr)}</td><td>${escapeHtml(it.stdStr)}</td><td>${escapeHtml(it.instStr)}</td></tr>`
  );

  const metrologicalAnnexHtml = metrologicalAnnexRows.length
    ? `
    <div class="section">
      <h2>Anexo metrológico e incerteza</h2>
      ${hasAnyEvaluatedUncertainty ? '' : '<p class="muted">Incerteza expandida (U95): não avaliada nesta revisão (sem modelo de exatidão instrumental declarado; a repetibilidade amostral é expressa pelo desvio-padrão s).</p>'}
      <table class="metrological-annex-table">
        <colgroup>
          <col style="width: ${hasAnyEvaluatedUncertainty ? '23%' : '28%'}">
          <col style="width: ${hasAnyEvaluatedUncertainty ? '18%' : '22%'}">
          <col style="width: 10%">
          <col style="width: 10%">
          <col style="width: 10%">
          <col style="width: ${hasAnyEvaluatedUncertainty ? '18%' : '20%'}">
          ${hasAnyEvaluatedUncertainty ? '<col style="width: 11%">' : ''}
        </colgroup>
        <thead>
          <tr><th>Medida</th><th>Leituras (L1 / L2 / L3)</th><th>Média</th><th>Mediana</th><th>Desvio-padrão (s)</th><th>Instrumento</th>${hasAnyEvaluatedUncertainty ? '<th>Incerteza est. (U95)</th>' : ''}</tr>
        </thead>
        <tbody>
          ${metrologicalAnnexRows.join('\n          ')}
        </tbody>
      </table>
    </div>`
    : '';

  // --- Diagnóstico Técnico Estruturado (§24, §25.2 item 4) ---
  let diagnosticsHtml = '';
  if (diagnostics.findings.length > 0 || diagnostics.aiSynthesis) {
    const aiPart = diagnostics.aiSynthesis
      ? `<div class="card"><h3>Síntese executiva assistida</h3><p>${escapeHtml(diagnostics.aiSynthesis.executiveSummary)}</p>${diagnostics.aiSynthesis.fabricationGuidance ? `<p><strong>Orientação de fabricação:</strong> ${escapeHtml(diagnostics.aiSynthesis.fabricationGuidance)}</p>` : ''}</div>`
      : '';
    const findingCards = diagnostics.findings
      .map((f) => {
        const sev = DIAGNOSTIC_SEVERITY_LABELS[f.severity] || f.severity;
        const cat = DIAGNOSTIC_CATEGORY_LABELS[f.category] || f.category;
        return `<div class="card">
          <h3>[${escapeHtml(sev)} · ${escapeHtml(cat)}] ${escapeHtml(f.title)}</h3>
          <p>${escapeHtml(f.description)}</p>
          <p class="muted"><strong>Impacto potencial:</strong> ${escapeHtml(f.potential_impact)}<br><strong>Ação recomendada:</strong> ${escapeHtml(f.recommended_action)}<br><strong>Limitação:</strong> ${escapeHtml(f.limitations)}</p>
        </div>`;
      })
      .join('\n');
    diagnosticsHtml = `
    <div class="section">
      <h2>Diagnóstico técnico</h2>
      ${aiPart}
      ${findingCards}
    </div>`;
  }

  // --- Grupos de elementos (vãos, mobiliário, pontos) ---
  const groups = listFilledElementGroups(
    session.measures || {},
    { ...s, applyPrecision: false, preserveSubMm: true },
    groupOpts(session, steps)
  );
  let groupsHtml = '';
  if (groups.length > 0) {
    const cards = groups
      .map((g) => {
        const items = (g.labeled || []).map((lab) => `<li>${escapeHtml(lab)}</li>`).join('');
        const frontNoteHtml = g.frontNote
          ? `<p class="muted">Orientação: ${escapeHtml(g.frontNote)}</p>`
          : '';
        const derivedHtml =
          Array.isArray(g.derivedLines) && g.derivedLines.length
            ? `<ul class="derived">${g.derivedLines.map((dl) => `<li>${escapeHtml(dl)}</li>`).join('')}</ul>`
            : '';
        return `<div class="card">
          <h3>${escapeHtml(g.label)}</h3>
          <p>${escapeHtml(g.compact)}</p>
          <ul>${items}</ul>
          <p class="muted">${escapeHtml(g.legend)}</p>
          ${frontNoteHtml}
          ${derivedHtml}
        </div>`;
      })
      .join('\n');
    groupsHtml = `
    <div class="section">
      <h2>Elementos (vãos, mobiliário, pontos)</h2>
      ${cards}
    </div>`;
  }

  // --- Inclinações de pé-direito ---
  const focusedPdf = isFocusedProject(session);
  const slopes = focusedPdf ? [] : normalizeSessionSlopes(session.slopes).slopes;
  let slopesHtml = '';
  if (slopes.length > 0) {
    const blocks = slopes
      .map((sl) =>
        escapeHtml(
          formatSlopeReport(
            {
              ok: true,
              h1Mm: sl.h1Mm,
              h2Mm: sl.h2Mm,
              lengthMm: sl.lengthMm,
              deltaHMm: sl.deltaHMm,
              percent: sl.percent,
              mmPerM: sl.mmPerM ?? Math.round((sl.deltaHMm / sl.lengthMm) * 10000) / 10,
              ratioX: sl.ratioX ?? null,
              ratioLabel: sl.ratioLabel,
              degrees: sl.degrees,
              whichHigher: sl.whichHigher,
              isLevel: sl.deltaHMm === 0,
              isNotable: sl.isNotable,
              isHigh: sl.isHigh,
            },
            {
              point1Label: sl.point1Label,
              point2Label: sl.point2Label,
              directionNote: sl.directionNote,
            }
          )
        )
      )
      .map((txt) => `<pre>${txt}</pre>`)
      .join('\n');
    slopesHtml = `
    <div class="section">
      <h2>Inclinações de pé-direito</h2>
      ${blocks}
    </div>`;
  }

  // --- Desnível de piso (NBR 9050) ---
  let floorLevelHtml = '';
  if (!focusedPdf && scope.modules.floor_levelness) {
    const q = scope.quantities || {};
    const floorQty = clampQty(q.floor_pair ?? 1, COUNTABLE_KINDS.floor_pair?.max || MAX_INSTANCE);
    const floors = listFloorLevelResults(session.measures || {}, floorQty).filter(
      (r) => r.complete
    );
    if (floors.length > 0) {
      const blocks = floors
        .map((row) =>
          escapeHtml(
            formatFloorLevelReport(row.result, {
              point1Label: `Par ${row.n} · ponto A`,
              point2Label: `ponto B`,
            })
          )
        )
        .map((txt) => `<pre>${txt}</pre>`)
        .join('\n');
      floorLevelHtml = `
    <div class="section">
      <h2>Desnível de piso (NBR 9050)</h2>
      ${blocks}
    </div>`;
    }
  }

  // --- Desnível de parede / desaprumo (NBR 15961-2) ---
  let wallPlumbHtml = '';
  {
    const q = scope.quantities || {};
    const plumbQty = clampQty(q.wall_plumb ?? 1, COUNTABLE_KINDS.wall_plumb?.max || MAX_INSTANCE);
    const plumbs = listWallPlumbResults(session.measures || {}, plumbQty, {
      session,
      activeProjectId: focusedPdf ? activeSurveyProject(session).id : 'whole',
    }).filter(
      (r) =>
        r.complete &&
        (focusedPdf ? r.source === 'target' : scope.modules.wall_plumb || r.source === 'pro')
    );
    if (plumbs.length > 0) {
      const blocks = plumbs
        .map((row) =>
          escapeHtml(
            formatWallPlumbReport(row.result, {
              wallLabel:
                row.source === 'pro'
                  ? `Parede ${row.n}`
                  : row.source === 'target'
                    ? activeSurveyProject(session).name || `Alvo ${row.n}`
                    : `Pano ${row.n}`,
              direction: row.direction || undefined,
              directionNote: row.notes || undefined,
            })
          )
        )
        .map((txt) => `<pre>${txt}</pre>`)
        .join('\n');
      wallPlumbHtml = `
    <div class="section">
      <h2>Desnível de parede / desaprumo (NBR 15961-2)</h2>
      ${blocks}
    </div>`;
    }
  }

  // --- Zonas de projeto (F4) ---
  let planningZonesHtml = '';
  const execZones = executablePlanningZones(session, session.planningZones);
  if (execZones.length > 0) {
    const fmtMm = (mm) => (mm == null ? '—' : formatLinear(mm, s));
    const blocks = execZones
      .map((z) => {
        const fit = computeZoneFit(session, z);
        return `<pre>${escapeHtml(formatZoneReport(z, fit, fmtMm))}</pre>`;
      })
      .join('\n');
    planningZonesHtml = `
    <div class="section">
      <h2>Zonas de projeto</h2>
      ${blocks}
    </div>`;
  }

  // --- Lista de corte (F5, opt-in condicional §26.1: NUNCA imprimir área = 0 m²) ---
  let cutListHtml = '';
  if (includeCutList) {
    const fmtMm = (mm) => formatLinear(mm, { ...s, applyPrecision: false, preserveSubMm: true });
    const cutList = buildCutList(session, execZones, {
      materialThicknessMm: s.materialThicknessMm,
      edgeBandMm: s.edgeBandMm,
    });
    if (cutList.pieces.length > 0) {
      cutListHtml = `
    <div class="section">
      <h2>Lista de corte</h2>
      <pre>${escapeHtml(formatCutListText(cutList, fmtMm))}</pre>
    </div>`;
    } else {
      cutListHtml = `
    <div class="section">
      <p class="muted">Lista de corte não elaborada nesta etapa.</p>
    </div>`;
    }
  }

  // --- Fichas de instalação (F5, opt-in condicional §26.2) ---
  let installSheetsHtml = '';
  if (includeInstallSheets) {
    if (execZones.length > 0) {
      const fmtMm = (mm) => (mm == null ? '—' : formatLinear(mm, s));
      const installText = formatInstallSheetText(session, execZones, fmtMm);
      installSheetsHtml = `
    <div class="section">
      <h2>Fichas de instalação</h2>
      <pre>${escapeHtml(installText)}</pre>
    </div>`;
    } else {
      installSheetsHtml = `
    <div class="section">
      <p class="muted">Fichas de instalação não elaboradas nesta etapa.</p>
    </div>`;
    }
  }

  // --- Fotos e Evidências Vinculadas (§23, §25.2 item 5) ---
  let photosHtml = '';
  if (includePhoto) {
    const photoItems = [];
    const usedMeasurementPhotos = new Set();
    const emittedRasters = new Set();
    let boundPhotoCount = 0;
    let unboundWideCount = 0;
    const emitFigure = (dataUrl, caption, alt, kind = 'bound') => {
      if (!isSafeImageDataUrl(dataUrl)) return;
      const key = rasterContentHash(dataUrl);
      if (emittedRasters.has(key)) return;
      emittedRasters.add(key);
      if (kind === 'bound') boundPhotoCount += 1;
      else if (kind === 'unbound') unboundWideCount += 1;
      photoItems.push(
        `<figure><img src="${escapeHtml(dataUrl)}" alt="${escapeHtml(alt)}"><figcaption>${escapeHtml(caption)}</figcaption></figure>`
      );
    };
    const activeProjForPhotos = activeSurveyProject(session);
    const activeTargetPrefix =
      focused && activeProjForPhotos ? `target_${activeProjForPhotos.id}::` : '';
    const activeLegacyPrefix =
      focused && activeProjForPhotos ? `target_${activeProjForPhotos.id}_` : '';
    const stepMatchesActivePhotoScope = (/** @type {unknown} */ stepRef) => {
      if (typeof stepRef !== 'string' || !stepRef) return true;
      if (focused) {
        return stepRef.startsWith(activeTargetPrefix) || stepRef.startsWith(activeLegacyPrefix);
      }
      return !stepRef.startsWith('target_');
    };
    for (const p of opts.measurementCompositions || []) {
      if (usedMeasurementPhotos.has(p.id) || !isSafeImageDataUrl(p.dataUrl)) continue;
      const photoRec =
        session.measurementPhotos?.[p.id] || rawSession?.measurementPhotos?.[p.id] || null;
      const ownerStepId = p.ownerStepId || photoRec?.ownerStepId || photoRec?.measureId || '';
      if (ownerStepId && !stepMatchesActivePhotoScope(ownerStepId)) continue;
      usedMeasurementPhotos.add(p.id);
      emitFigure(p.dataUrl, p.caption, 'Foto cotada', 'bound');
    }
    for (const p of session.widePhotos || []) {
      const isStepBound = Boolean(p?.stepId);
      if (isStepBound && !stepMatchesActivePhotoScope(p.stepId)) continue;
      const linkedStep = isStepBound
        ? steps.find((st) => st.id === p.stepId)?.title || p.stepId
        : 'Vista geral do ambiente';
      const cap = `${linkedStep}${p?.fileName ? ` · ${p.fileName}` : ''}`;
      emitFigure(p?.dataUrl, cap, cap, isStepBound ? 'bound' : 'unbound');
    }
    if (!focused) {
      for (const p of session.clarifiedPhotos || []) {
        const aiNote = isIllustrativeAiSketchImage(session, p?.id)
          ? ' [Croqui ilustrativo por IA — sem escala metrológica]'
          : '';
        const cap = `${p.fileName || 'Croqui de referência'}${aiNote}`;
        emitFigure(p?.dataUrl, cap, cap, 'sketch');
      }
    }
    for (const step of steps) {
      const entry = session.measures?.[step.id];
      for (const p of entry?.attachments || []) {
        const caption = step.title + ' · ' + p.id + ' · ' + p.fileName;
        emitFigure(p?.dataUrl, caption, caption, 'bound');
      }
    }
    if (photoItems.length > 0) {
      const photosDescription =
        boundPhotoCount > 0 && unboundWideCount === 0
          ? 'Evidências visuais deduplicadas e vinculadas às etapas. Croquis gerados por IA possuem caráter exclusivamente ilustrativo.'
          : boundPhotoCount === 0 && unboundWideCount > 0
            ? 'Evidências visuais deduplicadas de vista geral do escopo (sem vínculo individual por etapa). Croquis gerados por IA possuem caráter exclusivamente ilustrativo.'
            : boundPhotoCount > 0 && unboundWideCount > 0
              ? `Evidências visuais deduplicadas (${boundPhotoCount} vinculada(s) às etapas e ${unboundWideCount} vista(s) geral(is) sem amarração individual). Croquis gerados por IA possuem caráter exclusivamente ilustrativo.`
              : 'Croquis de referência deduplicados. Imagens geradas por IA possuem caráter exclusivamente ilustrativo, sem escala metrológica.';
      photosHtml = `
    <div class="section">
      <h2>Fotos</h2>
      <p class="muted">${escapeHtml(photosDescription)}</p>
      <div class="photo-grid">${photoItems.join('\n        ')}</div>
    </div>`;
    }
  }

  // --- Confirmação do cliente vs Revisão Técnica / Liberação (§26.4) ---
  let signatureHtml = '';
  const sig = opts.signature;
  if (sig && sig.dataUrl && isSafeImageDataUrl(sig.dataUrl)) {
    const signedDate = formatReportDateDisplay(generatedIso, s.locale);
    const signerName =
      sig.signerName && String(sig.signerName).trim()
        ? escapeHtml(sig.signerName)
        : 'Não informado';
    const evalState = evaluateSession(rawSession);
    const internalReviewDone = Boolean(
      fabApproved ||
      evalState.publication.verified ||
      (session.technicalVerification?.status === 'verified' &&
        (!rawSession.fabricationApproval?.contentSignature ||
          rawSession.fabricationApproval.contentSignature ===
            computeFabricationContentSignature(rawSession)))
    );
    signatureHtml = `
    <div class="section">
      <h2>Confirmação do cliente</h2>
      <p class="callout"><strong>Esta NÃO é uma assinatura digital certificada nem liberação para fabricação</strong> — registra apenas confirmação informal de acompanhamento em campo pelo cliente em ${escapeHtml(signedDate)}. Revisão técnica interna (${escapeHtml(internalReviewDone ? 'concluída' : 'pendente')}) e liberação para fabricação (${escapeHtml(fabBadgeText)}) são controles de engenharia independentes.</p>
      <img class="signature" src="${escapeHtml(sig.dataUrl)}" alt="Assinatura do cliente">
      <p>Assinado por: ${signerName}</p>
    </div>`;
  }

  const generatedAt = formatReportDateDisplay(generatedIso, s.locale);
  const footerHtml = `
    <div class="disclaimer">Relatório gerado localmente pelo Asbuildo · Emissão da revisão em ${escapeHtml(generatedAt)} · Início da coleta em ${escapeHtml(formatReportDateDisplay(session.createdAt, s.locale))} · Motor canônico nt-2026.11 · Não constitui certificação ABNT formal · Convenção: perímetro anti-horário, alturas do NPA.</div>
  `;

  return sanitizePdfDeltaGlyphs(`<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${docTitle}</title>
<style>
  @page { size: A4; margin: 16mm; }
  @media print { .no-print { display: none; } }
  * { box-sizing: border-box; }
  body {
    font-family: system-ui, 'Segoe UI', Roboto, 'Noto Sans', 'Liberation Sans', 'DejaVu Sans', Arial, sans-serif;
    color: #0f1419;
    background: #ffffff;
    line-height: 1.42;
    margin: 0 auto;
    max-width: 920px;
    padding: 1.5rem;
  }
  h1 { font-size: 1.55rem; margin-bottom: 0.2rem; color: #0f1419; letter-spacing: -0.01em; }
  h2 { font-size: 1.18rem; margin-top: 0; color: #0f1419; border-bottom: 2px solid #dbe4ef; padding-bottom: 0.28rem; break-after: avoid; page-break-after: avoid; }
  h3 { font-size: 0.98rem; margin: 0 0 0.25rem; color: #0f1419; break-after: avoid; page-break-after: avoid; }
  .breadcrumb { margin: 0.15rem 0; color: #334155; font-weight: 500; }
  .exec-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 0.75rem; margin: 0.65rem 0; }
  .views-stack { display: block; margin-top: 0.6rem; }
  .views-stack > .card + .card { margin-top: 0.85rem; }
  .views-stack svg, .section > svg { display: block; width: 100%; height: auto; max-height: 190mm; margin: 0 auto; break-inside: avoid; page-break-inside: avoid; }
  .compact-list { margin: 0.3rem 0 0; padding-left: 1.2rem; font-size: 0.85rem; }
  .drawing-color-legend { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px 12px; list-style: none; padding: 0; font-size: 11px; }
  .drawing-color-legend li { display: flex; align-items: center; gap: 6px; }
  .subtitle { font-size: 0.98rem; color: #334155; margin-top: 0; }
  .kv { list-style: none; padding: 0; margin: 0.4rem 0; font-size: 0.86rem; font-variant-numeric: tabular-nums; }
  .kv li { padding: 0.14rem 0; }
  .section { margin-top: 1.4rem; }
  table { width: 100%; border-collapse: collapse; margin-top: 0.5rem; font-variant-numeric: tabular-nums; }
  th, td { border: 1px solid #cbd5e1; padding: 0.38rem 0.45rem; text-align: left; font-size: 0.82rem; }
  th { background: #eef2f6; color: #0f1419; font-weight: 700; }
  .metrological-annex-table { table-layout: fixed; width: 100%; }
  .metrological-annex-table th, .metrological-annex-table td { overflow-wrap: break-word; }
  .metrological-annex-table th:nth-child(6), .metrological-annex-table td:nth-child(6) { min-width: 118px; white-space: nowrap; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  tr.warn td { background: #fef3c7; }
  .card { border: 1px solid #cbd5e1; border-radius: 10px; padding: 0.75rem; margin: 0.45rem 0; background: #ffffff; break-inside: avoid; page-break-inside: avoid; }
  .nowrap { white-space: nowrap; }
  .muted { color: #475569; font-size: 0.84rem; }
  .derived { color: #334155; font-size: 0.84rem; font-variant-numeric: tabular-nums; }
  pre { white-space: pre-wrap; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 0.6rem; font-size: 0.84rem; page-break-inside: avoid; }
  img { max-width: 100%; height: auto; }
  .photo-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 0.75rem; margin-top: 0.5rem; }
  .photo-grid figure { margin: 0; page-break-inside: avoid; }
  .photo-grid figcaption { font-size: 0.75rem; color: #475569; margin-top: 0.2rem; }
  .callout { background: #fef3c7; border: 1px solid #d97706; border-radius: 8px; padding: 0.6rem 0.75rem; margin: 0.55rem 0; }
  .ok-callout { background: #dcfce7; border-color: #16a34a; color: #14532d; }
  .signature { max-width: 320px; border: 1px solid #cbd5e1; border-radius: 8px; margin-top: 0.5rem; }
  .disclaimer { font-size: 0.8rem; color: #475569; border-top: 1px solid #cbd5e1; margin-top: 2rem; padding-top: 0.5rem; }
  .watermark-banner { background: #fef3c7; border: 2px solid #b45309; color: #78350f; border-radius: 8px; padding: 0.6rem 0.9rem; font-weight: 700; margin-bottom: 1rem; }
  button.no-print {
    font: inherit;
    font-weight: 600;
    padding: 0.55rem 1.15rem;
    border-radius: 9999px;
    border: 1px solid #0b57d0;
    background: #0b57d0;
    color: #ffffff;
    cursor: pointer;
  }
</style>
</head>
<body>
  ${opts.omitPrintToolbar === true ? '' : '<button type="button" class="no-print">Imprimir / Salvar como PDF</button>'}
  ${watermarkHtml}
  ${coverHtml}
  ${focusedGeometryHtml}
  ${!focused && floorPlanHtml ? '<section class="section"><h2>Legenda de cores dos desenhos</h2>' + drawingLegendListHtml('sun') + '</section>' + floorPlanHtml : ''}
  ${measuresHtml}
  ${metrologicalAnnexHtml}
  ${diagnosticsHtml}
  ${groupsHtml}
  ${projectSteps(session) && (floorPlanHtml || slopesHtml || planningZonesHtml) ? '<h2>Referências compartilhadas do local</h2><p>A geometria abaixo pertence ao local. A tabela de medidas acima pertence ao projeto selecionado.</p>' : ''}
  ${focused && floorPlanHtml ? '<section class="section"><h2>Legenda de cores dos desenhos</h2>' + drawingLegendListHtml('sun') + '</section>' + floorPlanHtml : ''}
  ${!focused ? sinkAssembliesReportHtml(session, escapeHtml, (mm) => formatLinear(mm, { ...s, applyPrecision: false, preserveSubMm: true })).replace(/<details(?=\s|>)/g, '<details open') : ''}
  ${slopesHtml}
  ${floorLevelHtml}
  ${wallPlumbHtml}
  ${planningZonesHtml}
  ${cutListHtml}
  ${installSheetsHtml}
  ${photosHtml}
  ${signatureHtml}
  ${footerHtml}
</body>
</html>`);
}
