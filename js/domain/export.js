// @ts-check
import { stripEmbeddedMedia } from './mediaPolicy.js';
import {
  activeSurveyProject,
  isFocusedProject,
  projectReportContext,
  projectSteps,
} from './surveyProjects.js';
import {
  collectionPresentation,
  exportInterventionChecks,
  interventionReportLines,
} from './interventionChecklist.js';
import { formatNicheReport } from './nicheReport.js';
import { exportSinkAssemblies, sinkAssembliesReportText } from './sinkAssemblyReport.js';
import { exportSpatialElements } from './spatialElements.js';
import { sinkAssemblySummary } from './sinkAssembly.js';
import { AXIS_CONVENTION } from './coordinateAxes.js';
import { openingBoxSize } from './wallPosition.js';
import { formatLinear, formatArea, fromMm, unitLegend } from './units.js';
import {
  formatTripleStats,
  listFilledElementGroups,
  formatLabeledMeasure,
  getMeasureRole,
  deriveBaseboardCabinetryHints,
} from './dimensions.js';
import { settingsTooltip } from './settings.js';
import { formatSlopeReport, normalizeSessionSlopes } from './slope.js';
import {
  formatFloorLevelReport,
  formatPlumbDirectionInfo,
  formatWallPlumbReport,
  isPlumbDeviationMeasureId,
  resolveEffectivePlumbSpanMm,
} from './plumb.js';
import { normalizeSurveyScope, clampQty, MAX_INSTANCE, COUNTABLE_KINDS } from './profiles.js';
import {
  listFloorLevelResults,
  listWallPlumbResults,
  listOpeningSquareProofs,
  OPENING_DIAGONAL_SPREAD_MM,
} from './audit.js';
import {
  listProWallBaseboards,
  walkProSequence,
  interiorAngleFromTurn,
  OPENING_LABEL,
  resolveMm,
} from './proSequence.js';
import { computeDesignDelta } from './designCompare.js';
import { t, localizeGuideStep, tProfileLabel } from './i18n.js';
import {
  buildTradeCompleteness,
  computeFabricationContentSignature,
  formatDoorLeafSweepLines,
  formatSurveyDocumentHeader,
  listInterferences,
} from './surveyDocument.js';
import { measureBelongsToActiveExportScope } from './documentState.js';
import { evaluateFabricationReadiness } from './geometricIntelligence.js';
import { formatSoffitCornerLines } from './openingControl.js';
import { computeZoneFit, formatZoneReport, executablePlanningZones } from './planningZones.js';
import { buildCutList, formatCutListText, formatInstallSheetText } from './cutList.js';
import {
  evaluateSession,
  reportedQuantities,
  conservativeReferenceMm,
  effectiveSafeMm,
  geometricRoleForMeasureId,
  projectDerivationStatus,
  existingSemanticSections,
  resolveCanonicalMeasurement,
} from './validationEngine.js';
import { buildTechnicalDiagnostics, DIAGNOSTIC_SEVERITY_LABELS } from './technicalDiagnostics.js';
import {
  instrumentLabel,
  publicationSession,
  settingsOf,
  exportedMeasureStatus,
  groupOpts,
  reportCollectionSummary,
  fmtPtDec,
  formatReportDateDisplay,
} from './exportReportSupport.js';
/**
 * Exportação de as-built para relatório e CAD/BIM.
 * Preferência: mm canônicos + legenda de unidades + labels explícitos.
 * (checkJs aprofundado fica em session/designCompare/settings — export puxa audit/slope.)
 */

/**
 * Rótulo do instrumento usado no ponto — nível de confiança da leitura no
 * relatório (§4.i da UX spec: capturado no guia, precisa sair no export).
 * @param {string|null|undefined} instrument
 * @param {string} [locale]
 * @returns {string|null}
 */
/**
 * Confirmação e coluna Seguro. O mínimo legado permanece `safeMm`.
 * Ocupação (`obstacle_extent`) mostra o máximo observado ao lado, e desvio
 * geométrico (`geometric_deviation`) mostra a maior magnitude observada (§5.2).
 * @param {Record<string, any>|null|undefined} entry
 * @param {string} measureId
 * @param {object} [settings]
 * @param {string} [locale]
 */
export function formatSafeReadingLine(entry, measureId, settings = {}, locale = 'pt-BR') {
  const role = /** @type {import('./validationEngine.js').GeometricRole} */ (
    entry?.geometricRole || geometricRoleForMeasureId(measureId)
  );
  const cons = conservativeReferenceMm(/** @type {any} */ (entry), role);
  const legacy = formatLinear(
    (entry?.needsRecollect || entry?.status === 'recollect') && !entry?.spreadAccepted
      ? null
      : entry?.safeMm,
    { ...settings, applyPrecision: false }
  );
  const legacyLabel = t('guide.final.safe', locale);
  if (cons.kind === 'max_observed' && cons.valueMm != null) {
    const max = formatLinear(cons.valueMm, { ...settings, applyPrecision: false });
    return `${legacyLabel} ${legacy}. ${t('guide.final.occupancy', locale)} ${max}.`;
  }
  if (cons.kind === 'max_magnitude' && cons.valueMm != null) {
    const maxMag = formatLinear(cons.valueMm, { ...settings, applyPrecision: false });
    const magLabel = locale === 'en-US' ? 'Max observed magnitude:' : 'Maior magnitude observada:';
    return `${legacyLabel} ${legacy}. ${magLabel} ${maxMag}.`;
  }
  return `${legacyLabel} ${legacy}`;
}

/**
 * Cabeçalho padronizado de identificação e aptidão para fabricação para artefatos derivados.
 * @param {import('./session.js').Session} rawSession
 */
function exportFabricationHeaderLines(rawSession) {
  const projCtx = projectReportContext(rawSession);
  const gate = evaluateFabricationReadiness(rawSession);
  const rev = rawSession?.surveyRevision ?? 1;
  const statusLine = gate.aptForFabrication
    ? gate.approvalScope === 'cut_list_ready'
      ? `Status de fabricação: APROVADA PARA FABRICAÇÃO (${gate.approvalTrace?.responsible || 'responsável registrado'})`
      : 'Status de fabricação: APROVAÇÃO LIMITADA AO ENVELOPE AS-BUILT — somente para detalhamento executivo'
    : `Status de fabricação: NÃO APTA PARA FABRICAÇÃO — uso exclusivo para conferência (${gate.blockers.length} pendência(s)/bloqueio(s))`;
  return [
    `Obra: ${rawSession?.workName || 'Avulso'} · Ambiente: ${rawSession?.roomName || rawSession?.id || '—'} · Projeto: ${projCtx.projectName} · Revisão: v${rev}`,
    statusLine,
    ...gate.conditions,
  ];
}

/** Publication reason accompanies a withheld number or spread exception in every output. */
function publicationRestrictionLines(session) {
  return Object.entries(session?.measures || {}).flatMap(([id, entry]) => {
    if (!entry || !measureBelongsToActiveExportScope(session, id)) return [];
    if (entry.notes?.startsWith('CONFLITO / CONFLICT:') || entry.evidenceIssues?.length) {
      return [`[${id}] ${entry.notes || entry.evidenceIssues?.join('; ')}`];
    }
    if (entry.spreadAccepted) {
      const restriction =
        entry.spreadException?.remainingRestriction ||
        'A regra de repetição permanece fail; o aceite não aprova o ponto nem libera fabricação.';
      const reason = entry.spreadException?.reason ? ` (${entry.spreadException.reason})` : '';
      return [`[${id}] EXCEÇÃO DE DISPERSÃO ACEITA${reason}: ${restriction}`];
    }
    return [];
  });
}

/** Detailed assemblies own their current geometry; prior simple readings remain historical. */
function proOpeningMeasurements(session, item, walkOpening) {
  if (item.typeId !== 'sink' || !item.sinkAssembly) {
    const anchor =
      item.position3d && openingBoxSize(item, session.measures).width == null
        ? item.position3d.x.anchor
        : 'min';
    return {
      offsetMm: walkOpening?.offsetMm ?? null,
      dimsMm: walkOpening?.dimsMm ?? {},
      label: OPENING_LABEL[item.typeId] || item.typeId,
      offsetAnchor: { min: 'left_edge', center: 'center', max: 'right_edge' }[anchor],
      offsetAnchorLabel: { min: 'a borda esquerda', center: 'o centro', max: 'a borda direita' }[
        anchor
      ],
    };
  }
  const stone = sinkAssemblySummary(session, item).groups.find((g) => g.kind === 'stone')
    ?.components[0];
  const values = stone?.values || {};
  return {
    offsetMm: values.wall_x ?? null,
    dimsMm: {
      width: values.width ?? null,
      depth: values.depth ?? null,
      thickness: values.thickness ?? null,
    },
    label: 'Conjunto da pia · pedra de referência',
    offsetAnchor: 'left_edge',
    offsetAnchorLabel: 'a borda esquerda da pedra',
    source: 'sink_assembly_stone',
    sourceKey: stone ? `${item.id}:sink:${stone.id}` : null,
    wallPositionMm: { x: values.wall_x ?? null, y: values.underside ?? null, z: values.z ?? null },
  };
}

/** Text summary of measured walls and their currently active element geometry.
 * @param {import('./session.js').Session} session
 * @param {import('./settings.js').ProjectSettings} s
 * @returns {string[]}
 */
function proSequenceReportLines(session, s) {
  const sequence = session.proSequence || [];
  const walls = sequence.filter((it) => it.kind === 'wall');
  if (!walls.length) return [];
  const walk = walkProSequence(session);
  // walk.openings (ProPositionedOpening) não carrega `order` — só o item
  // ORIGINAL em session.proSequence tem isso. Agrupa pelos itens originais
  // e busca offset/dims resolvidos por id no resultado do walk.
  const walkOpeningsById = new Map(walk.openings.map((o) => [o.id, o]));
  const openingItemsByWall = new Map();
  for (const item of sequence) {
    if (item.kind !== 'opening') continue;
    const list = openingItemsByWall.get(item.hostWallId) || [];
    list.push(item);
    openingItemsByWall.set(item.hostWallId, list);
  }
  const lines = ['--- Percurso (Modo Profissional) ---', ''];
  for (const wall of walls) {
    const seg = walk.wallSegments.find((w) => w.id === wall.id);
    const lengthText = seg != null ? formatLinear(seg.mm, s) : '(sem leitura ainda)';
    const angleText = `canto ${Math.round(interiorAngleFromTurn(wall.turnDeg, wall.turnDirection))}°`;
    lines.push(`Parede ${wall.order}: ${lengthText}  → ${angleText}`);
    for (const item of openingItemsByWall.get(wall.id) || []) {
      const walkOp = walkOpeningsById.get(item.id);
      const current = proOpeningMeasurements(session, item, walkOp);
      const label = current.label;
      const offsetMm = current.offsetMm;
      const offsetText = offsetMm != null ? formatLinear(offsetMm, s) : '(sem posição ainda)';
      const dims = current.source
        ? Object.entries(current.dimsMm)
            .map(
              ([key, mm]) =>
                `${{ width: 'comprimento X', depth: 'profundidade Z', thickness: 'espessura Y' }[key]}: ${mm != null ? formatLinear(mm, s) : '(não medido)'}`
            )
            .join(' · ')
        : Object.values(current.dimsMm)
            .filter((mm) => mm != null)
            .map((mm) => formatLinear(mm, s))
            .join(' × ');
      lines.push(
        `  ${label} ${item.order} na Parede ${wall.order}, ${offsetText} do canto esquerdo até ${current.offsetAnchorLabel}, olhando de frente pelo interior${dims ? ` — ${dims}` : ''}${current.source ? ' (componentes no detalhamento)' : ''}`
      );
    }
  }
  lines.push('');
  const perimeterText = `${formatLinear(walk.perimeterMm, s)} (${(
    walk.perimeterMm / 1000
  ).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m)`;
  const areaText =
    walk.areaMm2 != null
      ? formatArea(walk.areaMm2 / 1e6, s.locale)
      : walk.open
        ? '(ambiente aberto — área pendente)'
        : '(percurso em andamento)';
  lines.push(`Perímetro: ${perimeterText} · Área: ${areaText}`);
  if (walk.open) {
    const gap =
      walk.openGapMm != null
        ? `vão de integração ${Math.round(walk.openGapMm)} mm`
        : 'vão de integração';
    lines.push(`Fechamento: ambiente aberto — ${gap}.`);
  } else if (walk.closed) {
    const gapOk = walk.closeGapMm != null && walk.closeGapMm <= walk.toleranceMm;
    const gapText =
      walk.closeGapMm == null
        ? 'sem paredes suficientes com leitura pra calcular'
        : `desvio ${Math.round(walk.closeGapMm)} mm (tolerância ${Math.round(walk.toleranceMm)} mm) — ${
            gapOk ? 'OK' : 'CONFIRA'
          }`;
    lines.push(`Fechamento: ${gapText}`);
  } else {
    lines.push('Fechamento: percurso em andamento no guia.');
  }
  return lines;
}

/**
 * @param {import('./session.js').Session} session
 * @param {import('./guide.js').GuideStep[]} steps
 * @returns {string}
 */
export function exportHumanReport(session, steps) {
  const rawSession = session;
  session = publicationSession(session);
  steps = projectSteps(session) || steps;
  const project = projectReportContext(session);
  const s = settingsOf(session);
  const loc = s.locale;
  const scope = normalizeSurveyScope(session.surveyScope);
  const modList = Object.entries(scope.modules)
    .filter(([, on]) => on)
    .map(([id]) => id)
    .join(', ');
  const evaluation = evaluateSession(rawSession);
  const q = scope.quantities || {};
  const reported = reportedQuantities(session);
  const qtyLine = `${t('report.quantities', loc)} (confirmadas/medidas, não padrão do formulário): paredes=${reported.wall.confirmed}, larguras=${reported.width.confirmed}, portas=${reported.door.confirmed}, janelas=${reported.window.confirmed}, pilares=${reported.pillar.confirmed}, rebaixos=${reported.ceiling_drop.confirmed}, pares_piso=${reported.floor_pair.confirmed}, desaprumo=${reported.wall_plumb.confirmed}, cortinas=${reported.curtain.confirmed}, bancadas=${reported.counter.confirmed}, gelad=${reported.fridge.confirmed}, fogão=${reported.stove.confirmed}, cubas=${reported.sink.confirmed}, tomadas=${reported.outlet.confirmed}, interruptores=${reported.switch.confirmed}, rodape=${reported.baseboard.confirmed}, extras=${reported.custom.confirmed}`;
  const collection = reportCollectionSummary(session, steps);
  const lines = collection.text ? [collection.text, ''] : [];
  const verificationTitles = new Map((steps || []).map((step) => [step.id, step.title]));
  const verificationNotes = evaluation.pendencies.map((p) => {
    const firstId = p.inputIds[0];
    const title = p.inputIds.length === 1 && firstId ? verificationTitles.get(firstId) : null;
    return title ? `${title} — ${p.message}` : p.message;
  });
  const advisoryNotes = (evaluation.advisories || []).map((a) => {
    const firstId = a.inputIds[0];
    const title = a.inputIds.length === 1 && firstId ? verificationTitles.get(firstId) : null;
    return title ? `${title} — ${a.message}` : a.message;
  });
  lines.push(
    t('report.title', loc),
    `Obra: ${session.workName || 'Avulso'} · ${project.locationKind === 'work' ? 'Coleta geral do imóvel' : 'Cômodo'}: ${session.roomName || '—'} · Projeto: ${project.projectName}`,
    `Objetivo: ${project.objective}`,
    ...(project.projectId !== 'whole'
      ? [
          `Forro: ${project.ceiling}`,
          `Notas do projeto: ${project.notes || '—'}`,
          ...interventionReportLines(activeSurveyProject(rawSession), rawSession.measures, {
            fabricationApproved: Boolean(evaluation.publication.fabricationReady),
          }),
          ...project.warnings.map((w) => `CONFERIR: ${w}`),
        ]
      : []),
    `${t('report.session', loc)}: ${session.id}`,
    `${t('report.date', loc)}: ${formatReportDateDisplay(session.createdAt, loc)}`,
    `${t('report.surveyor', loc)}: ${session.surveyorName || t('report.surveyorUnknown', loc)}`,
    formatSurveyDocumentHeader(rawSession, {
      technicallyVerified: Boolean(evaluation.publication.verified),
      fabricationReady: Boolean(evaluation.publication.fabricationReady),
    }),
    ...(() => {
      const blocks = [];
      const niche = formatNicheReport(session);
      if (niche) blocks.push(niche);
      const sharedContextLines = [
        ...formatDoorLeafSweepLines(session),
        ...formatSoffitCornerLines(session),
      ];
      if (isFocusedProject(session)) {
        blocks.push(
          ...sharedContextLines.map((line) => `${line} [contexto compartilhado do cômodo]`)
        );
      } else {
        blocks.push(...sharedContextLines);
      }
      return blocks.length ? ['', ...blocks] : [];
    })(),
    `Revisão de avaliação: ${evaluation.revisionId}`,
    `Publicação: ${evaluation.publication.labels.join(' · ')}`,
    evaluation.pendencies.length
      ? `Pendências de verificação: ${verificationNotes.join(' | ')}`
      : 'Pendências obrigatórias de verificação: nenhuma',
    ...(advisoryNotes.length
      ? [`Alertas informativos (opcionais): ${advisoryNotes.join(' | ')}`]
      : []),
    `${t('report.description', loc)}: ${session.basicDescription}`,
    `${t('report.profile', loc)}: ${tProfileLabel(scope.profileId, scope.profileId, loc)}`,
    `${t('report.modulesActive', loc)}: ${modList}`,
    qtyLine,
    t('report.convention', loc),
    t('report.faces', loc),
    t('report.noteEvidence', loc),
    '',
    unitLegend(s),
    settingsTooltip(s),
    '',
    s.conventionsNote,
    ''
  );
  const proLines = proSequenceReportLines(session, s);
  if (projectSteps(session) && proLines.length)
    lines.push('Referências compartilhadas do local (fora das medidas específicas deste projeto):');
  if (proLines.length) lines.push(...proLines, '');
  lines.push(t('report.section.measures', loc), '');

  const measureSteps = (steps || []).filter((step) => step.kind === 'measure');
  if (measureSteps.length === 0) {
    lines.push(t('report.noMeasures', loc));
  }

  for (const stepRaw of measureSteps) {
    const step = localizeGuideStep(stepRaw, loc);
    const m = session.measures?.[step.id];
    const role = getMeasureRole(step.id);
    const title =
      m?.customLabel && String(m.customLabel).trim() ? String(m.customLabel).trim() : step.title;
    const resolved = resolveCanonicalMeasurement(session, step.id, stepRaw);
    const collectionStatus = resolved.statuses.collection_status;
    if (collectionStatus === 'not_collected' || collectionStatus === 'not_applicable') {
      const reason = stepRaw.dispensed && stepRaw.reason ? ` — ${stepRaw.reason}` : '';
      lines.push(`- ${title}: ${resolved.consolidatedStatus.labelPtBr}${reason}`);
      if (m?.notes) lines.push(`  ${t('report.notes', loc)}: ${m.notes}`);
      continue;
    }
    if (!m) {
      lines.push(`- ${title}: ${resolved.consolidatedStatus.labelPtBr}`);
      continue;
    }
    if (m.status === 'unmeasured') {
      lines.push(
        `- ${title}: NÃO MEDIDO — ${m.unmeasuredReason || ''}. Evidência: ${m.evidenceRef || (m.attachments || []).map((a) => a.id + ' · ' + a.fileName).join('; ')}`
      );
      continue;
    }
    if (m.notApplicable || m.status === 'absent') {
      lines.push(`- ${title}: ${resolved.consolidatedStatus.labelPtBr}`);
      if (m.notes) lines.push(`  ${t('report.notes', loc)}: ${m.notes}`);
      continue;
    }
    if (m.measureLater || m.status === 'later') {
      lines.push(`- ${title}: ${t('report.later', loc)}`);
      if (m.notes) lines.push(`  ${t('report.notes', loc)}: ${m.notes}`);
      continue;
    }
    if (
      !m.needsRecollect &&
      m.status === 'ok' &&
      typeof m.pointFunction === 'string' &&
      m.pointFunction.trim()
    ) {
      const fnVal =
        m.pointFunction === 'unidentified' ? 'Função não identificada' : m.pointFunction.trim();
      lines.push(`- ${title}: ${fnVal} (informação qualitativa confirmada)`);
      if (m.notes) lines.push(`  ${t('report.notes', loc)}: ${m.notes}`);
      continue;
    }
    if (m.needsRecollect || m.status === 'recollect') {
      const band =
        m.minMm != null && m.maxMm != null
          ? ` ${t('report.interval', loc)} ${formatLinear(m.minMm, s)} – ${formatLinear(m.maxMm, s)}`
          : '';
      const recolLabel =
        resolved.applicability.classification === 'optional'
          ? resolved.consolidatedStatus.labelPtBr
          : t('report.recollect', loc);
      lines.push(`- ${title}: ${recolLabel}${band}`);
      const geoRole = /** @type {import('./validationEngine.js').GeometricRole} */ (
        m.geometricRole || geometricRoleForMeasureId(step.id)
      );
      const cons = conservativeReferenceMm(m, geoRole);
      if (cons.kind === 'max_observed') {
        lines.push(
          `  Papel geométrico: obstáculo · máximo observado ${fmtPtDec(cons.valueMm, loc)} mm (não usar o mínimo). Confirme a recoleta antes de usar esta cota.`
        );
      } else if (cons.kind === 'max_magnitude') {
        lines.push(
          `  Papel geométrico: desvio geométrico · maior magnitude observada = ${fmtPtDec(cons.valueMm, loc)} mm.`
        );
      }
    } else if (m.asBuiltMm == null) {
      lines.push(`- ${title}: ${t('report.notCollected', loc)}`);
    } else {
      const faceTag =
        m.face === 'int'
          ? t('report.faceInt', loc)
          : m.face === 'ext'
            ? t('report.faceExt', loc)
            : '';
      lines.push(`- ${title}${faceTag}`);
      if (m.customLabel) {
        lines.push(
          `  ${t('report.value', loc)}: ${formatLinear(m.asBuiltMm, { ...s, preserveSubMm: true })} ${t('report.customValue', loc)}`
        );
      } else if (isPlumbDeviationMeasureId(step.id)) {
        const dirInfo = formatPlumbDirectionInfo(m.plumbDirection, m.asBuiltMm, loc);
        lines.push(
          `  ${formatLabeledMeasure(step.id, m.asBuiltMm, { ...s, preserveSubMm: true }, { face: m.face })} · ${dirInfo.signedText} (${dirInfo.labelPtBr})`
        );
      } else {
        lines.push(
          `  ${formatLabeledMeasure(step.id, m.asBuiltMm, { ...s, preserveSubMm: true }, { face: m.face })}`
        );
      }
      lines.push(`  ${formatTripleStats(m, { ...s, preserveSubMm: true })}`);
      {
        const geoRole = /** @type {import('./validationEngine.js').GeometricRole} */ (
          m.geometricRole || geometricRoleForMeasureId(step.id)
        );
        const cons = conservativeReferenceMm(m, geoRole);
        if (cons.kind === 'max_observed') {
          lines.push(
            `  Papel geométrico: obstáculo · referência conservadora de ocupação = máximo observado ${fmtPtDec(cons.valueMm, loc)} mm (não usar o mínimo).`
          );
        } else if (cons.kind === 'max_magnitude') {
          const dirTag = isPlumbDeviationMeasureId(step.id)
            ? ` · ${formatPlumbDirectionInfo(m.plumbDirection, cons.valueMm, loc).signedText} (${formatPlumbDirectionInfo(m.plumbDirection, cons.valueMm, loc).shortPtBr})`
            : '';
          lines.push(
            `  Papel geométrico: desvio geométrico · maior magnitude observada = ${fmtPtDec(cons.valueMm, loc)} mm${dirTag} (não usar o mínimo).`
          );
        } else if (cons.kind === 'min_observed') {
          lines.push(
            `  Papel geométrico: vão livre · mínimo observado ${fmtPtDec(cons.valueMm, loc)} mm (não garante sólido alinhado).`
          );
        }
      }
      if (m.spreadAccepted) {
        const ex = m.spreadException;
        lines.push(
          `  EXCEÇÃO (regra de repetição permanece fail, não pass): amplitude ${fmtPtDec(m.spreadMm, loc)} mm. Motivo: ${ex?.reason || '—'}. Responsável: ${ex?.responsible || '—'}. Finalidade: ${ex?.purpose || '—'}. Restrição: ${ex?.remainingRestriction || 'não aprova fabricação'}.`
        );
      }
      if (role.fromNPA && s.heightsFromNPA) {
        lines.push(`  ${t('report.verticalRef', loc)}`);
      }
      const instLabel = instrumentLabel(m.instrument, loc);
      if (instLabel) lines.push(`  ${t('report.instrument', loc)}: ${instLabel}`);
    }
    if (m.notes) lines.push(`  ${t('report.notes', loc)}: ${m.notes}`);
  }

  lines.push('', t('report.section.elements', loc), '');
  const groups = listFilledElementGroups(session.measures || {}, s, groupOpts(session, steps));
  if (groups.length === 0) {
    lines.push(t('report.noElements', loc));
  } else {
    for (const g of groups) {
      lines.push(`${g.label}: ${g.compact}`);
      for (const lab of g.labeled) lines.push(`  · ${lab}`);
      lines.push(`  ${g.legend}`);
      if (g.frontNote) lines.push(`  ${t('report.orientation', loc)}: ${g.frontNote}`);
      if (Array.isArray(g.derivedLines) && g.derivedLines.length) {
        for (const dl of g.derivedLines) lines.push(`  → ${dl}`);
      }
    }
  }

  lines.push('', t('report.section.openingSquare', loc), '');
  const openingProofs = listOpeningSquareProofs(session);
  if (!openingProofs.length) {
    lines.push(t('report.openingSquare.none', loc));
  } else {
    for (const row of openingProofs) {
      const d1 = row.d1Mm != null ? formatLinear(row.d1Mm, s) : '—';
      const d2 = row.d2Mm != null ? formatLinear(row.d2Mm, s) : '—';
      let verdict =
        row.geometryStatus === 'insufficient_data'
          ? 'verificação incompleta (pontos/plano não confirmados; hipótese retangular)'
          : t('report.openingSquare.partial', loc);
      if (row.geometryStatus === 'pass' && row.squareOk === true) verdict = 'OK';
      else if (row.geometryStatus === 'fail' || row.squareOk === false) {
        verdict = `${t('report.openingSquare.out', loc)} (Δ ${formatLinear(row.spreadMm ?? 0, s)}; limite ${formatLinear(OPENING_DIAGONAL_SPREAD_MM, s)})`;
      }
      lines.push(`- ${row.title}: D1 ${d1} · D2 ${d2} · ${verdict}`);
    }
  }

  // Rodapé: derivados de marcenaria se grupo não listou (parcial) ou multi-trecho
  const focusedReport = isFocusedProject(session);
  const bbHints = focusedReport
    ? { lines: [] }
    : deriveBaseboardCabinetryHints(session.measures || {});
  const baseboardOn = !focusedReport && Boolean(scope.modules?.baseboard);
  const hasBbGroup = groups.some((g) => String(g.id || '').startsWith('baseboard'));
  if (baseboardOn && bbHints.lines.length && !hasBbGroup) {
    lines.push('', '--- Rodapé (marcenaria) ---', '');
    for (const dl of bbHints.lines) lines.push(`- ${dl}`);
  }

  lines.push('', '--- Inclinações de pé-direito ---', '');
  const slopes = focusedReport ? [] : normalizeSessionSlopes(session.slopes).slopes;
  if (slopes.length === 0) {
    lines.push('(nenhuma)');
  } else {
    for (const sl of slopes) {
      lines.push(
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
        ),
        ''
      );
    }
  }

  // Desnível de piso e desaprumo: módulo desligado não esconde dados existentes.
  const semantic = existingSemanticSections(session);
  lines.push('', '--- Desnível de piso (pares h1/h2/L · NBR 9050) ---', '');
  if (focusedReport) {
    lines.push('(não aplicável ao escopo de projeto focado)');
  } else if (!scope.modules.floor_levelness) {
    const floorExisting = Object.keys(session.measures || {}).filter((id) =>
      /floor_pair|floor_level/.test(id)
    );
    if (floorExisting.length)
      lines.push(
        '(módulo Desnível de piso desligado — dados existentes continuam abaixo, situação: verificação incompleta se faltar par)'
      );
    else lines.push('(módulo Desnível de piso desligado neste escopo; nenhum par registrado)');
  }
  if (
    !focusedReport &&
    (scope.modules.floor_levelness ||
      Object.keys(session.measures || {}).some((id) => /floor_pair|floor_level/.test(id)))
  ) {
    const floorQty = clampQty(q.floor_pair ?? 1, COUNTABLE_KINDS.floor_pair?.max || MAX_INSTANCE);
    const floors = listFloorLevelResults(session.measures || {}, floorQty).filter(
      (r) => r.complete
    );
    if (floors.length === 0) {
      lines.push('(nenhum par de piso completo — colete h1, h2 e L no módulo Desnível de piso)');
    } else {
      for (const row of floors) {
        lines.push(
          formatFloorLevelReport(row.result, {
            point1Label: `Par ${row.n} · ponto A`,
            point2Label: `ponto B`,
          }),
          ''
        );
      }
    }
  }

  lines.push('', '--- Desnível de parede / desaprumo (Δz/H) ---', '');
  {
    const plumbQty = clampQty(q.wall_plumb ?? 1, COUNTABLE_KINDS.wall_plumb?.max || MAX_INSTANCE);
    const activeProjId = isFocusedProject(session) ? activeSurveyProject(session).id : null;
    const plumbs = listWallPlumbResults(session.measures || {}, plumbQty, {
      session,
      activeProjectId: activeProjId,
    }).filter((r) => r.complete);
    const hasProPlumb = plumbs.some((r) => r.source === 'pro' || r.source === 'target');
    if (
      semantic.plumb.existing.length &&
      !scope.modules.wall_plumb &&
      !hasProPlumb &&
      !activeProjId
    ) {
      lines.push(
        '(módulo Desnível de parede desligado — desaprumo registrado permanece visível; verificação incompleta se faltar direção/altura-base)'
      );
    }
    if (!scope.modules.wall_plumb && !hasProPlumb && !semantic.plumb.existing.length) {
      lines.push('(módulo Desnível de parede desligado neste escopo; nenhum desaprumo registrado)');
    } else if (plumbs.length === 0 && !semantic.plumb.existing.length) {
      lines.push('(nenhum desaprumo completo — colete Δz e H no módulo Desnível de parede)');
    } else if (plumbs.length === 0 && semantic.plumb.existing.length) {
      for (const row of semantic.plumb.existing) {
        const sitPt =
          row.situation === 'recorded'
            ? 'registrada'
            : row.situation === 'incomplete_verification'
              ? 'verificação incompleta'
              : row.situation;
        const entry = session.measures?.[row.id];
        const dirInfo = formatPlumbDirectionInfo(entry?.plumbDirection, row.asBuiltMm, loc);
        const stepTitle = (steps || []).find((st) => st.id === row.id)?.title || row.id;
        lines.push(
          `- ${stepTitle} (${row.id}): ${dirInfo.signedText} · ${dirInfo.labelPtBr} · situação ${sitPt}`
        );
      }
    } else {
      for (const row of plumbs) {
        lines.push(
          formatWallPlumbReport(row.result, {
            wallLabel:
              row.source === 'pro'
                ? `Parede ${row.n}`
                : row.source === 'target'
                  ? activeSurveyProject(session).name || `Alvo ${row.n}`
                  : `Pano ${row.n}`,
            direction: row.direction,
            directionNote: row.notes || undefined,
          }),
          ''
        );
      }
    }
  }

  // F4 — Zonas de projeto
  lines.push('', '--- Zonas de projeto ---', '');
  const zones = executablePlanningZones(session, session.planningZones);
  if (zones.length === 0) {
    lines.push('(nenhuma)');
  } else {
    const fmtMm = (mm) => (mm == null ? '—' : formatLinear(mm, s));
    for (const z of zones) {
      const fit = computeZoneFit(session, z);
      lines.push(formatZoneReport(z, fit, fmtMm), '');
    }
  }

  const derivation = projectDerivationStatus(session);
  lines.push('', '--- Parâmetros de projeto (não são as-built) ---', '');
  lines.push(
    `Chapa: ${derivation.materialThicknessMm ?? 'não definida'} mm${derivation.thicknessNeedsReview ? ' — conferência contextual (não convertida silenciosamente)' : ''}`
  );
  lines.push(
    derivation.clearanceDefined
      ? `Folga global: definida como ${derivation.clearanceMm} mm`
      : 'Folga global: não definida (zero deliberado é distinto de ausência)'
  );
  if (session.finishedFloorThicknessMm != null) {
    lines.push(
      `Espessura de piso registrada: ${session.finishedFloorThicknessMm} mm — característica do existente; não descontada de alturas medidas do piso acabado.`
    );
  }

  const sinkText = focusedReport
    ? ''
    : sinkAssembliesReportText(session, (mm) =>
        formatLinear(mm, { ...s, applyPrecision: false, preserveSubMm: true })
      );
  if (sinkText) lines.push('', '--- Conjuntos de pia · ficha detalhada ---', sinkText);
  return lines.join('\n');
}

/**
 * Consolida rodapés medidos de todas as origens (`proSequence`, alvos `target_*::baseboard_*` e catálogo `baseboard_N_*`),
 * usando a referência conservadora por papel geométrico (`obstacle_extent` → máximo observado).
 * @param {import('./session.js').Session} session
 * @param {string|null} [activeProjectId]
 */
function listAllWallBaseboards(session, activeProjectId = null) {
  /** @type {Array<{ tag: string, source: 'pro'|'target'|'catalog', heightMm: number|null, projectionMm: number|null, startMm: number|null, endMm: number|null }>} */
  const out = [];
  const focused = Boolean(activeProjectId && activeProjectId !== 'whole');
  if (!focused) {
    for (const row of listProWallBaseboards(session)) {
      out.push({
        tag: `pro_wall_${row.n}`,
        source: 'pro',
        heightMm: row.heightMm ?? null,
        projectionMm: row.projectionMm ?? null,
        startMm: row.startMm ?? null,
        endMm: row.endMm ?? null,
      });
    }
  }
  const measures = session?.measures || {};
  const activeObs = (entry, id) => {
    if (!entry || entry.notApplicable || entry.status === 'absent' || entry.status === 'unmeasured')
      return null;
    const eff = effectiveSafeMm(entry, id);
    if (eff != null) return eff;
    return typeof entry.asBuiltMm === 'number' && Number.isFinite(entry.asBuiltMm)
      ? entry.asBuiltMm
      : null;
  };
  if (focused) {
    const targetPrefixes = new Set();
    for (const key of Object.keys(measures)) {
      const tm = key.match(/^target_([A-Za-z0-9_-]+)(::|_)baseboard_(?:height|depth)$/);
      if (!tm) continue;
      if (tm[1] !== activeProjectId) continue;
      targetPrefixes.add(`target_${tm[1]}${tm[2]}`);
    }
    let tIdx = 0;
    for (const pref of [...targetPrefixes].sort()) {
      const hId = `${pref}baseboard_height`;
      const dId = `${pref}baseboard_depth`;
      const h = activeObs(measures[hId], hId);
      const d = activeObs(measures[dId], dId);
      if (h == null && d == null) continue;
      tIdx += 1;
      out.push({
        tag: `target_baseboard_${tIdx}`,
        source: 'target',
        heightMm: h,
        projectionMm: d,
        startMm: null,
        endMm: null,
      });
    }
    return out;
  }
  const catOrders = new Set();
  for (const key of Object.keys(measures)) {
    const cm = key.match(/^baseboard_(\d+)_(?:height|thickness)$/);
    if (cm) catOrders.add(Number(cm[1]));
  }
  for (const n of [...catOrders].sort((a, b) => a - b)) {
    const hId = `baseboard_${n}_height`;
    const tId = `baseboard_${n}_thickness`;
    const h = activeObs(measures[hId], hId);
    const d = activeObs(measures[tId], tId);
    if (h == null && d == null) continue;
    out.push({
      tag: `baseboard_${n}`,
      source: 'catalog',
      heightMm: h,
      projectionMm: d,
      startMm: null,
      endMm: null,
    });
  }
  return out;
}

/**
 * Lista de corte (texto) a partir das zonas de projeto (F5).
 * @param {import('./session.js').Session} session
 * @param {import('./planningZones.js').PlanningZone[]|null|undefined} [zones]
 * @param {{ materialThicknessMm?: number, edgeBandMm?: number, clearanceMm?: number }} [opts]
 * @returns {string}
 */
export function exportCutListText(session, zones, opts = {}) {
  const rawSession = session;
  session = publicationSession(session);
  const s = settingsOf(session);
  const fmtMm = (mm) => formatLinear(mm, { ...s, applyPrecision: false, preserveSubMm: true });
  const zoneList = executablePlanningZones(session, zones != null ? zones : session.planningZones);
  const cutList = buildCutList(session, zoneList, {
    materialThicknessMm: opts.materialThicknessMm ?? s.materialThicknessMm,
    edgeBandMm: opts.edgeBandMm ?? s.edgeBandMm,
    clearanceMm: opts.clearanceMm,
  });
  const restrictions = publicationRestrictionLines(session);
  return [
    ...exportFabricationHeaderLines(rawSession),
    '',
    formatCutListText(cutList, fmtMm),
    ...(restrictions.length ? ['', 'Restrições metrológicas e ressalvas:', ...restrictions] : []),
  ].join('\n');
}

/**
 * Fichas de instalação por zona (texto, F5).
 * @param {import('./session.js').Session} session
 * @param {import('./planningZones.js').PlanningZone[]|null|undefined} [zones]
 * @returns {string}
 */
export function exportInstallSheetsText(session, zones) {
  const rawSession = session;
  session = publicationSession(session);
  const s = settingsOf(session);
  const fmtMm = (mm) => (mm == null ? '—' : formatLinear(mm, s));
  const zoneList = executablePlanningZones(session, zones != null ? zones : session.planningZones);
  const restrictions = publicationRestrictionLines(session);
  return [
    ...exportFabricationHeaderLines(rawSession),
    '',
    formatInstallSheetText(session, zoneList, fmtMm),
    ...(restrictions.length ? ['', 'Restrições metrológicas e ressalvas:', ...restrictions] : []),
  ].join('\n');
}

/**
 * Célula CSV: aspas/quebras + prefixo contra fórmula Excel (`=`, `+`, `-`, `@`).
 * @param {unknown} value
 * @returns {string}
 */
export function escapeCsvCell(value) {
  let t = String(value ?? '');
  if (/^[\t\r\n ]*[=+\-@]|^[\t\r\n]/.test(t)) t = `'${t}`;
  if (/[",\n\r]/.test(t)) return `"${t.replace(/"/g, '""')}"`;
  return t;
}

/**
 * CSV de medidas do escopo (Excel / planilha). Valores canônicos em mm.
 * @param {import('./session.js').Session} session
 * @param {import('./guide.js').GuideStep[]} steps
 * @returns {string}
 */
export function exportMeasuresCsv(session, steps) {
  session = publicationSession(session);
  const resolvedSteps = projectSteps(session) || steps;
  const s = settingsOf(session);
  const measureSteps =
    Array.isArray(resolvedSteps) && resolvedSteps.length > 0
      ? resolvedSteps.filter((step) => !step.kind || step.kind === 'measure')
      : Object.keys(session.measures || {}).map((id) => ({
          id,
          kind: /** @type {const} */ ('measure'),
          title: id,
        }));
  const esc = escapeCsvCell;
  const header = [
    'id',
    'title',
    'status',
    'design_mm',
    'as_built_mm',
    'delta_mm',
    'mean_mm_statistical',
    'median_mm_statistical',
    'safe_mm',
    'min_mm',
    'max_mm',
    'spread_mm',
    'face',
    'instrument',
    'notes',
    'not_applicable',
    'needs_recollect',
    'spread_accepted',
    'unmeasured_reason',
    'evidence_ref',
    'evidence_ids',
    'work_name',
    'location_name',
    'project_id',
    'project_name',
    'project_objective',
    'geometric_role',
    'conservative_reference_kind',
    'conservative_reference_mm',
    'qualitative_value',
    'std_dev_mm',
    'expanded_uncertainty_mm',
    'collection_status',
    'metrological_status',
    'conformity_status',
    'technical_review_status',
    'purpose_aptitude_status',
    'consolidated_label',
    'plumb_direction',
    'plumb_effective_height_mm',
    'applicability_class',
    'rule_version',
  ];
  const lines = [header.join(',')];
  const designTol = s.designToleranceMm ?? 5;
  const projCtx = projectReportContext(session);
  for (const step of measureSteps) {
    const e = session.measures?.[step.id];
    const rm = resolveCanonicalMeasurement(session, step.id, step);
    const delta = computeDesignDelta(e, designTol);
    const status = exportedMeasureStatus(rm, e);
    const title =
      e && typeof e.customLabel === 'string' && e.customLabel.trim()
        ? e.customLabel.trim()
        : step.title || step.id;
    const safeCsvMm = effectiveSafeMm(e, step.id);
    const isUncollectedCsv =
      rm.statuses.collection_status === 'not_collected' ||
      rm.statuses.collection_status === 'not_applicable';
    const csvNotes = [
      e?.notes || '',
      e?.alertAcknowledgedAt
        ? `[alerta reconhecido em ${e.alertAcknowledgedAt}${e.alertAcknowledgedNote ? `: ${e.alertAcknowledgedNote}` : ''}]`
        : '',
    ]
      .filter(Boolean)
      .join(' · ');
    lines.push(
      [
        esc(step.id),
        esc(title),
        esc(status),
        delta.designMm != null ? String(delta.designMm) : '',
        e?.asBuiltMm != null ? String(e.asBuiltMm) : '',
        delta.deltaMm != null ? String(delta.deltaMm) : '',
        e?.meanMm != null ? String(e.meanMm) : '',
        e?.medianMm != null ? String(e.medianMm) : '',
        safeCsvMm != null ? String(safeCsvMm) : '',
        e?.minMm != null ? String(e.minMm) : '',
        e?.maxMm != null ? String(e.maxMm) : '',
        e?.spreadMm != null ? String(e.spreadMm) : '',
        esc(e?.face || ''),
        esc(isUncollectedCsv ? '' : e?.instrument || ''),
        esc(csvNotes),
        rm.statuses.collection_status === 'not_applicable' ? '1' : '0',
        e?.needsRecollect ? '1' : '0',
        e?.spreadAccepted ? '1' : '0',
        esc(e?.unmeasuredReason || ''),
        esc(e?.evidenceRef || ''),
        esc((rm.evidenceIds || []).join('; ')),
        ...[
          session.workName || '',
          session.roomName || '',
          projCtx.projectId,
          projCtx.projectName,
          projCtx.objective,
        ].map(esc),
        esc(rm.geometricRole),
        esc(rm.conservative.kind),
        rm.conservative.valueMm != null ? String(rm.conservative.valueMm) : '',
        esc(rm.representative.qualitativeValue || ''),
        rm.statistics.stdDevMm != null ? String(rm.statistics.stdDevMm) : '',
        rm.uncertainty.combinedUncertaintyMm != null
          ? String(rm.uncertainty.combinedUncertaintyMm)
          : '',
        esc(rm.statuses.collection_status),
        esc(rm.statuses.metrological_status),
        esc(rm.statuses.conformity_status),
        esc(rm.statuses.technical_review_status),
        esc(rm.statuses.purpose_aptitude_status),
        esc(rm.consolidatedStatus.labelPtBr),
        esc(e?.plumbDirection || ''),
        rm.observations.plumbBaseHeightMm != null ? String(rm.observations.plumbBaseHeightMm) : '',
        esc(rm.applicability.classification || ''),
        esc(rm.ruleVersion),
      ].join(',')
    );
  }
  const cleanMeta = (v) =>
    String(v ?? '')
      .replace(/[\r\n]+/g, ' ')
      .replace(/,/g, ';')
      .replace(/"/g, "'")
      .trim();
  const padCols = ','.repeat(Math.max(0, header.length - 1));
  const pushCommentRow = (text) => lines.push(`# ${text}${padCols}`);
  pushCommentRow(`session_id=${cleanMeta(session.id)}`);
  pushCommentRow(`profile=${cleanMeta(normalizeSurveyScope(session.surveyScope).profileId)}`);
  pushCommentRow(`survey_type=${cleanMeta(session.surveyType || '')}`);
  pushCommentRow(`survey_revision=${cleanMeta(session.surveyRevision ?? 1)}`);
  pushCommentRow('canonical_rule_version=nt-2026.11');
  pushCommentRow(cleanMeta(unitLegend(s)));
  return lines.join('\n');
}

/**
 * Export orientado a CAD/BIM: valores em mm (ou exportUnit), CSV-like + JSON header.
 * @param {import('./session.js').Session} session
 * @param {import('./guide.js').GuideStep[]} steps
 * @returns {string}
 */
export function exportCadBimText(session, steps) {
  const rawSession = session;
  session = publicationSession(session);
  steps = projectSteps(session) || steps;
  const s = settingsOf(session);
  const unit = s.exportUnit || 'mm';
  const cleanLine = (v) => String(v ?? '').replace(/[\r\n]+/g, ' / ');
  const cleanField = (v) => cleanLine(v).replace(/\|/g, '/');
  const fabGate = evaluateFabricationReadiness(rawSession);
  const restrictions = publicationRestrictionLines(session);
  const lines = [
    '# ASBUILDO CAD/BIM export',
    `# work=${cleanLine(session.workName || 'Avulso')}; location=${cleanLine(session.roomName || session.id)}; project=${cleanLine(projectReportContext(session).projectName)}; project_id=${cleanLine(projectReportContext(session).projectId)}; survey_revision=v${rawSession?.surveyRevision ?? 1}`,
    `# fabrication_status=${fabGate.aptForFabrication ? 'APPROVED_FOR_FABRICATION' : 'NOT_APT_FOR_FABRICATION'}; label=${cleanLine(fabGate.labelPtBr)}; blockers=${fabGate.blockers.length}`,
    ...restrictions.map((r) => `# restriction=${cleanLine(r)}`),
    `# ${cleanLine(unitLegend({ ...s, unit }))}`,
    `# canonical_storage=mm; display_unit=${cleanLine(s.unit)}; export_unit=${cleanLine(unit)}; precision_mm=${s.precisionMm}`,
    `# locale=${cleanLine(s.locale)}; object_order=${cleanLine(s.objectDimOrder)}; room_order=${cleanLine(s.roomDimOrder)}`,
    `# axes: X=${cleanLine(s.axisXLabel)}; Y=${cleanLine(s.axisYLabel)}; Z=${cleanLine(s.axisZLabel)}`,
    `# height_datum=${s.heightsFromNPA ? 'NPA' : 'custom'}`,
    `# session=${cleanLine(session.id)}; created=${cleanLine(session.createdAt)}`,
    '# format: id | label | role | axis | face | as_built_canonical | min | max | mean_statistical | safe | unit | notes',
    '# face: int=Lint/Cint (interno) | ext=Lext (externo) | empty=N/A',
    '',
  ];

  for (const step of steps || []) {
    if (step.kind !== 'measure') continue;
    const m = session.measures?.[step.id];
    const role = getMeasureRole(step.id);
    if (!m) continue;
    const face = m.face === 'int' || m.face === 'ext' ? m.face : '';
    const fmtEvidence = (mm) => {
      const value = fromMm(mm, unit);
      return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(6)));
    };
    const notes = cleanField(m.notes || '');
    const label = cleanField(m.customLabel || step.title);
    if (m.status === 'unmeasured') {
      lines.push(
        [
          step.id,
          label,
          role.role,
          role.axis || '',
          face,
          '',
          '',
          '',
          '',
          '',
          unit,
          cleanField(
            'NÃO MEDIDO: ' +
              (m.unmeasuredReason || '') +
              '; evidência: ' +
              (m.evidenceRef || (m.attachments || []).map((a) => a.id).join('; '))
          ),
        ].join(' | ')
      );
      continue;
    }
    if (m.notApplicable || m.status === 'absent') {
      lines.push(
        [
          step.id,
          label,
          role.role,
          role.axis || '',
          face,
          '',
          '',
          '',
          '',
          '',
          unit,
          'N/A absent',
        ].join(' | ')
      );
      continue;
    }
    if (m.measureLater || m.status === 'later') {
      lines.push(
        [
          step.id,
          label,
          role.role,
          role.axis || '',
          face,
          '',
          m.minMm != null ? fmtEvidence(m.minMm) : '',
          m.maxMm != null ? fmtEvidence(m.maxMm) : '',
          m.meanMm != null ? fmtEvidence(m.meanMm) : '',
          (() => {
            const effSafe = effectiveSafeMm(m, step.id);
            return effSafe != null ? fmtEvidence(effSafe) : '';
          })(),
          unit,
          notes ? `${notes}; LATER` : 'LATER',
        ].join(' | ')
      );
      continue;
    }
    if (
      !m.needsRecollect &&
      m.status === 'ok' &&
      typeof m.pointFunction === 'string' &&
      m.pointFunction.trim()
    ) {
      lines.push(
        [
          step.id,
          label,
          role.role,
          role.axis || '',
          face,
          '',
          '',
          '',
          '',
          '',
          unit,
          cleanField(
            notes ? `${notes}; QUALITATIVE=${m.pointFunction}` : `QUALITATIVE=${m.pointFunction}`
          ),
        ].join(' | ')
      );
      continue;
    }
    if (m.needsRecollect || m.status === 'recollect') {
      const rm = resolveCanonicalMeasurement(session, step.id, step);
      const recollectTag =
        rm.applicability.classification === 'optional' && !rm.applicability.stale
          ? 'OPTIONAL_RETAINED'
          : 'RECOLLECT';
      lines.push(
        [
          step.id,
          label,
          role.role,
          role.axis || '',
          face,
          '',
          m.minMm != null ? fmtEvidence(m.minMm) : '',
          m.maxMm != null ? fmtEvidence(m.maxMm) : '',
          m.meanMm != null ? fmtEvidence(m.meanMm) : '',
          (() => {
            const effSafe = effectiveSafeMm(m, step.id);
            return effSafe != null ? fmtEvidence(effSafe) : '';
          })(),
          unit,
          notes ? `${notes}; ${recollectTag}` : recollectTag,
        ].join(' | ')
      );
      continue;
    }
    if (m.asBuiltMm == null) {
      lines.push(
        [
          step.id,
          label,
          role.role,
          role.axis || '',
          face,
          '',
          '',
          '',
          '',
          '',
          unit,
          notes ? `${notes}; PENDING` : 'PENDING',
        ].join(' | ')
      );
      continue;
    }
    const effSafeOk = effectiveSafeMm(m, step.id);
    const isPlumbRow = isPlumbDeviationMeasureId(step.id);
    const plumbInfoCad = isPlumbRow
      ? formatPlumbDirectionInfo(m.plumbDirection, m.asBuiltMm, 'en-US')
      : null;
    const asBuiltCadStr =
      isPlumbRow && plumbInfoCad
        ? plumbInfoCad.direction === 'in'
          ? `+${fmtEvidence(Math.abs(m.asBuiltMm))}`
          : plumbInfoCad.direction === 'out'
            ? `-${fmtEvidence(Math.abs(m.asBuiltMm))}`
            : fmtEvidence(m.asBuiltMm)
        : fmtEvidence(m.asBuiltMm);
    const notesWithPlumb =
      isPlumbRow && plumbInfoCad
        ? cleanField(notes ? `${notes}; ${plumbInfoCad.cadTag}` : plumbInfoCad.cadTag)
        : notes;
    lines.push(
      [
        step.id,
        label,
        role.role,
        role.axis || '',
        face,
        asBuiltCadStr,
        m.minMm != null ? fmtEvidence(m.minMm) : '',
        m.maxMm != null ? fmtEvidence(m.maxMm) : '',
        m.meanMm != null ? fmtEvidence(m.meanMm) : '',
        effSafeOk != null ? fmtEvidence(effSafeOk) : '',
        unit,
        notesWithPlumb,
      ].join(' | ')
    );
  }

  lines.push('', '# element_boxes');
  const elemGroupsCad = listFilledElementGroups(
    session.measures || {},
    { ...s, unit },
    groupOpts(session, steps)
  );
  if (elemGroupsCad.length === 0) {
    lines.push('# (none)');
  } else {
    for (const g of elemGroupsCad) {
      lines.push(`# ${g.id}: ${g.compact} // ${g.labeled.join('; ')}`);
    }
  }

  const activeProjCad = isFocusedProject(session) ? activeSurveyProject(session).id : null;
  lines.push('', '# slopes_percent_degrees');
  const slopesCad = activeProjCad ? [] : normalizeSessionSlopes(session.slopes).slopes;
  if (slopesCad.length === 0) {
    lines.push('# (none)');
  } else {
    for (const sl of slopesCad) {
      lines.push(
        `# ${cleanLine(sl.point1Id)}->${cleanLine(sl.point2Id)}: delta_mm=${sl.deltaHMm}; i_percent=${sl.percent}; ratio=${sl.ratioLabel}; deg=${sl.degrees}; dir=${cleanLine(sl.directionNote || '')}`
      );
    }
  }

  const scopeCad = normalizeSurveyScope(session.surveyScope);
  const qCad = scopeCad.quantities || {};
  lines.push('', '# floor_levelness_pairs');
  const floorCadRows = activeProjCad
    ? []
    : listFloorLevelResults(
        session.measures || {},
        clampQty(qCad.floor_pair ?? 1, COUNTABLE_KINDS.floor_pair?.max || MAX_INSTANCE)
      ).filter((r) => r.complete && r.result?.ok);
  if (floorCadRows.length === 0) {
    lines.push('# (none)');
  } else {
    for (const row of floorCadRows) {
      const r = row.result;
      lines.push(
        `# pair_${row.n}: delta_mm=${r.deltaHMm}; i_percent=${r.percent}; ratio=${r.ratioLabel}; deg=${r.degrees}; abrupt=${r.abruptClass}`
      );
    }
  }
  lines.push('', '# wall_plumb_panels');
  const plumbCadRows = listWallPlumbResults(
    session.measures || {},
    clampQty(qCad.wall_plumb ?? 1, COUNTABLE_KINDS.wall_plumb?.max || MAX_INSTANCE),
    { session, activeProjectId: activeProjCad }
  ).filter(
    (r) =>
      r.recorded &&
      (scopeCad.modules.wall_plumb || r.source === 'pro' || r.source === 'target' || r.complete)
  );
  if (plumbCadRows.length === 0) {
    lines.push('# (none)');
  } else {
    for (const row of plumbCadRows) {
      const r = row.result;
      const tag =
        row.source === 'pro'
          ? `pro_wall_${row.n}`
          : row.source === 'target'
            ? `target_plumb_${row.n}`
            : `plumb_${row.n}`;
      const pDir = formatPlumbDirectionInfo(row.direction, row.deltaXMm, 'en-US');
      const signedStr =
        pDir.direction === 'in'
          ? `+${Math.abs(row.deltaXMm)}`
          : pDir.direction === 'out'
            ? `-${Math.abs(row.deltaXMm)}`
            : String(row.deltaXMm ?? '');
      lines.push(
        `# ${tag}: measure_id=${row.measureId || tag}; signed_delta_z_mm=${signedStr}; max_abs_mm=${row.maxMagnitudeMm ?? row.deltaXMm ?? ''}; direction=${pDir.direction} (${pDir.shortPtBr}); H_mm=${row.heightMm ?? ''}; mm_per_m=${r?.mmPerM ?? ''}; i_percent=${r?.percent ?? ''}`
      );
    }
  }

  lines.push('', '# wall_baseboards_pro');
  const allBaseboardsCad = listAllWallBaseboards(session, activeProjCad);
  if (allBaseboardsCad.length === 0) {
    lines.push('# (none)');
  } else {
    for (const row of allBaseboardsCad) {
      lines.push(
        `# ${row.tag}: height_mm=${row.heightMm ?? ''}; projection_mm=${row.projectionMm ?? ''}; start_mm=${row.startMm ?? ''}; end_mm=${row.endMm ?? ''}`
      );
    }
  }
  lines.push('', '# end_of_cad_bim');

  return lines.join('\n') + '\n';
}

const QUANTITY_TO_MODULE_MAP = Object.freeze({
  wall: 'core',
  width: 'core',
  door: 'door',
  window: 'window',
  pillar: 'pillar',
  beam: 'beam',
  ceiling_drop: 'ceiling_drop',
  cornice: 'finishes',
  threshold: 'finishes',
  baseboard: 'baseboard',
  floor_pair: 'floor_levelness',
  wall_plumb: 'wall_plumb',
  curtain: 'curtains',
  niche: 'niche',
  cabinet_run: 'cabinet_run',
  counter: 'counter',
  fridge: 'fridge',
  stove: 'stove',
  sink: 'sink_tank',
  appliance_column: 'appliance_column',
  washer: 'washer',
  hood: 'hood',
  ac_unit: 'ac_unit',
  shaft: 'shaft',
  railing: 'railing',
  stair: 'stair',
  shower_box: 'shower_box',
  table: 'table',
  rug: 'rug',
  outlet: 'mep',
  switch: 'mep',
  panel: 'mep',
  custom: 'extras',
});

function cleanScopeQuantitiesForExport(scope) {
  if (!scope || typeof scope !== 'object') return scope;
  const cleanedQuantities = { ...(scope.quantities || {}) };
  for (const key of Object.keys(cleanedQuantities)) {
    const modKey = QUANTITY_TO_MODULE_MAP[key];
    if (modKey && scope.modules && scope.modules[modKey] === false) {
      cleanedQuantities[key] = 0;
    }
  }
  return {
    ...scope,
    quantities: cleanedQuantities,
  };
}

/**
 * Export JSON estruturado (máquina + CAD).
 * @param {import('./session.js').Session} session
 * @param {import('./guide.js').GuideStep[]} steps
 * @returns {object}
 */
export function exportCadBimJson(session, steps) {
  const rawSession = session;
  session = publicationSession(session);
  steps = projectSteps(session) || steps;
  const s = settingsOf(session);
  const evaluation = evaluateSession(rawSession);
  const measures = {};
  for (const step of steps || []) {
    if (step.kind !== 'measure') continue;
    const rawM = rawSession?.measures?.[step.id];
    const m = session.measures?.[step.id];
    const rm = resolveCanonicalMeasurement(rawSession, step.id, step);
    const collectionFields = {
      status: exportedMeasureStatus(rm, m),
      collection_status: rm.statuses.collection_status,
      technical_review_status: rm.statuses.technical_review_status,
      applicability_class: rm.applicability.classification,
      consolidated_label: rm.consolidatedStatus.labelPtBr,
      not_applicable: rm.statuses.collection_status === 'not_applicable',
    };
    if (!m) {
      measures[step.id] = {
        title: step.title,
        catalog_title: step.title,
        ...collectionFields,
        instrument: rawM?.instrument ?? null,
        std_dev_mm: rm.statistics.stdDevMm ?? null,
        adoption_method: null,
        adoption_reason: null,
        as_built_mm: null,
        unit_storage: 'mm',
      };
      continue;
    }
    const role = getMeasureRole(step.id);
    const title =
      m.customLabel && String(m.customLabel).trim() ? String(m.customLabel).trim() : step.title;
    const delta = computeDesignDelta(m, s.designToleranceMm ?? 5);
    const isUncollectedJson =
      rm.statuses.collection_status === 'not_collected' ||
      rm.statuses.collection_status === 'not_applicable' ||
      m.status === 'later' ||
      m.status === 'absent' ||
      Boolean(m.notApplicable);
    const isPlumbStepJson = isPlumbDeviationMeasureId(step.id);
    const plumbEffHeightJson = isPlumbStepJson
      ? resolveEffectivePlumbSpanMm(m, { measureId: step.id, session })
      : null;
    measures[step.id] = {
      title,
      catalog_title: step.title,
      custom_label: m.customLabel || null,
      role: role.role,
      axis: role.axis,
      face: m.face === 'int' || m.face === 'ext' ? m.face : null,
      fromNPA: role.fromNPA && s.heightsFromNPA,
      unit_storage: 'mm',
      instrument: isUncollectedJson ? null : (m.instrument ?? rawM?.instrument ?? null),
      readings_mm: isUncollectedJson ? [null, null, null] : [m.reading1, m.reading2, m.reading3],
      design_mm: delta.designMm,
      as_built_mm: isUncollectedJson ? null : m.asBuiltMm,
      delta_mm: isUncollectedJson ? null : delta.deltaMm,
      design_delta_exceeds: isUncollectedJson ? false : delta.exceedsTolerance,
      mean_mm: isUncollectedJson ? null : m.meanMm,
      mean_mm_role: 'statistical_evidence',
      min_mm: isUncollectedJson ? null : m.minMm,
      max_mm: isUncollectedJson ? null : m.maxMm,
      median_mm: isUncollectedJson ? null : m.medianMm,
      std_dev_mm: isUncollectedJson ? null : (rm.statistics.stdDevMm ?? null),
      safe_mm: isUncollectedJson ? null : effectiveSafeMm(m, step.id),
      legacy_min_mm: isUncollectedJson ? null : m.safeMm,
      needs_recollect: m.needsRecollect,
      spread_accepted: Boolean(m.spreadAccepted),
      spread_exception: isUncollectedJson ? null : m.spreadException || null,
      alert_acknowledged: Boolean(m.alertAcknowledgedAt),
      alert_acknowledged_at: m.alertAcknowledgedAt || null,
      alert_acknowledged_note: m.alertAcknowledgedNote || null,
      repeat_rule_status: isUncollectedJson ? null : m.repeatRuleStatus || null,
      adoption_method: isUncollectedJson
        ? null
        : rm.representative.method !== 'unknown'
          ? rm.representative.method
          : m.adoptionMethod || null,
      adoption_reason: isUncollectedJson ? null : rm.representative.reason || null,
      adopted_value_mm: isUncollectedJson ? null : (m.adoptedValueMm ?? m.asBuiltMm),
      geometric_role: m.geometricRole || geometricRoleForMeasureId(step.id),
      conservative_reference: {
        ...conservativeReferenceMm(
          m,
          /** @type {import('./validationEngine.js').GeometricRole} */ (
            m.geometricRole || geometricRoleForMeasureId(step.id)
          )
        ),
        ...(!m.spreadAccepted && (m.needsRecollect || m.status === 'recollect')
          ? { usage: 'observation_only' }
          : {}),
      },
      uncertainty_status: m.uncertaintyStatus || 'not_evaluated',
      ...collectionFields,
      unmeasured_reason: m.unmeasuredReason || null,
      evidence_ref: m.evidenceRef || null,
      evidence: (m.attachments || []).map((a) => ({ id: a.id, fileName: a.fileName })),
      notes: m.notes || '',
      ...(!isUncollectedJson && typeof m.stationMm === 'number' && Number.isFinite(m.stationMm)
        ? { station_mm: m.stationMm, station_axis: step.station?.axis || null }
        : {}),
      ...(isPlumbStepJson && !isUncollectedJson
        ? {
            plumb_direction: m.plumbDirection || null,
            plumb_signed_mm: formatPlumbDirectionInfo(m.plumbDirection, m.asBuiltMm).signedMm,
            plumb_effective_height_mm: plumbEffHeightJson,
            plumb_position_x_mm:
              typeof m.plumbPositionXMm === 'number' && Number.isFinite(m.plumbPositionXMm)
                ? m.plumbPositionXMm
                : null,
            plumb_start_height_mm:
              typeof m.plumbStartHeightMm === 'number' && Number.isFinite(m.plumbStartHeightMm)
                ? m.plumbStartHeightMm
                : null,
            plumb_end_height_mm:
              typeof m.plumbEndHeightMm === 'number' && Number.isFinite(m.plumbEndHeightMm)
                ? m.plumbEndHeightMm
                : null,
          }
        : {}),
      ...(!isUncollectedJson && typeof m.pointFunction === 'string' && m.pointFunction.trim()
        ? { point_function: m.pointFunction }
        : {}),
      ...(step.resolvedRequirement
        ? {
            requirement: step.resolvedRequirement,
            requirement_reason: step.reason || '',
            requirement_stale: step.stale === true,
          }
        : {}),
      display: m.notApplicable
        ? 'AUSENTE / N/A'
        : m.asBuiltMm != null
          ? m.customLabel
            ? `${title}: ${formatLinear(m.asBuiltMm, { ...s, preserveSubMm: true })}`
            : formatLabeledMeasure(
                step.id,
                m.asBuiltMm,
                { ...s, preserveSubMm: true },
                { face: m.face }
              )
          : m.pointFunction
            ? m.pointFunction === 'unidentified'
              ? 'Função não identificada'
              : m.pointFunction
            : null,
    };
  }

  const scope = normalizeSurveyScope(session.surveyScope);
  const q = scope.quantities || {};
  const activeProjJson = isFocusedProject(session) ? activeSurveyProject(session).id : null;
  const floorPairs = activeProjJson
    ? []
    : listFloorLevelResults(
        session.measures || {},
        clampQty(q.floor_pair ?? 1, COUNTABLE_KINDS.floor_pair?.max || MAX_INSTANCE)
      )
        .filter((r) => r.complete && r.result?.ok)
        .map((row) => ({
          n: row.n,
          h1_mm: row.h1Mm,
          h2_mm: row.h2Mm,
          L_mm: row.lengthMm,
          delta_h_mm: row.result.deltaHMm,
          percent: row.result.percent,
          ratio: row.result.ratioLabel,
          degrees: row.result.degrees,
          abrupt_class: row.result.abruptClass,
          exceeds_transverse: row.result.exceedsTransverse,
          exceeds_longitudinal: row.result.exceedsLongitudinal,
        }));
  const wallPlumbs = listWallPlumbResults(
    session.measures || {},
    clampQty(q.wall_plumb ?? 1, COUNTABLE_KINDS.wall_plumb?.max || MAX_INSTANCE),
    { session, activeProjectId: activeProjJson }
  )
    .filter(
      (r) =>
        r.recorded &&
        (scope.modules.wall_plumb || r.source === 'pro' || r.source === 'target' || r.complete)
    )
    .map((row) => ({
      n: row.n,
      source: row.source || 'catalog',
      measure_id: row.measureId || null,
      complete: Boolean(row.complete && row.result?.ok),
      delta_x_mm: row.result ? row.result.deltaXMm : row.deltaXMm,
      signed_delta_z_mm: row.signedDeltaZMm ?? null,
      max_magnitude_mm: row.maxMagnitudeMm ?? row.deltaXMm ?? null,
      direction: row.direction || null,
      min_position: row.minPosition || null,
      position_x_mm: row.positionXMm ?? null,
      start_height_mm: row.startHeightMm ?? null,
      end_height_mm: row.endHeightMm ?? null,
      height_mm: row.heightMm ?? null,
      mm_per_m: row.result?.mmPerM ?? null,
      percent: row.result?.percent ?? null,
      ratio: row.result?.ratioLabel ?? null,
      degrees: row.result?.degrees ?? null,
      exceeds_mm_per_m: Boolean(row.result?.exceedsMmPerM),
      exceeds_abs: Boolean(row.result ? row.result.exceedsAbs : row.exceedsAbs),
      notes: row.notes || '',
    }));
  const wallBaseboards = listAllWallBaseboards(session, activeProjJson).map((row) => ({
    tag: row.tag,
    source: row.source,
    height_mm: row.heightMm,
    projection_mm: row.projectionMm,
    start_mm: row.startMm,
    end_mm: row.endMm,
  }));

  return {
    measureConflicts: stripEmbeddedMedia(
      Object.fromEntries(
        Object.entries(session.measureConflicts || {}).filter(([, conflict]) =>
          measureBelongsToActiveExportScope(session, conflict.measureId)
        )
      )
    ),
    ...(session.interventionFacts
      ? { intervention_checks: exportInterventionChecks(session.interventionFacts) }
      : {}),
    format: 'asbuildo-cad-bim-v1',
    geometry_scope: projectSteps(session) ? 'shared_location' : 'location',
    hierarchy: {
      workId: session.workId || null,
      workName: session.workName || '',
      roomId: session.id,
      roomName: session.roomName,
      ...projectReportContext(session),
    },
    spatial_elements: activeProjJson ? [] : exportSpatialElements(session),
    sink_assemblies: activeProjJson ? [] : exportSinkAssemblies(session),
    standards: [
      {
        id: 'mm-canonical',
        note: 'Armazenamento em mm. Não constitui declaração de conformidade ABNT/ISO.',
      },
    ],
    session_id: session.id,
    created_at: session.createdAt,
    description: session.basicDescription,
    settings: s,
    unit_legend: unitLegend(s),
    canonical_value_field: 'as_built_mm',
    statistical_value_fields: ['mean_mm', 'min_mm', 'max_mm', 'median_mm'],
    measures,
    element_groups: listFilledElementGroups(session.measures || {}, s, groupOpts(session, steps)),
    slopes: activeProjJson ? [] : normalizeSessionSlopes(session.slopes).slopes,
    floor_level_pairs: floorPairs,
    wall_plumbs: wallPlumbs,
    wall_baseboards: wallBaseboards,
    planning_zones: executablePlanningZones(session, session.planningZones).map((z) => {
      const fit = computeZoneFit(session, z);
      return {
        id: z.id,
        kind: z.kind,
        label: z.label,
        width_ids: z.widthIds,
        height_ids: z.heightIds,
        depth_ids: z.depthIds,
        plumb_ref: z.plumbRef,
        floor_pair_ref: z.floorPairRef,
        obstacle_ids: z.obstacleIds,
        clearances: z.clearances,
        notes: z.notes,
        fit: {
          controlling_width_mm: fit.controllingWidthMm,
          controlling_height_mm: fit.controllingHeightMm,
          controlling_depth_mm: fit.controllingDepthMm,
          width_spread_mm: fit.widthSpreadMm,
          plumb_loss_mm: fit.plumbLossMm,
          floor_shim_mm: fit.floorShimMm,
          recommended: fit.recommended,
          warnings: fit.warnings,
        },
      };
    }),
    survey_scope: cleanScopeQuantitiesForExport(scope),
    design_tolerance_mm: s.designToleranceMm ?? 5,
    opening_square_proofs: listOpeningSquareProofs(session).map((row) => ({
      type: row.type,
      n: Number(row.n),
      id: row.id,
      title: row.title,
      source: row.source,
      d1_mm: row.d1Mm,
      d2_mm: row.d2Mm,
      spread_mm: row.spreadMm,
      square_ok: row.squareOk,
      geometry_status: row.geometryStatus,
      hypothesis: row.hypothesis,
      threshold_mm: row.thresholdMm,
      d1_id: row.d1Id,
      d2_id: row.d2Id,
    })),
    validation: {
      revision_id: evaluation.revisionId,
      ruleset_id: evaluation.rulesetId,
      ruleset_version: evaluation.rulesetVersion,
      process: evaluation.process,
      publication: evaluation.publication,
      pendencies: evaluation.pendencies,
      advisories: evaluation.advisories,
      quantities_confirmed: Object.fromEntries(
        Object.entries(evaluation.quantities).map(([k, v]) => [k, v.confirmed])
      ),
      derivation: evaluation.derivation,
      rules: evaluation.rules,
      ...(session.previousFrozenRevision
        ? { previous_frozen_revision_id: session.previousFrozenRevision.id || null }
        : {}),
      ...(Array.isArray(session.documentRevisions) && session.documentRevisions.length
        ? {
            document_revisions: session.documentRevisions.map((rev) => ({
              id: rev?.id || null,
              survey_revision: rev?.surveyRevision ?? null,
              issued_at: rev?.issuedAt || null,
              reopened_at: rev?.reopenedAt || null,
              reason: rev?.reason || null,
            })),
          }
        : {}),
    },
    ...(() => {
      const diag = buildTechnicalDiagnostics(rawSession, steps);
      return {
        geometric_intelligence: diag.geometricIntelligence,
        technical_diagnostics: {
          rule_version: diag.ruleVersion,
          input_hash: diag.inputHash,
          counts_by_severity: diag.countsBySeverity,
          findings: diag.findings,
          ai_synthesis: diag.aiSynthesis,
        },
        technically_verified: Boolean(
          evaluation.publication?.verified ||
          (session.technicalVerification?.status === 'verified' &&
            (!session.fabricationApproval?.contentSignature ||
              session.fabricationApproval.contentSignature ===
                computeFabricationContentSignature(rawSession)))
        ),
        fabrication_ready: Boolean(diag.geometricIntelligence.readiness.aptForFabrication),
      };
    })(),
    pro_sequence: proSequenceForJson(session),
  };
}

/**
 * Geometria do Modo Profissional pro JSON estruturado — vértices +
 * comprimento/ângulo por parede é o suficiente pra qualquer CAD reconstruir
 * a planta fora do app (achado P2-5 da auditoria de UX: sem isto, só o
 * SVG do relatório ilustrado carregava essa geometria; nenhum export de
 * máquina tinha o dado). `null` quando não há nenhuma parede na sequência
 * (sessão não é do Modo Profissional).
 * @param {import('./session.js').Session} session
 * @returns {object|null}
 */
function proSequenceForJson(session) {
  const sequence = session.proSequence || [];
  const walls = sequence.filter((it) => it.kind === 'wall');
  if (!walls.length) return null;
  const walk = walkProSequence(session);
  // walk.openings (ProPositionedOpening) não carrega `order` — só o item
  // ORIGINAL em session.proSequence tem isso (mesmo cuidado de
  // proSequenceReportLines, acima).
  const walkOpeningsById = new Map(walk.openings.map((o) => [o.id, o]));
  const openingItems = sequence.filter((it) => it.kind === 'opening');
  const minX = walk.points.length ? Math.min(...walk.points.map((p) => p.x)) : 0;
  const minZ = walk.points.length ? Math.min(...walk.points.map((p) => p.y)) : 0;
  return {
    closed: walk.closed,
    perimeter_mm: walk.perimeterMm,
    area_mm2: walk.areaMm2,
    close_gap_mm: walk.closeGapMm,
    tolerance_mm: walk.toleranceMm,
    has_interior_gap: walk.hasInteriorGap,
    unpositioned_walls: walk.unpositionedWalls.map((wall) => ({
      id: wall.id,
      order: wall.order,
      length_mm: wall.mm,
      heading_deg: wall.heading,
      position_known: false,
      reason: 'preceding_wall_length_missing',
    })),
    vertices: walk.points,
    vertices_reference: {
      legacy: true,
      origin: 'route_start',
      coordinates: { x: 'plan X', y: 'plan Z; not vertical height' },
    },
    canonicalVertices: walk.points.map((p) => ({ x: p.x - minX, z: p.y - minZ })),
    coordinate_reference: {
      axis_convention: AXIS_CONVENTION,
      origin: walk.hasInteriorGap ? 'bottom_left_known_route_bounds' : 'bottom_left_room_bounds',
      complete: walk.missingWallCount === 0,
      origin_in_legacy_plan: { x: minX, y: minZ },
      wall_origin: 'interior_front_left_floor',
      wall_axes: { x: 'left_to_right', y: 'floor_up', z: 'finished_wall_toward_room' },
      spatial_elements_reference: 'same canonical plan origin and X/Z axes',
    },
    walls: walls.map((wall) => {
      const seg = walk.wallSegments.find((w) => w.id === wall.id);
      return {
        order: wall.order,
        length_mm: resolveMm(session, wall.lengthMeasureId),
        position_known: Boolean(seg && seg.positionKnown !== false),
        position_reason:
          seg && seg.positionKnown !== false
            ? null
            : 'wall_length_or_preceding_displacement_missing',
        interior_angle_deg: interiorAngleFromTurn(wall.turnDeg, wall.turnDirection),
        turn_deg: wall.turnDeg,
        turn_direction: wall.turnDirection,
      };
    }),
    openings: openingItems.map((item) => {
      const hostWall = walls.find((w) => w.id === item.hostWallId);
      const walkOp = walkOpeningsById.get(item.id);
      const current = proOpeningMeasurements(session, item, walkOp);
      return {
        type_id: item.typeId,
        order: item.order,
        host_wall_order: hostWall ? hostWall.order : null,
        offset_mm: current.offsetMm,
        offset_reference: `wall_front_left_to_${current.offsetAnchor}`,
        dims_mm: current.dimsMm,
        ...(current.source
          ? {
              geometry_source: current.source,
              source_key: current.sourceKey,
              wall_position_mm: current.wallPositionMm,
              component_geometry_reference: 'spatial_elements.volumes by itemId/sourceKey',
            }
          : {}),
      };
    }),
  };
}

/**
 * Pacote documental único (relatório + CSV + fotos amarradas + ofício).
 * Um arquivo de texto — sem dependência de zip.
 * @param {import('./session.js').Session} session
 * @param {import('./guide.js').GuideStep[]} steps
 * @returns {string}
 */
export function buildSurveyPackText(session, steps) {
  const rawSession = session;
  session = publicationSession(session);
  const trade = buildTradeCompleteness(session, steps);
  const interferences = listInterferences(session);
  const diag = buildTechnicalDiagnostics(rawSession, steps);
  const structuredInterferences =
    diag.geometricIntelligence?.electricalAndObstacles?.interferences || [];
  const openingProofs = listOpeningSquareProofs(session);
  const photos = (Array.isArray(session.widePhotos) ? session.widePhotos : []).filter(
    (p) => !p?.stepId || measureBelongsToActiveExportScope(session, p.stepId)
  );
  const photoLines = photos.length
    ? photos.map(
        (p) => `- ${p.id} · ${p.fileName || 'foto'} · ponto=${p.stepId || '(sem amarração)'}`
      )
    : ['- (nenhuma foto ampla)'];
  const roomInterLines = interferences.map(
    (row) =>
      `- ${row.title} · parede=${row.hostWallId || 'não amarrada'} · as-built=${row.asBuiltMm ?? '—'} mm · fotos=${row.photoCount}`
  );
  const structuredInterLines = structuredInterferences.map((inter) => {
    const sevLabel = DIAGNOSTIC_SEVERITY_LABELS[inter.severity] || inter.severity || 'Info';
    return `- [${sevLabel}] ${inter.descriptionPtBr}`;
  });
  const combinedInterLines = [...roomInterLines, ...structuredInterLines];
  const interLines = combinedInterLines.length
    ? combinedInterLines
    : ['- (nenhuma interferência registrada)'];
  const squareLines = openingProofs.length
    ? openingProofs.map((row) => {
        const verdict =
          row.geometryStatus === 'insufficient_data'
            ? `incompleto Δ=${row.spreadMm ?? '—'} mm`
            : row.squareOk === true
              ? 'OK'
              : row.squareOk === false
                ? `fora Δ=${row.spreadMm} mm`
                : 'incompleto';
        return `- ${row.title} · D1=${row.d1Mm ?? '—'} · D2=${row.d2Mm ?? '—'} · ${verdict}`;
      })
    : ['- (nenhuma prova de esquadro de vão)'];
  const tradeLines = trade.items.map((it) => {
    const presentation = collectionPresentation(it, it.ok ? 'ok' : 'pending');
    const mark = it.dispensed
      ? 'não aplicável'
      : it.ok
        ? 'ok'
        : !it.stepId && it.required === false
          ? 'referência a conferir'
          : {
              bonus: 'opcional',
              attention: 'recomendada',
              note: String(presentation.label || 'opcional').toLowerCase(),
              stale: 'desatualizada',
            }[presentation.kind] || 'falta';
    return `- [${mark}] ${it.title}`;
  });
  return [
    'ASBUILDO — PACOTE DO LEVANTAMENTO',
    formatSurveyDocumentHeader(rawSession),
    `Responsável: ${session.surveyorName || 'Não informado'}`,
    `Cômodo: ${session.roomName || session.basicDescription || session.id}`,
    `Completude de ofício: ${trade.summaryLine}`,
    '',
    '— Conferência de ofício —',
    ...tradeLines,
    '',
    '— Interferências —',
    ...interLines,
    '',
    '— Esquadro dos vãos —',
    ...squareLines,
    '',
    '— Fotos amplas —',
    ...photoLines,
    '',
    '— Relatório —',
    exportHumanReport(rawSession, steps),
    '',
    '— CSV —',
    exportMeasuresCsv(session, steps),
  ].join('\n');
}
export { isHorizontalFloorPlanDispensed, exportDxfR12, encodeAnsi1252Bytes } from './exportDxf.js';
export { buildIllustratedReportHtml } from './exportIllustratedReport.js';
export { instrumentLabel, formatReportDateDisplay } from './exportReportSupport.js';
