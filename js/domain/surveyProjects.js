import { surveyProjectText } from './surveyProjectI18n.js';
import { stablePhotoJson } from './photoDimensionMerge.js';
import {
  evaluateIntervention,
  mergeIntervention,
  normalizeIntervention,
} from './interventionChecklist.js';
/** Projects are purposes within a location. The session owns the physical evidence.
 * IDs, never names or list positions, own project measurements. Room geometry is shared.
 */
export const PROJECT_KINDS = {
  room: 'Levantamento completo',
  niche: 'Nicho para guarda-roupa',
  wall: 'Parede ou trecho',
  sink: 'Armário sob a pia',
  curtain: 'Cortina de tecido',
  blind: 'Persiana',
};
export const CEILING_KINDS = {
  unknown: 'Ainda não conferido',
  none: 'Sem forro',
  lining: 'Forro sem cortineiro',
  recess: 'Cortineiro embutido existente',
  planned: 'Forro / cortineiro futuro',
};
const safeId = (v) => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(v);
const clean = (v, max = 160) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const count = (v) => Math.max(0, Math.min(12, Math.floor(Number(v) || 0)));
const stamp = (value) => (Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : '');
const nextStamp = (value) =>
  new Date(Math.max(Date.now(), (Date.parse(value) || 0) + 1)).toISOString();
const initial = () => ({
  id: 'whole',
  name: PROJECT_KINDS.room,
  kind: 'room',
  archived: false,
  ceiling: 'unknown',
  mounting: 'unknown',
  openingCount: 0,
  obstacleCount: 0,
  notes: '',
  updatedAt: '',
  reviewedShared: '',
  installationVerified: false,
});

export function normalizeProjectState(source = {}) {
  const rawProjects = (Array.isArray(source.surveyProjects) ? source.surveyProjects : []).filter(
    (raw) => raw && safeId(raw.id) && Object.hasOwn(PROJECT_KINDS, raw.kind)
  );
  const rawIds = rawProjects.map((raw) => raw.id);
  const byId = new Map();
  for (const raw of rawProjects) {
    if (projectIdIsAmbiguousPrefix(raw.id, rawIds)) continue;
    const p = {
      id: raw.id,
      name: clean(raw.name) || PROJECT_KINDS[raw.kind],
      kind: raw.id === 'whole' ? 'room' : raw.kind,
      archived: raw.id === 'whole' ? false : raw.archived === true,
      ceiling: Object.hasOwn(CEILING_KINDS, raw.ceiling) ? raw.ceiling : 'unknown',
      mounting: ['inside', 'outside', 'ceiling'].includes(raw.mounting) ? raw.mounting : 'unknown',
      openingCount: count(raw.openingCount),
      obstacleCount: count(raw.obstacleCount),
      notes: clean(raw.notes, 4000),
      updatedAt: stamp(raw.updatedAt),
      reviewedShared: clean(raw.reviewedShared, 20000),
      installationVerified: raw.installationVerified === true,
      guideViewMode:
        raw.guideViewMode === 'pro' && (raw.id === 'whole' || raw.kind === 'room')
          ? 'pro'
          : raw.guideViewMode === 'list' ||
              raw.guideViewMode === 'wizard' ||
              raw.guideViewMode === 'pro'
            ? 'list'
            : undefined,
      currentStepId: clean(raw.currentStepId, 200) || null,
    };
    const intervention = normalizeIntervention(raw.intervention);
    if (intervention) p.intervention = intervention;
    const old = byId.get(p.id);
    if (!old || p.updatedAt >= old.updatedAt) byId.set(p.id, p);
  }
  if (!byId.has('whole')) byId.set('whole', initial());
  const surveyProjects = [...byId.values()];
  const acceptedIds = surveyProjects.map((p) => p.id);
  for (const project of surveyProjects) {
    const renamed = unambiguousLegacyProjectMeasureId(project.currentStepId, acceptedIds);
    if (renamed) project.currentStepId = renamed;
  }
  const activeProjectId = surveyProjects.some((p) => p.id === source.activeProjectId && !p.archived)
    ? source.activeProjectId
    : 'whole';
  /** @type {{ surveyProjects: object[], activeProjectId: string, locationKind: 'work'|'room', measures?: object, measureConflicts?: object }} */
  const state = {
    surveyProjects,
    activeProjectId,
    locationKind: source.locationKind === 'work' ? 'work' : 'room',
  };
  if (source.measures && typeof source.measures === 'object')
    state.measures = migrateProjectMeasureMap(source.measures, acceptedIds);
  if (source.measureConflicts && typeof source.measureConflicts === 'object') {
    /** @type {Record<string, unknown>} */
    const conflicts = {};
    for (const [cid, conflict] of Object.entries(source.measureConflicts)) {
      if (!conflict || typeof conflict !== 'object') {
        conflicts[cid] = conflict;
        continue;
      }
      const renamed = unambiguousLegacyProjectMeasureId(
        /** @type {{ measureId?: string }} */ (conflict).measureId,
        acceptedIds
      );
      conflicts[cid] = renamed
        ? { .../** @type {object} */ (conflict), measureId: renamed }
        : conflict;
    }
    state.measureConflicts = conflicts;
  }
  return state;
}

export function activeSurveyProject(session) {
  const state = normalizeProjectState(session);
  return state.surveyProjects.find((p) => p.id === state.activeProjectId);
}
export const isFocusedProject = (session) => activeSurveyProject(session).kind !== 'room';
/** Delimitador fora de [A-Za-z0-9_-]: `p_ab` + `c_width` não cola com `p_ab_c` + `width`. */
export const PROJECT_MEASURE_DELIM = '::';
export const projectMeasureId = (project, field) => {
  const id = project && typeof project === 'object' ? project.id : project;
  return `target_${id}${PROJECT_MEASURE_DELIM}${field}`;
};

/**
 * @param {string} id
 * @param {string[]} ids
 */
function projectIdIsAmbiguousPrefix(id, ids) {
  return ids.some((other) => other !== id && other.startsWith(`${id}_`));
}

/**
 * Regrava `target_<id>_<field>` só quando um único id aceite é prefixo inequívoco.
 * @param {string} key
 * @param {string[]} ids
 * @returns {string|null}
 */
export function unambiguousLegacyProjectMeasureId(key, ids) {
  if (typeof key !== 'string' || !key.startsWith('target_') || key.includes(PROJECT_MEASURE_DELIM))
    return null;
  const body = key.slice('target_'.length);
  /** @type {{ id: string, field: string }[]} */
  const hits = [];
  for (const id of ids) {
    const marker = `${id}_`;
    if (body.startsWith(marker) && body.length > marker.length)
      hits.push({ id, field: body.slice(marker.length) });
  }
  if (hits.length !== 1) return null;
  return projectMeasureId(hits[0].id, hits[0].field);
}

/**
 * @param {Record<string, unknown>|null|undefined} measures
 * @param {string[]} ids
 */
function migrateProjectMeasureMap(measures, ids) {
  if (!measures || typeof measures !== 'object') return measures;
  /** @type {Record<string, unknown>} */
  const next = {};
  for (const [key, entry] of Object.entries(measures)) {
    const renamed = unambiguousLegacyProjectMeasureId(key, ids);
    const id = renamed && !Object.hasOwn(measures, renamed) && !Object.hasOwn(next, renamed) ? renamed : key;
    if (entry && typeof entry === 'object' && /** @type {{ id?: string }} */ (entry).id === key) {
      next[id] = { .../** @type {object} */ (entry), id };
    } else {
      next[id] = entry;
    }
  }
  return next;
}

/** Terceira estação, diagonais, grade e pontos da trajetória: recomendável, não obrigatório. */
const RECOMMENDED_PROJECT_FIELD =
  /^(diagonal_[ab]|(width|height|depth|stone_underside|lining_height|recess_length|recess_width|recess_depth)_3|flatness_[1-9]|pipe_pt_[1-3]_(x|y|width|depth))$/;

export function isRequiredProjectField(key) {
  return !RECOMMENDED_PROJECT_FIELD.test(String(key || ''));
}

/** Contexto confirmado da intervenção. Não altera leituras já gravadas. */
export function applyIntervention(session, patch = {}) {
  const p = activeSurveyProject(session);
  if (!p || (p.kind !== 'wall' && p.kind !== 'niche')) return session;
  return updateSurveyProject(session, { intervention: mergeIntervention(p.intervention, patch) });
}

/** Sugestão externa só entra com confirmação e nunca escreve milímetros. */
export function applySuggestedIntervention(session, patch = {}, opts = {}) {
  if (opts.confirmed !== true) {
    return {
      session,
      applied: false,
      reason: 'Sugestão da IA exige confirmação e não altera leituras.',
    };
  }
  const next = applyIntervention(session, patch);
  return { session: next, applied: true, measures: next.measures };
}

export function updateSurveyProject(session, patch) {
  const state = normalizeProjectState(session);
  const p = activeSurveyProject(state);
  // Identity and kind are immutable: changing an objective creates a new project.
  const updatedAt = nextStamp(p.updatedAt);
  const next = { ...p, ...patch, id: p.id, kind: p.kind, updatedAt };
  if (
    ('ceiling' in patch && patch.ceiling !== p.ceiling) ||
    ('mounting' in patch && patch.mounting !== p.mounting)
  )
    next.installationVerified = false;
  return {
    ...session,
    ...normalizeProjectState({
      ...state,
      surveyProjects: state.surveyProjects.map((row) => (row.id === p.id ? next : row)),
    }),
  };
}

export function selectSurveyProject(session, id) {
  const state = normalizeProjectState(session);
  const next = state.surveyProjects.find((p) => p.id === id && !p.archived);
  if (!next)
    throw new Error(
      surveyProjectText(
        'Projeto não pertence a este local ou está arquivado.',
        session.settings?.locale
      )
    );
  const saved = updateSurveyProject(session, {
    currentStepId: session.currentStepId,
    guideViewMode: session.guideViewMode,
  });
  return {
    ...saved,
    activeProjectId: id,
    currentStepId: next.currentStepId || null,
    guideViewMode: next.kind === 'room' && next.guideViewMode === 'pro' ? 'pro' : 'list',
    stage: 'intake',
  };
}

export function restoreSurveyProject(session, id) {
  const state = normalizeProjectState(session);
  const found = state.surveyProjects.find((p) => p.id === id);
  if (!found)
    throw new Error(
      surveyProjectText('Projeto não pertence a este local.', session.settings?.locale)
    );
  return {
    ...session,
    ...state,
    surveyProjects: state.surveyProjects.map((p) =>
      p.id === id ? { ...p, archived: false, updatedAt: nextStamp(p.updatedAt) } : p
    ),
  };
}

/** Archive one project. The room, the work and every sibling project stay. */
export function archiveSurveyProject(session, id) {
  const state = normalizeProjectState(session);
  const found = state.surveyProjects.find((p) => p.id === id);
  if (!found)
    throw new Error(
      surveyProjectText('Projeto não pertence a este local.', session.settings?.locale)
    );
  if (found.id === 'whole')
    throw new Error(
      surveyProjectText('O levantamento completo permanece neste local.', session.settings?.locale)
    );
  if (found.archived) return { ...session, ...state };
  if (state.activeProjectId === id) {
    return selectSurveyProject(updateSurveyProject(session, { archived: true }), 'whole');
  }
  return {
    ...session,
    ...normalizeProjectState({
      ...state,
      surveyProjects: state.surveyProjects.map((p) =>
        p.id === id ? { ...p, archived: true, updatedAt: nextStamp(p.updatedAt) } : p
      ),
    }),
  };
}

/** First-purpose choice: keep the full survey, or open a focused project as the active one. */
export function beginSurveyProject(session, kind, name = '') {
  if (kind === 'room') return selectSurveyProject(session, 'whole');
  return addSurveyProject(session, {
    name: clean(name) || PROJECT_KINDS[kind],
    kind,
  });
}

export function addSurveyProject(session, { name, kind }) {
  if (!clean(name))
    throw new Error(
      surveyProjectText(
        'Dê um nome ao projeto, como “Guarda-roupa da suíte”.',
        session.settings?.locale
      )
    );
  if (!Object.hasOwn(PROJECT_KINDS, kind))
    throw new Error(surveyProjectText('Escolha um objetivo válido.', session.settings?.locale));
  const state = normalizeProjectState(session);
  const id = `p_${globalThis.crypto.randomUUID().replaceAll('-', '')}`;
  const p = {
    ...initial(),
    id,
    name: clean(name),
    kind,
    openingCount: ['curtain', 'blind'].includes(kind) ? 1 : 0,
    updatedAt: new Date().toISOString(),
  };
  return selectSurveyProject(
    { ...session, ...state, surveyProjects: [...state.surveyProjects, p] },
    id
  );
}

export function mergeProjectState(base, other, writer) {
  const a = normalizeProjectState(base),
    b = normalizeProjectState(other);
  // Stable union: independent creations survive concurrent writes. Recent archive wins.
  const rows = new Map();
  for (const p of [...a.surveyProjects, ...b.surveyProjects]) {
    const old = rows.get(p.id);
    if (
      !old ||
      p.updatedAt > old.updatedAt ||
      (p.updatedAt === old.updatedAt && JSON.stringify(p) > JSON.stringify(old))
    )
      rows.set(p.id, p);
  }
  return normalizeProjectState({ ...writer, surveyProjects: [...rows.values()] });
}

/** Shared evidence stays in the room; projects acknowledge the actual values, not a copy. */
export function sharedMeasurementSignature(session) {
  const entries = Object.entries(session.measures || {})
    .filter(([id]) => !id.startsWith('target_'))
    .sort(([a], [b]) => a.localeCompare(b));
  if (!entries.length) return '[]';
  const data = stablePhotoJson([
    entries.map(([id, m]) => {
      const { updatedAt: _updatedAt, ...evidence } = m;
      return [id, evidence];
    }),
    Object.values(session.measureConflicts || {}).filter((c) => !c.measureId.startsWith('target_')),
  ]);
  // Four independent 32-bit streams: fixed size regardless of survey length.
  const hashes = [2166136261, 2246822507, 3266489909, 668265263];
  for (let i = 0; i < data.length; i++)
    for (let j = 0; j < hashes.length; j++)
      hashes[j] = Math.imul(hashes[j] ^ data.charCodeAt(i), 16777619 + 2 * j);
  return 'v2:' + hashes.map((h) => (h >>> 0).toString(16).padStart(8, '0')).join('');
}

export function projectReviewWarnings(session) {
  const p = activeSurveyProject(session);
  if (p.kind === 'room') return [];
  const warnings = [];
  if (['curtain', 'blind'].includes(p.kind)) {
    if (p.ceiling === 'unknown') warnings.push('Conferir existência de forro e cortineiro.');
    if (p.mounting === 'unknown')
      warnings.push('Definir instalação: no vão, fora do vão ou no teto.');
    if (!p.installationVerified)
      warnings.push(
        'Conferir suporte de fixação, interferências e acesso para manutenção nas notas do projeto.'
      );
    if (p.ceiling === 'planned')
      warnings.push(
        'Forro/cortineiro futuro: dimensões de projeto nas notas; conferir novamente após execução.'
      );
  }
  const sig = sharedMeasurementSignature(session);
  if (sig !== '[]' && sig !== p.reviewedShared)
    warnings.push('Há medidas compartilhadas do local a conferir neste projeto.');
  return warnings.map((text) => surveyProjectText(text, session.settings?.locale));
}

/** Each position is an independent measured point, with its own three real readings. */
function stationDescriptor(key, measure) {
  const axis =
    /^width_[123]$/.test(key) || key === 'electrical_position'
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
        ? 'Largura externa desejada'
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
      add(
        'electrical_position',
        'Ponto elétrico — posição horizontal',
        'Do limite esquerdo do trecho ao centro do ponto. A altura real desse ponto entra na estação, em milímetros, e não numa média.'
      );
      add(
        'electrical_plate',
        'Ponto elétrico — largura do espelho',
        'Largura medida do espelho. Zero registrado não significa que o ponto não existe.'
      );
      add(
        'electrical_function',
        'Ponto elétrico — função',
        'Função conhecida, com o nome do serviço, ou não identificada. Não é uma cota em milímetros e não se inventa.'
      );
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
      'Espaço livre sem obstruir abertura ou circulação.'
    );
    add(
      'retraction_right',
      'Espaço de recolhimento à direita',
      'Confira o volume recolhido e o lado do comando/motor nas notas.'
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
  for (const [family, n, label] of [
    ['opening', p.openingCount, 'Porta/janela'],
    ['obstacle', p.obstacleCount, 'Obstáculo'],
  ]) {
    for (let i = 1; i <= n; i++) {
      const title = `${label} ${i}`;
      add(
        `${family}_${i}_x`,
        `${title} — distância à esquerda`,
        'Do limite esquerdo do projeto até a borda esquerda do elemento.'
      );
      add(
        `${family}_${i}_y`,
        `${title} — altura inferior`,
        'Do piso acabado até a borda inferior.'
      );
      add(
        `${family}_${i}_width`,
        `${title} — largura`,
        'Largura total ocupada. Identifique o elemento nas notas e na foto.'
      );
      add(`${family}_${i}_height`, `${title} — altura`, 'Altura total do elemento.');
      add(
        `${family}_${i}_projection`,
        `${title} — projeção / abertura`,
        'Maior avanço para dentro do ambiente, incluindo porta/folha aberta.'
      );
    }
  }
  return fields.map(([key, title, how]) => {
    const row = evaluation?.decisions?.[key];
    const required = row ? row.required === true : isRequiredProjectField(key);
    const measure = session?.measures?.[projectMeasureId(p, key)];
    return {
      id: projectMeasureId(p, key),
      kind: 'measure',
      section: p.name,
      title,
      how,
      why: row?.reason
        ? `Projeto: ${p.name}. ${row.reason}`
        : `Projeto: ${p.name}. Origem: piso acabado e limite esquerdo do trecho, visto de frente.`,
      toolTip:
        'Use trena ou laser no mesmo referencial. Fotografia é evidência; não substitui leituras de campo. Coordenadas da imagem não viram milímetros.',
      unit: key === 'electrical_function' ? '' : 'mm',
      station: stationDescriptor(key, measure),
      required,
      countsInProgress: row ? row.countsInProgress !== false : true,
      dispensed: row?.dispensed === true,
      reason: row?.reason || '',
      ruleId: row?.ruleId || null,
      catalogRequirement: row?.catalogRequirement || null,
      resolvedRequirement: row?.resolvedRequirement || null,
      stale: row?.stale === true,
      blocksNa: row?.blocksNa === true,
      emptyIsAttention: row ? row.emptyIsAttention === true : true,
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
    .flatMap((row) => projectSteps(session, row));
}

export function projectReportContext(session) {
  const p = activeSurveyProject(session);
  return {
    locationKind: normalizeProjectState(session).locationKind,
    projectId: p.id,
    projectName: p.name,
    objective: surveyProjectText(PROJECT_KINDS[p.kind], session.settings?.locale),
    ceiling: surveyProjectText(CEILING_KINDS[p.ceiling], session.settings?.locale),
    mounting: p.mounting,
    notes: p.notes,
    warnings: projectReviewWarnings(session),
  };
}
