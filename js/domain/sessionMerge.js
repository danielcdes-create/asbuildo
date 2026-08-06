// @ts-check
/**
 * Merge de corpos de sessão com o mesmo id (multi-aba, D-S2).
 *
 * Política de medidas (determinística, documentada):
 * 1) União de chaves de measures — ids distintos de cada lado sobrevivem.
 * 2) Mesmo id: maior “completude” vence
 *    {complete ok (asBuiltMm) | N/A absent} > recollect/parcial > pending vazio.
 *    N/A e complete têm a MESMA completude — ambas são decisões finais do
 *    usuário sobre o ponto (marcar N/A é tão intencional quanto medir um
 *    número); nenhuma deve vencer a outra só por "ter mais dado". O
 *    desempate entre elas é por recência (regra 3), não por tipo.
 * 3) Empate de completude: updatedAt ISO mais recente vence.
 * 4) Ainda empatado: preferOnTie ('other' | 'base'), default 'other'
 *    (na reconciliação, storage = other; no save, escrita atual = other).
 * 5) Nunca inventa mm — só escolhe entre entradas existentes.
 * 6) surveyScope.modules: autoridade de preferOnTie (writer no save) — **não** OR;
 *    desligar módulo no checkbox deve persistir. `core` sempre true.
 * 7) widePhotos / clarifiedPhotos: lista do writer (preferOnTie) — **não** união;
 *    remover foto no UI deve persistir (união reintroduzia a foto do storage).
 *
 * Não é CRDT/OT completo.
 */

import { normalizeSurveyScope } from './profiles.js';
import { hydrateSession } from './session.js';
import { mergeDesignMmOntoWinner } from './designCompare.js';
import { unionPlanningZones } from './planningZones.js';

/**
 * @typedef {import('./session.js').Session} Session
 * @typedef {import('./session.js').MeasureEntry} MeasureEntry
 * @typedef {{
 *   session: Session,
 *   mergedMeasureIds: string[],
 *   conflictIds: string[],
 *   keptFromBase: string[],
 *   keptFromOther: string[],
 *   hadMeasureMerge: boolean,
 * }} SessionMergeResult
 */

/**
 * Completude 0..3 (maior = preferir).
 * @param {MeasureEntry|null|undefined} e
 * @returns {number}
 */
export function measureCompleteness(e) {
  if (!e || typeof e !== 'object') return 0;
  // N/A e leitura numérica completa são a MESMA completude (decisão final
  // do usuário) — antes N/A (2) sempre perdia para número (3), então uma
  // correção intencional para N/A nunca vencia um número antigo, mesmo mais
  // recente (achado médio #2 da auditoria 2026-07-25). O desempate entre as
  // duas fica por conta de updatedAt (regra 3 acima), não do tipo.
  if (e.notApplicable || e.status === 'absent') return 2;
  if (e.asBuiltMm != null && Number.isFinite(e.asBuiltMm) && !e.needsRecollect) return 2;
  if (
    e.needsRecollect ||
    e.status === 'recollect' ||
    e.reading1 != null ||
    e.reading2 != null ||
    e.reading3 != null ||
    (e.notes && String(e.notes).trim())
  ) {
    return 1;
  }
  return 0;
}

/**
 * @param {MeasureEntry|null|undefined} e
 * @returns {number} ms epoch or 0
 */
export function measureUpdatedAtMs(e) {
  if (!e || typeof e.updatedAt !== 'string') return 0;
  const t = Date.parse(e.updatedAt);
  return Number.isFinite(t) ? t : 0;
}

/**
 * Escolhe uma entrada de medida entre base e other.
 * @param {MeasureEntry|undefined} base
 * @param {MeasureEntry|undefined} other
 * @param {'base'|'other'} preferOnTie
 * @returns {{ entry: MeasureEntry|undefined, source: 'base'|'other'|'none', conflict: boolean }}
 */
export function pickMeasureEntry(base, other, preferOnTie = 'other') {
  if (!base && !other) return { entry: undefined, source: 'none', conflict: false };
  if (base && !other) return { entry: base, source: 'base', conflict: false };
  if (!base && other) return { entry: other, source: 'other', conflict: false };

  const cb = measureCompleteness(base);
  const co = measureCompleteness(other);
  // Os 3 guards acima já cobriram os casos com pelo menos um lado ausente
  // (nem um dos dois, só base, só other); aqui os dois estão presentes —
  // TS não infere isso por narrowing através de 3 ifs sequenciais com
  // condição composta (&&), então os casts abaixo tornam isso explícito.
  const b = /** @type {MeasureEntry} */ (base);
  const o = /** @type {MeasureEntry} */ (other);
  const tb = measureUpdatedAtMs(base);
  const to = measureUpdatedAtMs(other);
  // Entre duas AÇÕES REAIS do usuário no mesmo ponto (ambos os lados tocados,
  // completude ≥ 1), quem decide é o relógio da própria entrada, não a
  // completude: uma recoleta deliberada (completude 1) precisa vencer um
  // número antigo (completude 2). Sem isto, remedir um ponto já OK e obter
  // spread alto era descartado em silêncio — o app dizia "refaça as 3
  // leituras" e mantinha o valor anterior marcado como OK (reproduzido em
  // campo simulado, 2026-08-05). É a mesma correção que N/A já recebeu
  // (achado médio #2 da auditoria 2026-07-25), agora generalizada.
  // Completude segue decidindo quando um dos lados nunca foi tocado
  // (completude 0), para que uma aba "vazia" jamais apague dado real.
  const bothTouched = cb >= 1 && co >= 1;
  const timesComparable = tb > 0 && to > 0 && tb !== to;
  /** @type {'base'|'other'} */
  let source;
  /** @type {MeasureEntry} */
  let entry;
  if (bothTouched && timesComparable) {
    source = to > tb ? 'other' : 'base';
    entry = source === 'other' ? o : b;
  } else if (co > cb) {
    source = 'other';
    entry = o;
  } else if (cb > co) {
    source = 'base';
    entry = b;
  } else if (to > tb) {
    source = 'other';
    entry = o;
  } else if (tb > to) {
    source = 'base';
    entry = b;
  } else if (preferOnTie === 'base') {
    source = 'base';
    entry = b;
  } else {
    source = 'other';
    entry = o;
  }
  // D-P8: designMm é metadado independente — preserva do lado que tiver valor.
  const loser = source === 'base' ? other : base;
  entry = mergeDesignMmOntoWinner(entry, loser) || entry;
  // "Conflito" só quando os dois lados diferem de verdade. Dois lados com a
  // MESMA entrada (eco da própria escrita voltando pelo reconcile) contavam
  // "1 conflito resolvido" no banner multi-aba sem conflito nenhum — achado
  // R3 do PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE, observado ao vivo.
  return { entry, source, conflict: !measureEntriesEquivalent(b, o) };
}

/**
 * Entradas idênticas em conteúdo (inclui updatedAt/attachments)?
 * @param {MeasureEntry} a
 * @param {MeasureEntry} b
 */
function measureEntriesEquivalent(a, b) {
  if (a === b) return true;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/**
 * Lista de fotos do lado autoritativo (writer no save).
 * Não unir base+other — remoção intencional deve persistir.
 * @param {{ dataUrl?: string }[]|undefined} primary
 * @param {number} max
 */
function pickPhotoList(primary, max = 5) {
  const out = [];
  const seen = new Set();
  for (const p of primary || []) {
    if (!p || typeof p.dataUrl !== 'string') continue;
    if (seen.has(p.dataUrl)) continue;
    seen.add(p.dataUrl);
    out.push(p);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Une slopes por id.
 * @param {Session['slopes']} a
 * @param {Session['slopes']} b
 */
function unionSlopes(a, b) {
  /** @type {Map<string, import('./session.js').SlopeEntry>} */
  const map = new Map();
  for (const s of [...(a || []), ...(b || [])]) {
    if (s && s.id) map.set(s.id, s);
  }
  return [...map.values()];
}

/**
 * Mescla dois corpos de sessão com o **mesmo** id.
 * @param {Session|null|undefined} base  cópia local / storage pré-existente
 * @param {Session|null|undefined} other cópia remota (storage na reconciliação; escrita no save)
 * @param {{ preferOnTie?: 'base'|'other', preferStep?: 'base'|'other', preferStage?: 'base'|'other', preferFields?: 'base'|'other' }} [opts]
 *   preferOnTie — empate de medida;
 *   preferStep — currentStepId (default = preferOnTie);
 *   preferStage — stage da UI (default = preferStep). **Não** usar “mais avançado”:
 *     no save o writer pode voltar a intake (“Voltar ao início”); no reconcile a aba local mantém a tela.
 *   preferFields — descrição, responsável e settings (default = preferOnTie).
 * @returns {SessionMergeResult}
 */
export function mergeSessionBodies(base, other, opts = {}) {
  const preferOnTie = opts.preferOnTie === 'base' ? 'base' : 'other';
  // currentStepId / stage: save usa 'other' (writer); reconcile usa 'base' (aba aberta)
  const preferStep =
    opts.preferStep === 'base' || opts.preferStep === 'other' ? opts.preferStep : preferOnTie;
  const preferStage =
    opts.preferStage === 'base' || opts.preferStage === 'other' ? opts.preferStage : preferStep;
  const preferFields =
    opts.preferFields === 'base' || opts.preferFields === 'other' ? opts.preferFields : preferOnTie;

  if (!base && !other) {
    return {
      session: hydrateSession({}),
      mergedMeasureIds: [],
      conflictIds: [],
      keptFromBase: [],
      keptFromOther: [],
      hadMeasureMerge: false,
    };
  }
  if (!base) {
    // other é garantidamente não-nulo aqui (o guard `!base && !other` acima
    // já retornou o caso "nenhum dos dois"), mas o TS não deduz isso por
    // narrowing através de duas condições compostas separadas.
    return {
      session: hydrateSession(/** @type {Session} */ (other)),
      mergedMeasureIds: Object.keys(other?.measures || {}),
      conflictIds: [],
      keptFromBase: [],
      keptFromOther: Object.keys(other?.measures || {}),
      hadMeasureMerge: false,
    };
  }
  if (!other) {
    return {
      session: hydrateSession(base),
      mergedMeasureIds: Object.keys(base?.measures || {}),
      conflictIds: [],
      keptFromBase: Object.keys(base?.measures || {}),
      keptFromOther: [],
      hadMeasureMerge: false,
    };
  }

  // ids diferentes: não merge de medidas entre ambientes
  if (base.id && other.id && base.id !== other.id) {
    return {
      session: hydrateSession(preferOnTie === 'base' ? base : other),
      mergedMeasureIds: [],
      conflictIds: [],
      keptFromBase: [],
      keptFromOther: [],
      hadMeasureMerge: false,
    };
  }

  const bMeas = base.measures && typeof base.measures === 'object' ? base.measures : {};
  const oMeas = other.measures && typeof other.measures === 'object' ? other.measures : {};
  const allIds = new Set([...Object.keys(bMeas), ...Object.keys(oMeas)]);

  /** @type {Record<string, MeasureEntry>} */
  const measures = {};
  /** @type {string[]} */
  const mergedMeasureIds = [];
  /** @type {string[]} */
  const conflictIds = [];
  /** @type {string[]} */
  const keptFromBase = [];
  /** @type {string[]} */
  const keptFromOther = [];

  for (const id of allIds) {
    const pick = pickMeasureEntry(bMeas[id], oMeas[id], preferOnTie);
    if (!pick.entry) continue;
    measures[id] = pick.entry;
    mergedMeasureIds.push(id);
    if (pick.conflict) conflictIds.push(id);
    if (pick.source === 'base') keptFromBase.push(id);
    if (pick.source === 'other') keptFromOther.push(id);
  }

  const onlyBase = Object.keys(bMeas).filter((id) => !oMeas[id]);
  const onlyOther = Object.keys(oMeas).filter((id) => !bMeas[id]);
  const hadMeasureMerge = onlyBase.length > 0 || onlyOther.length > 0 || conflictIds.length > 0;

  // stage: intenção da UI (writer no save; aba local no reconcile) — não “max rank”
  // Repro: storage=guided_measure + writer=intake (“Voltar ao início”) deve ficar intake.
  const stage =
    preferStage === 'base'
      ? base.stage || other.stage || 'intake'
      : other.stage || base.stage || 'intake';

  // surveyScope / modules: autoridade do writer no save (preferOnTie other = other).
  // NÃO fazer OR de módulos — desligar checkbox (false) deve persistir no save merge.
  // core sempre ligado. Quantidades: lado secundário preenche gaps; primary sobrescreve.
  const bScope = normalizeSurveyScope(base.surveyScope);
  const oScope = normalizeSurveyScope(other.surveyScope);
  const primaryScope = preferOnTie === 'base' ? bScope : oScope;
  const secondaryScope = preferOnTie === 'base' ? oScope : bScope;
  /** @type {Record<string, boolean>} */
  const modules = { ...(primaryScope.modules || {}), core: true };
  const surveyScope = {
    ...primaryScope,
    modules,
    quantities: {
      ...(secondaryScope.quantities || {}),
      ...(primaryScope.quantities || {}),
    },
  };

  // Fotos: lado preferOnTie (writer no save) — remoção não pode voltar do storage
  const photoSrc = preferOnTie === 'base' ? base : other;
  const widePhotos = pickPhotoList(photoSrc.widePhotos, 5);
  const clarifiedPhotos = pickPhotoList(photoSrc.clarifiedPhotos, 5);
  const firstWide = widePhotos[0];

  // Escalares seguem a fonte autoritativa; inclusive string vazia representa
  // uma exclusão intencional e não pode ressuscitar texto antigo.
  const primaryFields = preferFields === 'base' ? base : other;
  const secondaryFields = preferFields === 'base' ? other : base;
  const basicDescription =
    typeof primaryFields.basicDescription === 'string'
      ? primaryFields.basicDescription
      : String(secondaryFields.basicDescription || '');

  // currentStepId: preferStep so save (other=writer) advances; reconcile (base=local) keeps UI
  const currentStepId =
    preferStep === 'base'
      ? base.currentStepId || other.currentStepId || null
      : other.currentStepId || base.currentStepId || null;

  // settings / surveyor: writer no save; aba local enquanto houver draft.
  const settings = primaryFields.settings || secondaryFields.settings;
  const surveyorName =
    typeof primaryFields.surveyorName === 'string'
      ? primaryFields.surveyorName
      : String(secondaryFields.surveyorName || '');

  const mergedRaw = {
    ...base,
    ...other,
    id: base.id || other.id,
    createdAt: base.createdAt || other.createdAt,
    stage,
    measures,
    slopes: unionSlopes(base.slopes, other.slopes),
    planningZones: unionPlanningZones(base.planningZones, other.planningZones),
    surveyScope,
    roomType: surveyScope.profileId,
    settings,
    toleranceMm: settings?.toleranceMm ?? other.toleranceMm ?? base.toleranceMm,
    surveyorName,
    basicDescription,
    currentStepId,
    widePhotos,
    widePhotoDataUrl: firstWide?.dataUrl || null,
    widePhotoName: firstWide?.fileName || null,
    clarifiedPhotos,
    unitWarnings: [...new Set([...(base.unitWarnings || []), ...(other.unitWarnings || [])])],
  };

  return {
    session: hydrateSession(mergedRaw),
    mergedMeasureIds,
    conflictIds,
    keptFromBase,
    keptFromOther,
    hadMeasureMerge,
  };
}
