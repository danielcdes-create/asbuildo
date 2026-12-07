// @ts-check
import { applyDeletedMedia } from './sessionFile.js';
import { mergeEvidencePhotos } from './evidencePhotoMerge.js';
import { mergeMeasureRevisions } from './measureConflicts.js';
import { mergeSurveyPoints } from './surveyPoints.js';
import { mergeProjectState, unambiguousLegacyProjectMeasureId } from './surveyProjects.js';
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
 * 3) Empate de completude: updatedAt escolhe a apresentação; variantes
 *    incompatíveis permanecem em measureConflicts até resolução explícita.
 * 4) Ainda empatado: preferOnTie ('other' | 'base'), default 'other'
 *    (na reconciliação, storage = other; no save, escrita atual = other).
 * 5) Nunca inventa mm — só escolhe entre entradas existentes.
 * 6) surveyScope.modules: autoridade de preferOnTie (writer no save) — **não** OR;
 *    desligar módulo no checkbox deve persistir. `core` sempre true.
 * 7) Fotos são unidas por ID; apenas tombstones explícitos excluem mídia.
 *
 * Não é CRDT/OT completo.
 */

import { normalizeSurveyScope } from './profiles.js';
import { hydrateSession } from './session.js';
import {
  capDocumentRevisions,
  computeFabricationContentSignature,
  invalidateFrozenDocument,
} from './documentState.js';
import { mergeMeasurementPhotoState } from './photoDimensionMerge.js';
import { mergePhotoOverlays } from './photoOverlay.js';
import { mergeDesignMmOntoWinner } from './designCompare.js';
import { unionPlanningZones } from './planningZones.js';
import { unionPipeRuns, unionReferenceGrids, unionReferencePlanes } from './openingControl.js';
import { unionCeilingPanels, unionSpatialSectors, panelMeasureIds } from './spatialLayout.js';
import { migrateWallFrontReferences } from './wallFrame.js';
import { POSITION_AXIS_ORDER, migrateWallPositionAxes } from './wallPosition.js';
import { measureIdsOfItem } from './proSequence.js';
import { sinkAssemblyMeasureIds } from './sinkAssembly.js';

/**
 * União por id (C5): duas abas que acrescentam paredes diferentes não
 * perdem um trecho. Mesmo id → preferOnTie (writer).
 * @param {unknown} baseSeq
 * @param {unknown} otherSeq
 * @param {'base'|'other'} [preferOnTie]
 * @param {unknown} [baseRemoved]
 * @param {unknown} [otherRemoved]
 * @returns {import('./proSequence.js').ProSequenceItem[]}
 */
export function unionProSequence(
  baseSeq,
  otherSeq,
  preferOnTie = 'other',
  baseRemoved = [],
  otherRemoved = []
) {
  const base = Array.isArray(baseSeq) ? baseSeq : [];
  const other = Array.isArray(otherSeq) ? otherSeq : [];
  /** @type {Map<string, import('./proSequence.js').ProSequenceItem>} */
  const byId = new Map();
  const primary = preferOnTie === 'base' ? base : other;
  const secondary = preferOnTie === 'base' ? other : base;
  for (const item of secondary) {
    if (item && typeof item === 'object' && typeof item.id === 'string' && item.id) {
      byId.set(item.id, /** @type {import('./proSequence.js').ProSequenceItem} */ (item));
    }
  }
  for (const item of primary) {
    if (item && typeof item === 'object' && typeof item.id === 'string' && item.id) {
      byId.set(item.id, /** @type {import('./proSequence.js').ProSequenceItem} */ (item));
    }
  }
  const writerIds = new Set();
  for (const item of primary) {
    if (item && typeof item === 'object' && typeof item.id === 'string' && item.id) {
      writerIds.add(item.id);
    }
  }
  const rawRemoved = preferOnTie === 'base' ? baseRemoved : otherRemoved;
  const writerRemoved = new Set(
    (Array.isArray(rawRemoved) ? rawRemoved : []).filter((id) => typeof id === 'string')
  );
  for (const id of writerIds) writerRemoved.delete(id);
  const seen = new Set();
  /** @type {import('./proSequence.js').ProSequenceItem[]} */
  const out = [];
  for (const item of [...base, ...other]) {
    const id = item && typeof item === 'object' ? item.id : null;
    if (typeof id !== 'string' || !id || seen.has(id) || writerRemoved.has(id)) continue;
    const kept = byId.get(id);
    if (!kept) continue;
    seen.add(id);
    out.push(kept);
  }
  return out;
}

/**
 * Tombstones do writer vencem; reinserir o mesmo id limpa a lápide.
 * @param {unknown} baseRemoved
 * @param {unknown} otherRemoved
 * @param {unknown} writerSeq
 * @returns {string[]}
 */
export function unionProSequenceRemovedIds(baseRemoved, otherRemoved, writerSeq) {
  const writerIds = new Set(
    (Array.isArray(writerSeq) ? writerSeq : [])
      .map((item) =>
        item && typeof item === 'object' && 'id' in item && typeof item.id === 'string'
          ? item.id
          : null
      )
      .filter((id) => typeof id === 'string' && id)
  );
  const out = [];
  const seen = new Set();
  for (const id of [
    ...(Array.isArray(baseRemoved) ? baseRemoved : []),
    ...(Array.isArray(otherRemoved) ? otherRemoved : []),
  ]) {
    if (typeof id !== 'string' || !id || seen.has(id) || writerIds.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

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
  if (e.status === 'unmeasured') return 2;
  if (e.notApplicable || e.status === 'absent') return 2;
  if (e.asBuiltMm != null && Number.isFinite(e.asBuiltMm) && !e.needsRecollect) return 2;
  if (typeof e.pointFunction === 'string' && e.pointFunction.trim() && e.status === 'ok') return 2;
  if (
    (e.acquisition && 'collectionRevisionId' in e.acquisition) ||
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
function measureUpdatedAtMs(e) {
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
  if (loser && (Array.isArray(entry.evidencePhotoIds) || Array.isArray(loser.evidencePhotoIds))) {
    const mergedEvidenceIds = [
      ...new Set([...(entry.evidencePhotoIds || []), ...(loser.evidencePhotoIds || [])]),
    ];
    if (mergedEvidenceIds.length) {
      entry = { ...entry, evidencePhotoIds: mergedEvidenceIds };
    }
  }
  if (loser && (Array.isArray(entry.evidenceLinks) || Array.isArray(loser.evidenceLinks))) {
    const seenLink = new Set();
    const mergedLinks = [];
    for (const lnk of [...(entry.evidenceLinks || []), ...(loser.evidenceLinks || [])]) {
      if (!lnk || typeof lnk.photoId !== 'string') continue;
      const key = `${lnk.photoId}:${lnk.kind || ''}:${JSON.stringify(lnk.region || null)}`;
      if (seenLink.has(key)) continue;
      seenLink.add(key);
      mergedLinks.push(lnk);
    }
    if (mergedLinks.length) {
      entry = { ...entry, evidenceLinks: mergedLinks };
    }
  }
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
 * Une slopes por id, respeitando tombstones de remoção.
 * @param {Session['slopes']} a
 * @param {Session['slopes']} b
 * @param {Iterable<string>|null|undefined} [removedIds]
 */
function unionSlopes(a, b, removedIds = null) {
  const removed = removedIds ? new Set(removedIds) : null;
  /** @type {Map<string, import('./session.js').SlopeEntry>} */
  const map = new Map();
  for (const s of [...(a || []), ...(b || [])]) {
    if (s && s.id && !(removed && removed.has(s.id))) map.set(s.id, s);
  }
  return [...map.values()];
}

/** Position readings are valid only for the reference and anchor that were measured.
 * @param {import('./proSequence.js').ProSequenceItem[]|undefined} sequence */
export function positionReferences(sequence) {
  const refs = new Map();
  for (const item of sequence || []) {
    const subjects = item.kind === 'opening' ? [item] : [item.ceilingDrop, item.baseboard];
    const hostWall = item.kind === 'opening' ? item.hostWallId : item.id;
    for (const subject of subjects)
      for (const axis of POSITION_AXIS_ORDER) {
        const config = subject?.position3d?.[axis];
        if (config)
          refs.set(config.measureId, JSON.stringify([hostWall, config.reference, config.anchor]));
      }
  }
  return refs;
}

/** @param {Session['proSequence']} sequence */
export function removedSinkComponentMeasureIds(sequence) {
  const ids = [];
  for (const item of sequence || []) {
    if (item.kind !== 'opening' || !item.sinkAssembly?.removedIds?.length) continue;
    ids.push(
      ...sinkAssemblyMeasureIds({
        ...item,
        sinkAssembly: { ...item.sinkAssembly, components: [] },
      })
    );
  }
  return ids;
}

/** @param {Session} session @param {Map<string, string>} expected @param {Set<string>} removed */
export function filterPositionMeasures(session, expected, removed) {
  const observed = positionReferences(session.proSequence);
  /** @param {string} id */
  const matches = (id) => !removed.has(id) && observed.get(id) === expected.get(id);
  const measures = session.measures && typeof session.measures === 'object' ? session.measures : {};
  const conflicts = session.measureConflicts;
  return {
    ...session,
    measures: Object.fromEntries(Object.entries(measures).filter(([id]) => matches(id))),
    measureConflicts:
      conflicts && typeof conflicts === 'object' && !Array.isArray(conflicts)
        ? Object.fromEntries(
            Object.entries(conflicts).filter(([, conflict]) => matches(conflict?.measureId))
          )
        : conflicts,
  };
}

/**
 * Mescla dois corpos de sessão com o **mesmo** id.
 * @param {Session|null|undefined} base  cópia local / storage pré-existente
 * @param {Session|null|undefined} other cópia remota (storage na reconciliação; escrita no save)
 * @param {{ preferOnTie?: 'base'|'other', preferStep?: 'base'|'other', preferStage?: 'base'|'other', preferFields?: 'base'|'other', trackMeasureConflicts?: boolean }} [opts]
 *   preferOnTie — empate de medida;
 *   preferStep — currentStepId (default = preferOnTie);
 *   preferStage — stage da UI (default = preferStep). **Não** usar “mais avançado”:
 *     no save o writer pode voltar a intake (“Voltar ao início”); no reconcile a aba local mantém a tela.
 *   preferFields — descrição, responsável e settings (default = preferOnTie).
 * @returns {SessionMergeResult}
 */
/**
 * @param {Record<string, { measureId?: string }>|null|undefined} conflicts
 * @param {string[]} projectIds
 */
function remapConflictMeasureIds(conflicts, projectIds) {
  /** @type {Record<string, { measureId?: string }>} */
  const next = {};
  for (const [id, conflict] of Object.entries(conflicts || {})) {
    if (!conflict || typeof conflict !== 'object') {
      next[id] = conflict;
      continue;
    }
    const renamed =
      typeof conflict.measureId === 'string'
        ? unambiguousLegacyProjectMeasureId(conflict.measureId, projectIds)
        : null;
    next[id] = renamed ? { ...conflict, measureId: renamed } : conflict;
  }
  return next;
}

/**
 * Mescla dois corpos de sessão com o **mesmo** id.
 * @param {Session|null|undefined} base  cópia local / storage pré-existente
 * @param {Session|null|undefined} other cópia remota (storage na reconciliação; escrita no save)
 * @param {{ preferOnTie?: 'base'|'other', preferStep?: 'base'|'other', preferStage?: 'base'|'other', preferFields?: 'base'|'other', trackMeasureConflicts?: boolean }} [opts]
 * @returns {SessionMergeResult}
 */
export function mergeSessionBodies(base, other, opts = {}) {
  if (base)
    base = /** @type {Session} */ (migrateWallPositionAxes(migrateWallFrontReferences(base)));
  if (other)
    other = /** @type {Session} */ (migrateWallPositionAxes(migrateWallFrontReferences(other)));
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

  const writerSeq = preferOnTie === 'base' ? base.proSequence : other.proSequence;
  const mergedProSequence = unionProSequence(
    base.proSequence,
    other.proSequence,
    preferOnTie,
    base.proSequenceRemovedIds,
    other.proSequenceRemovedIds
  );
  const mergedRemovedIds = unionProSequenceRemovedIds(
    base.proSequenceRemovedIds,
    other.proSequenceRemovedIds,
    writerSeq
  );
  const writerSeqIds = new Set(
    (Array.isArray(writerSeq) ? writerSeq : [])
      .map((item) => (item && typeof item === 'object' ? item.id : null))
      .filter((id) => typeof id === 'string' && id)
  );
  const tombstonedMeasureIds = new Set();
  for (const item of [...(base.proSequence || []), ...(other.proSequence || [])]) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string') continue;
    if (!mergedRemovedIds.includes(item.id) || writerSeqIds.has(item.id)) continue;
    for (const mid of measureIdsOfItem(
      /** @type {import('./proSequence.js').ProSequenceItem} */ (item)
    )) {
      tombstonedMeasureIds.add(mid);
    }
  }
  const prelimProjState = mergeProjectState(base, other, preferOnTie === 'base' ? base : other);
  const prelimRemovedProj = new Set(prelimProjState.surveyProjectRemovedIds || []);
  const prelimResetMs = prelimProjState.wholeResetAt ? Date.parse(prelimProjState.wholeResetAt) : 0;
  for (const side of [base, other]) {
    for (const [mid, mEntry] of Object.entries(side?.measures || {})) {
      if (mid.startsWith('target_')) {
        for (const remPid of prelimRemovedProj) {
          if (remPid !== 'whole' && mid.startsWith(`target_${remPid}::`)) {
            tombstonedMeasureIds.add(mid);
          }
        }
      } else if (
        prelimRemovedProj.has('whole') ||
        (Number.isFinite(prelimResetMs) &&
          prelimResetMs > 0 &&
          measureUpdatedAtMs(mEntry) <= prelimResetMs)
      ) {
        tombstonedMeasureIds.add(mid);
      }
    }
  }
  // Removed sink components retain permanent tombstones.
  const removedSinkMeasureIds = new Set(removedSinkComponentMeasureIds(mergedProSequence));
  const mergedPositionRefs = positionReferences(mergedProSequence);
  const baseMeasures = filterPositionMeasures(base, mergedPositionRefs, removedSinkMeasureIds);
  const otherMeasures = filterPositionMeasures(other, mergedPositionRefs, removedSinkMeasureIds);
  const bMeas = baseMeasures.measures;
  const oMeas = otherMeasures.measures;
  const writerMeas = preferOnTie === 'base' ? bMeas : oMeas;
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
    if (tombstonedMeasureIds.has(id) && !writerMeas[id]) continue;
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

  const photoState = mergeEvidencePhotos(
    null,
    preferOnTie === 'base' ? other : base,
    preferOnTie === 'base' ? base : other
  );
  const { widePhotos, clarifiedPhotos } = photoState;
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

  const removedPanels = [
    ...new Set([...(base.ceilingPanelRemovedIds || []), ...(other.ceilingPanelRemovedIds || [])]),
  ];
  const removedZones = [
    ...new Set([...(base.planningZoneRemovedIds || []), ...(other.planningZoneRemovedIds || [])]),
  ];
  const removedSlopes = [
    ...new Set([...(base.slopeRemovedIds || []), ...(other.slopeRemovedIds || [])]),
  ];
  for (const panel of [...(base.ceilingPanels || []), ...(other.ceilingPanels || [])])
    if (removedPanels.includes(panel.id))
      for (const id of panelMeasureIds(panel)) delete measures[id];
  const mergedSurveyRevision = Math.max(
    typeof primaryFields.surveyRevision === 'number' ? primaryFields.surveyRevision : 1,
    typeof secondaryFields.surveyRevision === 'number' ? secondaryFields.surveyRevision : 1
  );
  const mergedDocumentRevisionsMap = new Map();
  for (const rev of [
    ...(Array.isArray(secondaryFields.documentRevisions) ? secondaryFields.documentRevisions : []),
    ...(Array.isArray(primaryFields.documentRevisions) ? primaryFields.documentRevisions : []),
  ]) {
    if (rev && typeof rev === 'object') {
      const key = rev.id || `rev_${rev.surveyRevision ?? mergedDocumentRevisionsMap.size}`;
      mergedDocumentRevisionsMap.set(key, rev);
    }
  }
  const mergedDocumentRevisions = capDocumentRevisions(
    Array.from(mergedDocumentRevisionsMap.values())
  );
  const rawFabApproval = Object.prototype.hasOwnProperty.call(primaryFields, 'fabricationApproval')
    ? primaryFields.fabricationApproval
    : secondaryFields.fabricationApproval || null;
  const projectState = mergeProjectState(base, other, { ...primaryFields, measures });
  const activeProjDoc = (projectState.surveyProjects || []).find(
    (p) => p.id === (projectState.activeProjectId || 'whole')
  )?.docRevisionState;
  const mergedFabApproval = rawFabApproval
    ? rawFabApproval.projectId && activeProjDoc?.fabricationApproval
      ? activeProjDoc.fabricationApproval
      : rawFabApproval.surveyRevision === mergedSurveyRevision
        ? rawFabApproval
        : null
    : null;
  const mergedRaw = {
    ...base,
    ...other,
    ...projectState,
    ...mergeMeasurementPhotoState(base, other),
    ...mergeSurveyPoints(base, other),
    photoOverlays: mergePhotoOverlays(base.photoOverlays, other.photoOverlays),
    measureConflicts: remapConflictMeasureIds(
      opts.trackMeasureConflicts === false
        ? { ...baseMeasures.measureConflicts, ...otherMeasures.measureConflicts }
        : mergeMeasureRevisions(null, baseMeasures, otherMeasures).measureConflicts,
      (projectState.surveyProjects || []).map((p) => p.id)
    ),
    mediaTombstones: photoState.mediaTombstones,
    id: base.id || other.id,
    createdAt: base.createdAt || other.createdAt,
    stage,
    measures: projectState.measures || measures,
    slopes: unionSlopes(base.slopes, other.slopes, removedSlopes),
    slopeRemovedIds: removedSlopes,
    planningZones: unionPlanningZones(base.planningZones, other.planningZones, removedZones),
    planningZoneRemovedIds: removedZones,
    spatialSectors: unionSpatialSectors(base.spatialSectors, other.spatialSectors),
    ceilingPanels: unionCeilingPanels(
      preferFields === 'base' ? other.ceilingPanels : base.ceilingPanels,
      preferFields === 'base' ? base.ceilingPanels : other.ceilingPanels
    ).filter((p) => !removedPanels.includes(p.id)),
    ceilingPanelRemovedIds: removedPanels,
    surveyScope,
    roomType: surveyScope.profileId,
    settings,
    toleranceMm: settings?.toleranceMm ?? other.toleranceMm ?? base.toleranceMm,
    roomName: primaryFields.roomName ?? secondaryFields.roomName,
    surveyorName,
    basicDescription,
    currentStepId: currentStepId
      ? unambiguousLegacyProjectMeasureId(
          currentStepId,
          (projectState.surveyProjects || []).map((p) => p.id)
        ) || currentStepId
      : null,
    proSequence: mergedProSequence,
    proSequenceRemovedIds: mergedRemovedIds,
    proSequenceClosed:
      preferOnTie === 'base'
        ? Boolean(base.proSequenceClosed)
        : Boolean(other.proSequenceClosed ?? base.proSequenceClosed),
    proSequenceOpen:
      preferOnTie === 'base'
        ? Boolean(base.proSequenceOpen)
        : Boolean(other.proSequenceOpen ?? base.proSequenceOpen),
    referenceGrids: unionReferenceGrids(base.referenceGrids, other.referenceGrids),
    referencePlanes: unionReferencePlanes(
      base.referencePlanes,
      other.referencePlanes,
      unionReferenceGrids(base.referenceGrids, other.referenceGrids)
    ),
    pipeRuns: unionPipeRuns(base.pipeRuns, other.pipeRuns),
    widePhotos,
    widePhotoDataUrl: firstWide?.dataUrl || null,
    widePhotoName: firstWide?.fileName || null,
    clarifiedPhotos,
    surveyType:
      typeof primaryFields.surveyType === 'string'
        ? primaryFields.surveyType
        : secondaryFields.surveyType,
    workCondition: primaryFields.workCondition || secondaryFields.workCondition,
    datum: primaryFields.datum || secondaryFields.datum,
    finishedFloorThicknessMm:
      primaryFields.finishedFloorThicknessMm != null
        ? primaryFields.finishedFloorThicknessMm
        : secondaryFields.finishedFloorThicknessMm,
    finishedFloorStatus:
      typeof primaryFields.finishedFloorStatus === 'string'
        ? primaryFields.finishedFloorStatus
        : secondaryFields.finishedFloorStatus,
    surveyRevision: mergedSurveyRevision,
    documentStatus: primaryFields.documentStatus ?? secondaryFields.documentStatus,
    technicalReviewStatus:
      primaryFields.technicalReviewStatus ?? secondaryFields.technicalReviewStatus,
    frozenRevisionId: Object.prototype.hasOwnProperty.call(primaryFields, 'frozenRevisionId')
      ? primaryFields.frozenRevisionId
      : (secondaryFields.frozenRevisionId ?? null),
    frozenIssuedAt: Object.prototype.hasOwnProperty.call(primaryFields, 'frozenIssuedAt')
      ? primaryFields.frozenIssuedAt
      : (secondaryFields.frozenIssuedAt ?? null),
    frozenSnapshot: Object.prototype.hasOwnProperty.call(primaryFields, 'frozenSnapshot')
      ? primaryFields.frozenSnapshot
      : (secondaryFields.frozenSnapshot ?? null),
    previousFrozenRevision:
      primaryFields.previousFrozenRevision || secondaryFields.previousFrozenRevision || null,
    documentRevisions: mergedDocumentRevisions,
    completenessStatus: primaryFields.completenessStatus || secondaryFields.completenessStatus,
    surveyedAt: primaryFields.surveyedAt || secondaryFields.surveyedAt,
    aiDiagnostics: primaryFields.aiDiagnostics || secondaryFields.aiDiagnostics || null,
    fabricationApproval: mergedFabApproval,
    unitWarnings: [...new Set([...(base.unitWarnings || []), ...(other.unitWarnings || [])])],
  };

  let hydrated = hydrateSession(
    /** @type {Partial<Session>} */ (
      applyDeletedMedia(mergedRaw, mergedRaw.mediaTombstones) || mergedRaw
    )
  );
  const wasFrozenResult =
    hydrated.documentStatus === 'frozen' ||
    Boolean(hydrated.frozenRevisionId) ||
    Boolean(hydrated.fabricationApproval);
  if (wasFrozenResult) {
    const frozenSource =
      base.documentStatus === 'frozen' || base.frozenRevisionId || base.fabricationApproval
        ? base
        : other;
    const hasConflicts =
      conflictIds.length > 0 || Object.keys(hydrated.measureConflicts || {}).length > 0;
    const sigMismatch = Boolean(
      hydrated.fabricationApproval?.contentSignature &&
      hydrated.fabricationApproval.contentSignature !== computeFabricationContentSignature(hydrated)
    );
    const frozenDataDiverged =
      computeFabricationContentSignature(hydrated) !==
      computeFabricationContentSignature(hydrateSession(frozenSource));
    if (hasConflicts || sigMismatch || frozenDataDiverged) {
      hydrated = invalidateFrozenDocument(hydrated, 'session_merge');
    }
  }

  return {
    session: hydrated,
    mergedMeasureIds,
    conflictIds,
    keptFromBase,
    keptFromOther,
    hadMeasureMerge,
  };
}
