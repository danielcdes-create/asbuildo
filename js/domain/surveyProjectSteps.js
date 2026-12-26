// @ts-check
import { surveyProjectText } from './surveyProjectI18n.js';
import { resolveEffectivePlumbSpanMm } from './plumb.js';
import {
  effectiveElectricalCount,
  electricalFieldKeys,
  evaluateIntervention,
  recordedElectricalHeightMm,
} from './interventionChecklist.js';
import {
  PROJECT_KINDS,
  CEILING_KINDS,
  normalizeProjectState,
  activeSurveyProject,
  projectMeasureId,
  projectFieldTier,
  projectReviewWarnings,
} from './surveyProjectState.js';

/** Each position is an independent measured point, with its own three real readings. */
function stationDescriptor(key, measure) {
  const axis = /^width_[123]$/.test(key)
    ? 'height'
    : /^height_[123]$/.test(key)
      ? 'horizontal'
      : null;
  if (!axis) return null;
  const mm =
    typeof measure?.stationMm === 'number' && Number.isFinite(measure.stationMm)
      ? measure.stationMm
      : null;
  return { axis, mm };
}

/**
 * @param {any} session
 * @param {any} [project]
 * @returns {import('./guide.js').GuideStep[]|null}
 */
export function projectSteps(session, project = null) {
  const p = project || activeSurveyProject(session);
  if (!p || p.kind === 'room') return project ? [] : null;
  const adaptive = p.kind === 'wall' || p.kind === 'niche';
  const evaluation = adaptive ? evaluateIntervention(p, session?.measures || null) : null;
  const fields = [];
  const add = (key, title, how) => fields.push([key, title, how]);
  const triple = (key, title, positions) =>
    positions.forEach((pos, i) =>
      add(
        `${key}_${i + 1}`,
        `${title} — ${pos}`,
        `Meça ${title.toLowerCase()} na posição ${pos}. Registre três leituras reais deste mesmo ponto.`
      )
    );
  const treatment = ['curtain', 'blind'].includes(p.kind);
  const widthLabel = !treatment
    ? 'Largura disponível'
    : p.mounting === 'inside'
      ? 'Largura do vão'
      : p.mounting === 'outside' || p.mounting === 'ceiling'
        ? 'Largura externa base do vão (sem recolhimentos)'
        : 'Largura (montagem ainda não definida)';
  const heightLabel = !treatment
    ? 'Altura disponível'
    : p.mounting === 'inside'
      ? 'Altura do vão'
      : p.mounting === 'outside' || p.mounting === 'ceiling'
        ? 'Pé-direito até o teto existente'
        : 'Altura (montagem ainda não definida)';
  triple('width', widthLabel, ['baixo', 'meio', 'alto']);
  triple('height', heightLabel, ['esquerda', 'centro', 'direita']);
  if (['niche', 'sink', 'blind'].includes(p.kind))
    triple('depth', 'Profundidade livre', ['esquerda', 'centro', 'direita']);
  if (['niche', 'wall'].includes(p.kind)) {
    for (let cell = 1; cell <= 9; cell++) {
      const row = Math.ceil(cell / 3);
      const col = ((cell - 1) % 3) + 1;
      add(
        `flatness_${cell}`,
        `Planicidade — linha ${row}, coluna ${col}`,
        'Distância até o plano de referência neste ponto da grade 3×3. O ponto não medido fica de fora. O resíduo da grade sai de um plano calculado à parte; esta etapa não pede coeficientes e não substitui o pico a pico cru.'
      );
    }
    for (const [band, bandName] of [
      ['lower', 'inferior'],
      ['upper', 'superior'],
    ]) {
      for (const [side, sideName] of [
        ['left', 'esquerda'],
        ['center', 'centro'],
        ['right', 'direita'],
      ]) {
        add(
          `back_depth_${band}_${side}`,
          `Profundidade no fundo — ${bandName} ${sideName}`,
          'Onde o corpo encosta no fundo. Três leituras deste mesmo ponto. Não copie uma estação que não foi medida.'
        );
      }
    }
  }
  if (['niche', 'wall', 'blind'].includes(p.kind)) {
    add(
      'diagonal_a',
      'Diagonal inferior esquerda → superior direita',
      'Meça entre os limites do trecho. Compare as duas diagonais para conferir o esquadro.'
    );
    add(
      'diagonal_b',
      'Diagonal inferior direita → superior esquerda',
      'Use os mesmos quatro limites da outra diagonal.'
    );
    add(
      'plumb',
      'Desvio de prumo',
      'Meça o maior afastamento em relação à vertical e anote direção e posição.'
    );
  }
  if (['niche', 'wall', 'curtain'].includes(p.kind)) {
    add(
      'baseboard_height',
      'Altura do rodapé',
      'Do piso acabado ao topo do rodapé. Se não houver, marque N/A.'
    );
    add(
      'baseboard_depth',
      'Projeção do rodapé',
      'Da face da parede até a borda do rodapé neste trecho.'
    );
  }
  if (adaptive) {
    add(
      'clearance_front',
      'Espaço à frente',
      'Da referência na parede até a parte do obstáculo que limita o móvel e a circulação. Registre a direção.'
    );
    add(
      'support_level',
      'Nível dos apoios',
      'Com a mesma referência horizontal, a altura do piso em cada apoio previsto, inclusive os dianteiros e traseiros.'
    );
    add(
      'surface_regularity',
      'Regularidade da área',
      'Maior folga observada com régua rígida nas regiões de apoio, fixação e acabamento. A grade 3×3 é opcional e não substitui esta leitura.'
    );
    if (evaluation?.decisions?.electrical_position) {
      const elecCount = effectiveElectricalCount(p);
      for (let i = 1; i <= elecCount; i++) {
        const keys = electricalFieldKeys(i);
        const pointLabel = `Ponto elétrico ${i}`;
        add(
          keys.position,
          `${pointLabel} — posição horizontal (X)`,
          'Do limite esquerdo do trecho até o centro deste ponto. Registre três leituras reais deste mesmo ponto.'
        );
        add(
          keys.height,
          `${pointLabel} — altura do piso ao centro (Y)`,
          'Do chão (piso acabado, NPA) até o centro deste ponto. Não meça a partir do topo do rodapé.'
        );
        add(
          keys.function,
          `${pointLabel} — função`,
          'Função conhecida (ex.: tomada elétrica, antena/TV, rede/dados, passa-cabos, interruptor) ou não identificada. Não é uma cota em milímetros.'
        );
        add(
          keys.plate,
          `${pointLabel} — largura do espelho`,
          'Largura medida do espelho existente (bônus — só quando o recorte depender do espelho). Zero registrado não significa ausência.'
        );
        add(
          keys.plateHeight,
          `${pointLabel} — altura do espelho`,
          'Altura medida do espelho existente (bônus — só quando o recorte depender do espelho).'
        );
      }
    }
  }
  if (p.kind === 'sink') {
    triple('stone_underside', 'Altura até a face inferior da pedra', [
      'esquerda',
      'centro',
      'direita',
    ]);
    for (const [key, name] of [
      ['bowl', 'Cuba'],
      ['trap', 'Sifão'],
      ['pipe', 'Tubulações'],
      ['support', 'Apoio da pedra'],
    ]) {
      add(
        `${key}_x`,
        `${name} — posição horizontal`,
        'Do limite esquerdo do projeto à borda esquerda do elemento.'
      );
      add(`${key}_y`, `${name} — altura da borda inferior`, 'Do piso acabado à borda inferior.');
      add(
        `${key}_width`,
        `${name} — largura ocupada`,
        'Meça o espaço total ocupado; fotografe a referência.'
      );
      add(
        `${key}_depth`,
        `${name} — projeção em profundidade`,
        'Da parede de fundo até a parte mais avançada. Reserve acesso para manutenção nas notas.'
      );
    }
    for (let point = 1; point <= 3; point++) {
      add(
        `pipe_pt_${point}_x`,
        `Tubulação — ponto ${point} — posição horizontal`,
        'Um ponto por mudança de direção, na ordem do percurso. Do limite esquerdo até o eixo do tubo.'
      );
      add(
        `pipe_pt_${point}_y`,
        `Tubulação — ponto ${point} — altura`,
        'Do piso acabado até o eixo do tubo neste ponto da trajetória.'
      );
      add(
        `pipe_pt_${point}_width`,
        `Tubulação — ponto ${point} — largura ocupada`,
        'Espaço ocupado neste ponto. A referência conservadora continua o máximo da trajetória.'
      );
      add(
        `pipe_pt_${point}_depth`,
        `Tubulação — ponto ${point} — projeção`,
        'Da parede de fundo até a parte mais avançada do tubo neste ponto.'
      );
    }
  }
  if (['curtain', 'blind'].includes(p.kind)) {
    add(
      'rail_height',
      'Altura de fixação existente',
      'Do piso acabado à fixação existente. Se a instalação for futura, marque não medido e escreva a previsão nas notas.'
    );
    add(
      'clearance',
      'Afastamento livre para tecido / mecanismo',
      'Considere puxadores, peitoril, painel de TV, ar-condicionado e móveis.'
    );
    add(
      'retraction_left',
      'Espaço de recolhimento à esquerda',
      'Acréscimo lateral livre à esquerda (somado à largura base fora do vão e no teto; não pré-somar na largura).'
    );
    add(
      'retraction_right',
      'Espaço de recolhimento à direita',
      'Acréscimo lateral livre à direita (somado à largura base fora do vão/teto). Confira volume recolhido e lado do comando/motor nas notas.'
    );
    if (['lining', 'recess'].includes(p.ceiling))
      triple('lining_height', 'Altura piso → face inferior do forro', [
        'esquerda',
        'centro',
        'direita',
      ]);
    if (p.ceiling === 'recess') {
      triple('recess_length', 'Comprimento livre do cortineiro', ['frente', 'meio', 'fundo']);
      triple('recess_width', 'Largura livre do cortineiro', ['esquerda', 'centro', 'direita']);
      triple('recess_depth', 'Profundidade vertical do cortineiro', [
        'esquerda',
        'centro',
        'direita',
      ]);
    }
  }
  for (const [family, n, label] of /** @type {const} */ ([
    ['opening', p.openingCount, 'Porta/janela'],
    ['obstacle', p.obstacleCount, 'Obstáculo'],
  ])) {
    for (let i = 1; i <= n; i++) {
      const title = `${label} ${i}`;
      add(
        `${family}_${i}_x`,
        `${title} — distância à esquerda (X)`,
        'Do limite esquerdo do trecho até a borda esquerda do elemento.'
      );
      add(
        `${family}_${i}_y`,
        `${title} — altura do piso à base (Y)`,
        'Do chão (piso acabado, NPA) até a borda inferior do elemento. Use 0 quando encostar no piso.'
      );
      add(
        `${family}_${i}_width`,
        `${title} — largura`,
        'Largura horizontal total ocupada pelo elemento. Identifique nas notas e na foto.'
      );
      add(
        `${family}_${i}_height`,
        `${title} — altura da peça`,
        'Altura vertical ocupada pelo próprio elemento (da sua base ao seu topo).'
      );
      add(
        `${family}_${i}_projection`,
        `${title} — projeção / avanço (Z)`,
        family === 'opening'
          ? 'Maior avanço para dentro do ambiente, incluindo porta/folha aberta (recomendável).'
          : 'Avanço da peça da parede para dentro do ambiente (Z). Obrigatório para desvio ou recorte.'
      );
    }
  }
  return fields.map(([key, title, how]) => {
    const row = evaluation?.decisions?.[key];
    const fallbackTier = projectFieldTier(key, p);
    const resolvedRequirement = row?.resolvedRequirement || fallbackTier;
    const required = row ? row.required === true : fallbackTier === 'required';
    const measure = session?.measures?.[projectMeasureId(p, key)];
    return {
      id: projectMeasureId(p, key),
      guidanceKey: `focused/${p.kind}/${key}`,
      guidanceVariant: p.mounting,
      kind: 'measure',
      section: p.name,
      title,
      how,
      why: row?.reason
        ? `Projeto: ${p.name}. ${row.reason}`
        : `Projeto: ${p.name}. Origem: piso acabado e limite esquerdo do trecho, visto de frente.`,
      toolTip:
        'Use trena ou laser no mesmo referencial. Fotografia é evidência; não substitui leituras de campo. Coordenadas da imagem não viram milímetros.',
      unit: /** @type {'mm'|''} */ (/^electrical_(?:\d+_)?function$/.test(key) ? '' : 'mm'),
      station: stationDescriptor(key, measure),
      required,
      countsInProgress: row ? row.countsInProgress !== false : required,
      dispensed: row?.dispensed === true,
      reason: row?.reason || '',
      ruleId: row?.ruleId || null,
      catalogRequirement: row?.catalogRequirement || fallbackTier,
      resolvedRequirement,
      collectionTier: resolvedRequirement,
      stale: row?.stale === true,
      blocksNa: row ? row.blocksNa === true : required && !/^(support|pipe)_/.test(key),
      emptyIsAttention: row ? row.emptyIsAttention === true : false,
      progressGroup: row?.progressGroup || null,
      defaultFace: 'int',
      image: null,
    };
  });
}

/** Catálogo de auditoria/export: todos os alvos do local, inclusive arquivados. */
export function allFocusedProjectSteps(session) {
  const state = normalizeProjectState(session);
  return state.surveyProjects
    .filter((row) => row.kind !== 'room')
    .flatMap((row) => projectSteps(session, row) || []);
}

function activeFiniteProjectMm(measures, project, field) {
  const m = measures?.[projectMeasureId(project, field)];
  if (!m || m.notApplicable || m.status !== 'ok' || m.needsRecollect) return null;
  return typeof m.asBuiltMm === 'number' && Number.isFinite(m.asBuiltMm) ? m.asBuiltMm : null;
}

/**
 * Elementos posicionados em X/Y do projeto focado ativo (apenas milímetros reais confirmados).
 * @param {any} session
 */
export function listFocusedProjectFrontElements(session) {
  const p = activeSurveyProject(session);
  if (!p || p.kind === 'room') return null;
  const measures = session?.measures || {};
  const bbHeightEntry = measures?.[projectMeasureId(p, 'baseboard_height')];
  const baseboardHeightMm =
    bbHeightEntry &&
    !bbHeightEntry.notApplicable &&
    bbHeightEntry.status === 'ok' &&
    !bbHeightEntry.needsRecollect
      ? typeof bbHeightEntry.maxMm === 'number' && Number.isFinite(bbHeightEntry.maxMm)
        ? bbHeightEntry.maxMm
        : activeFiniteProjectMm(measures, p, 'baseboard_height')
      : null;
  const bbDepthEntry = measures?.[projectMeasureId(p, 'baseboard_depth')];
  const baseboardProjectionMm =
    bbDepthEntry &&
    !bbDepthEntry.notApplicable &&
    bbDepthEntry.status === 'ok' &&
    !bbDepthEntry.needsRecollect
      ? typeof bbDepthEntry.maxMm === 'number' && Number.isFinite(bbDepthEntry.maxMm)
        ? bbDepthEntry.maxMm
        : activeFiniteProjectMm(measures, p, 'baseboard_depth')
      : null;

  const widthStations = [
    {
      key: 'baixo',
      stepId: projectMeasureId(p, 'width_1'),
      mm: activeFiniteProjectMm(measures, p, 'width_1'),
      minMm: measures?.[projectMeasureId(p, 'width_1')]?.minMm ?? null,
    },
    {
      key: 'meio',
      stepId: projectMeasureId(p, 'width_2'),
      mm: activeFiniteProjectMm(measures, p, 'width_2'),
      minMm: measures?.[projectMeasureId(p, 'width_2')]?.minMm ?? null,
    },
    {
      key: 'alto',
      stepId: projectMeasureId(p, 'width_3'),
      mm: activeFiniteProjectMm(measures, p, 'width_3'),
      minMm: measures?.[projectMeasureId(p, 'width_3')]?.minMm ?? null,
    },
  ].filter((s) => s.mm != null);

  const heightStations = [
    {
      key: 'esq.',
      stepId: projectMeasureId(p, 'height_1'),
      mm: activeFiniteProjectMm(measures, p, 'height_1'),
      minMm: measures?.[projectMeasureId(p, 'height_1')]?.minMm ?? null,
    },
    {
      key: 'centro',
      stepId: projectMeasureId(p, 'height_2'),
      mm: activeFiniteProjectMm(measures, p, 'height_2'),
      minMm: measures?.[projectMeasureId(p, 'height_2')]?.minMm ?? null,
    },
    {
      key: 'dir.',
      stepId: projectMeasureId(p, 'height_3'),
      mm: activeFiniteProjectMm(measures, p, 'height_3'),
      minMm: measures?.[projectMeasureId(p, 'height_3')]?.minMm ?? null,
    },
  ].filter((s) => s.mm != null);

  const d1Mm = activeFiniteProjectMm(measures, p, 'diagonal_a');
  const d2Mm = activeFiniteProjectMm(measures, p, 'diagonal_b');
  const plumbId = projectMeasureId(p, 'plumb');
  const plumbEntry = measures?.[plumbId];
  const plumbMaxMm =
    plumbEntry && plumbEntry.status === 'ok' && !plumbEntry.needsRecollect
      ? typeof plumbEntry.maxMm === 'number' && Number.isFinite(plumbEntry.maxMm)
        ? Math.max(Math.abs(plumbEntry.minMm ?? 0), Math.abs(plumbEntry.maxMm))
        : activeFiniteProjectMm(measures, p, 'plumb')
      : null;
  const plumbDirection = plumbEntry?.plumbDirection || 'unknown';
  const plumbEffectiveHeightMm =
    plumbMaxMm != null
      ? resolveEffectivePlumbSpanMm(plumbEntry, { measureId: plumbId, session })
      : null;
  const datumRegistered = Boolean(
    session?.datum?.originNote?.trim() ||
    session?.datum?.originPhotoId ||
    session?.datum?.levelMarkMm != null ||
    /** @type {any} */ (p).datum?.originDescription?.trim()
  );
  const fidelityMode = d1Mm != null && d2Mm != null && datumRegistered ? 'scale' : 'schematic';

  const electricalPoints = [];
  const elecCount = effectiveElectricalCount(p);
  for (let i = 1; i <= elecCount; i++) {
    const keys = electricalFieldKeys(i);
    const xMm = activeFiniteProjectMm(measures, p, keys.position);
    const posEntry = measures?.[projectMeasureId(p, keys.position)];
    const yMm = recordedElectricalHeightMm(
      i,
      posEntry,
      measures?.[projectMeasureId(p, keys.height)]
    );
    if (xMm == null || yMm == null) continue;
    const widthMm = activeFiniteProjectMm(measures, p, keys.plate);
    const heightMm = activeFiniteProjectMm(measures, p, keys.plateHeight);
    const fnEntry = measures?.[projectMeasureId(p, keys.function)];
    const functionLabel =
      fnEntry?.status === 'ok' &&
      typeof fnEntry.pointFunction === 'string' &&
      fnEntry.pointFunction !== 'unidentified'
        ? fnEntry.pointFunction
        : null;
    electricalPoints.push({
      index: i,
      label: `E${i}`,
      stepId: projectMeasureId(p, keys.position),
      xMm,
      yMm,
      widthMm,
      heightMm,
      functionLabel,
    });
  }
  const openings = [];
  for (let i = 1; i <= p.openingCount; i++) {
    const xMm = activeFiniteProjectMm(measures, p, `opening_${i}_x`);
    const yMm = activeFiniteProjectMm(measures, p, `opening_${i}_y`);
    const widthMm = activeFiniteProjectMm(measures, p, `opening_${i}_width`);
    const heightMm = activeFiniteProjectMm(measures, p, `opening_${i}_height`);
    if (xMm == null || yMm == null || widthMm == null || heightMm == null) continue;
    if (!(widthMm > 0 && heightMm > 0)) continue;
    openings.push({ index: i, label: `V${i}`, xMm, yMm, widthMm, heightMm });
  }
  const obstacles = [];
  for (let i = 1; i <= p.obstacleCount; i++) {
    const xMm = activeFiniteProjectMm(measures, p, `obstacle_${i}_x`);
    const yMm = activeFiniteProjectMm(measures, p, `obstacle_${i}_y`);
    const widthMm = activeFiniteProjectMm(measures, p, `obstacle_${i}_width`);
    const heightMm = activeFiniteProjectMm(measures, p, `obstacle_${i}_height`);
    const projectionMm = activeFiniteProjectMm(measures, p, `obstacle_${i}_projection`);
    if (xMm == null || yMm == null || widthMm == null || heightMm == null) continue;
    if (!(widthMm > 0 && heightMm > 0)) continue;
    obstacles.push({
      index: i,
      label: `Ob${i}`,
      xMm,
      yMm,
      widthMm,
      heightMm,
      projectionMm,
    });
  }
  return {
    baseboardHeightMm,
    baseboardProjectionMm,
    widthStations,
    heightStations,
    diagonals: d1Mm != null || d2Mm != null ? { d1Mm, d2Mm } : null,
    plumb:
      plumbMaxMm != null
        ? {
            maxMm: plumbMaxMm,
            direction: plumbDirection,
            effectiveHeightMm: plumbEffectiveHeightMm,
          }
        : null,
    datumRegistered,
    fidelityMode,
    electricalPoints,
    openings,
    obstacles,
  };
}

export function projectReportContext(session) {
  const p = activeSurveyProject(session);
  const effectiveStatus = p.status;
  return {
    locationKind: normalizeProjectState(session).locationKind,
    projectId: p.id,
    projectName: p.name,
    status: effectiveStatus,
    startedAt: p.startedAt,
    completedAt: p.completedAt,
    objective: surveyProjectText(PROJECT_KINDS[p.kind], session.settings?.locale),
    ceiling: surveyProjectText(CEILING_KINDS[p.ceiling], session.settings?.locale),
    mounting: p.mounting,
    notes: p.notes,
    warnings: projectReviewWarnings(session),
  };
}
