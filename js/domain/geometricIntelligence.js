// @ts-check
// @ts-nocheck
/**
 * Motor unificado de Inteligência Geométrica, Envelopes, Completude Ponderada e
 * Gate de Aptidão para Fabricação e Instalação (§9 a §21 da Nota Técnica).
 *
 * Princípios:
 * - Reutiliza `validationEngine`, `openingControl`, `plumb`, `rigidBody`, `coordinateAxes` e `wallFrame`.
 * - 100% determinístico, puro (zero DOM/rede/storage) e seguro contra dados ausentes (fail-safe).
 * - Nunca inventa profundidades, folgas, incertezas, trajetos embutidos ou esquadro não comprovado.
 */

import { stripEmbeddedMedia } from './mediaPolicy.js';
import { roundMm } from './consensus.js';
import { AXIS_CONVENTION } from './coordinateAxes.js';
import {
  activeSurveyProject,
  extractSessionProjectDocState,
  isFocusedProject,
  projectMeasureId,
  projectSteps,
  updateSurveyProject,
} from './surveyProjects.js';
import {
  BACK_DEPTH_PLACES,
  DEPTH_STATIONS,
  HEIGHT_STATIONS,
  LINING_HEIGHT_STATIONS,
  STONE_UNDERSIDE_STATIONS,
  WIDTH_STATIONS,
  criticalTreatmentSize,
  synthesizeProjectAxes,
} from './openingControl.js';
import { OPENING_DIAGONAL_SPREAD_MM, listFloorLevelResults } from './audit.js';
import { computeFabricationContentSignature } from './documentState.js';
import { planningZonesForActiveScope } from './planningZones.js';
import {
  computeWallPlumb,
  isPlumbDeviationMeasureId,
  resolveEffectivePlumbSpanMm,
  WALL_PLUMB_LIMIT_ABS_MM,
  WALL_PLUMB_LIMIT_MM_PER_M,
} from './plumb.js';
import { publishableMeasure, withPublicationMeasures } from './measureAvailability.js';
import {
  CANONICAL_MEASUREMENT_RULE_VERSION,
  evaluateRectangleDiagonalHypothesis,
  evaluateSession,
  resolveAllCanonicalMeasurements,
  resolveCanonicalMeasurement,
} from './validationEngine.js';
import {
  effectiveElectricalCount,
  electricalFieldKeys,
  evaluateIntervention,
  isAlwaysOptionalRefinementId,
} from './interventionChecklist.js';
import { isProPositionalCatalogId, stepsFromProSequence, walkProSequence } from './proSequence.js';
import { stepsFromSpatialLayout } from './spatialLayout.js';
import { GUIDE_STEPS } from './guide.js';
import { isStepActive, normalizeSurveyScope } from './profiles.js';

function defaultMeasureStepsForReadiness(session) {
  const projSteps = projectSteps(session);
  if (projSteps) return projSteps.filter((s) => !s.kind || s.kind === 'measure');
  const scope = normalizeSurveyScope(session?.surveyScope);
  const guideActive = GUIDE_STEPS.filter((s) => s.kind === 'measure' && isStepActive(s.id, scope));
  const hasProWall =
    Array.isArray(session?.proSequence) && session.proSequence.some((it) => it?.kind === 'wall');
  const kept = guideActive.filter((s) => !isProPositionalCatalogId(s.id));
  const recordedLegacy = hasProWall
    ? []
    : guideActive.filter((s) => isProPositionalCatalogId(s.id) && session?.measures?.[s.id]);
  const proSteps = [
    ...stepsFromProSequence(session || {}),
    ...stepsFromSpatialLayout(session || {}),
  ].filter((s) => !s.kind || s.kind === 'measure');
  const seen = new Set();
  const out = [];
  for (const st of [...kept, ...recordedLegacy, ...proSteps]) {
    if (st?.id && !seen.has(st.id)) {
      seen.add(st.id);
      out.push(st);
    }
  }
  return out;
}

function finiteNum(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function fmtPt(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return String(v ?? '');
  return String(v).replace('.', ',');
}

function round2(v) {
  const r = Math.round(v * 100) / 100;
  return Object.is(r, -0) ? 0 : r;
}

function escapeXml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ============================================================================
// §9. Sistema de referência geométrica e datum
// ============================================================================

/**
 * Avalia o sistema de referência espacial e datum (§9).
 * @param {object|null|undefined} session
 * @param {object|null|undefined} [projectOverride]
 */
export function evaluateSpatialDatum(session, projectOverride = null) {
  const project = projectOverride || (session ? activeSurveyProject(session) : null);
  const sDatum = session?.datum && typeof session.datum === 'object' ? session.datum : {};
  const pDatum = project?.datum && typeof project.datum === 'object' ? project.datum : {};

  const originNote = String(pDatum.originDescription || sDatum.originNote || '').trim();
  const originPhotoId = pDatum.photoId || sDatum.originPhotoId || null;
  const levelMarkMm = finiteNum(pDatum.levelMarkMm) ?? finiteNum(sDatum.levelMarkMm);
  const levelMarkLabel = String(pDatum.levelMarkLabel || sDatum.levelMarkLabel || '').trim();
  const referencePlane =
    String(pDatum.referencePlane || sDatum.referencePlane || '').trim() || null;
  const method = String(pDatum.method || sDatum.method || '').trim() || null;
  const faceId = String(pDatum.faceId || project?.hostWallId || '').trim() || null;
  const hasExplicitDatum = Boolean(
    originNote || originPhotoId || levelMarkMm != null || referencePlane
  );

  // Levantamentos históricos com medidas gravadas mas sem datum explícito
  const hasHistoricalMeasures = Object.values(session?.measures || {}).some(
    (m) => m && (m.asBuiltMm != null || (typeof m.pointFunction === 'string' && m.pointFunction))
  );

  const status = hasExplicitDatum
    ? 'registered'
    : hasHistoricalMeasures
      ? 'not_registered_presumed_convention'
      : 'not_registered';

  return {
    status,
    datumRegistered: hasExplicitDatum,
    presumedHistoricalReference: !hasExplicitDatum && hasHistoricalMeasures,
    axisConvention: AXIS_CONVENTION,
    axes: {
      x: 'Horizontal, da esquerda para a direita observando a face da parede (+X → direita)',
      y: 'Vertical, a partir do nível do piso acabado — NPA (+Y → cima)',
      z: 'Perpendicular ao plano de referência, sentido positivo para o interior do ambiente (+Z → ambiente)',
    },
    physicalOrigin: originNote || null,
    referencePlane:
      referencePlane ||
      (hasExplicitDatum
        ? 'Face interna da parede / NPA'
        : 'Presumida pela convenção local (não confirmada)'),
    establishmentMethod: method,
    faceId,
    levelMarkMm,
    levelMarkLabel: levelMarkLabel || null,
    evidencePhotoId: originPhotoId,
    surveyRevision: session?.surveyRevision || 1,
    transformToGlobal:
      pDatum.transform && typeof pDatum.transform === 'object' ? pDatum.transform : null,
    warningPtBr: hasExplicitDatum
      ? null
      : 'Datum físico não registrado: não assumir automaticamente que medições distintas compartilham a mesma origem física.',
  };
}

// ============================================================================
// §10. Tratamento inteligente do desaprumo
// ============================================================================

/**
 * Avalia de forma completa as medições de desaprumo e suas implicações (§10).
 * @param {object|null|undefined} session
 * @param {object|null|undefined} [projectOverride]
 */
export function analyzePlumbGeometry(session, projectOverride = null) {
  const pub = session ? withPublicationMeasures(session) : null;
  const project = projectOverride || (pub ? activeSurveyProject(pub) : null);
  const entries = [];

  if (project && project.kind !== 'room') {
    const id = projectMeasureId(project, 'plumb');
    const legacyId = `target_${project.id}_plumb`;
    const m = pub?.measures?.[id] || pub?.measures?.[legacyId] || null;
    if (m) entries.push({ id, label: `${project.name} — prumo`, measure: m });
  } else {
    for (const [id, m] of Object.entries(pub?.measures || {})) {
      if (!m || !isPlumbDeviationMeasureId(id)) continue;
      entries.push({ id, label: id, measure: m });
    }
  }

  const items = entries.map(({ id, label, measure }) => {
    const resolved = resolveCanonicalMeasurement(session, id);
    const repMm = resolved.representative.valueMm;
    const maxMagMm = resolved.conservative.valueMm;
    const rawDir = measure?.plumbDirection || null;
    const signedFromReadings = resolved.conservative.signedExtremeMm ?? repMm;
    const direction =
      rawDir && rawDir !== 'unknown'
        ? rawDir
        : typeof signedFromReadings === 'number' && signedFromReadings < 0
          ? 'in'
          : 'unknown';
    const directionLabelPtBr =
      direction === 'in'
        ? 'Topo avançando para dentro do ambiente (+Z / fechando o espaço)'
        : direction === 'out'
          ? 'Topo recuando para fora do ambiente (−Z / abrindo o espaço)'
          : 'Desconhecida (não registrada)';

    const effectiveHeightMm = resolveEffectivePlumbSpanMm(measure, { measureId: id, session: pub });
    const calc =
      maxMagMm != null && effectiveHeightMm != null && effectiveHeightMm > 0
        ? computeWallPlumb(maxMagMm, effectiveHeightMm)
        : null;

    const mmPerM = calc ? calc.mmPerMPrecise : null;
    const percent = calc ? calc.percentPrecise : null;
    const degrees = calc ? calc.degreesPrecise : null;

    const implications = [];
    if (maxMagMm != null && maxMagMm > 0) {
      if (maxMagMm > 5 || (mmPerM != null && mmPerM > WALL_PLUMB_LIMIT_MM_PER_M)) {
        implications.push({
          code: 'geometric_compensation_needed',
          text: `Possível necessidade de compensação geométrica (calços/afastadores reguláveis) devido ao desaprumo máximo de ${fmtPt(maxMagMm)} mm.`,
        });
        implications.push({
          code: 'visible_gap_or_alignment_risk',
          text: 'Risco de frestas visíveis nas bordas laterais/topo ou dificuldade de alinhamento vertical do painel sem tarugamento/ajuste.',
        });
      }
      if (maxMagMm > WALL_PLUMB_LIMIT_ABS_MM) {
        implications.push({
          code: 'projection_increase',
          text: `A compensação de prumo pode aumentar a projeção total do conjunto em até ~${fmtPt(maxMagMm)} mm no ponto mais recuado.`,
        });
      }
      const bbDepthId = project ? projectMeasureId(project, 'baseboard_depth') : null;
      const bbDepth = bbDepthId
        ? (pub?.measures?.[bbDepthId]?.maxMm ?? pub?.measures?.[bbDepthId]?.asBuiltMm)
        : null;
      if (bbDepth != null && maxMagMm >= bbDepth) {
        implications.push({
          code: 'baseboard_interaction',
          text: `Interação entre desaprumo (${fmtPt(maxMagMm)} mm) e projeção do rodapé (${fmtPt(bbDepth)} mm): avaliar plano de prumo antes de definir recorte ou avanço.`,
        });
      }
    }

    const limitations = [];
    if (direction === 'unknown' && maxMagMm != null) {
      limitations.push('Direção do desaprumo desconhecida (avanço vs. recuo não registrado).');
    }
    if (effectiveHeightMm == null && maxMagMm != null) {
      limitations.push(
        'Comprimento vertical efetivo da referência desconhecido: inclinação (mm/m, %, ângulo) não calculada automaticamente.'
      );
    }
    if (finiteNum(measure?.plumbPositionXMm) == null && maxMagMm != null) {
      limitations.push('Posição horizontal X da leitura de prumo não especificada.');
    }

    return {
      measureId: id,
      label,
      collected: resolved.statuses.collection_status === 'collected',
      representativeMm: repMm,
      maxMagnitudeMm: maxMagMm,
      minObservedMm: resolved.statistics.minMm,
      maxObservedMm: resolved.statistics.maxMm,
      signedExtremeMm: resolved.conservative.signedExtremeMm ?? null,
      direction,
      directionLabelPtBr,
      positionXMm: finiteNum(measure?.plumbPositionXMm),
      startHeightMm: finiteNum(measure?.plumbStartHeightMm),
      endHeightMm: finiteNum(measure?.plumbEndHeightMm),
      effectiveHeightMm,
      instrument: measure?.instrument || null,
      indicators: calc
        ? {
            mmPerM,
            percent,
            degrees,
            ratioLabel: calc.ratioLabel,
            exceedsPracticeReference:
              maxMagMm > WALL_PLUMB_LIMIT_ABS_MM || mmPerM > WALL_PLUMB_LIMIT_MM_PER_M,
          }
        : null,
      outOfReference:
        maxMagMm != null &&
        (maxMagMm > WALL_PLUMB_LIMIT_ABS_MM ||
          Boolean(calc && calc.mmPerMPrecise > WALL_PLUMB_LIMIT_MM_PER_M)),
      implications,
      limitations,
      autoStructuralSizingPerformed: false,
    };
  });

  const primary = items[0] || null;
  return {
    evaluated: items.some((it) => it.collected),
    items,
    primary,
  };
}

// ============================================================================
// §11. Avaliação inteligente da planicidade + Mapa SVG divergente
// ============================================================================

function solveLinear3x3(matrix, vector) {
  const rows = matrix.map((r, i) => [...r, vector[i]]);
  for (let col = 0; col < 3; col++) {
    let pivot = col;
    for (let row = col + 1; row < 3; row++) {
      if (Math.abs(rows[row][col]) > Math.abs(rows[pivot][col])) pivot = row;
    }
    if (Math.abs(rows[pivot][col]) < 1e-9) return null;
    if (pivot !== col) {
      const tmp = rows[col];
      rows[col] = rows[pivot];
      rows[pivot] = tmp;
    }
    const scale = rows[col][col];
    for (let k = col; k < 4; k++) rows[col][k] /= scale;
    for (let row = 0; row < 3; row++) {
      if (row === col) continue;
      const factor = rows[row][col];
      for (let k = col; k < 4; k++) rows[row][k] -= factor * rows[col][k];
    }
  }
  return [rows[0][3], rows[1][3], rows[2][3]];
}

const ROW_NAMES = ['Superior', 'Centro', 'Inferior'];
const COL_NAMES = ['Esquerda', 'Centro', 'Direita'];

/**
 * Avalia a malha espacial de planicidade (3×3 ou configurável) e separa
 * método de plano comum vs. régua local, bem como inclinação global vs. resíduo (§11).
 * @param {object|null|undefined} session
 * @param {object|null|undefined} [projectOverride]
 */
export function analyzeFlatnessGrid(session, projectOverride = null) {
  const pub = session ? withPublicationMeasures(session) : null;
  const project = projectOverride || (pub ? activeSurveyProject(pub) : null);
  if (!project || (project.kind !== 'wall' && project.kind !== 'niche')) {
    return {
      applicable: false,
      status: 'not_applicable',
      rows: 3,
      cols: 3,
      cells: [],
      measuredCount: 0,
      totalCells: 9,
      completenessPct: 0,
      referencePlaneMethod: null,
      straightedgeMethod: null,
      methodsCombined: false,
    };
  }

  const rows = Math.max(2, Math.min(6, Math.floor(Number(project.flatnessGridRows) || 3)));
  const cols = Math.max(2, Math.min(6, Math.floor(Number(project.flatnessGridCols) || 3)));
  const totalCells = rows * cols;
  const axes = synthesizeProjectAxes(pub, project);
  const refWidthMm = axes.width?.minMm ?? null;
  const refHeightMm = axes.height?.minMm ?? null;

  const cells = [];
  let index = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      index += 1;
      const fieldKey =
        rows === 3 && cols === 3 ? `flatness_${index}` : `flatness_${r + 1}_${c + 1}`;
      const id = projectMeasureId(project, fieldKey);
      const legacyId = `target_${project.id}_${fieldKey}`;
      const entry = pub?.measures?.[id] || pub?.measures?.[legacyId] || null;
      const resolved = resolveCanonicalMeasurement(session, entry ? entry.id || id : id);
      const valMm = resolved.representative.valueMm;
      const fracX = cols === 1 ? 0.5 : 0.1 + (0.8 * c) / (cols - 1);
      // Linha 1 (r=0) = Superior (Y alto), Linha rows-1 = Inferior (Y baixo)
      const fracY = rows === 1 ? 0.5 : 0.9 - (0.8 * r) / (rows - 1);
      const xMm =
        finiteNum(entry?.stationXMm) ?? (refWidthMm != null ? roundMm(refWidthMm * fracX) : null);
      const yMm =
        finiteNum(entry?.stationYMm) ?? (refHeightMm != null ? roundMm(refHeightMm * fracY) : null);
      const rowLabel = rows === 3 ? ROW_NAMES[r] : `Linha ${r + 1}`;
      const colLabel = cols === 3 ? COL_NAMES[c] : `Coluna ${c + 1}`;
      cells.push({
        cellIndex: index,
        row: r + 1,
        col: c + 1,
        rowLabel,
        colLabel,
        regionName: `${rowLabel} · ${colLabel}`,
        measureId: id,
        xMm,
        yMm,
        normX: round2(fracX),
        normY: round2(fracY),
        zDeviationMm: valMm,
        direction:
          valMm == null
            ? null
            : valMm > 0
              ? 'advance_to_room'
              : valMm < 0
                ? 'recess_from_ref'
                : 'on_reference',
        status: valMm != null ? 'measured' : resolved.statuses.collection_status,
        interpolated: false,
      });
    }
  }

  const measuredCells = cells.filter((c) => c.zDeviationMm != null);
  const measuredCount = measuredCells.length;
  const completenessPct = roundMm((measuredCount / totalCells) * 100);

  // Método 2 (independente): régua / desempenadeira local (`surface_regularity`)
  const surfId = projectMeasureId(project, 'surface_regularity');
  const surfResolved = resolveCanonicalMeasurement(session, surfId);
  const straightedgeMaxGapMm =
    surfResolved.conservative.valueMm ?? surfResolved.representative.valueMm;

  let planeFit = null;
  if (measuredCount >= 3) {
    // Ajuste z = a*u + b*v + c onde u (mm ou índice X) e v (mm ou índice Y, +Y para cima a partir do piso)
    const usePhysicalCoords = refWidthMm != null && refHeightMm != null;
    const pts = measuredCells
      .map((cell) => ({
        cell,
        u: usePhysicalCoords ? cell.xMm : cell.col,
        v: usePhysicalCoords ? cell.yMm : rows - cell.row + 1,
        z: cell.zDeviationMm,
      }))
      .filter((p) => Number.isFinite(p.u) && Number.isFinite(p.v) && Number.isFinite(p.z));
    if (pts.length >= 3) {
      const nPts = pts.length;
      const meanU = pts.reduce((acc, p) => acc + p.u, 0) / nPts;
      const meanV = pts.reduce((acc, p) => acc + p.v, 0) / nPts;
      const maxAbsDu = Math.max(...pts.map((p) => Math.abs(p.u - meanU)), 0);
      const maxAbsDv = Math.max(...pts.map((p) => Math.abs(p.v - meanV)), 0);
      // Exige extensão não degenerada em ambos os eixos antes de ajustar um plano 2D
      const minSpan = usePhysicalCoords ? 25 : 0.25;
      if (maxAbsDu >= minSpan && maxAbsDv >= minSpan) {
        let suu = 0,
          suv = 0,
          su = 0,
          svv = 0,
          sv = 0,
          suz = 0,
          svz = 0,
          sz = 0;
        for (const p of pts) {
          const un = (p.u - meanU) / maxAbsDu;
          const vn = (p.v - meanV) / maxAbsDv;
          suu += un * un;
          suv += un * vn;
          su += un;
          svv += vn * vn;
          sv += vn;
          suz += un * p.z;
          svz += vn * p.z;
          sz += p.z;
        }
        // Determinante de correlação 2D: rejeita estações colineares/quase colineares (ex.: 3 pontos na mesma linha)
        const det2D = suu * svv - suv * suv;
        const wellConditioned = det2D > 1e-3 * Math.max(suu * svv, 1e-6);
        const solvedNorm = wellConditioned
          ? solveLinear3x3(
              [
                [suu, suv, su],
                [suv, svv, sv],
                [su, sv, nPts],
              ],
              [suz, svz, sz]
            )
          : null;
        if (solvedNorm) {
          const [aNorm, bNorm, cNorm] = solvedNorm;
          const a = aNorm / maxAbsDu;
          const b = bNorm / maxAbsDv;
          const c = cNorm - a * meanU - b * meanV;
          const residualByCell = {};
          const resValues = [];
          for (const p of pts) {
            const res = roundMm(p.z - (a * p.u + b * p.v + c));
            residualByCell[p.cell.cellIndex] = res;
            resValues.push({ cell: p.cell, residualMm: res });
          }
          const maxRes = Math.max(...resValues.map((r) => r.residualMm));
          const minRes = Math.min(...resValues.map((r) => r.residualMm));
          const residualAmplitudeMm = roundMm(maxRes - minRes);
          const tiltXMmPerM = usePhysicalCoords ? round2(a * 1000) : null;
          const tiltYMmPerM = usePhysicalCoords ? round2(b * 1000) : null;
          const rawAmp = roundMm(
            Math.max(...measuredCells.map((m) => m.zDeviationMm)) -
              Math.min(...measuredCells.map((m) => m.zDeviationMm))
          );
          const isTiltedButPlanar = rawAmp > 6 && residualAmplitudeMm <= 3;
          planeFit = {
            coordinateBasis: usePhysicalCoords ? 'physical_mm' : 'grid_index',
            yAxisPositiveDirection: 'up',
            tiltXMmPerM,
            tiltYMmPerM,
            tiltYTopToBottomMmPerM: tiltYMmPerM != null ? round2(-tiltYMmPerM) : null,
            residualByCell,
            maxPositiveResidualMm: roundMm(Math.max(0, maxRes)),
            maxNegativeResidualMm: roundMm(Math.min(0, minRes)),
            residualAmplitudeMm,
            isTiltedButPlanar,
            interpretationPtBr: isTiltedButPlanar
              ? `Superfície aproximadamente plana (resíduo ${residualAmplitudeMm} mm), porém inclinada globalmente em relação ao plano de referência (amplitude bruta ${rawAmp} mm).`
              : `Desvio residual de planicidade pico a pico de ${residualAmplitudeMm} mm após descontar inclinação global.`,
          };
        }
      }
    }
  }

  let referencePlaneStats = null;
  if (measuredCount >= 1) {
    const zs = measuredCells.map((c) => c.zDeviationMm);
    const maxZ = Math.max(...zs);
    const minZ = Math.min(...zs);
    const critical = measuredCells
      .slice()
      .sort((a, b) => Math.abs(b.zDeviationMm) - Math.abs(a.zDeviationMm))
      .slice(0, 2)
      .map((c) => `${c.regionName} (${c.zDeviationMm > 0 ? '+' : ''}${c.zDeviationMm} mm)`);
    referencePlaneStats = {
      referencePlaneId: `ref_plane_${project.id}`,
      method: 'reference_plane',
      maxPositiveMm: maxZ > 0 ? maxZ : 0,
      maxNegativeMm: minZ < 0 ? minZ : 0,
      minObservedMm: minZ,
      maxObservedMm: maxZ,
      amplitudeMm: measuredCount >= 2 ? roundMm(maxZ - minZ) : null,
      criticalRegions: critical,
      planeFit,
    };
  }

  const status =
    measuredCount === totalCells
      ? 'complete_grid'
      : measuredCount >= 3
        ? 'partial_grid'
        : straightedgeMaxGapMm != null
          ? 'local_straightedge_only'
          : measuredCount > 0
            ? 'insufficient_points'
            : 'not_evaluated';

  return {
    applicable: true,
    status,
    evaluated: measuredCount >= 3 || straightedgeMaxGapMm != null,
    rows,
    cols,
    totalCells,
    measuredCount,
    completenessPct,
    cells,
    referencePlaneMethod: referencePlaneStats,
    straightedgeMethod:
      straightedgeMaxGapMm != null
        ? {
            measureId: surfId,
            method: 'local_straightedge',
            maxLocalIrregularityMm: straightedgeMaxGapMm,
            notePtBr:
              'Avaliação local por régua/desempenadeira — não combinada com o mapa espacial de plano comum.',
          }
        : null,
    methodsCombined: false,
  };
}

/**
 * Gera mapa gráfico vetorial SVG de planicidade com cores divergentes e legenda em mm (§11.4).
 * Diferencia estritamente células medidas de células pendentes (zero interpolação fictícia).
 * @param {ReturnType<typeof analyzeFlatnessGrid>} flatness
 * @param {{ width?: number, height?: number, theme?: 'sun'|'dark', title?: string }} [opts]
 */
export function generateFlatnessHeatmapSvg(flatness, opts = {}) {
  const W = opts.width || 440;
  const H = opts.height || 290;
  const theme = opts.theme === 'dark' ? 'dark' : 'sun';
  const bg = theme === 'dark' ? '#131922' : '#ffffff';
  const fg = theme === 'dark' ? '#e5edf5' : '#1a202c';
  const muted = theme === 'dark' ? '#94a3b8' : '#64748b';
  const border = theme === 'dark' ? '#334155' : '#cbd5e1';

  if (!flatness || !flatness.applicable) {
    return `<svg data-flatness-map="empty" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} 90" width="100%" role="img" aria-label="Mapa de planicidade não aplicável"><rect width="${W}" height="90" rx="8" fill="${bg}" stroke="${border}"/><text x="${W / 2}" y="48" text-anchor="middle" fill="${muted}" font-size="12" font-family="Segoe UI,system-ui,sans-serif">Mapa de planicidade não aplicável a esta tipologia.</text></svg>`;
  }

  const rows = flatness.rows || 3;
  const cols = flatness.cols || 3;
  const padLeft = 82;
  const padTop = 58;
  const gridW = W - padLeft - 24;
  const gridH = H - padTop - 62;
  const cellW = gridW / cols;
  const cellH = gridH / rows;

  const measuredAbs = flatness.cells
    .filter((c) => c.zDeviationMm != null)
    .map((c) => Math.abs(c.zDeviationMm));
  const scaleMax = Math.max(10, ...(measuredAbs.length ? measuredAbs : [10]));

  function cellFill(z) {
    if (z == null) return theme === 'dark' ? '#1e293b' : '#f8fafc';
    if (Math.abs(z) < 0.05) return theme === 'dark' ? '#1e3a2f' : '#ecfdf5';
    const ratio = Math.min(1, Math.abs(z) / scaleMax);
    if (z > 0) {
      // Avanço em direção ao ambiente (+): âmbar / vermelho suave
      const alpha = (0.18 + 0.52 * ratio).toFixed(2);
      return `rgba(217, 119, 6, ${alpha})`;
    }
    // Recuo em relação à referência (-): azul divergente
    const alpha = (0.18 + 0.52 * ratio).toFixed(2);
    return `rgba(37, 99, 235, ${alpha})`;
  }

  const colHeaders = Array.from({ length: cols }, (_, c) => {
    const label = cols === 3 ? COL_NAMES[c].toUpperCase() : `COL ${c + 1}`;
    const cx = padLeft + c * cellW + cellW / 2;
    return `<text x="${cx.toFixed(1)}" y="${padTop - 8}" text-anchor="middle" fill="${muted}" font-size="10" font-weight="700" font-family="Segoe UI,system-ui,sans-serif">${escapeXml(label)}</text>`;
  }).join('');

  const rowHeaders = Array.from({ length: rows }, (_, r) => {
    const label = rows === 3 ? ROW_NAMES[r].toUpperCase() : `LIN ${r + 1}`;
    const cy = padTop + r * cellH + cellH / 2 + 4;
    return `<text x="${padLeft - 8}" y="${cy.toFixed(1)}" text-anchor="end" fill="${muted}" font-size="10" font-weight="700" font-family="Segoe UI,system-ui,sans-serif">${escapeXml(label)}</text>`;
  }).join('');

  const cellsSvg = flatness.cells
    .map((cell) => {
      const x = padLeft + (cell.col - 1) * cellW + 3;
      const y = padTop + (cell.row - 1) * cellH + 3;
      const w = Math.max(10, cellW - 6);
      const h = Math.max(10, cellH - 6);
      const z = cell.zDeviationMm;
      const dash = z == null ? ' stroke-dasharray="4 3"' : '';
      const valText = z == null ? 'Pendente' : z > 0 ? `+${z} mm` : z === 0 ? '0 mm' : `${z} mm`;
      const res = flatness.referencePlaneMethod?.planeFit?.residualByCell?.[cell.cellIndex];
      const subText =
        z == null
          ? 'sem observação'
          : res != null
            ? `resíduo ${res > 0 ? '+' : ''}${res} mm`
            : cell.xMm != null && cell.yMm != null
              ? `(${Math.round(cell.xMm)}; ${Math.round(cell.yMm)})`
              : 'observado';
      return `<g data-flatness-cell="${cell.cellIndex}" data-step-id="${escapeXml(cell.measureId)}">
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="6" fill="${cellFill(z)}" stroke="${border}" stroke-width="1.5"${dash}/>
        <text x="${(x + w / 2).toFixed(1)}" y="${(y + h / 2 - 2).toFixed(1)}" text-anchor="middle" fill="${z == null ? muted : fg}" font-size="${z == null ? '11' : '13'}" font-weight="700" font-family="Segoe UI,system-ui,sans-serif">${escapeXml(valText)}</text>
        <text x="${(x + w / 2).toFixed(1)}" y="${(y + h / 2 + 13).toFixed(1)}" text-anchor="middle" fill="${muted}" font-size="9.5" font-family="Segoe UI,system-ui,sans-serif">${escapeXml(subText)}</text>
      </g>`;
    })
    .join('');

  const title = opts.title || 'Mapa de Planicidade (malha espacial observada — sem interpolação)';
  const subtitle =
    flatness.measuredCount === 0
      ? `Planicidade em malha não avaliada (0/${flatness.totalCells} pontos medidos)`
      : `Completude: ${flatness.measuredCount}/${flatness.totalCells} pontos (${flatness.completenessPct}%) · Amplitude: ${flatness.referencePlaneMethod?.amplitudeMm ?? '—'} mm`;

  const legendY = H - 34;
  return `<svg data-flatness-map="grid" data-drawing-theme="${theme}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${escapeXml(title)}: ${escapeXml(subtitle)}">
    <rect width="${W}" height="${H}" rx="10" fill="${bg}" stroke="${border}"/>
    <text x="${W / 2}" y="20" text-anchor="middle" fill="${fg}" font-size="13.5" font-weight="700" font-family="Segoe UI,system-ui,sans-serif">${escapeXml(title)}</text>
    <text x="${W / 2}" y="37" text-anchor="middle" fill="${muted}" font-size="10.5" font-family="Segoe UI,system-ui,sans-serif">${escapeXml(subtitle)}</text>
    ${colHeaders}
    ${rowHeaders}
    ${cellsSvg}
    <g transform="translate(16, ${legendY})" font-family="Segoe UI,system-ui,sans-serif" font-size="9.5" fill="${muted}">
      <rect x="0" y="0" width="12" height="12" rx="2" fill="rgba(37, 99, 235, 0.45)" stroke="${border}"/>
      <text x="16" y="10">−mm Recuo</text>
      <rect x="86" y="0" width="12" height="12" rx="2" fill="${theme === 'dark' ? '#1e3a2f' : '#ecfdf5'}" stroke="${border}"/>
      <text x="102" y="10">0 Referência</text>
      <rect x="180" y="0" width="12" height="12" rx="2" fill="rgba(217, 119, 6, 0.45)" stroke="${border}"/>
      <text x="196" y="10">+mm Avanço ao ambiente</text>
      <rect x="328" y="0" width="12" height="12" rx="2" fill="${theme === 'dark' ? '#1e293b' : '#f8fafc'}" stroke="${border}" stroke-dasharray="3 2"/>
      <text x="344" y="10">Pendente</text>
    </g>
  </svg>`;
}

// ============================================================================
// §12. Correlação de larguras, alturas e diagonais / esquadro
// ============================================================================

function reduceDetailedAxis(session, project, stationDefs) {
  const stations = [];
  for (const def of stationDefs) {
    const id = projectMeasureId(project, def.field);
    const resolved = resolveCanonicalMeasurement(session, id);
    if (resolved.statuses.collection_status !== 'collected') continue;
    stations.push({
      field: def.field,
      name: def.name,
      measureId: id,
      representativeMm: resolved.representative.valueMm,
      meanMm: resolved.statistics.meanMm ?? resolved.representative.valueMm,
      minObservedMm: resolved.statistics.minMm ?? resolved.representative.valueMm,
      maxObservedMm: resolved.statistics.maxMm ?? resolved.representative.valueMm,
      repeatSpreadMm: resolved.statistics.repeatabilityMm,
      stationCoordMm: resolved.observations.stationMm,
    });
  }
  if (!stations.length) return null;
  const allMins = stations.map((s) => s.minObservedMm).filter((v) => v != null);
  const allMaxs = stations.map((s) => s.maxObservedMm).filter((v) => v != null);
  const allMeans = stations.map((s) => s.meanMm).filter((v) => v != null);
  const minObservedMm = Math.min(...allMins);
  const maxObservedMm = Math.max(...allMaxs);
  const minMeanMm = Math.min(...allMeans);
  const maxMeanMm = Math.max(...allMeans);
  const spatialDiffBetweenMeansMm = roundMm(maxMeanMm - minMeanMm);
  const totalObservedAmplitudeMm = roundMm(maxObservedMm - minObservedMm);
  const minStation = stations.reduce((acc, cur) =>
    cur.minObservedMm < acc.minObservedMm ? cur : acc
  ).name;
  const maxStation = stations.reduce((acc, cur) =>
    cur.maxObservedMm > acc.maxObservedMm ? cur : acc
  ).name;

  let trend = 'single_station';
  if (stations.length >= 2) {
    const first = stations[0].meanMm;
    const last = stations[stations.length - 1].meanMm;
    const mid = stations.length === 3 ? stations[1].meanMm : null;
    if (spatialDiffBetweenMeansMm <= 1) {
      trend = 'uniform';
    } else if (mid != null && mid > Math.max(first, last) + 1.5) {
      trend = 'mid_bulge';
    } else if (mid != null && mid < Math.min(first, last) - 1.5) {
      trend = 'mid_pinch';
    } else if (last > first + 1) {
      trend = 'increasing';
    } else if (first > last + 1) {
      trend = 'decreasing';
    } else {
      trend = 'irregular';
    }
  }

  return {
    stations,
    minObservedMm,
    maxObservedMm,
    minStation,
    maxStation,
    spatialDiffBetweenMeansMm,
    totalObservedAmplitudeMm,
    trend,
  };
}

/**
 * Correlaciona larguras, alturas e diagonais sem extrapolar atribuições não medidas (§12).
 * @param {object|null|undefined} session
 * @param {object|null|undefined} [projectOverride]
 */
export function correlateWidthsHeightsAndDiagonals(session, projectOverride = null) {
  const pub = session ? withPublicationMeasures(session) : null;
  const project = projectOverride || (pub ? activeSurveyProject(pub) : null);
  if (!project || project.kind === 'room') {
    return {
      applicable: false,
      widths: null,
      heights: null,
      diagonals: null,
    };
  }

  const widths = reduceDetailedAxis(session, project, WIDTH_STATIONS);
  const heightCandidates = [
    reduceDetailedAxis(session, project, HEIGHT_STATIONS),
    reduceDetailedAxis(session, project, LINING_HEIGHT_STATIONS),
    reduceDetailedAxis(session, project, STONE_UNDERSIDE_STATIONS),
  ].filter(
    (ax) => ax != null && typeof ax.minObservedMm === 'number' && Number.isFinite(ax.minObservedMm)
  );
  let heights = null;
  for (const ax of heightCandidates) {
    if (!heights || ax.minObservedMm < heights.minObservedMm) heights = ax;
  }

  const widthTrendPtBr = !widths
    ? 'Larguras não medidas.'
    : widths.trend === 'increasing'
      ? `O espaço abre da região inferior (${fmtPt(widths.stations[0].meanMm)} mm) para a superior (${fmtPt(widths.stations.at(-1).meanMm)} mm), com variação espacial entre médias de ${fmtPt(widths.spatialDiffBetweenMeansMm)} mm (amplitude total observada ${fmtPt(widths.totalObservedAmplitudeMm)} mm). Sem coordenadas dos vértices laterais, não é possível atribuir essa abertura isoladamente à parede esquerda ou direita.`
      : widths.trend === 'decreasing'
        ? `O espaço fecha da região inferior para a superior (variação entre médias ${fmtPt(widths.spatialDiffBetweenMeansMm)} mm; amplitude total ${fmtPt(widths.totalObservedAmplitudeMm)} mm). Atribuição esquerda/direita indeterminada sem posição dos vértices.`
        : widths.trend === 'mid_bulge' || widths.trend === 'mid_pinch'
          ? `Curvatura intermediária entre faixas de largura (variação entre médias ${fmtPt(widths.spatialDiffBetweenMeansMm)} mm; amplitude total ${fmtPt(widths.totalObservedAmplitudeMm)} mm).`
          : `Largura uniforme nas estações medidas (${fmtPt(widths.minObservedMm)} mm).`;

  const supportId = projectMeasureId(project, 'support_level');
  const supportMeasured =
    resolveCanonicalMeasurement(session, supportId).statuses.collection_status === 'collected';
  const floorPairsMeasured = Boolean(
    session?.surveyScope?.modules?.floor_levelness &&
    listFloorLevelResults(
      session?.measures || {},
      session?.surveyScope?.quantities?.floor_pair ?? 1
    ).some((row) => row.complete === true)
  );
  // FIX-A3: Só é true quando houver medição efetiva de nível de piso (pares de piso ou support_level coletado).
  const floorVsCeilingKnown = Boolean(floorPairsMeasured || supportMeasured);

  const heightTrendPtBr = !heights
    ? 'Alturas não medidas.'
    : heights.spatialDiffBetweenMeansMm > 1
      ? `Variação espacial de altura de ${fmtPt(heights.spatialDiffBetweenMeansMm)} mm entre estações (mín. ${fmtPt(heights.minObservedMm)} mm em ${heights.minStation}, máx. ${fmtPt(heights.maxObservedMm)} mm em ${heights.maxStation}). ${
          floorVsCeilingKnown
            ? 'Correlacionar com a medição de nível de piso registrada para distinguir irregularidade do piso vs. teto.'
            : 'Sem medição independente de nível do piso/teto, não atribuir automaticamente a diferença apenas ao teto ou apenas ao piso.'
        }`
      : `Altura uniforme nas posições medidas (${fmtPt(heights.minObservedMm)} mm).`;

  const dAId = projectMeasureId(project, 'diagonal_a');
  const dBId = projectMeasureId(project, 'diagonal_b');
  const dARes = resolveCanonicalMeasurement(session, dAId);
  const dBRes = resolveCanonicalMeasurement(session, dBId);
  const d1Mm = dARes.representative.valueMm;
  const d2Mm = dBRes.representative.valueMm;
  const hasDiagReadings =
    dARes.observations.observedCount > 0 ||
    dBRes.observations.observedCount > 0 ||
    dARes.statistics.meanMm != null ||
    dBRes.statistics.meanMm != null;
  const obsD1Mm = d1Mm ?? dARes.statistics.meanMm;
  const obsD2Mm = d2Mm ?? dBRes.statistics.meanMm;
  const widthStationsMm = widths ? widths.stations.map((s) => s.representativeMm) : [];
  const heightStationsMm = heights ? heights.stations.map((s) => s.representativeMm) : [];
  const diagPlausibility =
    widths && heights && obsD1Mm != null && obsD2Mm != null
      ? evaluateRectangleDiagonalHypothesis({
          widthMm: widths.minObservedMm,
          heightMm: heights.minObservedMm,
          widthStationsMm,
          heightStationsMm,
          d1Mm: obsD1Mm,
          d2Mm: obsD2Mm,
          pointsConfirmed: false,
          planeConfirmed: false,
        })
      : null;
  const isGeometricMismatch = diagPlausibility?.status === 'geometric_mismatch';

  // FIX-A1: Distinguir 3 estados em correlation.diagonals: 'unmeasured' | 'inconclusive' | 'valid'
  let diagonals;
  if (!hasDiagReadings && d1Mm == null && d2Mm == null) {
    diagonals = {
      state: 'unmeasured',
      measured: false,
      hasReadings: false,
      d1Mm: null,
      d2Mm: null,
      differenceMm: null,
      provesRectangle: false,
      outOfSquareIndication: null,
      notePtBr:
        'Diagonais opcionais não coletadas (verificação complementar de esquadro não realizada).',
    };
  } else if (d1Mm == null || d2Mm == null || isGeometricMismatch) {
    const hypRef =
      widths && heights
        ? roundMm(Math.sqrt(widths.minObservedMm ** 2 + heights.minObservedMm ** 2))
        : null;
    diagonals = {
      state: 'inconclusive',
      measured: false,
      hasReadings: true,
      d1Mm,
      d2Mm,
      observedD1Mm: obsD1Mm,
      observedD2Mm: obsD2Mm,
      differenceMm:
        obsD1Mm != null && obsD2Mm != null ? roundMm(Math.abs(obsD1Mm - obsD2Mm)) : null,
      referenceHypotenuseMm: hypRef,
      plausibilityStatus: diagPlausibility?.status || 'inconclusive',
      provesRectangle: false,
      outOfSquareIndication: null,
      notePtBr: isGeometricMismatch
        ? diagPlausibility.message
        : 'Leituras de diagonal registradas em campo, porém retidas/inconclusivas por dispersão acima do critério ou coleta parcial (verificação opcional não bloqueante).',
    };
  } else {
    const diff = roundMm(Math.abs(d1Mm - d2Mm));
    const widthVar = widths?.spatialDiffBetweenMeansMm ?? 0;
    const heightVar = heights?.spatialDiffBetweenMeansMm ?? 0;
    const hypRef =
      widths && heights
        ? roundMm(Math.sqrt(widths.minObservedMm ** 2 + heights.minObservedMm ** 2))
        : null;
    const pointsConfirmed = Boolean(
      session?.measures?.[dAId]?.pointsConfirmed && session?.measures?.[dBId]?.pointsConfirmed
    );
    const planeConfirmed = Boolean(
      (session?.measures?.[dAId]?.planeConfirmed && session?.measures?.[dBId]?.planeConfirmed) ||
      (session?.measures?.[dAId]?.planeKind && session?.measures?.[dBId]?.planeKind)
    );
    const outOfSquare =
      diff > 5 ||
      widthVar > 5 ||
      heightVar > 5 ||
      Math.abs(d1Mm - d2Mm) > OPENING_DIAGONAL_SPREAD_MM ||
      (hypRef != null &&
        Math.max(Math.abs(d1Mm - hypRef), Math.abs(d2Mm - hypRef)) > OPENING_DIAGONAL_SPREAD_MM);
    diagonals = {
      state: 'valid',
      measured: true,
      hasReadings: true,
      d1Mm,
      d2Mm,
      differenceMm: diff,
      referenceHypotenuseMm: hypRef,
      plausibilityStatus: diagPlausibility?.status || 'pass',
      pointsConfirmed,
      planeConfirmed,
      provesRectangle: Boolean(!outOfSquare && pointsConfirmed && planeConfirmed),
      uniqueGeometryReconstructable: Boolean(!outOfSquare && pointsConfirmed && planeConfirmed),
      outOfSquareIndication: outOfSquare,
      notePtBr:
        diff <= 5 && (widthVar > 5 || heightVar > 5)
          ? `Diagonais compatíveis entre si (|D1 − D2| = ${fmtPt(diff)} mm), porém larguras/alturas variam (${fmtPt(widthVar)}/${fmtPt(heightVar)} mm — possível trapézio; diagonais próximas não provam retângulo).`
          : outOfSquare
            ? `Indício de falta de esquadro / distorção angular (|D1 − D2| = ${fmtPt(diff)} mm).`
            : `Diagonais compatíveis entre si (|D1 − D2| = ${fmtPt(diff)} mm); hipótese retangular requer confirmação de pontos/plano (diagonais iguais isoladas não provam geometria retangular universal).`,
    };
  }

  // FIX-A4 / HF-02: Sanity warnings não-bloqueantes para station_mm de larguras e alturas
  const fmtStationLabel = (/** @type {any} */ st) =>
    st?.name ? `${st.name} / ${st.field}` : (st?.field ?? st?.measureId ?? '');
  const stationWarnings = [];
  if (widths && heights) {
    const lMin = widths.minObservedMm;
    const lMax = widths.maxObservedMm;
    const hMin = heights.minObservedMm;
    const hMax = heights.maxObservedMm;
    const h2 = heights.stations.find((st) => st.field === 'height_2');
    if (
      h2?.stationCoordMm != null &&
      (h2.stationCoordMm < 0.25 * lMin || h2.stationCoordMm > 0.75 * lMax)
    ) {
      stationWarnings.push({
        code: 'height_center_station_out_of_band',
        measureId: h2.measureId,
        stationMm: h2.stationCoordMm,
        expectedBandMm: [roundMm(0.25 * lMin), roundMm(0.75 * lMax)],
        messagePtBr: `Estação central de altura (${fmtStationLabel(h2)}) com coordenada horizontal ${fmtPt(h2.stationCoordMm)} mm fora da faixa central esperada (${fmtPt(roundMm(0.25 * lMin))}–${fmtPt(roundMm(0.75 * lMax))} mm).`,
      });
    }
    for (const wst of widths.stations) {
      const rawNotes = session?.measures?.[wst.measureId]?.notes;
      const hasNote = Boolean(typeof rawNotes === 'string' && rawNotes.trim());
      if (
        wst.stationCoordMm != null &&
        (wst.stationCoordMm > hMax || (wst.stationCoordMm > hMin && !hasNote))
      ) {
        stationWarnings.push({
          code: 'width_station_exceeds_height',
          measureId: wst.measureId,
          stationMm: wst.stationCoordMm,
          minHeightMm: hMin,
          maxHeightMm: hMax,
          messagePtBr: `Estação de largura (${fmtStationLabel(wst)}) com altura de referência ${fmtPt(wst.stationCoordMm)} mm superior à altura mínima medida (${fmtPt(hMin)} mm).`,
        });
      }
    }
  }

  return {
    applicable: true,
    widths: widths
      ? {
          ...widths,
          lateralAttributionKnown: false,
          interpretationPtBr: widthTrendPtBr,
        }
      : null,
    heights: heights
      ? {
          ...heights,
          floorVsCeilingAttributionKnown: floorVsCeilingKnown,
          interpretationPtBr: heightTrendPtBr,
        }
      : null,
    diagonals,
    stationWarnings,
  };
}

// ============================================================================
// §14. Taxonomia semântica de profundidades (eixo Z)
// ============================================================================

/**
 * Distingue explicitamente todas as grandezas associadas ao eixo Z (§14).
 * Impede o uso da projeção do rodapé como profundidade do ambiente ou do projeto.
 * @param {object|null|undefined} session
 * @param {object|null|undefined} [projectOverride]
 */
export function resolveDepthSemantics(session, projectOverride = null) {
  const pub = session ? withPublicationMeasures(session) : null;
  const project = projectOverride || (pub ? activeSurveyProject(pub) : null);

  // Profundidade do ambiente (somente paredes perpendiculares P2/P4 ou percurso Pro)
  let roomDepthMm = null;
  const w2 = publishableMeasure(pub, 'wall_2_length')?.asBuiltMm;
  const w4 = publishableMeasure(pub, 'wall_4_length')?.asBuiltMm;
  if (typeof w2 === 'number' && typeof w4 === 'number') roomDepthMm = roundMm((w2 + w4) / 2);
  else if (typeof w2 === 'number') roomDepthMm = w2;
  else if (typeof w4 === 'number') roomDepthMm = w4;
  else if (Array.isArray(pub?.proSequence) && pub.proSequence.some((i) => i?.kind === 'wall')) {
    const walk = walkProSequence(pub);
    if (walk?.ok && walk.boundsMm && walk.boundsMm.height > 100) {
      roomDepthMm = roundMm(walk.boundsMm.height);
    }
  }

  let nicheCavityDepthMm = null;
  const obstacleProjections = [];
  let frontClearance = null;
  const panelStandoffMm = finiteNum(project?.panelStandoffMm);
  const projectElementDepthMm = finiteNum(project?.plannedDepthMm);
  const coatingThicknessMm = finiteNum(project?.coatingThicknessMm);

  if (project && project.kind !== 'room') {
    const placement = project.intervention?.placement || 'unknown';
    const hasCavity = project.kind !== 'wall' || placement === 'cavity' || placement === 'mixed';
    if (hasCavity) {
      const depthRes = reduceDetailedAxis(session, project, [
        ...DEPTH_STATIONS,
        ...BACK_DEPTH_PLACES,
      ]);
      nicheCavityDepthMm = depthRes?.minObservedMm ?? null;
    }

    const bbDepthId = projectMeasureId(project, 'baseboard_depth');
    const bbDepthRes = resolveCanonicalMeasurement(session, bbDepthId);
    if (bbDepthRes.statuses.collection_status === 'collected') {
      obstacleProjections.push({
        entity: 'baseboard',
        label: 'Projeção do rodapé',
        measureId: bbDepthId,
        canonicalMm: bbDepthRes.representative.valueMm,
        conservativeMaxMm: bbDepthRes.conservative.valueMm,
      });
    }

    const obsCount = Math.max(0, Math.min(12, Math.floor(Number(project.obstacleCount) || 0)));
    for (let i = 1; i <= obsCount; i++) {
      const pId = projectMeasureId(project, `obstacle_${i}_projection`);
      const pRes = resolveCanonicalMeasurement(session, pId);
      if (pRes.statuses.collection_status === 'collected') {
        obstacleProjections.push({
          entity: `obstacle_${i}`,
          label: `Obstáculo ${i} — projeção`,
          measureId: pId,
          canonicalMm: pRes.representative.valueMm,
          conservativeMaxMm: pRes.conservative.valueMm,
        });
      }
    }

    const cfId = projectMeasureId(project, 'clearance_front');
    const cfRes = resolveCanonicalMeasurement(session, cfId);
    if (cfRes.statuses.collection_status === 'collected') {
      frontClearance = {
        measureId: cfId,
        representativeMm: cfRes.representative.valueMm,
        meanMm: cfRes.statistics.meanMm,
        conservativeMinMm: cfRes.conservative.valueMm,
        maxObservedMm: cfRes.statistics.maxMm,
      };
    }
  }

  return {
    roomDepthMm,
    nicheCavityDepthMm,
    obstacleProjections,
    maxObstacleProjectionMm: obstacleProjections.length
      ? Math.max(...obstacleProjections.map((o) => o.conservativeMaxMm ?? o.canonicalMm ?? 0))
      : null,
    coatingThicknessMm,
    panelStandoffMm,
    frontClearance,
    projectElementDepthMm,
    validPlanEnvelopeDepthMm:
      project && project.kind !== 'room'
        ? project.kind === 'wall'
          ? nicheCavityDepthMm
          : nicheCavityDepthMm
        : roomDepthMm,
    usedBaseboardAsPlanDepth: false,
  };
}

// ============================================================================
// §15. Inteligência aplicada aos pontos elétricos, obstáculos e interferências
// ============================================================================

/**
 * Modela cada ponto elétrico e obstáculo como entidade geométrica e detecta
 * interferências sem inferir tubulações embutidas (§15).
 * @param {object|null|undefined} session
 * @param {object|null|undefined} [projectOverride]
 */
export function analyzeElectricalAndObstacles(session, projectOverride = null) {
  const pub = session ? withPublicationMeasures(session) : null;
  const project = projectOverride || (pub ? activeSurveyProject(pub) : null);
  if (!project || project.kind === 'room') {
    return {
      applicable: false,
      electricalPoints: [],
      pairwiseDistances: [],
      baseboardObstacle: null,
      otherObstacles: [],
      interferences: [],
    };
  }

  const elecCount = effectiveElectricalCount(project);
  const electricalPoints = [];

  for (let i = 1; i <= elecCount; i++) {
    const keys = electricalFieldKeys(i);
    const xId = projectMeasureId(project, keys.position);
    const yId = projectMeasureId(project, keys.height);
    const fnId = projectMeasureId(project, keys.function);
    const wId = projectMeasureId(project, keys.plate);
    const hId = projectMeasureId(project, keys.plateHeight);

    const xRes = resolveCanonicalMeasurement(session, xId);
    const yRes = resolveCanonicalMeasurement(session, yId);
    const fnRes = resolveCanonicalMeasurement(session, fnId);
    const wRes = resolveCanonicalMeasurement(session, wId);
    const hRes = resolveCanonicalMeasurement(session, hId);

    const centerXMm = xRes.representative.valueMm;
    const centerYMm = yRes.representative.valueMm ?? (i === 1 ? xRes.observations.stationMm : null);
    const plateWidthMm = wRes.conservative.valueMm ?? wRes.representative.valueMm;
    const plateHeightMm = hRes.conservative.valueMm ?? hRes.representative.valueMm;
    const fnVal = fnRes.representative.qualitativeValue;

    const bounds =
      centerXMm != null &&
      centerYMm != null &&
      plateWidthMm != null &&
      plateWidthMm > 0 &&
      plateHeightMm != null &&
      plateHeightMm > 0
        ? {
            xMinMm: roundMm(centerXMm - plateWidthMm / 2),
            xMaxMm: roundMm(centerXMm + plateWidthMm / 2),
            yMinMm: roundMm(centerYMm - plateHeightMm / 2),
            yMaxMm: roundMm(centerYMm + plateHeightMm / 2),
            axisAlignedAssumption: true,
          }
        : null;

    electricalPoints.push({
      id: `electrical_point_${i}`,
      index: i,
      label: `Ponto elétrico ${i}`,
      centerXMm,
      centerYMm,
      plateWidthMm,
      plateHeightMm,
      projectionZMm: null,
      functionValue: fnVal,
      functionConfirmed: Boolean(fnVal && fnVal !== 'unidentified'),
      functionStatusLabel: !fnVal
        ? 'Informação ausente ou pendente de confirmação'
        : fnVal === 'unidentified'
          ? 'Não identificada (pendente de confirmação)'
          : fnVal,
      face: 'internal',
      requiresRearAccess: Boolean(fnVal !== 'none'),
      bounds,
      cutoutNotePtBr:
        'A dimensão externa do espelho representa a ocupação superficial e não equivale automaticamente à dimensão de recorte da caixa/marcenaria.',
      evidenceIds: [
        ...new Set([
          ...xRes.evidenceIds,
          ...yRes.evidenceIds,
          ...fnRes.evidenceIds,
          ...wRes.evidenceIds,
          ...hRes.evidenceIds,
        ]),
      ],
      sourceMeasureIds: [xId, yId, fnId, wId, hId],
    });
  }

  // Distâncias par-a-par entre centros e bordas (§15.2)
  const pairwiseDistances = [];
  for (let a = 0; a < electricalPoints.length; a++) {
    for (let b = a + 1; b < electricalPoints.length; b++) {
      const pA = electricalPoints[a];
      const pB = electricalPoints[b];
      if (pA.centerXMm == null || pB.centerXMm == null) continue;
      const centerDeltaXMm = roundMm(Math.abs(pB.centerXMm - pA.centerXMm));
      const centerDeltaYMm =
        pA.centerYMm != null && pB.centerYMm != null
          ? roundMm(Math.abs(pB.centerYMm - pA.centerYMm))
          : null;
      const euclideanCenterMm =
        centerDeltaYMm != null
          ? roundMm(Math.sqrt(centerDeltaXMm ** 2 + centerDeltaYMm ** 2))
          : null;
      let edgeGapXMm = null;
      let edgeGapYMm = null;
      let platesOverlap = false;
      if (pA.bounds && pB.bounds) {
        edgeGapXMm = roundMm(
          Math.max(pA.bounds.xMinMm, pB.bounds.xMinMm) -
            Math.min(pA.bounds.xMaxMm, pB.bounds.xMaxMm)
        );
        edgeGapYMm = roundMm(
          Math.max(pA.bounds.yMinMm, pB.bounds.yMinMm) -
            Math.min(pA.bounds.yMaxMm, pB.bounds.yMaxMm)
        );
        platesOverlap = edgeGapXMm < 0 && edgeGapYMm < 0;
      }
      pairwiseDistances.push({
        fromId: pA.id,
        toId: pB.id,
        fromLabel: pA.label,
        toLabel: pB.label,
        centerDeltaXMm,
        centerDeltaYMm,
        euclideanCenterMm,
        edgeGapXMm,
        edgeGapYMm,
        platesOverlap,
      });
    }
  }

  // Rodapé como obstáculo linear na base
  const bbHId = projectMeasureId(project, 'baseboard_height');
  const bbDId = projectMeasureId(project, 'baseboard_depth');
  const bbHRes = resolveCanonicalMeasurement(session, bbHId);
  const bbDRes = resolveCanonicalMeasurement(session, bbDId);
  const bbKeep =
    project.intervention?.baseboard?.present === 'yes' &&
    project.intervention?.baseboard?.action !== 'remove' &&
    project.intervention?.baseboard?.interference !== 'no';
  const baseboardObstacle =
    bbHRes.statuses.collection_status === 'collected' ||
    bbDRes.statuses.collection_status === 'collected'
      ? {
          id: 'baseboard',
          label: 'Rodapé existente',
          representativeHeightMm: bbHRes.representative.valueMm,
          conservativeHeightMm: bbHRes.conservative.valueMm,
          representativeProjectionMm: bbDRes.representative.valueMm,
          conservativeProjectionMm: bbDRes.conservative.valueMm,
          interferesWithIntervention: bbKeep,
        }
      : null;

  // Detecção determinística de interferências (§15.3)
  const interferences = [];
  const axes = synthesizeProjectAxes(pub, project);
  const minWallWidth = axes.width?.minMm ?? null;

  if (baseboardObstacle && baseboardObstacle.interferesWithIntervention) {
    interferences.push({
      id: 'interference_baseboard_panel',
      kind: 'baseboard_interference',
      severity: 'medium',
      entities: ['baseboard', 'main_component'],
      descriptionPtBr: `Rodapé mantido com altura conservadora de ${baseboardObstacle.conservativeHeightMm != null ? fmtPt(baseboardObstacle.conservativeHeightMm) : '—'} mm e projeção de ${baseboardObstacle.conservativeProjectionMm != null ? fmtPt(baseboardObstacle.conservativeProjectionMm) : '—'} mm interfere no apoio/face inferior do projeto.`,
      sourceMeasureIds: [bbHId, bbDId],
    });
  }

  for (const pt of electricalPoints) {
    if (
      pt.bounds &&
      baseboardObstacle?.conservativeHeightMm != null &&
      pt.bounds.yMinMm < baseboardObstacle.conservativeHeightMm
    ) {
      interferences.push({
        id: `interference_${pt.id}_baseboard`,
        kind: 'electrical_baseboard_overlap',
        severity: 'high',
        entities: [pt.id, 'baseboard'],
        descriptionPtBr: `${pt.label} (borda inferior Y = ${fmtPt(pt.bounds.yMinMm)} mm) invade a faixa conservadora do rodapé (${fmtPt(baseboardObstacle.conservativeHeightMm)} mm).`,
        sourceMeasureIds: [...pt.sourceMeasureIds, bbHId],
      });
    }
    if (
      pt.bounds &&
      minWallWidth != null &&
      (pt.bounds.xMinMm < 0 || pt.bounds.xMaxMm > minWallWidth)
    ) {
      interferences.push({
        id: `interference_${pt.id}_wall_edge`,
        kind: 'electrical_outside_wall_bounds',
        severity: 'high',
        entities: [pt.id, 'wall_bounds'],
        descriptionPtBr: `${pt.label} (X = ${fmtPt(pt.bounds.xMinMm)}..${fmtPt(pt.bounds.xMaxMm)} mm) excede os limites horizontais observados (${fmtPt(minWallWidth)} mm).`,
        sourceMeasureIds: pt.sourceMeasureIds,
      });
    }
    if (pt.centerXMm != null && pt.centerYMm != null && project.kind === 'wall') {
      interferences.push({
        id: `interface_${pt.id}_panel`,
        kind: 'panel_electrical_interface',
        severity: pt.functionConfirmed ? 'info' : 'medium',
        entities: [pt.id, 'panel'],
        descriptionPtBr: `${pt.label} centrado em (${fmtPt(pt.centerXMm)}; ${fmtPt(pt.centerYMm)}) mm${pt.bounds ? `, ocupando X [${fmtPt(pt.bounds.xMinMm)}..${fmtPt(pt.bounds.xMaxMm)}] e Y [${fmtPt(pt.bounds.yMinMm)}..${fmtPt(pt.bounds.yMaxMm)}] mm` : ''}: prever usinagem/acesso compatível com ${pt.functionConfirmed ? pt.functionValue : 'função ainda pendente de confirmação'}.`,
        sourceMeasureIds: pt.sourceMeasureIds,
      });
    }
  }

  for (const pair of pairwiseDistances) {
    if (pair.platesOverlap) {
      interferences.push({
        id: `interference_${pair.fromId}_${pair.toId}`,
        kind: 'electrical_plates_overlap',
        severity: 'high',
        entities: [pair.fromId, pair.toId],
        descriptionPtBr: `Sobreposição geométrica entre espelhos de ${pair.fromLabel} e ${pair.toLabel} (conferir coordenadas X/Y ou conjunto conjugado).`,
        sourceMeasureIds: [],
      });
    }
  }

  return {
    applicable: true,
    electricalPoints,
    pairwiseDistances,
    baseboardObstacle,
    interferences,
    embeddedConduitPathInferred: false,
  };
}

// ============================================================================
// §16. Avaliação paramétrica de circulação e espaço remanescente
// ============================================================================

/**
 * Análise paramétrica do impacto de projeção sobre o espaço frontal disponível (§16).
 * Evita dupla contagem e verifica compatibilidade de referência geométrica.
 * @param {object|null|undefined} session
 * @param {object|null|undefined} [projectOverride]
 * @param {{
 *   spacersMm?: number|null,
 *   structureMm?: number|null,
 *   claddingMm?: number|null,
 *   tvMountMm?: number|null,
 *   tvThicknessMm?: number|null,
 *   salientElementsMm?: number|null,
 *   totalProjectionOverrideMm?: number|null,
 *   minRequiredCirculationMm?: number|null,
 *   referenceCompatible?: boolean,
 * }} [params]
 */
export function evaluateFrontCirculation(session, projectOverride = null, params = {}) {
  const depthInfo = resolveDepthSemantics(session, projectOverride);
  const project = projectOverride || (session ? activeSurveyProject(session) : null);
  const pCirc =
    project?.circulationParams && typeof project.circulationParams === 'object'
      ? project.circulationParams
      : {};
  const merged = { ...pCirc, ...params };

  const observedConservativeMm = depthInfo.frontClearance?.conservativeMinMm ?? null;
  const observedMeanMm = depthInfo.frontClearance?.meanMm ?? null;
  if (observedConservativeMm == null) {
    return {
      available: false,
      reason: 'Espaço frontal não coletado.',
      observedConservativeMm: null,
      observedMeanMm: null,
      totalProjectionMm: null,
      remainingSpaceMm: null,
    };
  }

  const components = {
    spacersMm: finiteNum(merged.spacersMm) ?? 0,
    structureMm: finiteNum(merged.structureMm) ?? 0,
    claddingMm: finiteNum(merged.claddingMm) ?? 0,
    tvMountMm: finiteNum(merged.tvMountMm) ?? 0,
    tvThicknessMm: finiteNum(merged.tvThicknessMm) ?? 0,
    salientElementsMm: finiteNum(merged.salientElementsMm) ?? 0,
  };
  const hasAnyComponent = Object.values(components).some(
    (v) => typeof v === 'number' && Number.isFinite(v) && v > 0
  );
  const overrideTotal = finiteNum(merged.totalProjectionOverrideMm);
  // Se totalProjectionOverrideMm for informado, usa exclusivamente ele (sem somar componentes duas vezes!).
  const sumComponents = roundMm(
    components.spacersMm +
      components.structureMm +
      components.claddingMm +
      components.tvMountMm +
      components.tvThicknessMm +
      components.salientElementsMm
  );
  const totalProjectionMm =
    overrideTotal != null ? overrideTotal : hasAnyComponent ? sumComponents : null;

  const referenceCompatible = merged.referenceCompatible !== false;
  const remainingSpaceMm =
    totalProjectionMm != null && referenceCompatible
      ? roundMm(observedConservativeMm - totalProjectionMm)
      : null;

  const minRequiredMm = finiteNum(merged.minRequiredCirculationMm);
  const meetsRequirement =
    remainingSpaceMm != null && minRequiredMm != null ? remainingSpaceMm >= minRequiredMm : null;

  return {
    available: true,
    observedConservativeMm,
    observedMeanMm,
    totalProjectionMm,
    projectionSource:
      overrideTotal != null
        ? 'override_single_total'
        : hasAnyComponent
          ? 'component_sum'
          : 'not_specified',
    components: overrideTotal != null ? null : components,
    countedTwice: false,
    referenceCompatible,
    remainingSpaceMm,
    minRequiredCirculationMm: minRequiredMm,
    meetsRequirement,
    summaryPtBr:
      remainingSpaceMm != null
        ? `Espaço frontal conservador: ${fmtPt(observedConservativeMm)} mm − Projeção total estimada: ${fmtPt(totalProjectionMm)} mm = Espaço livre remanescente: ${fmtPt(remainingSpaceMm)} mm${
            minRequiredMm != null
              ? meetsRequirement
                ? ` (atende mínimo de ${fmtPt(minRequiredMm)} mm)`
                : ` (ABAIXO do mínimo de ${fmtPt(minRequiredMm)} mm!)`
              : ''
          }.`
        : `Espaço frontal conservador observado: ${fmtPt(observedConservativeMm)} mm (média ${fmtPt(observedMeanMm ?? observedConservativeMm)} mm). Informe a projeção do conjunto para calcular a passagem remanescente.`,
  };
}

// ============================================================================
// §13. Determinação dos 4 níveis de envelope geométrico utilizável
// ============================================================================

/**
 * Tipos de projeto que exigem checkbox explícito e separado de verificação de instalação na UI.
 * Para projetos sem etapa separada (wall, niche, sink, room), a aprovação técnica formal da
 * revisão atual sincroniza a verificação de instalação quando não houver bloqueios reais.
 * @param {object|null|undefined} project
 */
function hasSeparateInstallationSignoff(project) {
  return Boolean(project && ['curtain', 'blind'].includes(project.kind));
}

/**
 * Verifica se a sessão possui aprovação formal válida na revisão atual.
 * @param {object|null|undefined} session
 */
function hasValidFabricationApproval(session) {
  const fabApproval = session?.fabricationApproval;
  const activeProjId = (session ? activeSurveyProject(session)?.id : null) || 'whole';
  const sigMatches =
    typeof fabApproval?.contentSignature === 'string' &&
    fabApproval.contentSignature.length > 0 &&
    fabApproval.contentSignature === computeFabricationContentSignature(session);
  return Boolean(
    fabApproval &&
    fabApproval.surveyRevision === (session?.surveyRevision || 1) &&
    (!fabApproval.projectId || fabApproval.projectId === activeProjId) &&
    sigMatches &&
    typeof fabApproval.responsible === 'string' &&
    fabApproval.responsible.trim() &&
    typeof fabApproval.justification === 'string' &&
    fabApproval.justification.trim() &&
    session?.technicalReviewStatus === 'approved_for_declared_purpose'
  );
}

/**
 * Indica se a verificação de instalação está satisfeita para o projeto ativo.
 * @param {object|null|undefined} session
 * @param {object|null|undefined} project
 */
function isInstallationVerifiedForProject(session, project) {
  if (project?.installationVerified === true) return true;
  if (!hasSeparateInstallationSignoff(project) && hasValidFabricationApproval(session)) {
    return true;
  }
  return false;
}

/**
 * Calcula e distingue os 4 conceitos de envelope geométrico (§13):
 * 1. Envelope dimensional observado
 * 2. Envelope geométrico reconstruído (+ maior retângulo inscritível quando determinado)
 * 3. Envelope conservador para projeto
 * 4. Envelope efetivamente validado para instalação
 *
 * @param {object|null|undefined} session
 * @param {object|null|undefined} [projectOverride]
 * @param {{
 *   fabricationClearanceMm?: number|null,
 *   installationClearanceMm?: number|null,
 *   uncertaintyMarginMm?: number|null,
 * }} [designOpts]
 */
export function evaluateGeometricEnvelopes(session, projectOverride = null, designOpts = {}) {
  const pub = session ? withPublicationMeasures(session) : null;
  const project = projectOverride || (pub ? activeSurveyProject(pub) : null);
  if (!project || project.kind === 'room') {
    return { applicable: false };
  }

  const corr = correlateWidthsHeightsAndDiagonals(session, project);
  const plumb = analyzePlumbGeometry(session, project);
  const flatness = analyzeFlatnessGrid(session, project);
  const depth = resolveDepthSemantics(session, project);
  const elecObs = analyzeElectricalAndObstacles(session, project);
  const datum = evaluateSpatialDatum(session, project);

  const minWidthMm = corr.widths?.minObservedMm ?? null;
  const maxWidthMm = corr.widths?.maxObservedMm ?? null;
  const minHeightMm = corr.heights?.minObservedMm ?? null;
  const maxHeightMm = corr.heights?.maxObservedMm ?? null;
  const refAreaM2 =
    minWidthMm != null && minHeightMm != null
      ? round2((minWidthMm * minHeightMm) / 1_000_000)
      : null;

  // 1. Envelope dimensional observado
  const observedDimensional = {
    minWidthMm,
    maxWidthMm,
    minHeightMm,
    maxHeightMm,
    minCavityDepthMm: depth.nicheCavityDepthMm,
    referenceAreaM2: refAreaM2,
    guaranteesRectangularFit: false,
    notePtBr:
      minWidthMm != null && minHeightMm != null
        ? `Menor largura observada ${fmtPt(minWidthMm)} mm × menor altura observada ${fmtPt(minHeightMm)} mm (área retangular de referência ~${fmtPt(refAreaM2)} m²). NÃO garante instalação direta de painel retangular ${fmtPt(minWidthMm)} × ${fmtPt(minHeightMm)} mm sem avaliar folgas e interferências.`
        : 'Dimensões básicas incompletas para o envelope dimensional observado.',
  };

  // 2. Envelope geométrico reconstruído & maior retângulo utilizável (RN-02: sem bloqueios por planicidade ou vão do prumo)
  const missingReconstruction = [];
  if (minWidthMm == null || minHeightMm == null) {
    missingReconstruction.push('Larguras ou alturas mínimas ausentes');
  }
  if (!corr.diagonals?.measured) {
    missingReconstruction.push('Diagonais / esquadro fino do contorno não verificados (opcional)');
  } else if (corr.diagonals.outOfSquareIndication) {
    missingReconstruction.push(
      'Diagonais indicam distorção angular/trapézio — requer coordenadas dos vértices para reconstrução única'
    );
  } else if (!corr.diagonals.pointsConfirmed || !corr.diagonals.planeConfirmed) {
    missingReconstruction.push(
      'Pontos e plano das diagonais não confirmados (diagonais iguais isoladas não provam retângulo)'
    );
  }

  const geometryDetermined = missingReconstruction.length === 0;
  const bbCutMm =
    elecObs.baseboardObstacle?.interferesWithIntervention &&
    elecObs.baseboardObstacle.conservativeHeightMm != null
      ? elecObs.baseboardObstacle.conservativeHeightMm
      : 0;
  let largestUsableRectangle = null;
  if (geometryDetermined && minWidthMm != null && minHeightMm != null) {
    const diagSkewLossMm =
      corr.diagonals?.differenceMm != null && corr.diagonals.differenceMm > 0
        ? roundMm(
            (corr.diagonals.differenceMm * minHeightMm) / (2 * Math.hypot(minWidthMm, minHeightMm))
          )
        : 0;
    const usableW = Math.max(0, roundMm(minWidthMm - diagSkewLossMm));
    const usableH = Math.max(0, roundMm(minHeightMm - bbCutMm));
    largestUsableRectangle = {
      widthMm: usableW,
      heightMm: usableH,
      xMinMm: roundMm(diagSkewLossMm / 2),
      xMaxMm: roundMm(diagSkewLossMm / 2 + usableW),
      yMinMm: bbCutMm,
      yMaxMm: minHeightMm,
      areaM2: round2((usableW * usableH) / 1_000_000),
    };
  }

  const reconstructedGeometric = {
    status: geometryDetermined ? 'determined' : 'underdetermined',
    largestUsableRectangle,
    missingForReconstruction: missingReconstruction,
  };

  // 3. Envelope conservador para projeto (RN-02: nunca travado por ausência de diagonais/prumo/planicidade!)
  const settings =
    session?.settings && typeof session.settings === 'object' ? session.settings : {};
  const explicitInstallClearance =
    finiteNum(designOpts.installationClearanceMm) ??
    (settings.clearanceSpecified === true &&
    finiteNum(settings.clearanceMm) != null &&
    settings.clearanceMm >= 0
      ? finiteNum(settings.clearanceMm)
      : null);
  const explicitFabClearance = finiteNum(designOpts.fabricationClearanceMm) ?? 0;
  const explicitUncertaintyMargin = finiteNum(designOpts.uncertaintyMarginMm);

  const projSteps = projectSteps(session, project) || [];
  const mandatoryWidthHeightMissing = projSteps.some((st) => {
    if (!/(?:^|::|_)(?:width|height|lining_height|stone_underside)_[123]$/.test(st.id))
      return false;
    if (st.dispensed || !st.required) return false;
    const m = session?.measures?.[st.id];
    return !m || m.status !== 'ok' || m.needsRecollect === true;
  });

  const isTreatmentKind = project.kind === 'curtain' || project.kind === 'blind';
  const treatmentSize = isTreatmentKind ? criticalTreatmentSize(session, project) : null;

  const missingDesign = [];
  if (minWidthMm == null || minHeightMm == null || mandatoryWidthHeightMissing) {
    missingDesign.push('Larguras ou alturas obrigatórias pendentes');
  }
  if (isTreatmentKind) {
    if (!project.mounting || project.mounting === 'unknown') {
      missingDesign.push('Tipo de instalação (dentro do vão, sobreposta ou no teto) não definido');
    } else if (
      project.mounting === 'ceiling' &&
      (!project.ceiling || project.ceiling === 'unknown')
    ) {
      missingDesign.push('Condição do teto/cortineiro não definida para instalação no teto');
    } else if (treatmentSize && (treatmentSize.widthMm == null || treatmentSize.heightMm == null)) {
      missingDesign.push(
        'Transpasse/recolhimento lateral pendente para instalação sobreposta/no teto'
      );
    }
  }
  if (explicitInstallClearance == null) {
    missingDesign.push('Folga total de instalação não definida para o projeto');
  }

  const designAssumptions = [];
  if (!corr.diagonals?.measured) {
    designAssumptions.push(
      'Esquadro fino (diagonais) não verificado ou inconclusivo — cota derivada das larguras/alturas mínimas observadas.'
    );
  }
  if (!plumb.primary?.collected) {
    designAssumptions.push('Desvio de prumo opcional não coletado (informativo).');
  } else if (plumb.primary.effectiveHeightMm == null) {
    designAssumptions.push(
      `Desvio de prumo registrado (${fmtPt(plumb.primary.maxMagnitudeMm)} mm máx.) sem vão vertical efetivo informado (informativo).`
    );
  }
  if (flatness.applicable && !flatness.evaluated) {
    designAssumptions.push(
      'Planicidade fina 3×3 / regularidade superficial não avaliadas (opcionais).'
    );
  }

  const flushWallFix =
    project?.intervention?.installMethod === 'glue' ||
    project?.intervention?.installMethod === 'direct_fix';
  const appliedBbHeightCutMm = largestUsableRectangle ? bbCutMm : flushWallFix ? bbCutMm : 0;
  if (bbCutMm > 0 && appliedBbHeightCutMm === 0) {
    designAssumptions.push(
      `Rodapé existente mantido (H máx. ${fmtPt(bbCutMm)} mm): prever recorte traseiro ou tarugo de afastamento no detalhamento.`
    );
  }
  const canRecommendDesign =
    missingDesign.length === 0 && minWidthMm != null && minHeightMm != null;
  const uMargin = explicitUncertaintyMargin ?? 0;
  const baseSuggestedWidthMm =
    isTreatmentKind && treatmentSize?.widthMm != null
      ? treatmentSize.widthMm
      : (largestUsableRectangle?.widthMm ?? minWidthMm);
  const baseSuggestedHeightMm =
    isTreatmentKind && treatmentSize?.heightMm != null
      ? treatmentSize.heightMm
      : (largestUsableRectangle?.heightMm ??
        (minHeightMm != null ? Math.max(0, roundMm(minHeightMm - appliedBbHeightCutMm)) : null));
  const conservativeDesign = {
    status: canRecommendDesign ? 'recommended' : 'insufficient_verifications',
    suggestedWidthMm: canRecommendDesign
      ? roundMm(baseSuggestedWidthMm - uMargin - explicitFabClearance - explicitInstallClearance)
      : null,
    suggestedHeightMm: canRecommendDesign
      ? roundMm(baseSuggestedHeightMm - uMargin - explicitFabClearance - explicitInstallClearance)
      : null,
    breakdown: {
      observedMinWidthMm: minWidthMm,
      observedMinHeightMm: minHeightMm,
      baseboardDeductionMm: appliedBbHeightCutMm,
      uncertaintyMarginMm: explicitUncertaintyMargin,
      fabricationClearanceMm: explicitFabClearance,
      installationClearanceMm: explicitInstallClearance,
    },
    assumptions: designAssumptions,
    notes: designAssumptions,
    missingInputs: missingDesign,
  };

  // 4. Envelope efetivamente validado para instalação (RN-02: sem bloqueios por opcionais)
  const installationBlockers = [...missingDesign];
  if (!datum.datumRegistered) {
    installationBlockers.push('Datum físico não registrado');
  }
  if (!isInstallationVerifiedForProject(session, project)) {
    installationBlockers.push('Verificação técnica de instalação não assinada');
  }

  const installationConditions = [];
  if (explicitInstallClearance === 0) {
    installationConditions.push(
      'Folga global configurada em 0 mm: deduzir folgas reais de montagem, dilatação e regulagem no detalhamento executivo.'
    );
  }
  if (!geometryDetermined) {
    installationConditions.push(
      'Esquadro fino (diagonais) não determinado: o vão mínimo observado não garante encaixe direto de painel retangular sem folga perimetral ou ajuste em obra.'
    );
  }
  if (
    elecObs.baseboardObstacle?.interferesWithIntervention &&
    elecObs.baseboardObstacle.conservativeHeightMm != null &&
    !geometryDetermined
  ) {
    installationConditions.push(
      `Rodapé interferente registrado (${fmtPt(elecObs.baseboardObstacle.conservativeHeightMm)} × ${fmtPt(elecObs.baseboardObstacle.conservativeProjectionMm ?? 0)} mm): prever recorte traseiro, apoio superior ou remoção antes da usinagem.`
    );
  }
  if (
    isFocusedProject(session) &&
    ['wall', 'niche'].includes(String(project?.kind || '')) &&
    project?.ceiling === 'unknown'
  ) {
    installationConditions.push(
      'Condição de forro ainda não conferida: confirmar interface superior antes do fechamento definitivo.'
    );
  }
  const activeZones = planningZonesForActiveScope(session);
  if (activeZones.length === 0) {
    installationConditions.push(
      'Lista de corte não elaborada nesta revisão: liberação refere-se ao envelope as-built de referência para detalhamento executivo.'
    );
  }

  const validatedForInstallation = {
    status: installationBlockers.length === 0 ? 'validated' : 'not_determined',
    widthMm: installationBlockers.length === 0 ? conservativeDesign.suggestedWidthMm : null,
    heightMm: installationBlockers.length === 0 ? conservativeDesign.suggestedHeightMm : null,
    depthMm: installationBlockers.length === 0 ? depth.nicheCavityDepthMm : null,
    fitMode:
      installationBlockers.length === 0
        ? geometryDetermined && (explicitInstallClearance ?? 0) > 0
          ? 'direct_rectangular_fit'
          : 'requires_executive_detailing'
        : null,
    conditions: installationBlockers.length === 0 ? installationConditions : [],
    blockers: installationBlockers,
  };

  return {
    applicable: true,
    observedDimensional,
    reconstructedGeometric,
    conservativeDesign,
    validatedForInstallation,
  };
}

// ============================================================================
// §18. Completude ponderada do levantamento & §19. Gate de aptidão para fabricação
// ============================================================================

const APPLICABILITY_WEIGHTS = {
  mandatory: 3.0,
  conditional: 2.5,
  recommended: 1.5,
  optional: 0.5,
  not_applicable: 0,
};

/**
 * Calcula indicadores independentes e ponderados de completude (§18).
 * Medidas não aplicáveis NUNCA reduzem a completude.
 * @param {object|null|undefined} session
 * @param {Array<object>} [stepsOverride]
 */
export function evaluateSurveyCompleteness(session, stepsOverride = null) {
  const steps =
    Array.isArray(stepsOverride) && stepsOverride.length
      ? stepsOverride.filter((s) => !s.kind || s.kind === 'measure')
      : defaultMeasureStepsForReadiness(session);
  const resolvedList = resolveAllCanonicalMeasurements(session, steps);

  const totalItems = resolvedList.length;
  let notApplicableCount = 0;
  let applicableTotal = 0;
  let applicableDone = 0;
  let mandatoryTotal = 0;
  let mandatoryDone = 0;
  let criticalTotal = 0;
  let criticalDone = 0;
  let weightedNum = 0;
  let weightedDen = 0;
  let recollectionPendencies = 0;
  let blockingTechReviewPendencies = 0;
  let advisoryTechReviewPendencies = 0;

  const missingBreakdown = {
    not_yet_collected: 0,
    not_applicable: 0,
    impossible_to_measure: 0,
    temporarily_inaccessible: 0,
    invalid_measurement: 0,
    recollection_needed: 0,
    optional_advisory_recollect: 0,
    unknown_information: 0,
  };

  // Reaproveitamento rastreável (§17.5): se `surface_regularity` está pendente mas >=3 pontos da grade 3x3 foram medidos, ou vice-versa
  const flatnessMeasuredCount = resolvedList.filter(
    (r) =>
      /(?:^|::|_)flatness_\d+/.test(r.measurementId) && r.statuses.collection_status === 'collected'
  ).length;
  const surfaceRegularityCollected = resolvedList.some(
    (r) =>
      /(?:^|::|_)surface_regularity$/.test(r.measurementId) &&
      r.statuses.collection_status === 'collected'
  );

  for (const r of resolvedList) {
    const cls = r.applicability.classification;
    const isCollectedValid =
      r.statuses.collection_status === 'collected' &&
      r.statuses.metrological_status !== 'requires_recollection' &&
      r.statuses.metrological_status !== 'inconsistent';
    const satisfiedBySurfaceReuse =
      /(?:^|::|_)surface_regularity$/.test(r.measurementId) &&
      !isCollectedValid &&
      flatnessMeasuredCount >= 3;

    if (cls === 'not_applicable' || r.statuses.collection_status === 'not_applicable') {
      notApplicableCount += 1;
      missingBreakdown.not_applicable += 1;
      continue;
    }

    applicableTotal += 1;
    const done = isCollectedValid || satisfiedBySurfaceReuse;
    if (done) applicableDone += 1;

    const weight = APPLICABILITY_WEIGHTS[cls] ?? 1.0;
    weightedDen += weight;
    if (done) weightedNum += weight;
    else if (r.statuses.collection_status === 'partially_collected') weightedNum += weight * 0.35;

    if (cls === 'mandatory' || cls === 'conditional') {
      mandatoryTotal += 1;
      if (done) mandatoryDone += 1;
    }

    // RN-01: Nenhum item opcional bloqueia criticalVerificationsCompletenessPct
    const isCritical =
      !isAlwaysOptionalRefinementId(r.measurementId) &&
      (cls === 'mandatory' || cls === 'conditional');
    if (isCritical) {
      criticalTotal += 1;
      if (done && r.statuses.purpose_aptitude_status === 'apt') criticalDone += 1;
    }

    if (r.statuses.metrological_status === 'requires_recollection' && cls !== 'optional') {
      recollectionPendencies += 1;
    }
    if (
      r.statuses.conformity_status === 'out_of_reference' ||
      r.statuses.metrological_status === 'inconsistent' ||
      r.statuses.purpose_aptitude_status === 'conditional'
    ) {
      if (cls === 'optional' && r.statuses.metrological_status !== 'inconsistent') {
        advisoryTechReviewPendencies += 1;
      } else {
        blockingTechReviewPendencies += 1;
      }
    }

    const ms = r.statuses.missing_state;
    if (ms === 'recollection_needed' && cls === 'optional') {
      missingBreakdown.optional_advisory_recollect += 1;
    } else if (ms && Object.prototype.hasOwnProperty.call(missingBreakdown, ms)) {
      missingBreakdown[ms] += 1;
    }
  }

  // Adiciona verificação crítica de referência geométrica (datum). Planicidade/prumo/diagonais são opcionais (RN-01).
  const project = session ? activeSurveyProject(session) : null;
  const datum = evaluateSpatialDatum(session, project);
  criticalTotal += 1;
  if (datum.datumRegistered) criticalDone += 1;
  else blockingTechReviewPendencies += 1;

  const activeProjIdForComp = project?.id || 'whole';
  const formalReviewApprovedOnRevision = Boolean(
    session?.technicalReviewStatus === 'approved_for_declared_purpose' &&
    (!session?.fabricationApproval ||
      (session.fabricationApproval.surveyRevision === (session?.surveyRevision || 1) &&
        (!session.fabricationApproval.projectId ||
          session.fabricationApproval.projectId === activeProjIdForComp))) &&
    blockingTechReviewPendencies === 0 &&
    recollectionPendencies === 0
  );
  const technicalReviewPendencies = formalReviewApprovedOnRevision
    ? 0
    : blockingTechReviewPendencies + advisoryTechReviewPendencies;

  const pct = (num, den) => (den > 0 ? roundMm((num / den) * 100) : 100);

  return {
    totalCatalogItems: totalItems,
    notApplicableItems: notApplicableCount,
    applicableItems: applicableTotal,
    applicableDone,
    mandatoryTotal,
    mandatoryDone,
    criticalTotal,
    criticalDone,
    overallCompletenessPct: pct(applicableDone, applicableTotal),
    applicableCompletenessPct: pct(applicableDone, applicableTotal),
    mandatoryCompletenessPct: pct(mandatoryDone, mandatoryTotal),
    criticalVerificationsCompletenessPct: pct(criticalDone, criticalTotal),
    weightedCompletenessPct: weightedDen > 0 ? roundMm((weightedNum / weightedDen) * 100) : 100,
    recollectionPendenciesCount: recollectionPendencies,
    technicalReviewPendenciesCount: technicalReviewPendencies,
    surfaceEquivalenceReused: !surfaceRegularityCollected && flatnessMeasuredCount >= 3,
    missingBreakdown,
  };
}

/**
 * Gate explícito e objetivo de aptidão para fabricação e instalação (§19).
 * O encerramento da coleta e o tipo de visita NUNCA determinam isoladamente aptidão.
 * @param {object|null|undefined} session
 * @param {Array<object>} [stepsOverride]
 */
export function evaluateFabricationReadiness(session, stepsOverride = null) {
  const project = session ? activeSurveyProject(session) : null;
  const steps =
    Array.isArray(stepsOverride) && stepsOverride.length
      ? stepsOverride.filter((s) => !s.kind || s.kind === 'measure')
      : defaultMeasureStepsForReadiness(session);
  const resolvedList = resolveAllCanonicalMeasurements(session, steps);
  const completeness = evaluateSurveyCompleteness(session, steps);
  const datum = evaluateSpatialDatum(session, project);
  const envelopes = evaluateGeometricEnvelopes(session, project);
  const ev = evaluateSession(session || {});

  /** @type {Array<{ code: string, category: string, message: string, stepId: string|null, intakeField?: string|null }>} */
  const blockers = [];

  // 1. Medições obrigatórias ausentes
  const missingMandatory = resolvedList.filter(
    (r) =>
      (r.applicability.classification === 'mandatory' ||
        r.applicability.classification === 'conditional') &&
      r.statuses.collection_status !== 'collected' &&
      r.statuses.collection_status !== 'not_applicable'
  );
  if (missingMandatory.length > 0) {
    blockers.push({
      code: 'mandatory_measurements_missing',
      category: 'collection',
      message: `${missingMandatory.length} medição(ões) obrigatória(s)/condicional(is) pendente(s): ${missingMandatory
        .slice(0, 3)
        .map((m) => m.title)
        .join(', ')}${missingMandatory.length > 3 ? '…' : ''}.`,
      stepId: missingMandatory[0].measurementId,
    });
  }

  // 2. Escopo adaptativo indefinido
  if (project && (project.kind === 'wall' || project.kind === 'niche')) {
    const interv = evaluateIntervention(project, session?.measures || null);
    if (!interv.scopeDefined && interv.scopeQuestion) {
      blockers.push({
        code: 'intervention_scope_incomplete',
        category: 'scope',
        message: `Definição da intervenção incompleta: ${interv.scopeQuestion}`,
        stepId: null,
        intakeField: 'lev-placement',
      });
    }
  } else if (project && (project.kind === 'curtain' || project.kind === 'blind')) {
    if (!project.mounting || project.mounting === 'unknown') {
      blockers.push({
        code: 'intervention_scope_incomplete',
        category: 'scope',
        message:
          'Definição da instalação incompleta: informe se a cortina/persiana será instalada dentro do vão, sobreposta ou no teto.',
        stepId: null,
        intakeField: 'survey-project-mounting',
      });
    } else if (
      project.mounting === 'ceiling' &&
      (!project.ceiling || project.ceiling === 'unknown')
    ) {
      blockers.push({
        code: 'intervention_scope_incomplete',
        category: 'scope',
        message:
          'Definição da instalação no teto incompleta: informe a condição do teto/cortineiro no escopo.',
        stepId: null,
        intakeField: 'survey-project-ceiling',
      });
    }
  }

  // 3. Datum indefinido
  if (!datum.datumRegistered) {
    blockers.push({
      code: 'datum_undefined',
      category: 'datum',
      message: 'Referência geométrica (datum físico de origem e nível) não estabelecida.',
      stepId: 'setup_datum',
    });
  }

  // 4. Recoletas pendentes, conflitos ou exceções metrológicas em itens OBRIGATÓRIOS (RN-02)
  const scopedZones = planningZonesForActiveScope(session);
  const referencedInZones = new Set(
    scopedZones.flatMap((z) => [...z.widthIds, ...z.heightIds, ...z.depthIds].filter(Boolean))
  );
  const badMetro = resolvedList.filter(
    (r) =>
      (r.applicability.classification === 'mandatory' ||
        r.applicability.classification === 'conditional' ||
        referencedInZones.has(r.measurementId)) &&
      (r.statuses.metrological_status === 'requires_recollection' ||
        r.statuses.metrological_status === 'inconsistent' ||
        r.consolidatedStatus.code === 'conflict')
  );
  if (badMetro.length > 0) {
    blockers.push({
      code: 'metrological_divergences_or_recollect',
      category: 'metrology',
      message: `${badMetro.length} medição(ões) obrigatória(s) com recoleta pendente, conflito ou dispersão acima do critério.`,
      stepId: badMetro[0].measurementId,
    });
  }

  // 5. Acabamentos futuros com impacto dimensional
  const pendingFinishes = session?.workCondition?.pendingFinishes;
  if (
    (Array.isArray(pendingFinishes) && pendingFinishes.length > 0) ||
    session?.workCondition?.floor === 'subfloor' ||
    project?.ceiling === 'planned'
  ) {
    blockers.push({
      code: 'pending_dimensional_finishes',
      category: 'site_condition',
      message:
        project?.ceiling === 'planned'
          ? 'Forro ou cortineiro futuro previsto no escopo com impacto dimensional direto.'
          : 'Acabamentos ou piso final pendentes na obra com impacto dimensional direto.',
      stepId: null,
      intakeField: project?.ceiling === 'planned' ? 'survey-project-ceiling' : 'work-floor',
    });
  }

  // 6. Envelope geométrico básico (apenas cotas determinantes obrigatórias; nunca por falta de diagonais/prumo/planicidade — RN-02)
  const hasDefinedZones = scopedZones.length > 0;
  if (
    envelopes.applicable &&
    (envelopes.observedDimensional?.minWidthMm == null ||
      envelopes.observedDimensional?.minHeightMm == null)
  ) {
    const missingBasicStep = resolvedList.find(
      (r) =>
        /(?:^|::|_)(?:width|height|lining_height|stone_underside)_[123]$/.test(r.measurementId) &&
        r.statuses.collection_status !== 'collected'
    );
    blockers.push({
      code: 'envelope_geometry_insufficient',
      category: 'envelope',
      message:
        'Geometria básica insuficiente para o envelope dimensional (larguras ou alturas obrigatórias ausentes).',
      stepId: missingBasicStep?.measurementId || null,
    });
  }
  if (
    envelopes.applicable &&
    !hasDefinedZones &&
    envelopes.conservativeDesign?.status !== 'recommended'
  ) {
    blockers.push({
      code: 'project_dimensions_undefined',
      category: 'design',
      message:
        'Dimensões finais de projeto, zonas de corte e folgas de instalação ainda não definidas.',
      stepId: null,
    });
  }

  // 10. Revisão técnica e aprovação formal para fabricação ausentes ou invalidadas por alteração pós-assinatura
  const fabApproval = session?.fabricationApproval;
  const activeProjId = project?.id || 'whole';
  const signatureMismatch = Boolean(
    fabApproval &&
    fabApproval.surveyRevision === (session?.surveyRevision || 1) &&
    (!fabApproval.projectId || fabApproval.projectId === activeProjId) &&
    fabApproval.contentSignature &&
    fabApproval.contentSignature !== computeFabricationContentSignature(session, project)
  );
  if (signatureMismatch) {
    blockers.push({
      code: 'review_changed_since_approval',
      category: 'approval',
      message:
        'Medidas, folgas ou condições da obra foram alteradas após a aprovação; reabra uma nova revisão e registre nova liberação.',
      stepId: null,
    });
  }
  const validApproval = Boolean(
    fabApproval &&
    !signatureMismatch &&
    typeof fabApproval.contentSignature === 'string' &&
    fabApproval.contentSignature.length > 0 &&
    fabApproval.contentSignature === computeFabricationContentSignature(session, project) &&
    fabApproval.surveyRevision === (session?.surveyRevision || 1) &&
    (!fabApproval.projectId || fabApproval.projectId === activeProjId) &&
    typeof fabApproval.responsible === 'string' &&
    fabApproval.responsible.trim() &&
    typeof fabApproval.justification === 'string' &&
    fabApproval.justification.trim() &&
    ev.process.technicalReview === 'approved_for_declared_purpose'
  );
  if (!validApproval && !signatureMismatch) {
    blockers.push({
      code: 'technical_review_approval_missing',
      category: 'approval',
      message: 'Revisão técnica formal e liberação rastreável para fabricação ainda não emitidas.',
      stepId: null,
    });
  }

  const isApt = blockers.length === 0;
  const isPendingApprovalOnly =
    !isApt &&
    blockers.length === 1 &&
    blockers[0].code === 'technical_review_approval_missing' &&
    ev.process.blockingPendencies.length === 0 &&
    ev.process.canApprove === true;
  const readinessConditions = Array.isArray(envelopes.validatedForInstallation?.conditions)
    ? [...envelopes.validatedForInstallation.conditions]
    : [];
  if (readinessConditions.length === 0) {
    if (!hasDefinedZones) {
      readinessConditions.push(
        'Lista de corte não elaborada nesta revisão: liberação refere-se ao envelope as-built de referência para detalhamento executivo.'
      );
    }
    if (
      isFocusedProject(session) &&
      ['wall', 'niche'].includes(String(project?.kind || '')) &&
      project?.ceiling === 'unknown'
    ) {
      readinessConditions.push(
        'Condição de forro ainda não conferida: confirmar interface superior antes do fechamento definitivo.'
      );
    }
  }
  const approvalScope =
    hasDefinedZones &&
    envelopes.reconstructedGeometric?.status === 'determined' &&
    (envelopes.conservativeDesign?.breakdown?.installationClearanceMm ?? 0) > 0 &&
    project?.ceiling !== 'unknown'
      ? 'cut_list_ready'
      : 'as_built_envelope_for_detailing';
  return {
    status: isApt ? 'apt' : isPendingApprovalOnly ? 'pending_approval' : 'not_apt',
    labelPtBr: isApt
      ? 'APTA PARA FABRICAÇÃO'
      : isPendingApprovalOnly
        ? 'APTA TECNICAMENTE (aguardando assinatura)'
        : 'NÃO APTA',
    aptForFabrication: isApt,
    aptForInstallation:
      isApt &&
      isInstallationVerifiedForProject(session, project) &&
      (envelopes.applicable === false ||
        envelopes.validatedForInstallation?.status === 'validated'),
    approvalScope,
    conditions: readinessConditions,
    surveyType: session?.surveyType || 'preliminary',
    collectionClosedDoesNotImplyAptitude: true,
    blockers,
    completeness,
    approvalTrace: validApproval ? fabApproval : null,
    ruleVersion: CANONICAL_MEASUREMENT_RULE_VERSION,
  };
}

/**
 * Registra aprovação formal rastreável para fabricação quando zero bloqueadores técnicos restarem (§19.2).
 * Qualquer alteração relevante posterior em medidas ou datum invalida esta aprovação via `applyInvalidatingChange`.
 * @param {object} session
 * @param {{ responsible: string, justification: string, renderSnapshot?: (session: any) => { reportText: string, json: object } }} meta
 */
export function approveSessionForFabrication(session, meta) {
  const responsible = String(meta?.responsible || session?.surveyorName || '').trim();
  const justification = String(meta?.justification || '').trim();
  if (!responsible || !justification) {
    return {
      ok: false,
      reason: 'responsible_and_justification_required',
      session,
      blockers: [],
    };
  }
  const now = new Date().toISOString();
  const rev = session?.surveyRevision || 1;
  const activeProjId = (session ? activeSurveyProject(session)?.id : null) || 'whole';
  const frozenId = `frozen_${session?.id || 'sess'}_${rev}`;
  const contentSignature = computeFabricationContentSignature(session);
  const approvalRecord = {
    approvedAt: now,
    responsible,
    surveyRevision: rev,
    projectId: activeProjId,
    justification,
    contentSignature,
    ruleVersion: CANONICAL_MEASUREMENT_RULE_VERSION,
  };
  const frozenSnapshot = {
    revisionId: frozenId,
    surveyRevision: rev,
    approvedAt: now,
    projectId: activeProjId,
    contentSignature,
    fabricationApproval: approvalRecord,
  };
  let candidate = {
    ...session,
    documentStatus: 'frozen',
    frozenRevisionId: frozenId,
    frozenIssuedAt: session?.frozenIssuedAt || now,
    frozenSnapshot,
    evaluationRevisionId: frozenId,
    technicalReviewStatus: 'approved_for_declared_purpose',
    technicalReviewPurpose: 'fabrication',
    technicalReviewResponsible: responsible,
    fabricationApproval: approvalRecord,
  };
  if (Array.isArray(candidate.surveyProjects) && candidate.surveyProjects.length > 0) {
    candidate = updateSurveyProject(candidate, {
      docRevisionState: extractSessionProjectDocState(candidate),
    });
  }
  const gate = evaluateFabricationReadiness(candidate);
  if (!gate.aptForFabrication) {
    return {
      ok: false,
      reason: 'blocked_by_readiness_gate',
      session,
      blockers: gate.blockers,
    };
  }
  const evaluation = evaluateSession(candidate);
  const evidence = stripEmbeddedMedia({
    measures: candidate.measures,
    settings: candidate.settings,
    datum: candidate.datum,
    workCondition: candidate.workCondition,
    proSequence: candidate.proSequence,
    planningZones: candidate.planningZones,
  });
  candidate = {
    ...candidate,
    frozenSnapshot: {
      ...frozenSnapshot,
      evidence,
      evaluation: {
        revisionId: frozenId,
        process: evaluation.process,
        pendencies: evaluation.pendencies,
        quantities: evaluation.quantities,
      },
      ...meta.renderSnapshot?.(candidate),
    },
  };
  if (Array.isArray(candidate.surveyProjects) && candidate.surveyProjects.length > 0) {
    candidate = updateSurveyProject(candidate, {
      docRevisionState: extractSessionProjectDocState(candidate),
    });
  }
  return { ok: true, session: candidate, readiness: gate };
}

/**
 * Consolida todo o pacote de inteligência geométrica da sessão para consumo por
 * UI, Relatório PDF, Diagnóstico Técnico e Exportadores.
 * @param {object|null|undefined} session
 * @param {Array<object>} [stepsOverride]
 */
export function buildGeometricIntelligenceReport(session, stepsOverride = null) {
  const project = session ? activeSurveyProject(session) : null;
  return {
    ruleVersion: CANONICAL_MEASUREMENT_RULE_VERSION,
    datum: evaluateSpatialDatum(session, project),
    plumb: analyzePlumbGeometry(session, project),
    flatness: analyzeFlatnessGrid(session, project),
    correlation: correlateWidthsHeightsAndDiagonals(session, project),
    depths: resolveDepthSemantics(session, project),
    electricalAndObstacles: analyzeElectricalAndObstacles(session, project),
    circulation: evaluateFrontCirculation(session, project),
    envelopes: evaluateGeometricEnvelopes(session, project),
    completeness: evaluateSurveyCompleteness(session, stepsOverride),
    readiness: evaluateFabricationReadiness(session, stepsOverride),
  };
}
