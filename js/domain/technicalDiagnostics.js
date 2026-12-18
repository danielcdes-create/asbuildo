// @ts-check
/**
 * PARTE VII (§24) — Motor de Diagnóstico Técnico Determinístico + Síntese Híbrida com Cache
 *
 * Princípios arquiteturais obrigatórios:
 * 1. Todos os achados, severidades, medições de origem e impactos vêm de regras determinísticas
 *    auditáveis sobre o modelo canônico (`validationEngine.js` + `geometricIntelligence.js`).
 * 2. Quando habilitado, um modelo de linguagem apenas redige síntese textual complementar a partir
 *    do JSON determinístico validado, NUNCA alterando números, status ou aptidão.
 * 3. Cache determinístico por hash (`inputHash`) e revisão (`surveyRevision`): enquanto as entradas
 *    não mudarem, reutiliza `session.aiDiagnostics` e invalida automaticamente ao editar medidas.
 */

import { activeSurveyProject, projectSteps } from './surveyProjects.js';
import {
  CANONICAL_MEASUREMENT_RULE_VERSION,
  resolveAllCanonicalMeasurements,
} from './validationEngine.js';
import {
  buildGeometricIntelligenceReport,
  evaluateFrontCirculation,
} from './geometricIntelligence.js';

export const TECHNICAL_DIAGNOSTICS_RULE_VERSION = 'nt-diag-2026.11';
export const AI_DIAGNOSTICS_SCHEMA_VERSION = 1;

/** @type {Record<string, string>} */
export const DIAGNOSTIC_CATEGORY_LABELS = Object.freeze({
  dimensional_variation: 'Variação dimensional',
  geometric_deviation: 'Desvio geométrico',
  interference: 'Interferência física / instalações',
  metrological_inconsistency: 'Inconsistência metrológica',
  insufficient_data: 'Insuficiência de dados',
  fabrication_restriction: 'Restrição de fabricação',
  installation_restriction: 'Restrição de instalação',
  recollection_recommendation: 'Recomendação de recoleta',
  simplification_opportunity: 'Oportunidade de simplificação',
});

/** @type {Record<'high'|'medium'|'low'|'info', string>} */
export const DIAGNOSTIC_SEVERITY_LABELS = Object.freeze({
  high: 'Alta',
  medium: 'Média',
  low: 'Baixa',
  info: 'Informativa',
});

/**
 * JSON Schema estrito para síntese textual complementar via LLM (§24.4).
 */
export const AI_DIAGNOSTICS_JSON_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['executiveSummary', 'fieldActionItems', 'fabricationGuidance', 'limitationsNote'],
  properties: {
    executiveSummary: { type: 'string' },
    fieldActionItems: {
      type: 'array',
      items: { type: 'string' },
    },
    fabricationGuidance: { type: 'string' },
    limitationsNote: { type: 'string' },
  },
});

/**
 * Hash determinístico síncrono (FNV-1a 64-bit em 2 metades 32-bit hex) para chave de cache (§24.4).
 * @param {string} text
 * @returns {string}
 */
export function deterministicHashHex(text) {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  const s = String(text || '');
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= code + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `diag_${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

/**
 * @typedef {{
 *   finding_id: string,
 *   category: string,
 *   severity: 'high'|'medium'|'low'|'info',
 *   title: string,
 *   description: string,
 *   source_measurements: string[],
 *   target_step_id: string|null,
 *   potential_impact: string,
 *   recommended_action: string,
 *   limitations: string,
 *   rule_version: string,
 * }} TechnicalFinding
 */

/**
 * Constrói o diagnóstico técnico determinístico completo da sessão (§24).
 * @param {import('./session.js').Session|null|undefined} session
 * @param {{ id: string, kind?: string, title?: string }[]|null} [steps]
 */
export function buildTechnicalDiagnostics(session, steps = null) {
  const effectiveSteps = steps || (session ? projectSteps(session) : null) || [];
  const measureSteps = effectiveSteps.filter((st) => !st.kind || st.kind === 'measure');
  const resolvedList = resolveAllCanonicalMeasurements(session, measureSteps);
  const resolvedMap = Object.fromEntries(resolvedList.map((r) => [r.measurementId, r]));
  const geo = buildGeometricIntelligenceReport(session, measureSteps);
  const project = session ? activeSurveyProject(session) : null;

  /** @type {TechnicalFinding[]} */
  const findings = [];
  const fmtPt = (/** @type {unknown} */ v) =>
    typeof v === 'number' && Number.isFinite(v) ? String(v).replace('.', ',') : String(v ?? '');
  const surveyTypeLabelPt = (/** @type {string|undefined|null} */ raw) => {
    const map = {
      preliminary: 'preliminar',
      check: 'conferência',
      final: 'final',
      executive: 'executivo',
    };
    return (raw && map[raw]) || 'preliminar';
  };
  const push = (/** @type {Omit<TechnicalFinding, 'rule_version'>} */ item) => {
    findings.push({
      ...item,
      source_measurements: Array.from(
        new Set(
          (item.source_measurements || []).filter(/** @returns {s is string} */ (s) => Boolean(s))
        )
      ),
      rule_version: TECHNICAL_DIAGNOSTICS_RULE_VERSION,
    });
  };

  // 1. Variação dimensional de largura por altura (§12) — acima do ruído normal de laser/reboco (5 mm)
  const corr = geo.correlation;
  if (corr.widths && corr.widths.stations.length >= 2 && corr.widths.totalObservedAmplitudeMm > 5) {
    const varMm = corr.widths.totalObservedAmplitudeMm;
    const stationSpreadMm = corr.widths.spatialDiffBetweenMeansMm ?? 0;
    const minW = corr.widths.minObservedMm;
    const maxW = corr.widths.maxObservedMm;
    const sev = varMm > 20 ? 'high' : varMm > 10 ? 'medium' : 'low';
    const srcIds = corr.widths.stations.map((s) => s.measureId);
    const isIntraOnly = stationSpreadMm <= 1;
    push({
      finding_id: 'dim_width_taper',
      category: 'dimensional_variation',
      severity: sev,
      title: isIntraOnly
        ? `Amplitude entre leituras de largura (${fmtPt(varMm)} mm)`
        : `Variação de largura entre estações (${fmtPt(varMm)} mm)`,
      description: isIntraOnly
        ? `Médias uniformes entre estações, porém amplitude total observada de ${fmtPt(varMm)} mm entre leituras individuais (mín. ${fmtPt(minW)} mm, máx. ${fmtPt(maxW)} mm).`
        : corr.widths.interpretationPtBr,
      source_measurements: srcIds,
      target_step_id: srcIds[0] || null,
      potential_impact:
        'Risco de fresta aparente nas laterais superiores ou travamento na base caso o painel/móvel seja cortado pela média ou pelo topo.',
      recommended_action: `Usar ${fmtPt(minW)} mm como referência conservadora (máximo observado: ${fmtPt(maxW)} mm). Verificar os limites laterais antes de definir o corte e o arremate.`,
      limitations: corr.diagonals?.measured
        ? corr.diagonals.notePtBr
        : 'Sem diagonais válidas: não é possível separar inclinação unilateral de abertura bilateral simétrica.',
    });
  }

  // 2. Variação dimensional de altura / pé-direito (§12) — acima do ruído normal de laser/reboco (5 mm)
  if (
    corr.heights &&
    corr.heights.stations.length >= 2 &&
    corr.heights.totalObservedAmplitudeMm > 5
  ) {
    const varH = corr.heights.totalObservedAmplitudeMm;
    const stationSpreadH = corr.heights.spatialDiffBetweenMeansMm ?? 0;
    const minH = corr.heights.minObservedMm;
    const maxH = corr.heights.maxObservedMm;
    const sev = varH > 20 ? 'high' : varH > 10 ? 'medium' : 'low';
    const srcIds = corr.heights.stations.map((s) => s.measureId);
    const isIntraOnlyH = stationSpreadH <= 1;
    push({
      finding_id: 'dim_height_variation',
      category: 'dimensional_variation',
      severity: sev,
      title: isIntraOnlyH
        ? `Amplitude entre leituras de altura (${fmtPt(varH)} mm)`
        : `Variação de altura entre estações (${fmtPt(varH)} mm)`,
      description: isIntraOnlyH
        ? `Médias uniformes entre estações, porém amplitude total observada de ${fmtPt(varH)} mm entre leituras individuais (mín. ${fmtPt(minH)} mm, máx. ${fmtPt(maxH)} mm).`
        : corr.heights.interpretationPtBr,
      source_measurements: srcIds,
      target_step_id: srcIds[0] || null,
      potential_impact:
        'Abaulamento ou desnível entre piso e forro pode gerar fresta no fechamento superior (roda-teto) ou interferência na montagem.',
      recommended_action: `Usar a menor altura medida (${fmtPt(minH)} mm) como referência conservadora. Conferir o contorno antes de definir o corte e o arremate superior.`,
      limitations:
        'Sem referência independente de nível a laser (NPA contínuo), a variação reflete a soma do desnível do piso com a ondulação do forro.',
    });
  }

  // 3. Desvio geométrico de prumo (§10)
  for (const p of geo.plumb.items) {
    if (!p.collected) continue;
    const maxMag = p.maxMagnitudeMm ?? 0;
    const rate = p.indicators?.mmPerM ?? null;
    const dirUnknown = p.direction === 'unknown';
    if (p.outOfReference || dirUnknown) {
      const sev = maxMag >= 20 ? 'high' : p.outOfReference ? 'medium' : 'low';
      const rateTxt = rate != null ? ` (${rate.toFixed(2).replace('.', ',')} mm/m)` : '';
      const repTxt = p.representativeMm != null ? fmtPt(p.representativeMm) : '—';
      push({
        finding_id: `geo_plumb_${p.measureId}`,
        category: 'geometric_deviation',
        severity: sev,
        title: p.outOfReference
          ? `Desaprumo acentuado: magnitude máx. ${fmtPt(maxMag)} mm${rateTxt}`
          : `Desaprumo registrado sem direção definida (${fmtPt(maxMag)} mm)`,
        description: `Observações de desaprumo com média ${repTxt} mm e maior magnitude observada de ${fmtPt(maxMag)} mm${rateTxt}. Direção: ${p.directionLabelPtBr}.`,
        source_measurements: [p.measureId],
        target_step_id: p.measureId,
        potential_impact:
          'Afeta o assentamento vertical de painéis e armários, exigindo tarugos/calços de nivelamento ou engrosso traseiro proporcional ao desaprumo.',
        recommended_action: dirUnknown
          ? `Registrar opcionalmente se a parede avança (+Z) ou recua (−Z) no topo e prever regulagem de prumo de ao menos ${fmtPt(maxMag)} mm.`
          : `Estudar compensação traseira para o desvio observado de até ${fmtPt(maxMag)} mm de desaprumo.`,
        limitations: p.limitations.length
          ? p.limitations.join(' ')
          : 'Taxa calculada sobre o comprimento vertical efetivo registrado.',
      });
    }
  }

  // 4. Planicidade / desvios locais (§11 & RN-02.3) — acima da ondulação usual de reboco desempenado (5 mm)
  const refPlane = /** @type {any} */ (geo.flatness.referencePlaneMethod);
  const flatAmp = refPlane?.amplitudeMm ?? null;
  if (geo.flatness.measuredCount >= 2 && flatAmp != null && flatAmp > 5) {
    push({
      finding_id: 'geo_surface_flatness',
      category: 'geometric_deviation',
      severity: flatAmp >= 10 ? 'high' : 'medium',
      title: `Irregularidade superficial na malha de ${fmtPt(flatAmp)} mm`,
      description:
        refPlane?.planeFit?.interpretationPtBr ||
        `Amplitude observada de ${fmtPt(flatAmp)} mm em ${geo.flatness.measuredCount}/${geo.flatness.totalCells} pontos.`,
      source_measurements: geo.flatness.cells
        .filter((c) => c.zDeviationMm != null)
        .map((c) => c.measureId),
      target_step_id: geo.flatness.cells.find((c) => c.zDeviationMm != null)?.measureId || null,
      potential_impact:
        'Saliências locais podem empenar painéis rígidos finos ou impedir encosto uniforme na alvenaria.',
      recommended_action:
        'Prever estrutura de sarrafeamento/afastamento com calços nos pontos baixos ou desbaste das saliências críticas.',
      limitations: 'Amostragem discreta na malha espacial sem interpolação fictícia.',
    });
  } else if (
    project &&
    (project.kind === 'wall' || project.kind === 'niche') &&
    !geo.flatness.evaluated &&
    geo.plumb.items.some((p) => (p.maxMagnitudeMm ?? 0) >= 15)
  ) {
    const regStep = measureSteps.find((st) => /surface_regularity|flatness_1/.test(st.id));
    push({
      finding_id: 'data_missing_flatness_with_high_plumb',
      category: 'insufficient_data',
      severity: 'info',
      title: 'Recomendação preventiva: avaliar regularidade em parede com alto desaprumo',
      description:
        'Há desaprumo relevante registrado e a regularidade/planicidade fina da superfície (opcional) não foi coletada.',
      source_measurements: geo.plumb.items.map((p) => p.measureId),
      target_step_id: regStep?.id || null,
      potential_impact:
        'Um desaprumo a partir de 15 mm pode vir acompanhado de barriga ou concavidade local que demanda calços na montagem.',
      recommended_action:
        'Recomendação opcional de montagem: conferir regularidade com régua rígida ou prever tarugo/calços reguláveis na instalação.',
      limitations: 'Etapa opcional não coletada; não bloqueia aprovação nem fabricação.',
    });
  }

  // 5. Diagonais: plausibilidade geométrica e esquadro (FIX-A1 & FIX-A2 — sem data_missing_diagonals)
  const diagAny = /** @type {any} */ (corr.diagonals);
  if (diagAny?.state === 'inconclusive' && diagAny.plausibilityStatus === 'geometric_mismatch') {
    const diagMeasureIds = measureSteps.filter((st) => /diagonal/.test(st.id)).map((st) => st.id);
    const obsMeanDiag =
      diagAny.observedD1Mm != null && diagAny.observedD2Mm != null
        ? Math.round((diagAny.observedD1Mm + diagAny.observedD2Mm) / 2)
        : null;
    const expHyp =
      diagAny.referenceHypotenuseMm != null ? Math.round(diagAny.referenceHypotenuseMm) : null;
    push({
      finding_id: 'geo_diagonal_mismatch',
      category: 'geometric_deviation',
      severity: 'medium',
      title:
        obsMeanDiag != null && expHyp != null
          ? `Diagonais incompatíveis com os vértices L × H (~${fmtPt(obsMeanDiag)} mm vs esperado ~${fmtPt(expHyp)} mm)`
          : 'Diagonais medidas incompatíveis com os vértices totais L × H',
      description: diagAny.notePtBr,
      source_measurements: diagMeasureIds,
      target_step_id: diagMeasureIds[0] || null,
      potential_impact:
        'As leituras de diagonal não correspondem aos quatro vértices externos do painel (ex.: apoio sobre o rodapé ou inversão de referência do laser); permanecem retidas como alerta informativo sem bloquear fabricação.',
      recommended_action:
        'Caso deseje usar as diagonais como referência complementar, repetir apoiando nos vértices reais L × H e conferindo a referência frontal/traseira do medidor.',
      limitations: 'Verificação opcional não bloqueante.',
    });
  } else if (corr.diagonals?.measured && corr.diagonals.outOfSquareIndication) {
    const diagDiff = corr.diagonals.differenceMm ?? 0;
    push({
      finding_id: 'geo_out_of_square',
      category: 'geometric_deviation',
      severity: diagDiff >= 15 ? 'high' : 'medium',
      title:
        diagDiff > 5
          ? `Indício de falta de esquadro: |D1 − D2| = ${fmtPt(diagDiff)} mm`
          : 'Indício de contorno não retangular (variação entre lados com diagonais próximas)',
      description: corr.diagonals.notePtBr,
      source_measurements: measureSteps.filter((st) => /diagonal/.test(st.id)).map((st) => st.id),
      target_step_id: measureSteps.find((st) => /diagonal/.test(st.id))?.id || null,
      potential_impact:
        'Painéis retangulares encostados diretamente nas bordas apresentarão fresta oblíqua.',
      recommended_action:
        'Dimensionar pelo maior retângulo inscrito garantido ou prever vistas de arremate ajustadas em obra.',
      limitations: 'Comparação geométrica das diagonais medidas.',
    });
  }

  // 5b. Sanity warnings de coordenadas de estação (FIX-A4)
  for (const sw of /** @type {any[]} */ (/** @type {any} */ (corr).stationWarnings || [])) {
    push({
      finding_id: `station_sanity_${sw.measureId}`,
      category: 'metrological_inconsistency',
      severity: 'low',
      title: 'Coordenada de estação fora da faixa esperada',
      description: sw.messagePtBr,
      source_measurements: [sw.measureId],
      target_step_id: sw.measureId,
      potential_impact:
        'A coordenada auxiliar da estação parece deslocada (ex.: coordenada de borda salva na estação central ou cota acima da altura medida), sem invalidar as 3 leituras principais.',
      recommended_action:
        'Conferir opcionalmente o campo de posição real da estação caso utilize coordenadas X/Y exatas das faixas.',
      limitations: 'Aviso preventivo não bloqueante.',
    });
  }

  // 6. Datum espacial não registrado (§9)
  if (!geo.datum.datumRegistered) {
    push({
      finding_id: 'data_unregistered_datum',
      category: 'insufficient_data',
      severity: 'low',
      title: 'Origem espacial (datum) não documentada explicitamente',
      description:
        geo.datum.warningPtBr ||
        'Coordenadas X e Y usam a convenção local sem origem física explicitamente registrada.',
      source_measurements: [],
      target_step_id: 'setup_datum',
      potential_impact:
        'Em revisitas por outro medidor, a borda esquerda de referência pode ser interpretada com pequeno deslocamento se houver guarnição ou canto vivo irregular.',
      recommended_action:
        'Registrar a descrição física da origem (ex.: encontro da alvenaria esquerda com o piso acabado).',
      limitations: 'Origem convencionada adotada nos desenhos e envelopes.',
    });
  }

  // 7. Interferência física do rodapé (§15)
  const bb = geo.electricalAndObstacles.baseboardObstacle;
  if (bb && (bb.conservativeHeightMm != null || bb.conservativeProjectionMm != null)) {
    const hMax = bb.conservativeHeightMm != null ? fmtPt(bb.conservativeHeightMm) : '—';
    const pMax = bb.conservativeProjectionMm != null ? fmtPt(bb.conservativeProjectionMm) : '—';
    const pCeil =
      bb.conservativeProjectionMm != null ? Math.ceil(Number(bb.conservativeProjectionMm) || 0) : 0;
    const bbStep = measureSteps.find((st) => /baseboard_height/.test(st.id));
    push({
      finding_id: 'interf_baseboard',
      category: 'interference',
      severity: 'medium',
      title: `Interferência inferior de rodapé (H máx. ${hMax} mm · proj. ${pMax} mm)`,
      description: `Rodapé existente ocupa até ${hMax} mm de altura a partir do piso acabado e projeta ${pMax} mm em Z para dentro do ambiente.`,
      source_measurements: measureSteps
        .filter((st) => /baseboard_(height|depth|thickness)/.test(st.id))
        .map((st) => st.id),
      target_step_id: bbStep?.id || null,
      potential_impact:
        'Painéis ou montantes apoiados até o piso colidirão com a projeção de Z do rodapé caso não haja recorte, remoção ou afastamento.',
      recommended_action: `Definir em projeto: (a) iniciar o painel acima de ${hMax} mm, (b) prever rebaixo/recorte inferior ≥ ${hMax} × ${pCeil} mm, ou (c) remover o trecho do rodapé.`,
      limitations:
        'Caso o rodapé não seja contínuo em toda a parede, registrar início e fim na observação da etapa.',
    });
  }

  // 8. Pontos elétricos / instalações (§15.2 & FIX-B1)
  for (const pt of geo.electricalAndObstacles.electricalPoints) {
    if (pt.centerXMm == null && pt.centerYMm == null && !pt.functionValue) continue;
    const plateHMissing = pt.plateHeightMm == null;
    const bothConfirmed = pt.plateHeightMm != null && pt.functionConfirmed === true;
    const flags = [];
    if (pt.plateWidthMm != null && plateHMissing) flags.push('altura do espelho não medida');
    if (!pt.functionConfirmed) flags.push('função qualitativa pendente de confirmação');
    const spanTxt = pt.bounds
      ? `faixa X [${fmtPt(pt.bounds.xMinMm)}..${fmtPt(pt.bounds.xMaxMm)}] mm e Y [${fmtPt(pt.bounds.yMinMm)}..${fmtPt(pt.bounds.yMaxMm)}] mm`
      : `centro (${pt.centerXMm != null ? fmtPt(pt.centerXMm) : '—'}; ${pt.centerYMm != null ? fmtPt(pt.centerYMm) : '—'}) mm`;

    const missingActions = [];
    if (plateHMissing) missingActions.push('medir a altura do espelho');
    if (!pt.functionConfirmed) missingActions.push('confirmar a função do ponto');

    push({
      finding_id: `interf_electrical_${pt.index}`,
      category: flags.length ? 'insufficient_data' : 'interference',
      severity:
        (pt.plateWidthMm != null && plateHMissing) || !pt.functionConfirmed ? 'medium' : 'info',
      title: `${pt.label}: (${pt.centerXMm != null ? fmtPt(pt.centerXMm) : '—'}; ${pt.centerYMm != null ? fmtPt(pt.centerYMm) : '—'} mm)${pt.functionConfirmed ? ` — ${pt.functionValue}` : ''}`,
      description: `Posição medida em ${spanTxt}.${flags.length ? ` Pendências deste ponto: ${flags.join('; ')}.` : ''}`,
      source_measurements: pt.sourceMeasureIds,
      target_step_id: !pt.functionConfirmed
        ? pt.sourceMeasureIds[2] || pt.sourceMeasureIds[0]
        : pt.plateWidthMm != null && plateHMissing
          ? pt.sourceMeasureIds[4] || pt.sourceMeasureIds[0]
          : pt.sourceMeasureIds[0],
      potential_impact: bothConfirmed
        ? 'Dimensões externas do espelho e função confirmadas; validar compatibilidade da caixa embutida/recorte útil com a furação do painel.'
        : `Usinagem de recorte definitivo em fábrica sem ${missingActions.join(' e ')} pode gerar rasgo deslocado ou incompatível com suporte/TV.`,
      recommended_action: bothConfirmed
        ? `Conferir compatibilidade da posição ${spanTxt} e da caixa embutida com o layout dos módulos e passagem de cabos.`
        : `${missingActions.join(' e ').replace(/^./, (c) => c.toUpperCase())} de ${pt.label} antes de usinar em CNC, ou prever furação/recorte in loco na montagem.`,
      limitations: pt.cutoutNotePtBr,
    });
  }

  for (const pair of geo.electricalAndObstacles.pairwiseDistances) {
    push({
      finding_id: `interf_elec_pair_${pair.fromId}_${pair.toId}`,
      category: 'interference',
      severity: pair.platesOverlap ? 'high' : 'info',
      title: `Relação entre ${pair.fromLabel} e ${pair.toLabel}: ΔX centros ${fmtPt(pair.centerDeltaXMm)} mm`,
      description:
        pair.edgeGapXMm != null
          ? `Distância centro a centro de ${fmtPt(pair.centerDeltaXMm)} mm (ΔY = ${fmtPt(pair.centerDeltaYMm ?? 0)} mm) e folga horizontal entre bordas dos espelhos de ${fmtPt(pair.edgeGapXMm)} mm.`
          : `Distância centro a centro de ${fmtPt(pair.centerDeltaXMm)} mm (ΔY = ${fmtPt(pair.centerDeltaYMm ?? 0)} mm).`,
      source_measurements: geo.electricalAndObstacles.electricalPoints.flatMap(
        (p) => p.sourceMeasureIds
      ),
      target_step_id: geo.electricalAndObstacles.electricalPoints[0]?.sourceMeasureIds[0] || null,
      potential_impact: pair.platesOverlap
        ? 'Sobreposição geométrica detectada entre espelhos: possível erro de digitação ou conjunto conjugado!'
        : 'Define a janela livre entre tomadas/passa-cabos para posicionamento de montantes verticais do painel.',
      recommended_action: pair.platesOverlap
        ? 'Conferir imediatamente as distâncias horizontais X dos dois pontos elétricos a partir da mesma borda esquerda.'
        : 'Evitar posicionar montantes estruturais ou mão-francesa sobre as faixas ocupadas pelos pontos.',
      limitations: 'Calculado com base no mesmo datum horizontal esquerdo.',
    });
  }

  // 9. Espaço frontal / circulação (§16)
  if (geo.circulation.available && geo.circulation.observedConservativeMm != null) {
    const minClear = geo.circulation.observedConservativeMm;
    const sim90 = evaluateFrontCirculation(session, project, {
      totalProjectionOverrideMm: 90,
    });
    const rem90 = sim90.remainingSpaceMm;
    const isTight = minClear < 650;
    const fcObj = /** @type {any} */ (geo.depths.frontClearance);
    const cfId = fcObj?.measureId || null;
    push({
      finding_id: 'inst_front_circulation',
      category: 'installation_restriction',
      severity: minClear < 500 ? 'high' : isTight ? 'medium' : 'info',
      title: `Espaço frontal livre mínimo de ${fmtPt(minClear)} mm`,
      description: `${geo.circulation.summaryPtBr}${rem90 != null ? ` Exemplo paramétrico (painel 90 mm): passagem livre remanescente de ${fmtPt(rem90)} mm.` : ''}`,
      source_measurements: cfId ? [cfId] : [],
      target_step_id: cfId,
      potential_impact: isTight
        ? 'Espaço restrito na frente da parede: inviabiliza portas de giro profundas ou gavetões e exige atenção ao giro de chapas grandes na entrada/instalação.'
        : 'Espaço frontal compatível com circulação e montagem.',
      recommended_action: isTight
        ? `Limitar a projeção total do painel/rack (ex.: ≤ 90–150 mm) para preservar passagem útil (~${rem90 ?? minClear} mm) e planejar bipartição de painéis.`
        : 'Validar giro de portas/gavetas apenas caso a profundidade projetada supere 400 mm.',
      limitations:
        'Refere-se ao obstáculo frontal existente no momento da medição (ex.: pé da cama ou parede oposta).',
    });
  }

  // 10. Inconsistências metrológicas e recomendações de recoleta (§7 / §6 / RN-02)
  for (const rm of resolvedList) {
    if (rm.statuses.collection_status === 'not_applicable') continue;
    const isOptionalItem =
      rm.applicability.classification === 'optional' ||
      rm.applicability.classification === 'recommended';
    if (rm.statuses.metrological_status === 'requires_recollection') {
      push({
        finding_id: `recollect_${rm.measurementId}`,
        category: 'recollection_recommendation',
        severity: isOptionalItem ? 'low' : 'high',
        title: isOptionalItem
          ? `Alerta em medida opcional (${rm.title}): dispersão acima do critério`
          : `Recoleta necessária: ${rm.title}`,
        description: `As leituras registradas excederam o critério de repetibilidade (amplitude ${fmtPt(rm.statistics.amplitudeMm ?? '—')} mm) ou permanecem inconclusivas.`,
        source_measurements: [rm.measurementId],
        target_step_id: rm.measurementId,
        potential_impact: isOptionalItem
          ? 'Medida complementar opcional retida com aviso de dispersão; não bloqueia aprovação técnica nem fabricação.'
          : 'Medida obrigatória retida: não pode ser adotada para projeto executivo ou fabricação.',
        recommended_action: isOptionalItem
          ? 'Manter como referência informativa, descartar a leitura ou repetir as 3 leituras caso deseje usar esta verificação opcional.'
          : 'Repetir as 3 leituras com apoio firme sobre a mesma linha de medição.',
        limitations: isOptionalItem
          ? 'Alerta metrológico não bloqueante em etapa opcional.'
          : 'Valor retido até nova coleta.',
      });
    } else if (rm.statuses.metrological_status === 'inconsistent') {
      push({
        finding_id: `metro_warn_${rm.measurementId}`,
        category: 'metrological_inconsistency',
        severity: isOptionalItem ? 'low' : 'medium',
        title: `Dispersão metrológica elevada em ${rm.title} (amplitude ${fmtPt(rm.statistics.amplitudeMm ?? '—')} mm)`,
        description:
          'A amplitude entre as 3 leituras superou o limiar técnico estrito de repetição, indicando possível variação real da superfície ou oscilação da ponteira.',
        source_measurements: [rm.measurementId],
        target_step_id: rm.measurementId,
        potential_impact: `Incerteza combinada estimada: ${rm.uncertainty.label || 'não avaliada'}.`,
        recommended_action:
          'Adotar a referência conservadora observada e descontar margem adicional de incerteza.',
        limitations: rm.uncertainty.note || 'Avaliar repetição entre os mesmos pontos.',
      });
    }
  }

  // 11. Restrição de liberação para fabricação (§19 / HF-01)
  if (!geo.readiness.aptForFabrication) {
    if (geo.readiness.status === 'pending_approval') {
      push({
        finding_id: 'fab_gate_pending_signature',
        category: 'fabrication_restriction',
        severity: 'info',
        title: 'Aguardando assinatura técnica para liberação formal de fabricação',
        description: `Situação atual: ${geo.readiness.labelPtBr}. Todas as medidas obrigatórias foram aprovadas sem pendências bloqueantes; resta apenas o registro formal da assinatura/aprovação técnica.`,
        source_measurements: [],
        target_step_id: null,
        potential_impact:
          'Controle administrativo pendente: a fabricação aguarda apenas a emissão formal da revisão e liberação técnica rastreável.',
        recommended_action:
          'Emitir a aprovação formal de revisão técnica para liberar o corte definitivo com rastreabilidade.',
        limitations: `Tipo de levantamento atual: ${surveyTypeLabelPt(session?.surveyType)}.`,
      });
    } else {
      push({
        finding_id: 'fab_gate_blocked',
        category: 'fabrication_restriction',
        severity: 'high',
        title: `Não apto para liberação de fabricação (${geo.readiness.blockers.length} bloqueio(s))`,
        description: `Situação atual: ${geo.readiness.labelPtBr}. Bloqueios: ${geo.readiness.blockers.map((b) => b.message).join(' | ')}`,
        source_measurements: geo.readiness.blockers
          .map((b) => b.stepId)
          .filter(/** @returns {s is string} */ (s) => Boolean(s)),
        target_step_id: geo.readiness.blockers.find((b) => b.stepId)?.stepId || null,
        potential_impact:
          'A usinagem/corte definitivo nesta etapa apresenta risco elevado de retrabalho, fresta excessiva ou interferência em obra.',
        recommended_action:
          'Concluir os controles de projeto/revisão listados nos bloqueios antes de liberar corte definitivo.',
        limitations: `Tipo de levantamento atual: ${surveyTypeLabelPt(session?.surveyType)}.`,
      });
    }
  }

  // 12. Oportunidade de simplificação do plano de coleta (§17 / §24.2 / FIX-B1)
  if (project?.kind === 'wall' && geo.depths.validPlanEnvelopeDepthMm == null) {
    push({
      finding_id: 'simp_overlay_wall_depth',
      category: 'simplification_opportunity',
      severity: 'info',
      title: 'Dispensa técnica de profundidade de cavidade e planta 2D',
      description:
        'Por tratar-se de parede/painel sobreposto sem nicho embutido, profundidades internas de cavidade e planta horizontal não são exigidas.',
      source_measurements: [],
      target_step_id: null,
      potential_impact:
        'Reduz tempo de campo em etapas não aplicáveis mantendo rigor na elevação frontal e interferências Z.',
      recommended_action:
        'Concentrar a conferência nas cotas determinantes de largura e altura disponíveis, posição dos pontos de infraestrutura e projeção de interferências em Z (como rodapé).',
      limitations:
        'Caso o escopo mude para marcenaria embutida em nicho, reclassificar a intervenção.',
    });
  }

  const sevRank = { high: 0, medium: 1, low: 2, info: 3 };
  findings.sort((a, b) => (sevRank[a.severity] ?? 9) - (sevRank[b.severity] ?? 9));

  // Envelopes físicos e conservadores de projeto (independentes da assinatura de aprovação)
  const physicalEnvelopes =
    geo.envelopes && typeof geo.envelopes === 'object'
      ? {
          applicable: geo.envelopes.applicable,
          observedDimensional: geo.envelopes.observedDimensional,
          reconstructedGeometric: geo.envelopes.reconstructedGeometric,
          conservativeDesign: geo.envelopes.conservativeDesign,
        }
      : geo.envelopes;

  const serializeDigest = (completenessObj, readinessStatusVal, findingsList) =>
    JSON.stringify({
      ruleVersion: TECHNICAL_DIAGNOSTICS_RULE_VERSION,
      interpVersion: CANONICAL_MEASUREMENT_RULE_VERSION,
      surveyRevision: session?.surveyRevision ?? 1,
      surveyType: session?.surveyType || null,
      projectId: project?.id || 'whole',
      completeness: completenessObj,
      readinessStatus: readinessStatusVal,
      envelopes: physicalEnvelopes,
      measures: resolvedList.map((m) => [
        m.measurementId,
        m.observations,
        m.representative,
        m.statuses.collection_status,
        m.statuses.metrological_status,
        m.statuses.conformity_status,
        m.conformityReference.nominalMm,
      ]),
      findings: findingsList.map((f) => ({
        id: f.finding_id,
        sev: f.severity,
        desc: f.description,
        action: f.recommended_action,
        src: f.source_measurements,
      })),
    });

  // Assinatura/aprovação formal não altera nenhuma medição física nem condição de obra:
  // normalizar estado pós-coleta ("pending_approval" ↔ "apt") evita invalidar aiDiagnostics ao aprovar (§24.4).
  const isAptOrPendingSignoff =
    geo.readiness.status === 'pending_approval' || geo.readiness.status === 'apt';
  const normalizedReadiness = isAptOrPendingSignoff
    ? 'apt_or_pending_signoff'
    : geo.readiness.status;
  const normalizedCompleteness = isAptOrPendingSignoff
    ? { ...geo.completeness, technicalReviewPendenciesCount: 0 }
    : geo.completeness;
  const physicalFindings = findings.filter((f) => f.finding_id !== 'fab_gate_pending_signature');
  const inputHash = deterministicHashHex(
    serializeDigest(normalizedCompleteness, normalizedReadiness, physicalFindings)
  );

  /** @type {string[]} */
  const legacyCompatibleHashes = [];
  if (
    session?.aiDiagnostics?.inputHash &&
    session.aiDiagnostics.inputHash !== inputHash &&
    (session.aiDiagnostics.surveyRevision ?? 1) === (session?.surveyRevision ?? 1)
  ) {
    const legacySerialize = (compObj, readyStr, resArr, findArr, envObj = geo.envelopes) =>
      deterministicHashHex(
        JSON.stringify({
          ruleVersion: TECHNICAL_DIAGNOSTICS_RULE_VERSION,
          interpVersion: CANONICAL_MEASUREMENT_RULE_VERSION,
          surveyRevision: session?.surveyRevision ?? 1,
          surveyType: session?.surveyType || null,
          projectId: project?.id || 'whole',
          completeness: compObj,
          readinessStatus: readyStr,
          envelopes: envObj,
          measures: resArr.map((m) => [
            m.measurementId,
            m.observations,
            m.representative,
            m.statuses,
            m.conformityReference.nominalMm,
          ]),
          findings: findArr.map((f) => ({
            id: f.finding_id,
            sev: f.severity,
            desc: f.description,
            action: f.recommended_action,
            src: f.source_measurements,
          })),
        })
      );
    legacyCompatibleHashes.push(
      legacySerialize(geo.completeness, geo.readiness.status, resolvedList, findings, geo.envelopes)
    );
    if (session?.technicalReviewStatus === 'approved_for_declared_purpose') {
      const preSession = {
        ...session,
        aiDiagnostics: null,
        technicalReviewStatus: 'not_done',
        technicalReviewPurpose: null,
        documentStatus: 'draft',
        fabricationApproval: null,
      };
      const preDiag = buildTechnicalDiagnostics(preSession, steps);
      const preResolved = resolvedList
        .map((r) => preDiag.resolvedMeasures[r.measurementId])
        .filter(Boolean);
      legacyCompatibleHashes.push(
        legacySerialize(
          preDiag.geometricIntelligence.completeness,
          preDiag.geometricIntelligence.readiness.status,
          preResolved,
          preDiag.findings,
          preDiag.geometricIntelligence.envelopes
        )
      );
    }
  }

  const pendingAdministrativeText = (value) =>
    /aguardando.{0,30}assinatura|pending.{0,30}(?:approval|signature)|awaiting.{0,30}(?:approval|signature)/i.test(
      String(value || '')
    );
  const cached = getValidCachedAiDiagnostics(session, inputHash, legacyCompatibleHashes);
  const cachedAi =
    geo.readiness.status === 'apt' &&
    cached &&
    [
      cached.executiveSummary,
      cached.fabricationGuidance,
      cached.limitationsNote,
      ...cached.fieldActionItems,
    ].some(pendingAdministrativeText)
      ? null
      : cached;

  const countsBySeverity = {
    high: findings.filter((f) => f.severity === 'high').length,
    medium: findings.filter((f) => f.severity === 'medium').length,
    low: findings.filter((f) => f.severity === 'low').length,
    info: findings.filter((f) => f.severity === 'info').length,
  };

  return {
    ruleVersion: TECHNICAL_DIAGNOSTICS_RULE_VERSION,
    inputHash,
    surveyRevision: session?.surveyRevision ?? 1,
    countsBySeverity,
    findings,
    geometricIntelligence: geo,
    resolvedMeasures: resolvedMap,
    aiSynthesis: cachedAi,
  };
}

/**
 * Sanitiza determinísticamente textos de `ai_synthesis` para remover chaves internas de código,
 * literais booleanos/nulos e termos técnicos em inglês vazados pelo modelo de linguagem (§24.4).
 * @param {string|null|undefined} raw
 * @returns {string}
 */
export function sanitizeAiSynthesisText(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  let out = raw.trim();
  /** @type {Array<[RegExp, string]>} */
  const replacements = [
    [/\bSurvey\s+preliminar\b/gi, 'Levantamento preliminar'],
    [/\bSurvey\s+executivo\b/gi, 'Levantamento executivo'],
    [/\bSurvey\s+final\b/gi, 'Levantamento final'],
    [/\bSurvey\b/g, 'Levantamento'],
    [/\bsurvey\b/g, 'levantamento'],
    [
      /fabricationReadiness\.status\s*[=:]?\s*["'«»]?apt["'«»]?/gi,
      'aptidão aprovada para fabricação',
    ],
    [
      /fabricationReadiness\.status\s*[=:]?\s*["'«»]?pending_approval["'«»]?/gi,
      'aptidão técnica aguardando assinatura',
    ],
    [/fabricationReadiness\.status\s*[=:]?\s*["'«»]?not_apt["'«»]?/gi, 'não apta para fabricação'],
    [/\bfabricationReadiness(?:\.labelPtBr|\.status)?\b/g, 'aptidão para fabricação'],
    [
      /guaranteesRectangularFit\s*(?:é|=|:)?\s*(?:false|falso)/gi,
      'sem garantia direta de encaixe retangular',
    ],
    [
      /guaranteesRectangularFit\s*(?:é|=|:)?\s*(?:true|verdadeiro)/gi,
      'com encaixe retangular verificado',
    ],
    [/\bguaranteesRectangularFit\b/g, 'garantia de encaixe retangular'],
    [/minCavityDepthMm\s*(?:é|=|:)?\s*(?:null|nulo)/gi, 'sem profundidade de cavidade aplicável'],
    [/\bminCavityDepthMm\b/g, 'profundidade mínima de cavidade'],
    [/\bfabricationClearanceMm\b/g, 'folga de fabricação'],
    [/\binstallationClearanceMm\b/g, 'folga de instalação'],
    [/\buncertaintyMarginMm\b/g, 'margem de incerteza'],
    [/\bobservedMinWidthMm\b/g, 'largura mínima observada'],
    [/\bobservedMinHeightMm\b/g, 'altura mínima observada'],
    [/\blargestUsableRectangle\b/g, 'maior retângulo útil'],
    [/\breconstructedGeometric(?:\.status)?\b/g, 'reconstrução geométrica'],
    [/\bconservativeDesign(?:\.status)?\b/g, 'envelope conservador de projeto'],
    [/\bobservedDimensional\b/g, 'envelope dimensional observado'],
    [/\bvalidatedForInstallation\b/g, 'envelope validado para instalação'],
    [/["'«»]?\bnot_yet_collected\b["'«»]?/gi, 'não coletadas'],
    [/["'«»]?\bnot_collected\b["'«»]?/gi, 'não coletadas'],
    [/["'«»]?\bnot_applicable\b["'«»]?/gi, 'não aplicáveis'],
    [/["'«»]?\bunderdetermined\b["'«»]?/gi, 'indeterminada'],
    [/["'«»]?\binsufficient_verifications\b["'«»]?/gi, 'verificações insuficientes'],
    [/["'«»]?\bnot_evaluated\b["'«»]?/gi, 'não avaliada'],
    [/\bsem\s+blockers\b/gi, 'sem bloqueios'],
    [/\bzero\s+blockers\b/gi, 'zero bloqueios'],
    [/\b0\s+blockers\b/gi, 'zero bloqueios'],
    [/\bblockers\s+ativos\b/gi, 'bloqueios ativos'],
    [/\bblockers\b/gi, 'bloqueios'],
    [/\bstatus\s*["'«»]apt["'«»]/gi, 'status apta'],
    [/\bstatus\s*["'«»]not_apt["'«»]/gi, 'status não apta'],
    [/\(\s*(?:false|true|null)\s*\)/gi, ''],
  ];
  for (const [pattern, rep] of replacements) {
    out = out.replace(pattern, rep);
  }
  return out.replace(/\s{2,}/g, ' ').trim();
}

/**
 * Verifica se `session.aiDiagnostics` contém síntese em cache válida para o `inputHash` e revisão atuais (§24.4).
 * @param {import('./session.js').Session|null|undefined} session
 * @param {string} expectedInputHash
 * @param {string[]} [compatibleHashes]
 */
export function getValidCachedAiDiagnostics(session, expectedInputHash, compatibleHashes = []) {
  const raw = session?.aiDiagnostics;
  if (!raw || typeof raw !== 'object') return null;
  const hashMatches =
    raw.inputHash === expectedInputHash ||
    (Array.isArray(compatibleHashes) && compatibleHashes.includes(raw.inputHash));
  if (!hashMatches) return null;
  if ((raw.surveyRevision ?? 1) !== (session?.surveyRevision ?? 1)) return null;
  if (typeof raw.executiveSummary !== 'string' || !raw.executiveSummary.trim()) return null;
  return {
    schemaVersion: AI_DIAGNOSTICS_SCHEMA_VERSION,
    inputHash: expectedInputHash,
    surveyRevision: raw.surveyRevision ?? 1,
    model: typeof raw.model === 'string' ? raw.model : 'cached',
    generatedAt: typeof raw.generatedAt === 'string' ? raw.generatedAt : null,
    executiveSummary: sanitizeAiSynthesisText(raw.executiveSummary),
    fieldActionItems: Array.isArray(raw.fieldActionItems)
      ? raw.fieldActionItems
          .filter((x) => typeof x === 'string' && x.trim())
          .map((x) => sanitizeAiSynthesisText(x))
          .filter(Boolean)
      : [],
    fabricationGuidance:
      typeof raw.fabricationGuidance === 'string'
        ? sanitizeAiSynthesisText(raw.fabricationGuidance)
        : '',
    limitationsNote:
      typeof raw.limitationsNote === 'string' ? sanitizeAiSynthesisText(raw.limitationsNote) : '',
  };
}

/**
 * Anexa síntese textual estruturada à sessão, preservando imutabilidade das medidas (§24.4).
 * @param {import('./session.js').Session} session
 * @param {{ inputHash: string }} diagnostics
 * @param {{ executiveSummary: string, fieldActionItems?: string[], fabricationGuidance?: string, limitationsNote?: string, model?: string }} synthesis
 * @returns {import('./session.js').Session}
 */
export function attachAiDiagnosticsToSession(session, diagnostics, synthesis) {
  if (!session || !diagnostics?.inputHash || !synthesis?.executiveSummary) return session;
  return {
    ...session,
    aiDiagnostics: {
      schemaVersion: AI_DIAGNOSTICS_SCHEMA_VERSION,
      inputHash: diagnostics.inputHash,
      surveyRevision: session.surveyRevision ?? 1,
      model: synthesis.model || 'xai-structured',
      generatedAt: new Date().toISOString(),
      executiveSummary: sanitizeAiSynthesisText(String(synthesis.executiveSummary)),
      fieldActionItems: Array.isArray(synthesis.fieldActionItems)
        ? synthesis.fieldActionItems.map((s) => sanitizeAiSynthesisText(String(s))).filter(Boolean)
        : [],
      fabricationGuidance: sanitizeAiSynthesisText(String(synthesis.fabricationGuidance || '')),
      limitationsNote: sanitizeAiSynthesisText(String(synthesis.limitationsNote || '')),
    },
  };
}

/**
 * Constrói o payload determinístico enxuto e auditável para envio opcional ao modelo de linguagem (§24.4).
 * @param {ReturnType<typeof buildTechnicalDiagnostics>} diagnostics
 * @param {import('./session.js').Session} session
 */
export function buildAiDiagnosticsPromptPayload(diagnostics, session, opts = {}) {
  const project = activeSurveyProject(session);
  const includeIdentifiers = opts?.includeIdentifiers === true;
  const tipologia =
    project?.kind === 'wall'
      ? 'parede ou painel'
      : project?.kind === 'niche'
        ? 'nicho'
        : project?.kind || 'ambiente';
  const surveyTypeMap = {
    preliminary: 'levantamento preliminar',
    check: 'conferência em obra',
    final: 'levantamento final',
    executive: 'levantamento executivo',
  };
  const comp = diagnostics.geometricIntelligence.completeness;
  const envs = diagnostics.geometricIntelligence.envelopes;
  const obs = envs.observedDimensional;
  const recon = envs.reconstructedGeometric;
  const cons = envs.conservativeDesign;
  return {
    obra: includeIdentifiers ? session?.workName || 'Avulso' : 'Obra local',
    ambiente: includeIdentifiers ? session?.roomName || '' : 'Ambiente avaliado',
    intervencao: includeIdentifiers ? project?.name || 'Ambiente completo' : tipologia,
    tipologia,
    tipoVisita: surveyTypeMap[session?.surveyType || ''] || 'levantamento preliminar',
    revisao: session?.surveyRevision ?? 1,
    inputHash: diagnostics.inputHash,
    completude: {
      medicoesObrigatorias: `${comp.mandatoryDone}/${comp.mandatoryTotal} (${comp.mandatoryCompletenessPct}%)`,
      verificacoesCriticas: `${comp.criticalDone}/${comp.criticalTotal} (${comp.criticalVerificationsCompletenessPct}%)`,
      indicePonderadoPct: comp.weightedCompletenessPct,
      etapasOpcionaisNaoColetadas: comp.missingBreakdown?.not_yet_collected ?? 0,
      etapasNaoAplicaveis: comp.missingBreakdown?.not_applicable ?? 0,
    },
    fabricationReadiness: {
      status: diagnostics.geometricIntelligence.readiness.status,
      labelPtBr: diagnostics.geometricIntelligence.readiness.labelPtBr,
      escopoLiberacao: !diagnostics.geometricIntelligence.readiness.aptForFabrication
        ? 'sem liberação formal nesta revisão'
        : diagnostics.geometricIntelligence.readiness.approvalScope === 'cut_list_ready'
          ? 'apto com plano de corte definido'
          : 'envelope as-built aprovado como base para detalhamento executivo',
      condicionantes: diagnostics.geometricIntelligence.readiness.conditions || [],
      pendenciasBloqueantes: diagnostics.geometricIntelligence.readiness.blockers.map(
        (b) => b.message
      ),
    },
    envelopes: {
      observado: obs
        ? {
            larguraMinMm: obs.minWidthMm,
            larguraMaxMm: obs.maxWidthMm,
            alturaMinMm: obs.minHeightMm,
            alturaMaxMm: obs.maxHeightMm,
            ...(obs.minCavityDepthMm != null
              ? { profundidadeMinCavidadeMm: obs.minCavityDepthMm }
              : {}),
            areaReferenciaM2: obs.referenceAreaM2,
            observacao: obs.notePtBr,
          }
        : null,
      reconstrucaoGeometrica: recon
        ? {
            situacao:
              recon.status === 'determined'
                ? 'esquadro fino determinado pelas diagonais'
                : 'esquadro fino não determinado (diagonais opcionais não medidas ou inconclusivas)',
            maiorRetanguloUtil: recon.largestUsableRectangle,
            observacoes: recon.missingForReconstruction,
          }
        : null,
      projetoConservador: cons
        ? {
            situacao:
              cons.status === 'recommended'
                ? 'envelope de referência calculado'
                : 'aguardando definição de folgas ou medidas obrigatórias',
            larguraSugeridaMm: cons.suggestedWidthMm,
            alturaSugeridaMm: cons.suggestedHeightMm,
            folgaFabricacaoMm: cons.breakdown?.fabricationClearanceMm ?? 0,
            folgaInstalacaoMm: cons.breakdown?.installationClearanceMm ?? 0,
            premissas: cons.assumptions,
          }
        : null,
    },
    achadosTecnicos: diagnostics.findings.map((f) => ({
      severidade: DIAGNOSTIC_SEVERITY_LABELS[f.severity] || f.severity,
      categoria: DIAGNOSTIC_CATEGORY_LABELS[f.category] || f.category,
      titulo: f.title,
      descricao: f.description,
      impacto: f.potential_impact,
      acaoRecomendada: f.recommended_action,
      limitacoes: f.limitations,
    })),
  };
}
