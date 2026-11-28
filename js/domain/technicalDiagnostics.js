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

export const DIAGNOSTIC_CATEGORIES = Object.freeze([
  'dimensional_variation',
  'geometric_deviation',
  'interference',
  'metrological_inconsistency',
  'insufficient_data',
  'fabrication_restriction',
  'installation_restriction',
  'recollection_recommendation',
  'simplification_opportunity',
]);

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
  const push = (/** @type {Omit<TechnicalFinding, 'rule_version'>} */ item) => {
    findings.push({
      ...item,
      rule_version: TECHNICAL_DIAGNOSTICS_RULE_VERSION,
    });
  };

  // 1. Variação dimensional de largura por altura (§12)
  const corr = geo.correlation;
  if (corr.widths && corr.widths.stations.length >= 2 && corr.widths.totalObservedAmplitudeMm > 2) {
    const varMm = corr.widths.totalObservedAmplitudeMm;
    const minW = corr.widths.minObservedMm;
    const maxW = corr.widths.maxObservedMm;
    const sev = varMm >= 10 ? 'high' : varMm >= 5 ? 'medium' : 'low';
    const srcIds = corr.widths.stations.map((s) => s.measureId);
    push({
      finding_id: 'dim_width_taper',
      category: 'dimensional_variation',
      severity: sev,
      title: `Variação de largura entre estações (${varMm} mm)`,
      description: corr.widths.interpretationPtBr,
      source_measurements: srcIds,
      target_step_id: srcIds[0] || null,
      potential_impact:
        'Risco de fresta aparente nas laterais superiores ou travamento na base caso o painel/móvel seja cortado pela média ou pelo topo.',
      recommended_action: `Usar ${minW} mm como referência no estudo preliminar (máximo observado: ${maxW} mm). Verificar os limites laterais antes de definir o corte e o arremate.`,
      limitations: corr.diagonals?.measured
        ? corr.diagonals.notePtBr
        : 'Sem diagonais medidas: não é possível separar inclinação unilateral de abertura bilateral simétrica.',
    });
  }

  // 2. Variação dimensional de altura / pé-direito (§12)
  if (
    corr.heights &&
    corr.heights.stations.length >= 2 &&
    corr.heights.totalObservedAmplitudeMm > 3
  ) {
    const varH = corr.heights.totalObservedAmplitudeMm;
    const minH = corr.heights.minObservedMm;
    const sev = varH >= 12 ? 'medium' : 'low';
    const srcIds = corr.heights.stations.map((s) => s.measureId);
    push({
      finding_id: 'dim_height_variation',
      category: 'dimensional_variation',
      severity: sev,
      title: `Variação de altura entre estações (${varH} mm)`,
      description: corr.heights.interpretationPtBr,
      source_measurements: srcIds,
      target_step_id: srcIds[0] || null,
      potential_impact:
        'Abaulamento ou desnível entre piso e forro pode gerar fresta no fechamento superior (roda-teto) ou interferência na montagem.',
      recommended_action: `Usar a menor altura medida (${minH} mm) no estudo preliminar. Conferir o contorno antes de definir o corte e o arremate superior.`,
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
      push({
        finding_id: `geo_plumb_${p.measureId}`,
        category: 'geometric_deviation',
        severity: sev,
        title: p.outOfReference
          ? `Desaprumo acentuado: magnitude máx. ${maxMag} mm${rateTxt}`
          : `Desaprumo registrado sem direção definida (${maxMag} mm)`,
        description: `Observações de desaprumo com média ${p.representativeMm ?? '—'} mm e maior magnitude observada de ${maxMag} mm${rateTxt}. Direção: ${p.directionLabelPtBr}.`,
        source_measurements: [p.measureId],
        target_step_id: p.measureId,
        potential_impact:
          'Afeta o assentamento vertical de painéis e armários, exigindo tarugos/calços de nivelamento ou engrosso traseiro proporcional ao desaprumo.',
        recommended_action: dirUnknown
          ? `Registrar em campo se a parede avança (+Z) ou recua (−Z) no topo, informar altura efetiva do prumo e prever regulagem de prumo de ao menos ${maxMag} mm.`
          : `Estudar compensação traseira para o desvio observado de até ${maxMag} mm de desaprumo.`,
        limitations: p.limitations.length
          ? p.limitations.join(' ')
          : 'Taxa calculada sobre o comprimento vertical efetivo registrado.',
      });
    }
  }

  // 4. Planicidade / desvios locais (§11)
  const refPlane = /** @type {any} */ (geo.flatness.referencePlaneMethod);
  const flatAmp = refPlane?.amplitudeMm ?? null;
  if (geo.flatness.measuredCount >= 2 && flatAmp != null && flatAmp > 3) {
    push({
      finding_id: 'geo_surface_flatness',
      category: 'geometric_deviation',
      severity: flatAmp >= 8 ? 'high' : 'medium',
      title: `Irregularidade superficial na malha de ${flatAmp} mm`,
      description:
        refPlane?.planeFit?.interpretationPtBr ||
        `Amplitude observada de ${flatAmp} mm em ${geo.flatness.measuredCount}/${geo.flatness.totalCells} pontos.`,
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
      severity: 'medium',
      title: 'Regularidade da superfície pendente em parede com alto desaprumo',
      description:
        'Há desaprumo relevante registrado, mas a regularidade/planicidade da parede ainda não foi coletada.',
      source_measurements: geo.plumb.items.map((p) => p.measureId),
      target_step_id: regStep?.id || null,
      potential_impact:
        'Um desaprumo de 20+ mm pode vir acompanhado de barriga/concavidade central que inviabiliza fixação direta sem sarrafo.',
      recommended_action:
        'Conferir a regularidade da superfície com régua de 2 m ou ativar a malha 3×3 de planicidade antes do projeto executivo.',
      limitations: 'Sem leitura de flecha superficial nesta revisão.',
    });
  }

  // 5. Diagonais ausentes / esquadro indeterminado (§12.3)
  if (
    project &&
    ['wall', 'niche'].includes(project.kind) &&
    corr.widths &&
    corr.heights &&
    !corr.diagonals?.measured
  ) {
    const diagStep = measureSteps.find((st) => /diagonal_a/.test(st.id));
    push({
      finding_id: 'data_missing_diagonals',
      category: 'insufficient_data',
      severity: session?.surveyType === 'preliminary' ? 'medium' : 'high',
      title: 'Esquadro não determinado (diagonais ausentes)',
      description: corr.diagonals?.notePtBr || 'Diagonais não medidas.',
      source_measurements: diagStep ? [diagStep.id] : [],
      target_step_id: diagStep?.id || null,
      potential_impact:
        'Não é possível reconstruir a forma poligonal exata nem garantir cortes em esquadro sem folga de absorção.',
      recommended_action:
        'Medir Diagonal 1 e Diagonal 2 entre vértices definidos na visita executiva antes de liberar usinagem justa.',
      limitations: 'Representação gráfica mantida explícita como CROQUI ESQUEMÁTICO.',
    });
  } else if (corr.diagonals?.measured && corr.diagonals.outOfSquareIndication) {
    push({
      finding_id: 'geo_out_of_square',
      category: 'geometric_deviation',
      severity: (corr.diagonals.differenceMm ?? 0) >= 15 ? 'high' : 'medium',
      title: `Indício de falta de esquadro: |D1 − D2| = ${corr.diagonals.differenceMm} mm`,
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
    const hMax = bb.conservativeHeightMm ?? '—';
    const pMax = bb.conservativeProjectionMm ?? '—';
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
      recommended_action: `Definir em projeto: (a) iniciar o painel acima de ${hMax} mm, (b) prever rebaixo/recorte inferior ≥ ${hMax} × ${Math.ceil(Number(pMax) || 0)} mm, ou (c) remover o trecho do rodapé.`,
      limitations:
        'Caso o rodapé não seja contínuo em toda a parede, registrar início e fim na observação da etapa.',
    });
  }

  // 8. Pontos elétricos / instalações (§15.2)
  for (const pt of geo.electricalAndObstacles.electricalPoints) {
    if (pt.centerXMm == null && pt.centerYMm == null && !pt.functionValue) continue;
    const plateHMissing = pt.plateWidthMm != null && pt.plateHeightMm == null;
    const flags = [];
    if (plateHMissing) flags.push('altura do espelho não medida');
    if (!pt.functionConfirmed) flags.push('função qualitativa pendente de confirmação');
    const spanTxt = pt.bounds
      ? `faixa X [${pt.bounds.xMinMm}..${pt.bounds.xMaxMm}] mm e Y [${pt.bounds.yMinMm}..${pt.bounds.yMaxMm}] mm`
      : `centro (${pt.centerXMm ?? '—'}; ${pt.centerYMm ?? '—'}) mm`;

    push({
      finding_id: `interf_electrical_${pt.index}`,
      category: flags.length ? 'insufficient_data' : 'interference',
      severity: plateHMissing || !pt.functionConfirmed ? 'medium' : 'info',
      title: `${pt.label}: (${pt.centerXMm ?? '—'}; ${pt.centerYMm ?? '—'} mm)${pt.functionConfirmed ? ` — ${pt.functionValue}` : ''}`,
      description: `Posição medida em ${spanTxt}.${flags.length ? ` Pendências deste ponto: ${flags.join('; ')}.` : ''}`,
      source_measurements: pt.sourceMeasureIds,
      target_step_id: !pt.functionConfirmed
        ? pt.sourceMeasureIds[2] || pt.sourceMeasureIds[0]
        : plateHMissing
          ? pt.sourceMeasureIds[4] || pt.sourceMeasureIds[0]
          : pt.sourceMeasureIds[0],
      potential_impact:
        'Usinagem de recorte definitivo em fábrica sem altura do espelho ou função confirmada pode gerar rasgo deslocado ou incompatível com suporte/TV.',
      recommended_action: flags.length
        ? `Medir altura do espelho e confirmar função de ${pt.label} antes de usinar em CNC, ou prever furação/recorte in loco na montagem.`
        : `Conferir compatibilidade da posição ${spanTxt} com o layout dos módulos e passagem de cabos.`,
      limitations: pt.cutoutNotePtBr,
    });
  }

  for (const pair of geo.electricalAndObstacles.pairwiseDistances) {
    push({
      finding_id: `interf_elec_pair_${pair.fromId}_${pair.toId}`,
      category: 'interference',
      severity: pair.platesOverlap ? 'high' : 'info',
      title: `Relação entre ${pair.fromLabel} e ${pair.toLabel}: ΔX centros ${pair.centerDeltaXMm} mm`,
      description:
        pair.edgeGapXMm != null
          ? `Distância centro a centro de ${pair.centerDeltaXMm} mm (ΔY = ${pair.centerDeltaYMm ?? 0} mm) e folga horizontal entre bordas dos espelhos de ${pair.edgeGapXMm} mm.`
          : `Distância centro a centro de ${pair.centerDeltaXMm} mm (ΔY = ${pair.centerDeltaYMm ?? 0} mm).`,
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
      title: `Espaço frontal livre mínimo de ${minClear} mm`,
      description: `${geo.circulation.summaryPtBr}${rem90 != null ? ` Exemplo paramétrico (painel 90 mm): passagem livre remanescente de ${rem90} mm.` : ''}`,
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

  // 10. Inconsistências metrológicas e recomendações de recoleta (§7 / §6)
  for (const rm of resolvedList) {
    if (rm.statuses.collection_status === 'not_applicable') continue;
    if (rm.statuses.metrological_status === 'requires_recollection') {
      push({
        finding_id: `recollect_${rm.measurementId}`,
        category: 'recollection_recommendation',
        severity: 'high',
        title: `Recoleta necessária: ${rm.title}`,
        description: `As leituras registradas excederam o critério de repetibilidade (amplitude ${rm.statistics.amplitudeMm ?? '—'} mm) ou permanecem inconclusivas.`,
        source_measurements: [rm.measurementId],
        target_step_id: rm.measurementId,
        potential_impact:
          'Medida retida: não pode ser adotada para projeto executivo ou fabricação.',
        recommended_action: 'Repetir as 3 leituras com apoio firme sobre a mesma linha de medição.',
        limitations: 'Valor retido até nova coleta.',
      });
    } else if (rm.statuses.metrological_status === 'inconsistent') {
      push({
        finding_id: `metro_warn_${rm.measurementId}`,
        category: 'metrological_inconsistency',
        severity: 'medium',
        title: `Dispersão metrológica elevada em ${rm.title} (amplitude ${rm.statistics.amplitudeMm ?? '—'} mm)`,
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

  // 11. Restrição de liberação para fabricação (§19)
  if (!geo.readiness.aptForFabrication) {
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
        'Utilizar este levantamento para estudo preliminar/orçamento e concluir as verificações executivas bloqueadoras antes de aprovar fabricação.',
      limitations: `Tipo de levantamento atual: ${session?.surveyType || 'preliminar'}.`,
    });
  }

  // 12. Oportunidade de simplificação do plano de coleta (§17 / §24.2)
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
        'Concentrar a conferência executiva nas diagonais da face, direção/vão vertical do desaprumo e altura dos espelhos elétricos.',
      limitations:
        'Caso o escopo mude para marcenaria embutida em nicho, reclassificar a intervenção.',
    });
  }

  const sevRank = { high: 0, medium: 1, low: 2, info: 3 };
  findings.sort((a, b) => (sevRank[a.severity] ?? 9) - (sevRank[b.severity] ?? 9));

  const canonicalDigestPayload = JSON.stringify({
    ruleVersion: TECHNICAL_DIAGNOSTICS_RULE_VERSION,
    interpVersion: CANONICAL_MEASUREMENT_RULE_VERSION,
    surveyRevision: session?.surveyRevision ?? 1,
    surveyType: session?.surveyType || null,
    projectId: project?.id || 'whole',
    completeness: geo.completeness,
    readinessStatus: geo.readiness.status,
    envelopes: geo.envelopes,
    measures: resolvedList.map((m) => [
      m.measurementId,
      m.observations,
      m.representative,
      m.statuses,
      m.conformityReference.nominalMm,
    ]),
    findings: findings.map((f) => ({
      id: f.finding_id,
      sev: f.severity,
      desc: f.description,
      action: f.recommended_action,
      src: f.source_measurements,
    })),
  });
  const inputHash = deterministicHashHex(canonicalDigestPayload);
  const cachedAi = getValidCachedAiDiagnostics(session, inputHash);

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
 * Verifica se `session.aiDiagnostics` contém síntese em cache válida para o `inputHash` e revisão atuais (§24.4).
 * @param {import('./session.js').Session|null|undefined} session
 * @param {string} expectedInputHash
 */
export function getValidCachedAiDiagnostics(session, expectedInputHash) {
  const raw = session?.aiDiagnostics;
  if (!raw || typeof raw !== 'object') return null;
  if (raw.inputHash !== expectedInputHash) return null;
  if ((raw.surveyRevision ?? 1) !== (session?.surveyRevision ?? 1)) return null;
  if (typeof raw.executiveSummary !== 'string' || !raw.executiveSummary.trim()) return null;
  return {
    schemaVersion: AI_DIAGNOSTICS_SCHEMA_VERSION,
    inputHash: raw.inputHash,
    surveyRevision: raw.surveyRevision ?? 1,
    model: typeof raw.model === 'string' ? raw.model : 'cached',
    generatedAt: typeof raw.generatedAt === 'string' ? raw.generatedAt : null,
    executiveSummary: raw.executiveSummary.trim(),
    fieldActionItems: Array.isArray(raw.fieldActionItems)
      ? raw.fieldActionItems.filter((x) => typeof x === 'string' && x.trim())
      : [],
    fabricationGuidance:
      typeof raw.fabricationGuidance === 'string' ? raw.fabricationGuidance.trim() : '',
    limitationsNote: typeof raw.limitationsNote === 'string' ? raw.limitationsNote.trim() : '',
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
      executiveSummary: String(synthesis.executiveSummary).trim(),
      fieldActionItems: Array.isArray(synthesis.fieldActionItems)
        ? synthesis.fieldActionItems.map((s) => String(s).trim()).filter(Boolean)
        : [],
      fabricationGuidance: String(synthesis.fabricationGuidance || '').trim(),
      limitationsNote: String(synthesis.limitationsNote || '').trim(),
    },
  };
}

/**
 * Constrói o payload determinístico enxuto e auditável para envio opcional ao modelo de linguagem (§24.4).
 * @param {ReturnType<typeof buildTechnicalDiagnostics>} diagnostics
 * @param {import('./session.js').Session} session
 */
export function buildAiDiagnosticsPromptPayload(diagnostics, session) {
  const project = activeSurveyProject(session);
  return {
    workName: session?.workName || 'Avulso',
    roomName: session?.roomName || '',
    projectName: project?.name || 'Ambiente completo',
    projectKind: project?.kind || 'room',
    surveyType: session?.surveyType || 'not_classified',
    surveyRevision: session?.surveyRevision ?? 1,
    inputHash: diagnostics.inputHash,
    completeness: diagnostics.geometricIntelligence.completeness,
    fabricationReadiness: {
      status: diagnostics.geometricIntelligence.readiness.status,
      label: diagnostics.geometricIntelligence.readiness.labelPtBr,
      blockers: diagnostics.geometricIntelligence.readiness.blockers.map((b) => b.message),
    },
    envelopes: {
      observedDimensional: diagnostics.geometricIntelligence.envelopes.observedDimensional,
      reconstructedGeometric: diagnostics.geometricIntelligence.envelopes.reconstructedGeometric,
      conservativeDesign: diagnostics.geometricIntelligence.envelopes.conservativeDesign,
    },
    findings: diagnostics.findings.map((f) => ({
      id: f.finding_id,
      category: f.category,
      severity: f.severity,
      title: f.title,
      description: f.description,
      impact: f.potential_impact,
      recommendedAction: f.recommended_action,
      limitations: f.limitations,
    })),
  };
}
