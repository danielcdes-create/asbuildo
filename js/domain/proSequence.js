// @ts-check
/**
 * Modo Profissional (3º modo de captura, livre/sequencial/vetorial): o
 * usuário insere elementos um de cada vez, na ordem em que fisicamente mede
 * — parede (comprimento + ângulo/sentido de giro até a próxima) ou abertura
 * (porta/janela/nicho/cortina, hospedada numa parede já inserida + posição
 * lateral nela). Sem catálogo estático de quantidades — session.proSequence
 * é a única fonte de verdade sobre "quantos elementos e em que ordem".
 *
 * Independente dos outros 2 modos (Guiado/Lista livre): não há troca em
 * runtime, então este módulo nunca precisa saber nada sobre GUIDE_STEPS/
 * COUNTABLE_KINDS/wallQuantity — é um caminho de dados paralelo, auto-
 * contido, que só se integra ao resto do app num único ponto de funil
 * (stepsFromProSequence, consumido por js/app/sessionHelpers.js).
 *
 * Módulo folha — só importa elementCatalog.js. Nunca importar session.js,
 * audit.js, guide.js ou profiles.js daqui (evita ciclo de import), mesma
 * regra que floorPlanLayout.js/elementCatalog.js já seguem.
 *
 * @typedef {{
 *   kind: 'wall',
 *   id: string,
 *   order: number,
 *   lengthMeasureId: string,
 *   turnDeg: number,
 *   turnDirection: 'left'|'right',
 *   heightMeasureId: string|null,
 *   ceilingDrop: null | { horizontalOrigin?:'left'|'right', startMeasureId: string, endMeasureId: string, depthMeasureId: string, projectionMeasureId?: string, undersideCornerMeasureIds?: string[], position3d?: import('./wallPosition.js').WallPosition|null },
 *   plumb: null | { deltaMeasureId: string, heightMeasureId: string },
 *   baseboard: null | { horizontalOrigin?:'left'|'right', heightMeasureId: string, thicknessMeasureId: string, startMeasureId?: string, endMeasureId?: string, position3d?: import('./wallPosition.js').WallPosition|null },
 *   sectorId?: string|null,
 *   segments?: import('./spatialLayout.js').WallSegment[],
 * }} ProWallItem
 *
 * @typedef {{
 *   kind: 'opening',
 *   id: string,
 *   typeId: string,
 *   order: number,
 *   hostWallId: string,
 *   horizontalOrigin?: 'left'|'right',
 *   offsetMeasureId: string,
 *   endOffsetMeasureId: string,
 *   dimMeasureIds: Record<string, string>,
 *   position3d?: import('./wallPosition.js').WallPosition|null,
 *   sinkAssembly?: import('./sinkAssembly.js').SinkAssembly|null,
 * }} ProOpeningItem
 *
 * @typedef {ProWallItem|ProOpeningItem} ProSequenceItem
 * @typedef {null
 *   | { kind: 'openingType' }
 *   | { kind: 'hostWall', typeId: string }
 *   | { kind: 'turn', wallItemId: string }
 * } ProPendingAction
 */

import { frontOffset, wallFaceFrame, routeIsCounterClockwise, headingVector } from './wallFrame.js';
import { publishableMeasure } from './measureAvailability.js';
import {
  sinkAssemblyMeasureIds,
  sinkAssemblySteps,
  normalizeSinkAssembly,
} from './sinkAssembly.js';
import { buildDimStepsForInstance } from './elementCatalog.js';
import {
  WALL_TECHNICAL_TYPES,
  createWallPosition,
  normalizeWallPosition,
  wallPositionIds,
  wallPositionSteps,
  openingBoxSize,
  wallDetailBoxSize,
  resolveWallPosition,
  POSITION_AXIS_ORDER,
  POSITION_REFERENCES,
  POSITION_ANCHORS,
} from './wallPosition.js';
import { cornerAngleFromLengths, normalizeServiceType } from './openingControl.js';
import { invalidateFrozenDocument } from './documentState.js';

/** @param {import('./session.js').Session} next */
function invalidateWholePro(next) {
  return invalidateFrozenDocument(next, 'pro_sequence', { projectId: 'whole' });
}

/**
 * Tipos de abertura suportados no Modo Profissional — todos hospedados numa
 * única parede + deslocamento lateral a partir do início dela. Pilar fica de
 * fora de propósito: seu posicionamento nativo no catálogo é por distância a
 * DUAS paredes (to_wall_a/to_wall_b), não se encaixa no modelo de 1
 * parede-anfitriã — é tratado como elemento solto (só planta, sem elevação).
 * @type {string[]}
 */
export const PRO_OPENING_TYPE_IDS = [
  'door',
  'window',
  'niche',
  'curtain',
  'sink',
  'counter',
  ...Object.keys(WALL_TECHNICAL_TYPES),
];

/**
 * Dims do catálogo que representam a posição antiga (ex.: "distância até
 * canto" da porta) — substituídas pelo deslocamento na parede-anfitriã,
 * então excluídas da captura no Modo Profissional. Os demais tipos
 * suportados (window/niche/curtain) nunca tiveram uma dim de posição no
 * catálogo original (é exatamente o problema que este modo resolve).
 * @type {Record<string, string[]>}
 */
const POSITION_DIM_KEYS_BY_TYPE = {
  door: ['to_corner'],
  window: ['to_corner'],
};

function positionDimKeysFor(typeId) {
  return POSITION_DIM_KEYS_BY_TYPE[typeId] || [];
}

/**
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {ProSequenceItem[]}
 */
function sequenceOf(session) {
  return Array.isArray(session?.proSequence) ? session.proSequence : [];
}

/**
 * @param {import('./session.js').Session|null|undefined} session
 * @param {string} id
 * @returns {string[]}
 */
function withoutRemovedId(session, id) {
  const ids = Array.isArray(session?.proSequenceRemovedIds) ? session.proSequenceRemovedIds : [];
  return ids.filter((x) => x !== id);
}

/** @param {ProSequenceItem[]} sequence */
function nextWallOrder(sequence) {
  let max = 0;
  for (const item of sequence) {
    if (item.kind === 'wall' && item.order > max) max = item.order;
  }
  return max + 1;
}

/**
 * @param {ProSequenceItem[]} sequence
 * @param {string} typeId
 */
function nextOpeningOrder(sequence, typeId) {
  let max = 0;
  for (const item of sequence) {
    if (item.kind === 'opening' && item.typeId === typeId && item.order > max) max = item.order;
  }
  return max + 1;
}

/** @param {ProSequenceItem[]} sequence */
function compactWallOrders(sequence) {
  let n = 0;
  return sequence.map((it) => {
    if (it.kind !== 'wall') return it;
    n += 1;
    return it.order === n ? it : { ...it, order: n };
  });
}

function newProWallItem(sequence) {
  const order = nextWallOrder(sequence);
  /** @type {ProWallItem} */
  return {
    kind: 'wall',
    id: `prow_${order}`,
    order,
    lengthMeasureId: `pro_wall_${order}_length`,
    turnDeg: 90,
    turnDirection: 'left',
    heightMeasureId: null,
    ceilingDrop: null,
    plumb: null,
    baseboard: null,
    sectorId: null,
    segments: [],
  };
}

/**
 * Insere uma parede depois de `afterWallId` (e das aberturas dessa parede).
 * Sem referência, acrescenta ao fim — mesmo contrato de `addProWall`.
 * Compacta `order` 1…n na ordem do percurso; não mexe em ids nem medidas.
 * Reabre perímetro fechado/aberto.
 * @param {import('./session.js').Session} session
 * @param {string|null|undefined} [afterWallId]
 * @returns {{ ok: true, session: import('./session.js').Session, item: ProWallItem }
 *   | { ok: false, session: import('./session.js').Session, reason: string }}
 */
export function insertProWallAfter(session, afterWallId) {
  const sequence = sequenceOf(session);
  let insertAt = sequence.length;
  if (afterWallId) {
    const wallIndex = sequence.findIndex((it) => it.kind === 'wall' && it.id === afterWallId);
    if (wallIndex < 0) {
      return { ok: false, session, reason: 'Parede de referência não encontrada.' };
    }
    insertAt = wallIndex + 1;
    while (insertAt < sequence.length) {
      const next = sequence[insertAt];
      if (next.kind !== 'opening' || next.hostWallId !== afterWallId) break;
      insertAt += 1;
    }
  }
  const item = newProWallItem(sequence);
  const nextSeq = compactWallOrders([
    ...sequence.slice(0, insertAt),
    item,
    ...sequence.slice(insertAt),
  ]);
  const placed = /** @type {ProWallItem} */ (
    nextSeq.find((it) => it.kind === 'wall' && it.id === item.id)
  );
  return {
    ok: true,
    session: invalidateWholePro({
      ...session,
      proSequence: nextSeq,
      proSequenceRemovedIds: withoutRemovedId(session, item.id),
      proSequenceClosed: false,
      proSequenceOpen: false,
    }),
    item: placed,
  };
}

/**
 * Acrescenta uma nova parede ao final da sequência. Giro padrão: 90° à
 * esquerda — bate com a convenção anti-horária desde a entrada já usada no
 * resto do app, então o caso comum (ambiente retangular) não pede nenhum
 * toque extra além de confirmar o chip.
 * @param {import('./session.js').Session} session
 * @returns {{ session: import('./session.js').Session, item: ProWallItem }}
 */
export function addProWall(session) {
  const r = insertProWallAfter(session, null);
  if (!r.ok) throw new Error(r.reason);
  return { session: r.session, item: r.item };
}

/**
 * Acrescenta uma abertura (porta/janela/nicho/cortina) hospedada numa parede
 * já inserida. Recusa tipo não suportado ou parede-anfitriã inexistente —
 * nunca associa a abertura à parede errada só para não bloquear o fluxo.
 * @param {import('./session.js').Session} session
 * @param {string} typeId
 * @param {string} hostWallId
 * @returns {{ ok: true, session: import('./session.js').Session, item: ProOpeningItem }
 *   | { ok: false, session: import('./session.js').Session, reason: string }}
 */
export function addProOpening(session, typeId, hostWallId) {
  const sequence = sequenceOf(session);
  if (!PRO_OPENING_TYPE_IDS.includes(typeId)) {
    return { ok: false, session, reason: `Tipo "${typeId}" não é suportado no Modo Profissional.` };
  }
  const hostWall = /** @type {ProWallItem|undefined} */ (
    sequence.find((it) => it.kind === 'wall' && it.id === hostWallId)
  );
  if (!hostWall) {
    return {
      ok: false,
      session,
      reason: 'Parede-anfitriã não encontrada — insira a parede antes de adicionar a abertura.',
    };
  }
  const order = nextOpeningOrder(sequence, typeId);
  const dimEntries = buildDimStepsForInstance(
    typeId,
    order,
    (dimKey) => `pro_${typeId}_${order}_${dimKey}`,
    {
      excludeDimKeys: positionDimKeysFor(typeId),
    }
  );
  /** @type {Record<string, string>} */
  const dimMeasureIds = {};
  for (const entry of dimEntries) dimMeasureIds[entry.dimKey] = entry.step.id;
  if (typeId === 'sink') dimMeasureIds.body_height = `pro_sink_${order}_body_height`;
  if (typeId === 'counter') dimMeasureIds.slab_thickness = `pro_counter_${order}_slab_thickness`;
  const technical = WALL_TECHNICAL_TYPES[typeId];
  if (technical) {
    for (const key of Object.keys(dimMeasureIds)) delete dimMeasureIds[key];
    for (const key of ['width', 'height', 'depth'])
      dimMeasureIds[key] = `pro_${typeId}_${order}_${key}`;
  }
  /** @type {ProOpeningItem} */
  const item = {
    kind: 'opening',
    id: `proo_${typeId}_${order}`,
    typeId: /** @type {ProOpeningItem['typeId']} */ (typeId),
    order,
    hostWallId,
    horizontalOrigin: 'left',
    offsetMeasureId: `pro_${typeId}_${order}_offset`,
    endOffsetMeasureId: `pro_${typeId}_${order}_end_offset`,
    dimMeasureIds,
    ...(technical
      ? {
          position3d: createWallPosition(`pro_${typeId}_${order}`, technical.point),
          ...(technical.point ? { serviceType: null } : {}),
        }
      : {}),
  };
  return {
    ok: true,
    session: invalidateWholePro({
      ...session,
      proSequence: [...sequence, item],
      proSequenceRemovedIds: withoutRemovedId(session, item.id),
    }),
    item,
  };
}

/**
 * Todos os measureIds que pertencem a um item da sequência — usado por
 * undoLastProItem pra não deixar leitura/nota/anexo órfã (o próximo item
 * que reusar o mesmo id, ex. reinserir a parede desfeita, herdaria o
 * conteúdo antigo em silêncio).
 * @param {ProSequenceItem} item
 * @returns {string[]}
 */
export function measureIdsOfItem(item) {
  if (item.kind === 'wall') {
    /** @type {(string|null|undefined)[]} */
    const ids = [
      item.lengthMeasureId,
      item.heightMeasureId,
      item.ceilingDrop?.startMeasureId,
      item.ceilingDrop?.endMeasureId,
      item.ceilingDrop?.depthMeasureId,
      item.ceilingDrop?.projectionMeasureId,
      ...storedUndersideCornerIds(item.ceilingDrop, item.order),
      ...wallPositionIds(item.ceilingDrop?.position3d),
      ...wallPositionIds(item.baseboard?.position3d),
      item.plumb?.deltaMeasureId,
      item.plumb?.heightMeasureId,
      item.baseboard?.startMeasureId,
      item.baseboard?.endMeasureId,
      item.baseboard?.heightMeasureId,
      item.baseboard?.thicknessMeasureId,
    ];
    if (Array.isArray(item.segments)) {
      for (const seg of item.segments) {
        if (!seg) continue;
        ids.push(
          seg.startOffsetMeasureId,
          seg.lengthMeasureId,
          seg.heightMeasureId,
          seg.ceilingDrop?.startMeasureId,
          seg.ceilingDrop?.endMeasureId,
          seg.ceilingDrop?.depthMeasureId
        );
      }
    }
    return ids.filter((id) => typeof id === 'string');
  }
  return [
    ...new Set([
      item.offsetMeasureId,
      item.endOffsetMeasureId,
      ...Object.values(item.dimMeasureIds || {}),
      ...wallPositionIds(item.position3d),
      ...openingMeasureQueue(item),
      ...sinkAssemblyMeasureIds(item),
    ]),
  ].filter(Boolean);
}

/**
 * Fila de coleta de uma abertura: início da parede → borda; outra borda →
 * outro canto; depois as dims do vão (largura, peitoril…). Sem o trecho
 * final a planta não fecha (início + vão + resto = comprimento da parede).
 * @param {ProOpeningItem} item
 * @returns {string[]}
 */
export function openingMeasureQueue(item) {
  if (item.typeId === 'sink' && item.sinkAssembly)
    return sinkAssemblySteps(item).map((step) => step.id);
  const technical = Boolean(WALL_TECHNICAL_TYPES[item.typeId]);
  const ids = technical ? wallPositionIds(item.position3d) : [item.offsetMeasureId];
  if (!technical && item.endOffsetMeasureId) ids.push(item.endOffsetMeasureId);
  for (const id of Object.values(item.dimMeasureIds || {})) {
    if (typeof id === 'string' && id) ids.push(id);
  }
  if (!technical) ids.push(...wallPositionIds(item.position3d));
  if (item.typeId === 'sink') ids.push(...sinkAssemblyMeasureIds(item));
  return [...new Set(ids)];
}

/**
 * Desfaz só o ÚLTIMO item da sequência (não a parede recém-inserida a
 * meio). `insertProWallAfter` compacta `order` sem apagar medidas; o undo
 * continua a ser o último da lista. Não precisa checar aberturas órfãs: uma
 * abertura só existe hospedada numa parede já inserida (addProOpening
 * recusa host inexistente), então ela sempre aparece DEPOIS da sua
 * parede-anfitriã na sequência — a parede nunca pode virar "o último item"
 * enquanto ainda tiver uma abertura viva referenciando ela.
 *
 * Também apaga session.measures[id] de todo measureId do item removido
 * (leituras + notas + anexos moram juntos na mesma entrada) — sem isso,
 * `nextWallOrder`/`nextOpeningOrder` reemitem o MESMO id pro próximo item
 * inserido, que nasceria com a leitura antiga já preenchida (achado P0-5 da
 * auditoria de UX: desfazer "Parede 4" e inserir outra reabria o formulário
 * já com o valor apagado dentro). Se o item removido era uma parede, o
 * perímetro fechado deixa de ser válido — reabre (P2 da mesma auditoria).
 * @param {import('./session.js').Session} session
 * @returns {{ ok: true, session: import('./session.js').Session, removed: ProSequenceItem }
 *   | { ok: false, session: import('./session.js').Session, reason: string }}
 */
export function undoLastProItem(session) {
  const sequence = sequenceOf(session);
  const last = sequence[sequence.length - 1];
  if (!last) return { ok: false, session, reason: 'Nada para desfazer.' };
  const staleIds = new Set(measureIdsOfItem(last));
  const measures = Object.fromEntries(
    Object.entries(session.measures || {}).filter(([id]) => !staleIds.has(id))
  );
  const measureConflicts = Object.fromEntries(
    Object.entries(session.measureConflicts || {}).filter(
      ([cid, conflict]) => !staleIds.has(conflict?.measureId || cid)
    )
  );
  const removedIds = Array.isArray(session.proSequenceRemovedIds)
    ? session.proSequenceRemovedIds
    : [];
  const nextSession = invalidateWholePro({
    ...session,
    proSequence: sequence.slice(0, -1),
    proSequenceRemovedIds: removedIds.includes(last.id) ? removedIds : [...removedIds, last.id],
    measures,
    ...(session.measureConflicts ? { measureConflicts } : {}),
    currentStepId:
      session.currentStepId != null && staleIds.has(session.currentStepId)
        ? null
        : session.currentStepId,
    ...(last.kind === 'wall' ? { proSequenceClosed: false, proSequenceOpen: false } : null),
  });
  return { ok: true, session: nextSession, removed: last };
}

/**
 * Ajusta o ângulo/sentido de giro após uma parede já inserida — edição
 * in-place, não renumera nada. `turnDeg` é sempre a deflexão do heading
 * (0..180), não o ângulo interno do canto — ver walkProSequence (MP2).
 * @param {import('./session.js').Session} session
 * @param {string} wallItemId
 * @param {number} turnDeg
 * @param {'left'|'right'} turnDirection
 * @returns {import('./session.js').Session}
 */
/**
 * Converte o ângulo INTERNO do canto (o que o usuário mede com esquadro/
 * transferidor, olhando de dentro do ambiente — reto = 90°, parede que
 * segue reta = 180°, quina que "entra" no ambiente = mais de 180°) para a
 * deflexão de heading que walkProSequence usa internamente (0..180 +
 * sentido). O modelo de dados NÃO muda — só a UI passa a falar a língua de
 * quem está medindo em campo (achado P2-1 da auditoria de UX: o picker
 * antigo perguntava a deflexão direto, e num canto de 135° a resposta
 * intuitiva — 135 — gerava geometria errada sem aviso).
 * Convenção: percorrendo o interior do ambiente, giro à esquerda é positivo.
 * @param {number} interiorAngleDeg 1..359
 * @returns {{ turnDeg: number, turnDirection: 'left'|'right' }}
 */
export function turnFromInteriorAngle(interiorAngleDeg) {
  const num = Number(interiorAngleDeg);
  const clamped = Math.min(359, Math.max(1, Number.isFinite(num) ? num : 180));
  const signed = 180 - clamped;
  return {
    turnDeg: Math.min(180, Math.abs(signed)),
    turnDirection: signed >= 0 ? 'left' : 'right',
  };
}

/**
 * Inverso de turnFromInteriorAngle — usado pra exibir de volta o ângulo do
 * canto (timeline, export) a partir do par (turnDeg, turnDirection) já
 * salvo.
 * @param {number} turnDeg
 * @param {'left'|'right'} turnDirection
 * @returns {number} ângulo interno do canto, 0..360
 */
export function interiorAngleFromTurn(turnDeg, turnDirection) {
  const signed = turnDirection === 'right' ? -turnDeg : turnDeg;
  return 180 - signed;
}

export function setProWallTurn(session, wallItemId, turnDeg, turnDirection) {
  const sequence = sequenceOf(session);
  const deg = Number.isFinite(turnDeg) ? Math.min(180, Math.max(0, turnDeg)) : 90;
  const dir = turnDirection === 'right' ? 'right' : 'left';
  let changed = false;
  const nextSeq = sequence.map((it) => {
    if (it.kind === 'wall' && it.id === wallItemId) {
      if (it.turnDeg !== deg || it.turnDirection !== dir) changed = true;
      return { ...it, turnDeg: deg, turnDirection: dir };
    }
    return it;
  });
  if (!changed) return session;
  return invalidateWholePro({
    ...session,
    proSequence: nextSeq,
  });
}

/**
 * Liga/desliga um sub-detalhe opcional de uma parede (pé-direito próprio ≠
 * do padrão do ambiente, rebaixo de teto local, desaprumo) — só aloca/libera
 * o(s) measureId(s) correspondente(s); a entrada em session.measures nasce
 * no primeiro save do formulário reaproveitado, como qualquer outro step.
 * @param {import('./session.js').Session} session
 * @param {string} wallItemId
 * @param {'height'|'ceilingDrop'|'plumb'|'baseboard'} detail
 * @param {boolean} enabled
 * @returns {import('./session.js').Session}
 */
export function toggleProWallDetail(session, wallItemId, detail, enabled) {
  const sequence = sequenceOf(session);
  const wall = /** @type {ProWallItem|undefined} */ (
    sequence.find((it) => it.kind === 'wall' && it.id === wallItemId)
  );
  const stale = wall && !enabled ? wallDetailMeasureIds(wall, detail) : [];
  const nextSeq = sequence.map((it) => {
    if (it.kind !== 'wall' || it.id !== wallItemId) return it;
    if (detail === 'height') {
      return { ...it, heightMeasureId: enabled ? `pro_wall_${it.order}_height` : null };
    }
    if (detail === 'ceilingDrop') {
      return {
        ...it,
        ceilingDrop: enabled
          ? {
              horizontalOrigin: /** @type {const} */ ('left'),
              startMeasureId: `pro_wall_${it.order}_ceiling_drop_start`,
              endMeasureId: `pro_wall_${it.order}_ceiling_drop_end`,
              depthMeasureId: `pro_wall_${it.order}_ceiling_drop_depth`,
              projectionMeasureId: `pro_wall_${it.order}_ceiling_drop_projection`,
              undersideCornerMeasureIds: allocateUndersideCornerIds(sequence, it),
            }
          : null,
      };
    }
    if (detail === 'plumb') {
      return {
        ...it,
        plumb: enabled
          ? {
              deltaMeasureId: `pro_wall_${it.order}_plumb_delta_x`,
              heightMeasureId: `pro_wall_${it.order}_plumb_height`,
            }
          : null,
      };
    }
    if (detail === 'baseboard') {
      return {
        ...it,
        baseboard: enabled
          ? {
              horizontalOrigin: /** @type {const} */ ('left'),
              startMeasureId: `pro_wall_${it.order}_baseboard_start`,
              endMeasureId: `pro_wall_${it.order}_baseboard_end`,
              heightMeasureId: `pro_wall_${it.order}_baseboard_height`,
              thicknessMeasureId: `pro_wall_${it.order}_baseboard_thickness`,
            }
          : null,
      };
    }
    return it;
  });
  const next = { ...session, proSequence: nextSeq };
  const cleaned = stale.length ? stripMeasureIds(next, stale) : next;
  return wall ? invalidateWholePro(cleaned) : cleaned;
}

/**
 * Identifica extra opt-in da parede a partir do measureId (pra “Remover”
 * no formulário, não só no chip da timeline).
 * @param {string|null|undefined} stepId
 * @returns {{ order: number, detail: 'height'|'ceilingDrop'|'plumb'|'baseboard' }|null}
 */
export function wallDetailFromMeasureId(stepId) {
  const id = String(stepId || '');
  const m = id.match(/^pro_wall_(\d+)_(.+)$/);
  if (!m) return null;
  const order = Number(m[1]);
  const rest = m[2];
  if (rest === 'height') return { order, detail: 'height' };
  if (rest.startsWith('ceiling_drop_')) return { order, detail: 'ceilingDrop' };
  if (rest.startsWith('plumb_')) return { order, detail: 'plumb' };
  if (rest.startsWith('baseboard_')) return { order, detail: 'baseboard' };
  return null;
}

/**
 * @param {ProWallItem} wall
 * @param {'height'|'ceilingDrop'|'plumb'|'baseboard'} detail
 * @returns {string[]}
 */
export function wallDetailMeasureIds(wall, detail) {
  if (detail === 'height') return wall.heightMeasureId ? [wall.heightMeasureId] : [];
  if (detail === 'ceilingDrop' && wall.ceilingDrop) {
    return [
      wall.ceilingDrop.startMeasureId,
      wall.ceilingDrop.endMeasureId,
      wall.ceilingDrop.depthMeasureId,
      ...[wall.ceilingDrop.projectionMeasureId].filter((id) => typeof id === 'string'),
      ...storedUndersideCornerIds(wall.ceilingDrop, wall.order),
      ...wallPositionIds(wall.ceilingDrop.position3d),
    ];
  }
  if (detail === 'plumb' && wall.plumb) {
    return [wall.plumb.deltaMeasureId, wall.plumb.heightMeasureId];
  }
  if (detail === 'baseboard' && wall.baseboard) {
    return [
      wall.baseboard.startMeasureId,
      wall.baseboard.endMeasureId,
      wall.baseboard.heightMeasureId,
      wall.baseboard.thicknessMeasureId,
      ...wallPositionIds(wall.baseboard.position3d),
    ].filter((id) => typeof id === 'string');
  }
  return [];
}

/**
 * Parede dona de uma etapa de detalhe. Os ids gravados vencem a ordem no nome,
 * porque inserir uma parede renumera o percurso sem trocar as medidas.
 * @param {import('./session.js').Session|null|undefined} session
 * @param {string|null|undefined} stepId
 * @returns {{ wall: ProWallItem, detail: 'height'|'ceilingDrop'|'plumb'|'baseboard' }|null}
 */
export function wallForDetailStep(session, stepId) {
  if (!stepId) return null;
  const sequence = sequenceOf(session || /** @type {import('./session.js').Session} */ ({}));
  for (const detail of /** @type {const} */ (['height', 'ceilingDrop', 'plumb', 'baseboard'])) {
    for (const it of sequence) {
      if (it.kind === 'wall' && wallDetailMeasureIds(it, detail).includes(stepId)) {
        return { wall: it, detail };
      }
    }
  }
  const extra = wallDetailFromMeasureId(stepId);
  if (!extra) return null;
  const wall = sequence.find((it) => it.kind === 'wall' && it.order === extra.order);
  return wall && wall.kind === 'wall' ? { wall, detail: extra.detail } : null;
}

/**
 * @param {import('./session.js').Session} session
 * @param {string[]} ids
 */
function stripMeasureIds(session, ids) {
  const stale = new Set(ids.filter((id) => typeof id === 'string' && id));
  if (!stale.size) return session;
  const measures = Object.fromEntries(
    Object.entries(session.measures || {}).filter(([id]) => !stale.has(id))
  );
  return {
    ...session,
    measures,
    measureConflicts: Object.fromEntries(
      Object.entries(session.measureConflicts || {}).filter(
        ([, conflict]) => !stale.has(conflict.measureId)
      )
    ),
    currentStepId:
      session.currentStepId != null && stale.has(session.currentStepId)
        ? null
        : session.currentStepId,
  };
}

/**
 * Remove uma abertura (janela/porta/nicho/cortina) de qualquer posição da
 * sequência — não só a última. Paredes continuam só via desfazer o último
 * item (renumerar o perímetro no meio da coleta reabre o croqui).
 * @param {import('./session.js').Session} session
 * @param {string} itemId
 * @returns {{ ok: true, session: import('./session.js').Session, removed: ProOpeningItem }
 *   | { ok: false, session: import('./session.js').Session, reason: string }}
 */
export function removeProOpening(session, itemId) {
  const sequence = sequenceOf(session);
  const item = sequence.find((it) => it.id === itemId);
  if (!item || item.kind !== 'opening') {
    return { ok: false, session, reason: 'Abertura não encontrada.' };
  }
  const staleIds = measureIdsOfItem(item);
  const stripped = stripMeasureIds(session, staleIds);
  const removedIds = Array.isArray(session.proSequenceRemovedIds)
    ? session.proSequenceRemovedIds
    : [];
  return {
    ok: true,
    session: invalidateWholePro({
      ...stripped,
      proSequence: sequence.filter((it) => it.id !== itemId),
      proSequenceRemovedIds: removedIds.includes(item.id) ? removedIds : [...removedIds, item.id],
    }),
    removed: item,
  };
}

/**
 * Marca o perímetro como fechado — o cômodo volta à entrada. Não
 * recalcula nem corrige nada; só habilita a leitura de fechamento em
 * walkProSequence (MP2). Mutuamente exclusivo com ambiente aberto.
 * @param {import('./session.js').Session} session
 * @returns {import('./session.js').Session}
 */
export function closeProSequence(session) {
  if (session?.proSequenceClosed === true && !session?.proSequenceOpen) return session;
  return invalidateWholePro({ ...session, proSequenceClosed: true, proSequenceOpen: false });
}

/**
 * Termina o percurso como ambiente aberto (U, L, cozinha integrada à sala):
 * as paredes medidas existem; o vão entre o fim e a entrada NÃO é parede.
 * @param {import('./session.js').Session} session
 * @returns {import('./session.js').Session}
 */
export function finishProSequenceOpen(session) {
  if (session?.proSequenceOpen === true && !session?.proSequenceClosed) return session;
  return invalidateWholePro({ ...session, proSequenceOpen: true, proSequenceClosed: false });
}

/**
 * @param {import('./session.js').Session} session
 * @returns {import('./session.js').Session}
 */
export function reopenProSequence(session) {
  if (!session?.proSequenceClosed && !session?.proSequenceOpen) return session;
  return invalidateWholePro({ ...session, proSequenceClosed: false, proSequenceOpen: false });
}

// ---------------------------------------------------------------------------
// Motor geométrico — anda o polígono com os ângulos/sentidos REAIS
// coletados (generaliza floorPlanLayout.js's walkPolygon, que só sabe girar
// 90° fixo numa única reentrância, para deflexão livre por parede e N
// ilimitado — agora tem o dado, angle real, que faltava pra esse solver).
// ---------------------------------------------------------------------------

/**
 * @typedef {{ x: number, y: number }} ProPoint
 * @typedef {{ id: string, order: number, mm: number, from: ProPoint, to: ProPoint, heading: number, midpoint: ProPoint, positionKnown?:boolean, coordinateFrame?:string }} ProWallSegment
 * @typedef {{
 *   id: string, typeId: string, hostWallId: string,
 *   offsetMm: number|null, point: ProPoint|null, wallHeading: number,
 *   dimsMm: Record<string, number|null>, warning: string|null,
 *   normalHeading?: number, depthMm?: number|null, positioned3d?: boolean, point3d?: {x:number|null,y:number|null,z:number|null},
 * }} ProPositionedOpening
 * @typedef {{
 *   minX: number, minY: number, maxX: number, maxY: number, width: number, height: number,
 * }} ProBounds
 * @typedef {{
 *   ok: boolean,
 *   reason?: string,
 *   wallSegments: ProWallSegment[],
 *   openings: ProPositionedOpening[],
 *   points: ProPoint[],
 *   closeGapMm: number|null,
 *   closed: boolean,
 *   open: boolean,
 *   openGapMm: number|null,
 *   toleranceMm: number,
 *   missingWallCount: number,
 *   hasInteriorGap: boolean,
 *   unpositionedWalls: { id: string, order: number, mm: number, heading: number }[],
 *   selfIntersections: { aId: string, bId: string }[],
 *   boundsMm: ProBounds,
 *   perimeterMm: number,
 *   areaMm2: number|null,
 *   endPos: ProPoint,
 *   nextHeading: number,
 *   signedTurnDeg: number,
 *   turnSumErrorDeg: number|null,
 *   turnSumOk: boolean|null,
 *   routeIsCcw: boolean,
 * }} ProWalkResult
 */

/** Limite padrão de |início + vão + trecho final − comprimento da parede|. */
export const OPENING_WALL_RUN_MM = 15;

/**
 * Tolerância efetiva de fechamento de vão na parede-anfitriã (mínimo 15 mm, respeitando session.toleranceMm maior).
 * @param {import('./session.js').Session|null|undefined} session
 */
export function openingWallRunTolMm(session) {
  const fromSession = Number(session?.toleranceMm);
  return Math.max(OPENING_WALL_RUN_MM, Number.isFinite(fromSession) ? fromSession : 0);
}

/** | |Σ signedTurn| − 360° | acima disto, fecho Pro fechado emite finding (X06). */
export const PRO_TURN_SUM_TOL_DEG = 2;

/**
 * Rodapés opt-in por parede (não usa quantidade de cômodo).
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {{ n: number, heightMm: number|null, projectionMm: number|null, startMm: number|null, endMm: number|null }[]}
 */
export function listProWallBaseboards(session) {
  /** @type {{ n: number, heightMm: number|null, projectionMm: number|null, startMm: number|null, endMm: number|null }[]} */
  const out = [];
  for (const it of sequenceOf(session)) {
    if (it.kind !== 'wall' || !it.baseboard) continue;
    out.push({
      n: it.order,
      startMm: it.baseboard.startMeasureId ? resolveMm(session, it.baseboard.startMeasureId) : null,
      endMm: it.baseboard.endMeasureId ? resolveMm(session, it.baseboard.endMeasureId) : null,
      heightMm: resolveMaxMm(session, it.baseboard.heightMeasureId),
      projectionMm: resolveMaxMm(session, it.baseboard.thicknessMeasureId),
    });
  }
  return out;
}

/**
 * Fecha a planta da abertura na parede-anfitriã. Assim que vão e hospedeira
 * existem, recusa width > wall ou offset+width > wall além de
 * OPENING_WALL_RUN_MM. O trio completo continua a conferir a soma. Não inventa
 * o trecho que falta.
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {{
 *   label: string,
 *   hostLabel: string,
 *   offsetMm: number|null,
 *   widthMm: number,
 *   endOffsetMm: number|null,
 *   wallMm: number,
 *   sumMm: number,
 *   deltaMm: number,
 *   ok: boolean,
 * }[]}
 */
export function listOpeningWallRuns(session) {
  const sequence = sequenceOf(session);
  /** @type {Map<string, ProWallItem>} */
  const wallsById = new Map(
    /** @type {ProWallItem[]} */ (sequence.filter((it) => it.kind === 'wall')).map((w) => [w.id, w])
  );
  /** @type {{
   *   label: string,
   *   hostLabel: string,
   *   offsetMm: number|null,
   *   widthMm: number,
   *   endOffsetMm: number|null,
   *   wallMm: number,
   *   sumMm: number,
   *   deltaMm: number,
   *   ok: boolean,
   * }[]} */
  const out = [];
  const wallRunTol = openingWallRunTolMm(session);
  for (const item of sequence) {
    if (item.kind !== 'opening') continue;
    if (item.position3d) continue;
    const wall = wallsById.get(item.hostWallId);
    const widthId =
      item.dimMeasureIds?.width ||
      item.dimMeasureIds?.opening_width ||
      item.dimMeasureIds?.outer ||
      item.dimMeasureIds?.length;
    const offsetMm = resolveMm(session, item.offsetMeasureId);
    const endOffsetMm = resolveMm(session, item.endOffsetMeasureId);
    const widthMm = resolveMm(session, widthId);
    const wallMm = wall ? resolveMm(session, wall.lengthMeasureId) : null;
    pushOpeningHostRun(out, {
      label: `${OPENING_LABEL[item.typeId] || item.typeId} ${item.order}`,
      hostLabel: wall ? `Parede ${wall.order}` : 'parede-anfitriã',
      offsetMm,
      widthMm,
      endOffsetMm,
      wallMm,
      tolMm: wallRunTol,
    });
  }
  const measures = session?.measures || {};
  for (const [id, entry] of Object.entries(measures)) {
    const m = /^(door|window|pillar)_(\d+)_width$/.exec(id);
    if (!m) continue;
    const widthMm = resolveMm(session, id);
    const host = typeof entry?.hostWallId === 'string' ? entry.hostWallId : '';
    const wallMatch = host.match(/^wall_(\d+)(?:_length)?$/);
    if (!wallMatch) continue;
    const wallN = Number(wallMatch[1]);
    const wallMm = resolveMm(session, `wall_${wallN}_length`);
    const kind = m[1];
    const n = m[2];
    const offsetId = kind === 'pillar' ? `pillar_${n}_to_wall_a` : `${kind}_${n}_to_corner`;
    pushOpeningHostRun(out, {
      label: `${kind} ${n}`,
      hostLabel: `Parede ${wallN}`,
      offsetMm: resolveMm(session, offsetId),
      widthMm,
      endOffsetMm: null,
      wallMm,
      tolMm: wallRunTol,
    });
  }
  return out;
}

/**
 * @param {{
 *   label: string,
 *   hostLabel: string,
 *   offsetMm: number|null,
 *   widthMm: number,
 *   endOffsetMm: number|null,
 *   wallMm: number,
 *   sumMm: number,
 *   deltaMm: number,
 *   ok: boolean,
 * }[]} out
 * @param {{
 *   label: string,
 *   hostLabel: string,
 *   offsetMm: number|null,
 *   widthMm: number|null,
 *   endOffsetMm: number|null,
 *   wallMm: number|null,
 *   tolMm?: number,
 * }} row
 */
function pushOpeningHostRun(out, row) {
  if (row.widthMm == null || row.wallMm == null) return;
  const { widthMm, wallMm, offsetMm, endOffsetMm } = row;
  const tolMm =
    typeof row.tolMm === 'number' && Number.isFinite(row.tolMm) ? row.tolMm : OPENING_WALL_RUN_MM;
  const trio = offsetMm != null && endOffsetMm != null;
  const sumMm = trio
    ? offsetMm + widthMm + endOffsetMm
    : offsetMm != null
      ? offsetMm + widthMm
      : widthMm;
  const rawDelta = trio
    ? offsetMm + widthMm + endOffsetMm - wallMm
    : offsetMm != null
      ? offsetMm + widthMm - wallMm
      : widthMm - wallMm;
  const widthOk = widthMm - wallMm <= tolMm;
  const offsetOk = offsetMm == null || offsetMm + widthMm - wallMm <= tolMm;
  const trioOk = !trio || Math.abs(offsetMm + widthMm + endOffsetMm - wallMm) <= tolMm;
  out.push({
    label: row.label,
    hostLabel: row.hostLabel,
    offsetMm,
    widthMm,
    endOffsetMm,
    wallMm,
    sumMm,
    deltaMm: Math.round(rawDelta),
    ok: widthOk && offsetOk && trioOk,
  });
}

/**
 * Leitura as-built de um measureId, respeitando N/A e "precisa recoletar" —
 * mesmo critério de perimeter.js's listWallSlots, pra não tratar uma medida
 * marcada pra recoleta como se fosse um comprimento confiável.
 * @param {import('./session.js').Session|null|undefined} session
 * @param {string|null|undefined} measureId
 * @returns {number|null}
 */
export function resolveMm(session, measureId) {
  if (!measureId) return null;
  const measure = publishableMeasure(session, measureId);
  if (!measure) return null;
  const absent = Boolean(measure.notApplicable || measure.status === 'absent');
  if (absent || measure.needsRecollect) return null;
  return measure.asBuiltMm != null && Number.isFinite(measure.asBuiltMm) ? measure.asBuiltMm : null;
}

/**
 * @param {import('./session.js').Session|null|undefined} session
 * @param {string|null|undefined} measureId
 * @returns {number|null}
 */
export function resolveMinMm(session, measureId) {
  if (!measureId) return null;
  const measure = publishableMeasure(session, measureId);
  if (!measure || measure.notApplicable || measure.status === 'absent' || measure.needsRecollect)
    return null;
  const caps = [
    measure.safeMm,
    measure.minMm,
    measure.asBuiltMm,
    measure.reading1,
    measure.reading2,
    measure.reading3,
  ].filter((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0);
  return caps.length ? Math.min(...caps) : null;
}

/**
 * @param {import('./session.js').Session|null|undefined} session
 * @param {string|null|undefined} measureId
 * @returns {number|null}
 */
export function resolveMaxMm(session, measureId) {
  if (!measureId) return null;
  const measure = publishableMeasure(session, measureId);
  if (!measure || measure.notApplicable || measure.status === 'absent' || measure.needsRecollect)
    return null;
  const caps = [
    measure.maxMm,
    measure.asBuiltMm,
    measure.reading1,
    measure.reading2,
    measure.reading3,
  ].filter((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0);
  return caps.length ? Math.max(...caps) : null;
}

/**
 * @param {ProPoint} a
 * @param {ProPoint} b
 */
function distance(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** @param {ProPoint[]} points */
function computeBounds(points) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

/**
 * Área do polígono pela fórmula do laço (shoelace) — só chamado quando o
 * perímetro está de fato fechado dentro da tolerância e sem auto-
 * interseção (ver chamada em walkProSequence); área de polígono aberto ou
 * "borboleta" não tem significado físico.
 * @param {ProPoint[]} points
 * @returns {number}
 */
function shoelaceAreaMm2(points) {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

/**
 * Orientação de 3 pontos (>0 = anti-horário, <0 = horário, 0 = colinear).
 * @param {ProPoint} a
 * @param {ProPoint} b
 * @param {ProPoint} c
 */
function ccw(a, b, c) {
  return (c.y - a.y) * (b.x - a.x) - (b.y - a.y) * (c.x - a.x);
}

/**
 * Teste padrão de cruzamento entre 2 segmentos (ignora casos degenerados de
 * colinearidade/toque — não precisamos deles aqui, só pegar o caso claro de
 * "sentido de giro errado gerou uma borboleta").
 * @param {ProPoint} p1
 * @param {ProPoint} p2
 * @param {ProPoint} p3
 * @param {ProPoint} p4
 */
function segmentsIntersect(p1, p2, p3, p4) {
  const d1 = ccw(p3, p4, p1);
  const d2 = ccw(p3, p4, p2);
  const d3 = ccw(p1, p2, p3);
  const d4 = ccw(p1, p2, p4);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/**
 * Segmentos não-adjacentes que se cruzam — sinal de que um `turnDirection`
 * está errado em algum canto (o polígono virou uma "borboleta"). Segmentos
 * vizinhos (compartilham vértice por construção) nunca entram na checagem.
 * No fechamento (`prow_1` × `prow_N` com N ≥ 3), um resíduo sub-tolerância
 * no vértice inicial/final é ruído normal de laser, não giro invertido.
 * @param {ProWallSegment[]} wallSegments
 * @param {{ closed?: boolean, toleranceMm?: number }} [opts]
 * @returns {{ aId: string, bId: string }[]}
 */
export function detectSelfIntersections(wallSegments, opts = {}) {
  /** @type {{ aId: string, bId: string }[]} */
  const out = [];
  const tol =
    typeof opts.toleranceMm === 'number' &&
    Number.isFinite(opts.toleranceMm) &&
    opts.toleranceMm >= 0
      ? opts.toleranceMm
      : 0;
  for (let i = 0; i < wallSegments.length; i++) {
    for (let j = i + 2; j < wallSegments.length; j++) {
      const a = wallSegments[i];
      const b = wallSegments[j];
      if (
        opts.closed &&
        i === 0 &&
        j === wallSegments.length - 1 &&
        wallSegments.length >= 3 &&
        distance(b.to, a.from) <= tol
      ) {
        continue;
      }
      if (
        a.positionKnown !== false &&
        b.positionKnown !== false &&
        segmentsIntersect(a.from, a.to, b.from, b.to)
      ) {
        out.push({ aId: a.id, bId: b.id });
      }
    }
  }
  return out;
}

/**
 * Anda a sequência com os comprimentos + ângulos/sentidos de giro
 * coletados. Parede sem leitura ainda não avança a posição (não inventa
 * comprimento) — o segmento simplesmente não aparece no resultado, mas o
 * restante da prévia continua utilizável (`missingWallCount` sinaliza
 * quantas faltam). `ok` só reflete "há algo desenhável" (≥1 segmento
 * resolvido); fechamento incompleto, cruzamento ou gap grande de fechamento
 * são sinalizados em campos separados — quem decide como avisar
 * visualmente é a camada de renderização (js/domain/proPlanView.js).
 * @param {import('./session.js').Session} session
 * @returns {ProWalkResult}
 */
export function walkProSequence(session) {
  const sequence = sequenceOf(session);
  const walls = /** @type {ProWallItem[]} */ (sequence.filter((it) => it.kind === 'wall'));
  const openingItems = /** @type {ProOpeningItem[]} */ (
    sequence.filter((it) => it.kind === 'opening')
  );

  const wallMm = walls.map((w) => {
    const v = resolveMm(session, w.lengthMeasureId);
    return v != null && v > 0 ? v : null;
  });
  let lastResolvedIndex = -1;
  for (let i = 0; i < wallMm.length; i++) {
    if (wallMm[i] != null) lastResolvedIndex = i;
  }

  let heading = 0;
  const start = { x: 0, y: 0 };
  let pos = start;
  let absolutePositionKnown = true;
  let localPos = { x: 0, y: 0 };
  let localChain = 0;
  const unpositionedWalls = [];
  /** @type {ProWallSegment[]} */
  const wallSegments = [];
  let missingWallCount = 0;
  let hasInteriorGap = false;
  let perimeterMm = 0;
  let signedTurnDeg = 0;

  for (let i = 0; i < walls.length; i++) {
    const wall = walls[i];
    const mm = wallMm[i];
    if (mm == null) {
      missingWallCount++;
      if (i < lastResolvedIndex) hasInteriorGap = true;
      absolutePositionKnown = false;
      localPos = { x: 0, y: 0 };
      localChain++;
    } else if (absolutePositionKnown) {
      const { dx, dy } = headingVector(heading);
      const from = pos;
      const to = { x: pos.x + dx * mm, y: pos.y + dy * mm };
      wallSegments.push({
        id: wall.id,
        order: wall.order,
        mm,
        from,
        to,
        heading,
        positionKnown: true,
        coordinateFrame: 'route_start',
        midpoint: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 },
      });
      perimeterMm += mm;
      pos = to;
    } else {
      perimeterMm += mm;
      unpositionedWalls.push({ id: wall.id, order: wall.order, mm, heading });
      const { dx, dy } = headingVector(heading);
      const to = { x: localPos.x + dx * mm, y: localPos.y + dy * mm };
      wallSegments.push({
        id: wall.id,
        order: wall.order,
        mm,
        from: localPos,
        to,
        heading,
        midpoint: { x: (localPos.x + to.x) / 2, y: (localPos.y + to.y) / 2 },
        positionKnown: false,
        coordinateFrame: `unpositioned_chain_${localChain}`,
      });
      localPos = to;
    }
    // Deflexão avançada SEMPRE, mesmo sem leitura de comprimento — o ângulo
    // é dado independente do comprimento e já foi coletado. Pular isto (bug
    // corrigido aqui) fazia toda parede seguinte a um buraco no meio do
    // percurso herdar o heading errado — a prévia saía geometricamente
    // ERRADA, não só incompleta (achado P2-2 da auditoria de UX).
    const signed = (wall.turnDirection === 'right' ? -1 : 1) * (Number(wall.turnDeg) || 0);
    signedTurnDeg += signed;
    heading += signed;
  }

  const closed = Boolean(session?.proSequenceClosed);
  const open = Boolean(session?.proSequenceOpen) && !closed;
  const toleranceMm = Math.max(15, perimeterMm * 0.004);
  const closeGapMm =
    closed && missingWallCount === 0 && wallSegments.length ? distance(pos, start) : null;
  const openGapMm =
    open && missingWallCount === 0 && wallSegments.length ? distance(pos, start) : null;
  const selfIntersections = detectSelfIntersections(wallSegments, { closed, toleranceMm });

  const positionedSegments = wallSegments.filter((segment) => segment.positionKnown !== false);
  const points = positionedSegments.map((s) => s.from);
  if (positionedSegments.length) points.push(positionedSegments[positionedSegments.length - 1].to);

  // Área: polígono fechado (dentro da tolerância) OU ambiente aberto cuja
  // aresta virtual é o vão de integração (U / L / integrado). Borboleta não.
  const areaMm2 =
    missingWallCount === 0 &&
    selfIntersections.length === 0 &&
    ((closed && wallSegments.length >= 3 && closeGapMm != null && closeGapMm <= toleranceMm) ||
      (open && wallSegments.length >= 2))
      ? shoelaceAreaMm2(points)
      : null;

  /** @type {ProPositionedOpening[]} */
  const openings = [];
  const ccw = routeIsCounterClockwise(session);
  for (const op of openingItems) {
    const hostSeg = positionedSegments.find((s) => s.id === op.hostWallId);
    /** @type {Record<string, number|null>} */
    const dimsMm = {};
    for (const [dimKey, id] of Object.entries(op.dimMeasureIds))
      dimsMm[dimKey] = resolveMm(session, id);
    if (!hostSeg) {
      // Parede-anfitriã ainda sem leitura (existe na sequência, mas o
      // segmento não foi resolvido acima) — não dá pra posicionar ainda.
      openings.push({
        id: op.id,
        typeId: op.typeId,
        hostWallId: op.hostWallId,
        offsetMm: null,
        point: null,
        wallHeading: 0,
        dimsMm,
        warning: null,
      });
      continue;
    }
    const frame = wallFaceFrame(hostSeg, ccw);
    if (op.position3d) {
      const host = /** @type {ProWallItem} */ (
        sequenceOf(session).find((it) => it.id === op.hostWallId)
      );
      const size = openingBoxSize(op, session.measures);
      const box = resolveWallPosition(
        op.position3d,
        size,
        { length: hostSeg.mm, height: resolveWallHeightMm(session, host) },
        session.measures
      );
      const x = box.base.x ?? box.target.x;
      const y = box.base.z ?? box.target.z;
      const { normalHeading, along, normal } = frame;
      openings.push({
        id: op.id,
        typeId: op.typeId,
        hostWallId: op.hostWallId,
        offsetMm: x,
        point:
          x != null && y != null
            ? {
                x: frame.origin.x + along.dx * x + normal.dx * y,
                y: frame.origin.y + along.dy * x + normal.dy * y,
              }
            : null,
        wallHeading: frame.heading,
        normalHeading,
        depthMm: size.depth,
        positioned3d: true,
        point3d: { x, y: box.base.y ?? box.target.y, z: y },
        dimsMm,
        warning: box.issues.length ? box.issues.join(' ') : null,
      });
      continue;
    }
    const offsetMm = frontOffset(
      op,
      resolveMm(session, op.offsetMeasureId),
      openingBoxSize(op, session.measures).width,
      hostSeg.mm
    );
    if (offsetMm == null) {
      openings.push({
        id: op.id,
        typeId: op.typeId,
        hostWallId: op.hostWallId,
        offsetMm: null,
        point: null,
        wallHeading: hostSeg.heading,
        dimsMm,
        warning: null,
      });
      continue;
    }
    const openingWidth = openingBoxSize(op, session.measures).width;
    const wallRunTol = openingWallRunTolMm(session);
    const warning =
      offsetMm < 0
        ? 'Deslocamento negativo — confira a leitura.'
        : offsetMm > hostSeg.mm
          ? `Deslocamento (${Math.round(offsetMm)} mm) maior que a parede-anfitriã (${Math.round(hostSeg.mm)} mm) — confira.`
          : openingWidth != null &&
              Number.isFinite(openingWidth) &&
              openingWidth - hostSeg.mm > wallRunTol
            ? `Vão (${Math.round(openingWidth)} mm) maior que a parede-anfitriã (${Math.round(hostSeg.mm)} mm) — confira.`
            : openingWidth != null &&
                Number.isFinite(openingWidth) &&
                offsetMm + openingWidth - hostSeg.mm > wallRunTol
              ? `Início (${Math.round(offsetMm)} mm) + vão (${Math.round(openingWidth)} mm) ultrapassa a parede-anfitriã (${Math.round(hostSeg.mm)} mm) — confira.`
              : null;
    const clampedMm = Math.min(Math.max(offsetMm, 0), hostSeg.mm);
    const { dx, dy } = frame.along;
    const point = { x: frame.origin.x + dx * clampedMm, y: frame.origin.y + dy * clampedMm };
    openings.push({
      id: op.id,
      typeId: op.typeId,
      hostWallId: op.hostWallId,
      offsetMm,
      point,
      wallHeading: frame.heading,
      dimsMm,
      warning,
    });
  }

  for (const wall of sequenceOf(session).filter((it) => it.kind === 'wall')) {
    const segment = positionedSegments.find((seg) => seg.id === wall.id);
    if (!segment) continue;
    const frame = wallFaceFrame(segment, ccw);
    for (const detail of /** @type {const} */ (['ceilingDrop', 'baseboard'])) {
      const config = wall[detail]?.position3d;
      if (!config) continue;
      const size = wallDetailBoxSize(wall, detail, session.measures);
      const box = resolveWallPosition(
        config,
        size,
        { length: segment.mm, height: resolveWallHeightMm(session, wall) },
        session.measures
      );
      const x = box.base.x,
        y = box.base.z;
      const { normalHeading, along, normal } = frame;
      openings.push({
        id: wall.id + ':' + detail,
        typeId: detail === 'ceilingDrop' ? 'ceiling_drop' : 'baseboard',
        hostWallId: wall.id,
        offsetMm: x,
        point:
          x != null && y != null
            ? {
                x: frame.origin.x + along.dx * x + normal.dx * y,
                y: frame.origin.y + along.dy * x + normal.dy * y,
              }
            : null,
        wallHeading: frame.heading,
        normalHeading,
        depthMm: size.depth,
        positioned3d: true,
        point3d: { x, y: box.base.y, z: y },
        dimsMm: { width: size.width, depth: size.depth, height: size.height },
        warning: box.issues.length ? box.issues.join(' ') : null,
      });
    }
  }
  const footprintPoints = openings.flatMap((op) => {
    if (!op.positioned3d || !op.point) return [];
    const along = headingVector(op.wallHeading),
      normal = headingVector(op.normalHeading ?? op.wallHeading + 90);
    const w =
      op.dimsMm.width ?? op.dimsMm.opening_width ?? op.dimsMm.outer ?? op.dimsMm.length ?? 0;
    const depth = op.depthMm ?? 0;
    return [
      op.point,
      { x: op.point.x + along.dx * w, y: op.point.y + along.dy * w },
      { x: op.point.x + normal.dx * depth, y: op.point.y + normal.dy * depth },
      {
        x: op.point.x + along.dx * w + normal.dx * depth,
        y: op.point.y + along.dy * w + normal.dy * depth,
      },
    ];
  });
  const boundsMm = computeBounds([...(points.length ? points : [start]), ...footprintPoints]);
  const ok = positionedSegments.length > 0;
  const turnSumErrorDeg =
    closed && missingWallCount === 0 && wallSegments.length >= 3
      ? Math.abs(Math.abs(signedTurnDeg) - 360)
      : null;
  const turnSumOk = turnSumErrorDeg == null ? null : turnSumErrorDeg <= PRO_TURN_SUM_TOL_DEG;

  return {
    ok,
    reason: ok ? undefined : 'Nenhuma parede com leitura ainda.',
    wallSegments,
    openings,
    points,
    closeGapMm,
    closed,
    open,
    openGapMm,
    toleranceMm,
    missingWallCount,
    hasInteriorGap,
    unpositionedWalls,
    selfIntersections,
    boundsMm,
    perimeterMm,
    areaMm2,
    endPos: pos,
    nextHeading: heading,
    signedTurnDeg,
    turnSumErrorDeg,
    turnSumOk,
    routeIsCcw: ccw,
  };
}

// ---------------------------------------------------------------------------
// Funil de integração — GuideStep-shaped objects derivados de proSequence,
// pro js/app/sessionHelpers.js's stepsForSession()/measureStepsForSession()
// concatenarem com o resto (export, progresso, checklist, auditoria) sem
// cada um desses módulos precisar saber que o Modo Profissional existe.
// ---------------------------------------------------------------------------

/** @type {Record<string, string>} */
export const OPENING_LABEL = {
  ...Object.fromEntries(
    Object.entries(WALL_TECHNICAL_TYPES).map(([key, value]) => [key, value.label])
  ),
  door: 'Porta',
  window: 'Janela',
  niche: 'Nicho',
  curtain: 'Cortina/persiana',
  sink: 'Pia/tanque',
  counter: 'Bancada',
};

/**
 * Prefixos de id do catálogo estático (GUIDE_STEPS) que o Modo Profissional
 * substitui pela sequência — nunca aparecem juntos com os ids `pro_*`
 * equivalentes, pra não duplicar/confundir. Note que `pillar_` FICA DE FORA
 * de propósito: pilar não é gerenciado pela sequência (ver
 * PRO_OPENING_TYPE_IDS), então continua vindo do catálogo/quantidade normal
 * mesmo em modo pro — é a única forma de medi-lo nesse modo.
 *
 * Os 3 últimos padrões (achado P1-1/P1-2/P1-3 da auditoria de UX) não são
 * "posicionais" no sentido estrito (não têm parede-anfitriã), mas ficam
 * órfãos ou redundantes em modo pro do mesmo jeito, então entram aqui:
 * - `threshold_\d+_` (Soleira): pertence a uma porta; em modo pro as portas
 *   vêm da sequência e o módulo `door` (dono da soleira) é escondido no
 *   intake — sem isto a soleira ficava permanentemente pendente, sem
 *   nenhuma UI pra desligá-la.
 * - `ceiling_center` (Pé-direito — centro do ambiente): duplica
 *   `pro_ceiling_height_default`, que é o pé-direito padrão do modo.
 * - `diagonal_\d+` (Diagonal do ambiente): pressupõe retângulo; no
 *   percurso livre quem cumpre esse papel é o desvio de fechamento
 *   (walkProSequence's closeGapMm).
 * @type {RegExp[]}
 */
const PRO_EXCLUDED_CATALOG_ID_PATTERNS = [
  /^wall_\d+_/,
  /^width_\d+$/,
  /^ceiling_corner_\d+$/,
  /^ceiling_wall_mid_/,
  /^door_\d+_/,
  /^window_\d+_/,
  /^niche_\d+_/,
  /^curtain_\d+_/,
  /^ceiling_drop_\d+_/,
  /^wall_plumb_\d+_/,
  /^baseboard_/,
  /^threshold_\d+_/,
  /^ceiling_center$/,
  /^diagonal_\d+$/,
];

/**
 * @param {string} id
 * @returns {boolean}
 */
export function isProPositionalCatalogId(id) {
  return PRO_EXCLUDED_CATALOG_ID_PATTERNS.some((re) => re.test(id));
}

/**
 * countKeys (profiles.js's COUNTABLE_KINDS) cujas instâncias antigas nunca
 * aparecem em modo pro (o funil de stepsForSession já as filtra) — usado
 * pra tirar essas opções do "+ Adicionar elemento" reaproveitado (senão o
 * botão fica ali sem fazer nada visível, já que o step resultante nunca
 * aparece em stepsForSession).
 * @type {string[]}
 */
export const PRO_EXCLUDED_COUNT_KEYS = [
  'door',
  'window',
  'niche',
  'curtain',
  'wall_plumb',
  'ceiling_drop',
  'baseboard',
];

/**
 * moduleIds cuja linha inteira no intake (checkbox + seletor de quantidade)
 * é 100% inerte em modo pro — a sequência livre cobre tudo, então mostrar a
 * linha enganaria o usuário (achado 2026-08-06: "wall_plumb" tinha checkbox
 * e seletor "Paredes p/ prumo" no intake em modo pro sem fazer nada — ver
 * PLANO-PERFIS-MODOS-ELEMENTOS.md F1.5). NÃO inclui 'ceiling_drop': seu
 * countKey 'ceiling_drop' é inerte (rebaixo vem da sequência), mas o countKey
 * irmão 'cornice' (sanca) continua válido em pro — a LINHA fica visível, só
 * o seletor de quantidade 'ceiling_drop' some (ver PRO_EXCLUDED_COUNT_KEYS
 * acima e js/app/shell/scopeControls.js). Note o par histórico de nomes:
 * countKey 'curtain' (singular, acima) ↔ moduleId 'curtains' (plural, aqui).
 * @type {string[]}
 */
export const PRO_MANAGED_MODULE_IDS = [
  'door',
  'window',
  'niche',
  'curtains',
  'wall_plumb',
  'baseboard',
];

/**
 * Um id `pro_*` pertence a um item da sequência (parede ou abertura) — ids
 * assim já aparecem na timeline do Modo Profissional, então NÃO devem se
 * repetir na lista não-posicional reaproveitada (js/ui/freeGuideView.js). O
 * único id `pro_*` que não é de um item — `pro_ceiling_height_default` — não
 * casa com nenhum destes padrões, então continua aparecendo na lista.
 * @param {string} id
 * @returns {boolean}
 */
export function isProSequenceItemStepId(id) {
  if (/^proo_sink_\d+_sink_/.test(id)) return true;
  return (
    /^pro_wall_\d+_/.test(id) ||
    PRO_OPENING_TYPE_IDS.some((type) => id.startsWith('pro_' + type + '_'))
  );
}

/**
 * @param {ProWallItem} wall
 * @param {string} key
 * @param {string} label
 * @param {string} how
 * @returns {import('./guide.js').GuideStep}
 */
function cornerLengthStep(wall, key, label, how) {
  const step = {
    id: `pro_wall_${wall.order}_corner_${key}`,
    guidanceKey: `pro/wall/corner-${key}`,
    section: 'A. Planta baixa',
    kind: /** @type {const} */ ('measure'),
    title: `Parede ${wall.order} — canto ${label}`,
    why: 'Três comprimentos do canto. O transferidor digitado na timeline permanece.',
    how,
    toolTip: '3 leituras do mesmo comprimento. 3-4-5 é o mesmo cálculo com pernas maiores.',
    unit: /** @type {const} */ ('mm'),
    required: false,
    countsInProgress: false,
    emptyIsAttention: false,
    collectionTier: 'bonus',
    resolvedRequirement: 'bonus',
  };
  return step;
}

/**
 * @param {ProWallItem} wall
 * @returns {import('./guide.js').GuideStep[]}
 */
function cornerLengthSteps(wall) {
  return [
    cornerLengthStep(
      wall,
      'oa',
      'OA',
      'Do vértice do canto até o ponto A, ao longo da primeira parede.'
    ),
    cornerLengthStep(
      wall,
      'ob',
      'OB',
      'Do mesmo vértice até o ponto B, ao longo da parede seguinte.'
    ),
    cornerLengthStep(
      wall,
      'ab',
      'AB',
      'Entre os pontos A e B. O ângulo sai da lei dos cossenos e não substitui o giro digitado.'
    ),
  ];
}

/**
 * @param {ProWallItem} wall
 * @returns {import('./guide.js').GuideStep}
 */
function wallLengthStep(wall) {
  return {
    id: wall.lengthMeasureId,
    guidanceKey: 'pro/wall/span',
    section: 'A. Planta baixa',
    kind: 'measure',
    title: `Parede ${wall.order} — comprimento`,
    why: `Segmento ${wall.order} do percurso livre (Modo Profissional). O ângulo/sentido de giro até a próxima parede é definido separadamente, na timeline.`,
    how: 'Olhando a parede de frente pelo interior, meça do canto esquerdo ao direito, face a face acabada (Cint), em 3 alturas da mesma parede: NPA/rodapé, bancada (~90 cm) e aéreos (~140–150 cm). Parede fora de prumo e barriga são variação real — o mínimo é o que a corrida precisa caber.',
    toolTip:
      'Não meça o mesmo lugar 3 vezes. Três alturas no mesmo pano. Só recolete se um valor estiver absurdo.',
    unit: 'mm',
    required: true,
  };
}

/**
 * @param {ProWallItem} wall
 * @returns {import('./guide.js').GuideStep}
 */
function wallHeightStep(wall) {
  return {
    id: /** @type {string} */ (wall.heightMeasureId),
    guidanceKey: 'pro/wall/ceiling-height',
    section: 'B. Alturas',
    kind: 'measure',
    title: `Parede ${wall.order} — pé-direito desta parede (piso → teto)`,
    why: `Altura livre desta face, do NPA até o teto. Use quando esta parede for diferente do pé-direito padrão do ambiente. Não é rebaixo: rebaixo é o degrau do forro que desce.`,
    how: 'Do piso acabado (NPA) até o teto alto, antes do rebaixo de gesso, em 3 pontos desta parede (extremos + meio). Não meça o mesmo lugar 3 vezes. O mínimo é o controlante para piso–teto.',
    toolTip:
      'D9 Pro vertical. Variação entre pontos é normal. Só recolete se um valor estiver absurdo (viga, furo).',
    unit: 'mm',
    required: false,
  };
}

/**
 * Ids gravados no rebaixo. A ordem da parede pode mudar; estes ids não.
 * @param {ProWallItem['ceilingDrop']} drop
 * @param {number} order
 * @returns {string[]}
 */
function storedUndersideCornerIds(drop, order) {
  const raw = drop?.undersideCornerMeasureIds;
  if (
    Array.isArray(raw) &&
    raw.length === 4 &&
    raw.every((id) => typeof id === 'string' && id.trim())
  ) {
    return raw.map((id) => id.trim());
  }
  return [1, 2, 3, 4].map((corner) => `pro_wall_${order}_ceiling_drop_underside_corner_${corner}`);
}

/**
 * Prefere o id da ordem atual. Se outra parede já o guarda, usa o id estável dela.
 * @param {ProSequenceItem[]} sequence
 * @param {ProWallItem} wall
 * @returns {string[]}
 */
function allocateUndersideCornerIds(sequence, wall) {
  /** @type {Set<string>} */
  const taken = new Set();
  for (const it of sequence) {
    if (it.kind !== 'wall' || it.id === wall.id || !it.ceilingDrop) continue;
    for (const id of storedUndersideCornerIds(it.ceilingDrop, it.order)) taken.add(id);
  }
  const preferred = storedUndersideCornerIds(null, wall.order);
  if (preferred.every((id) => !taken.has(id))) return preferred;
  return [1, 2, 3, 4].map(
    (corner) => `pro_wall_${wall.id}_ceiling_drop_underside_corner_${corner}`
  );
}

/**
 * @param {ProWallItem} wall
 * @returns {import('./guide.js').GuideStep[]}
 */
function ceilingDropSteps(wall) {
  const cd = wall.ceilingDrop;
  if (!cd) return [];
  return [
    {
      id: cd.startMeasureId,
      guidanceKey: 'pro/ceiling_drop/left-offset',
      guidanceVariant: cd.horizontalOrigin,
      section: 'B. Alturas',
      kind: 'measure',
      title: `Parede ${wall.order} — rebaixo de teto: início`,
      why: 'Posição horizontal do gesso nesta parede. Início e fim usam o mesmo canto de referência; a largura é calculada por fim menos início.',
      how: `Olhe a parede de frente pelo interior. Meça desde o canto ${cd.horizontalOrigin === 'right' ? 'direito (referência original importada)' : 'esquerdo'} até a primeira borda do gesso. Se começa nesse canto, informe 0. Não use a direção do percurso como referência.`,
      toolTip: 'Trena ao longo da parede. 3 leituras.',
      unit: 'mm',
      required: false,
    },
    {
      id: cd.endMeasureId,
      guidanceKey: 'pro/ceiling_drop/far-offset',
      guidanceVariant: cd.horizontalOrigin,
      section: 'B. Alturas',
      kind: 'measure',
      title: `Parede ${wall.order} — rebaixo de teto: fim`,
      why: 'A largura do rebaixo será fim menos início. Exemplo: início 500 mm e fim 2500 mm resultam em largura 2000 mm.',
      how: `Desde o MESMO canto ${cd.horizontalOrigin === 'right' ? 'direito' : 'esquerdo'}, meça até a outra borda do gesso. Não informe só a largura. Se ocupa a parede toda, informe o comprimento da parede.`,
      toolTip: 'Trena ao longo da parede. 3 leituras.',
      unit: 'mm',
      required: false,
    },
    {
      id: cd.depthMeasureId,
      guidanceKey: 'pro/ceiling_drop/drop',
      section: 'B. Alturas',
      kind: 'measure',
      title: `Parede ${wall.order} — rebaixo de teto: queda vertical (teto → gesso)`,
      why: 'Queda é a altura do degrau. Piso ao gesso = pé-direito do teto alto menos queda. Exemplo: 2800 − 200 = 2600 mm livres sob o gesso.',
      how: 'Meça na VERTICAL, do teto alto desta parede até a face inferior acabada do gesso. Informe só a queda, não a altura desde o piso. Use o teto alto como referência do pé-direito.',
      toolTip: 'D9 Pro vertical ou trena. 3 leituras.',
      unit: 'mm',
      required: false,
    },
    ...(cd.projectionMeasureId
      ? [
          {
            id: cd.projectionMeasureId,
            guidanceKey: 'pro/ceiling_drop/wall-front',
            section: 'B. Alturas',
            kind: /** @type {const} */ ('measure'),
            title: `Parede ${wall.order} — rebaixo de teto: profundidade (parede → borda)`,
            why: 'Profundidade é quanto o forro avança para dentro do ambiente. É perpendicular à parede e aparece no corte lateral; a vista frontal mostra largura e queda.',
            how: 'Meça na HORIZONTAL, da face acabada da parede até a borda frontal do gesso, em direção ao centro do ambiente. Exemplo: uma faixa que avança 600 mm tem profundidade 600 mm.',
            toolTip: 'Trena ou laser na horizontal. 3 leituras do mesmo trecho.',
            unit: /** @type {const} */ ('mm'),
            required: false,
          },
        ]
      : []),
    ...storedUndersideCornerIds(cd, wall.order).map((id, index) => ({
      id,
      section: 'B. Alturas',
      kind: /** @type {const} */ ('measure'),
      guidanceKey: 'pro/ceiling_drop/underside-corner',
      guidanceVariant: String(index + 1),
      title: `Parede ${wall.order} — cantos da face inferior do rebaixo, canto ${index + 1}`,
      why: 'Altura do piso acabado até este canto da face inferior. O mínimo e o máximo usam só os cantos medidos e não entram no corpo rígido do nicho.',
      how: 'Meça este canto. Não copie a queda nem uma altura única do rebaixo para os quatro cantos. Canto ausente fica de fora e não entra como zero.',
      toolTip:
        'D9 Pro na vertical, do piso acabado até a face inferior neste canto. Três leituras do mesmo ponto.',
      unit: /** @type {const} */ ('mm'),
      required: false,
      countsInProgress: false,
      emptyIsAttention: false,
      collectionTier: 'bonus',
      resolvedRequirement: 'bonus',
    })),
  ];
}

/**
 * @param {ProWallItem} wall
 * @returns {import('./guide.js').GuideStep[]}
 */
function baseboardSteps(wall) {
  const b = wall.baseboard;
  if (!b) return [];
  const positions = [b.startMeasureId, b.endMeasureId].filter((id) => typeof id === 'string');
  return [
    ...positions.map((id, index) => ({
      id,
      section: 'B. Alturas / Rodapé',
      kind: /** @type {const} */ ('measure'),
      guidanceKey: `pro/baseboard/${id === b.endMeasureId ? 'far-offset' : 'left-offset'}`,
      guidanceVariant: b.horizontalOrigin,
      title: `Parede ${wall.order} — rodapé: ${index === 0 ? 'início' : 'fim'} do trecho`,
      why: 'Localiza o rodapé nesta parede, inclusive quando ocupa apenas parte dela.',
      how: `Parede vista de frente pelo interior: meça desde o canto ${b.horizontalOrigin === 'right' ? 'direito (referência original importada)' : 'esquerdo'} até esta extremidade do rodapé. Use o mesmo canto para as duas extremidades. Registre 0 se encostar nesse canto.`,
      toolTip:
        'Trena ao longo da parede. Fim deve ser maior que início e não ultrapassar o comprimento da parede.',
      unit: /** @type {const} */ ('mm'),
      required: false,
    })),
    {
      id: b.heightMeasureId,
      guidanceKey: 'pro/baseboard/floor-top',
      section: 'B. Alturas / Rodapé',
      kind: 'measure',
      title: `Parede ${wall.order} — rodapé: altura`,
      why: 'Só nesta parede. Sem rodapé aqui? Remova o extra na timeline — não digite zero.',
      how: 'Do NPA até o topo do rodapé nesta parede. 3 leituras.',
      toolTip: 'Trena ou régua: NPA → topo. Sem rodapé nesta parede? Remover na timeline.',
      unit: 'mm',
      required: false,
      image: 'assets/guide/baseboard_height.svg',
    },
    {
      id: b.thicknessMeasureId,
      guidanceKey: 'pro/baseboard/wall-front',
      section: 'B. Alturas / Rodapé',
      kind: 'measure',
      title: `Parede ${wall.order} — rodapé: projeção`,
      why: 'Quanto o rodapé desta parede sai da face — reduz profundidade do móvel.',
      how: 'Da face da parede acabada até a face mais saliente do rodapé. 3 leituras.',
      toolTip: 'Trena: parede → face saliente. Ausente? Remover na timeline.',
      unit: 'mm',
      required: false,
      image: 'assets/guide/baseboard_thickness.svg',
    },
  ];
}

/**
 * @param {ProWallItem} wall
 * @returns {import('./guide.js').GuideStep[]}
 */
function plumbSteps(wall) {
  const p = wall.plumb;
  if (!p) return [];
  return [
    {
      id: p.deltaMeasureId,
      guidanceKey: 'pro/wall/plumb',
      section: 'B. Alturas',
      kind: 'measure',
      title: `Parede ${wall.order} — desaprumo (Δx)`,
      why: 'Desvio horizontal desta parede em relação ao prumo (NBR 15961-2).',
      how: 'Prumo/laser vertical entre topo e base do trecho: anote o desvio.',
      toolTip: 'Prumo de linha ou laser vertical. 3 leituras.',
      unit: 'mm',
      required: false,
    },
    {
      id: p.heightMeasureId,
      guidanceKey: 'pro/wall/plumb-height',
      guidanceVariant: 'floor',
      section: 'B. Alturas',
      kind: 'measure',
      title: `Parede ${wall.order} — altura de referência do desaprumo`,
      why: 'Altura (a partir do NPA) onde o desaprumo acima foi lido.',
      how: 'Do NPA até o ponto onde o Δx foi medido.',
      toolTip: 'Trena ou D9 Pro. 3 leituras.',
      unit: 'mm',
      required: false,
    },
  ];
}

/**
 * @param {ProOpeningItem} op
 * @param {ProWallItem|undefined} hostWall
 * @returns {import('./guide.js').GuideStep[]}
 */
function openingSteps(op, hostWall) {
  if (op.typeId === 'sink' && op.sinkAssembly) return sinkAssemblySteps(op);
  const label = OPENING_LABEL[op.typeId] || op.typeId;
  if (WALL_TECHNICAL_TYPES[op.typeId]) {
    const isPoint = Boolean(WALL_TECHNICAL_TYPES[op.typeId].point);
    const steps = [
      ...wallPositionSteps(label + ' ' + op.order, op.position3d, {
        point: isPoint,
        object: op.typeId,
      }),
      ...technicalSizeSteps(op),
    ];
    if (isPoint) {
      steps.push({
        id: `pro_${op.typeId}_${op.order}_service`,
        section: 'A. Posição na parede',
        kind: 'note',
        title: `${label} ${op.order} — tipo de serviço`,
        why: 'Energia, rede, coaxial, HDMI ou ar-condicionado. O centro X/Y não muda.',
        how: 'Escreva um destes: energia, rede, coaxial, HDMI ou ar-condicionado.',
        toolTip: 'Texto do serviço. Não invente milímetro.',
        unit: null,
        required: false,
        emptyIsAttention: false,
        collectionTier: 'recommended',
        resolvedRequirement: 'recommended',
      });
    }
    return steps;
  }
  const hostLabel = hostWall ? `Parede ${hostWall.order}` : 'parede-anfitriã';
  const side = op.horizontalOrigin === 'right' ? 'direito' : 'esquerdo';
  const edge = op.horizontalOrigin === 'right' ? 'direita' : 'esquerda';
  const other = op.horizontalOrigin === 'right' ? 'esquerdo' : 'direito';
  /** @type {import('./guide.js').GuideStep} */
  const offsetStep = {
    id: op.offsetMeasureId,
    guidanceKey: `pro/${op.typeId}/left-offset`,
    guidanceVariant: op.horizontalOrigin,
    section: 'A. Planta baixa',
    kind: 'measure',
    title: `${label} ${op.order} — canto ${side} da ${hostLabel} até a borda ${edge}`,
    why: `Olhando de frente pelo interior: canto ${side} da ${hostLabel} até a borda ${edge} de ${label} ${op.order}. A outra borda até o outro canto é o próximo ponto — os dois trechos + o vão fecham a parede.`,
    how: `Olhe a ${hostLabel} de frente, pelo interior do ambiente. Meça do canto ${side} até a borda ${edge} de ${label} ${op.order}. A ordem de caminhada não muda esquerda e direita desta vista.`,
    toolTip: 'Trena de 5 m ou D9 Pro, ao longo da parede. 3 leituras.',
    unit: 'mm',
    required: true,
    image: 'assets/guide/door_to_corner.svg',
  };
  /** @type {import('./guide.js').GuideStep} */
  const endOffsetStep = {
    id: op.endOffsetMeasureId,
    guidanceKey: `pro/${op.typeId}/opposite-gap`,
    guidanceVariant: op.horizontalOrigin,
    section: 'A. Planta baixa',
    kind: 'measure',
    title: `${label} ${op.order} — da outra borda até o canto ${other} da ${hostLabel}`,
    why: `Trecho que faltava: da borda oposta de ${label} ${op.order} até o canto seguinte da ${hostLabel}. Início + vão + este trecho = comprimento da parede. Não invente — meça.`,
    how: `Da borda oposta de ${label} ${op.order} até o canto ${other}, olhando a mesma parede de frente pelo interior.`,
    toolTip: 'Trena ao longo da parede: batente/vão → canto oposto. 3 leituras.',
    unit: 'mm',
    required: true,
    image: 'assets/guide/opening_end_offset.svg',
  };
  const dimSteps = /** @type {import('./guide.js').GuideStep[]} */ (
    /** @type {unknown} */ (
      buildDimStepsForInstance(op.typeId, op.order, (dimKey) => op.dimMeasureIds[dimKey], {
        excludeDimKeys: positionDimKeysFor(op.typeId),
      })
        .map(({ dimKey, step }) => ({ ...step, guidanceKey: `element/${op.typeId}/${dimKey}` }))
        .filter((st) => typeof st.id === 'string' && st.id)
    )
  );
  if (op.typeId === 'window') {
    const sill = dimSteps.find((step) => step.id === op.dimMeasureIds.sill_height);
    if (sill) sill.title = `Janela ${op.order} — piso até a base do vão (topo do peitoril)`;
  }
  dimSteps.push(
    ...hostedExtraSteps(op),
    ...wallPositionSteps(label + ' ' + op.order, op.position3d, { object: op.typeId }),
    ...sinkAssemblySteps(op)
  );
  return op.endOffsetMeasureId
    ? [offsetStep, endOffsetStep, ...dimSteps]
    : [offsetStep, ...dimSteps];
}

/** Pé-direito padrão do ambiente — sempre ativo em modo pro, não ligado a nenhuma parede específica (fallback de resolveWallHeightMm). */
export const PRO_GLOBAL_CEILING_HEIGHT_ID = 'pro_ceiling_height_default';

/**
 * Posição de um measureId dentro do item da sequência a que pertence — ex.
 * "campo 2 de 3" numa abertura (offset → largura → altura). Puro, derivado
 * só de session.proSequence (não depende de proActiveCreationQueue, que só
 * guarda o RESTANTE da fila, não o total original) — usado pra dar um
 * contador com sentido no lugar de "ponto N de M" do catálogo estático, que
 * não existe em modo pro (achado P0-4 da auditoria de UX).
 * @param {import('./session.js').Session} session
 * @param {string} stepId
 * @returns {{ itemLabel: string, index: number, total: number } | null}
 */
export function proFieldPositionForStep(session, stepId) {
  const sequence = sequenceOf(session);
  if (stepId === PRO_GLOBAL_CEILING_HEIGHT_ID) {
    return { itemLabel: 'Pé-direito padrão do ambiente', index: 1, total: 1 };
  }
  for (const item of sequence) {
    if (item.kind === 'wall') {
      if (item.lengthMeasureId === stepId) {
        return { itemLabel: `Parede ${item.order}`, index: 1, total: 1 };
      }
      if (item.heightMeasureId === stepId) {
        return { itemLabel: `Parede ${item.order} — pé-direito próprio`, index: 1, total: 1 };
      }
      if (item.ceilingDrop) {
        const order = wallDetailMeasureIds(item, 'ceilingDrop');
        const idx = order.indexOf(stepId);
        if (idx >= 0) {
          return {
            itemLabel: `Parede ${item.order} — rebaixo de teto`,
            index: idx + 1,
            total: order.length,
          };
        }
      }
      if (item.plumb) {
        const order = [item.plumb.deltaMeasureId, item.plumb.heightMeasureId];
        const idx = order.indexOf(stepId);
        if (idx >= 0) {
          return {
            itemLabel: `Parede ${item.order} — desaprumo`,
            index: idx + 1,
            total: order.length,
          };
        }
      }
      if (item.baseboard) {
        const order = wallDetailMeasureIds(item, 'baseboard');
        const idx = order.indexOf(stepId);
        if (idx >= 0) {
          return {
            itemLabel: `Parede ${item.order} — rodapé`,
            index: idx + 1,
            total: order.length,
          };
        }
      }
    } else {
      const order = openingMeasureQueue(item);
      const idx = order.indexOf(stepId);
      if (idx >= 0) {
        const label = OPENING_LABEL[item.typeId] || item.typeId;
        const host = sequence.find(
          (candidate) => candidate.kind === 'wall' && candidate.id === item.hostWallId
        );
        return {
          itemLabel: host
            ? `Parede ${host.order} — ${label} ${item.order}`
            : `${label} ${item.order}`,
          index: idx + 1,
          total: order.length,
        };
      }
    }
  }
  return null;
}

/** @returns {import('./guide.js').GuideStep[]} */
function proGlobalSteps() {
  return [
    {
      id: PRO_GLOBAL_CEILING_HEIGHT_ID,
      guidanceKey: 'pro/room/ceiling-height',
      section: 'B. Alturas',
      kind: 'measure',
      title: 'Pé-direito padrão do ambiente',
      why: 'Usado em toda parede que não tiver um pé-direito próprio marcado — evita medir altura em toda parede quando o teto é uniforme. O mínimo dos 3 pontos é o que o piso–teto precisa caber.',
      how: 'Do NPA (piso acabado) até o teto alto, antes do rebaixo de gesso, em 3 pontos distintos da corrida de armários: um extremo, o meio da área de trabalho, o outro extremo. Não meça o mesmo lugar 3 vezes.',
      toolTip:
        'D9 Pro vertical. Ponto 1 e 3 nos extremos da corrida; ponto 2 no meio. Variação entre pontos é normal (laje/piso). Só recolete se um valor estiver absurdo (viga, furo).',
      unit: 'mm',
      required: true,
    },
  ];
}

/**
 * GuideStep-shaped objects derivados de session.proSequence (+ o pé-direito
 * padrão global) — o único ponto de funil que faz export/progresso/
 * checklist/auditoria "enxergarem" o Modo Profissional, sem precisar de
 * consciência de modo espalhada por esses módulos (ver
 * js/app/sessionHelpers.js's stepsForSession/measureStepsForSession).
 * @param {import('./session.js').Session} session
 * @returns {import('./guide.js').GuideStep[]}
 */
export function stepsFromProSequence(session) {
  const sequence = sequenceOf(session);
  /** @type {Map<string, ProWallItem>} */
  const wallsById = new Map(
    /** @type {ProWallItem[]} */ (sequence.filter((it) => it.kind === 'wall')).map((w) => [w.id, w])
  );
  const out = [...proGlobalSteps()];
  for (const item of sequence) {
    if (item.kind === 'wall') {
      out.push(wallLengthStep(item));
      for (const cornerStep of cornerLengthSteps(item)) out.push(cornerStep);
      if (item.heightMeasureId) out.push(wallHeightStep(item));
      if (item.ceilingDrop)
        out.push(
          ...ceilingDropSteps(item),
          ...wallPositionSteps('Rebaixo Parede ' + item.order, item.ceilingDrop.position3d, {
            object: 'ceiling_drop',
          })
        );
      if (item.plumb) out.push(...plumbSteps(item));
      if (item.baseboard)
        out.push(
          ...baseboardSteps(item),
          ...wallPositionSteps('Rodapé Parede ' + item.order, item.baseboard.position3d, {
            object: 'baseboard',
          })
        );
    } else if (item.kind === 'opening') {
      out.push(...openingSteps(item, wallsById.get(item.hostWallId)));
    }
  }
  return out;
}

/**
 * Origem de uma cota de envelope (NT-IA-001): medida local na face,
 * herdada do padrão do espaço, ou incompleta (variação declarada sem
 * leitura). Não inventa mm.
 * @typedef {'local'|'inherited'|'incomplete'} EnvelopeOrigin
 * @typedef {{
 *   valueMm: number|null,
 *   origin: EnvelopeOrigin,
 *   measureId: string|null,
 * }} EnvelopeResolution
 */

/**
 * Pé-direito da face. Se a parede tem `heightMeasureId` (variação
 * declarada), só vale a leitura local — ausente ⇒ incompleto, nunca o
 * padrão do espaço em silêncio. Sem variação declarada, herda
 * `pro_ceiling_height_default`.
 * @param {import('./session.js').Session|null|undefined} session
 * @param {ProWallItem|null|undefined} wall
 * @param {{ conservative?: boolean }} [opts]
 * @returns {EnvelopeResolution}
 */
export function resolveFaceHeight(session, wall, opts = {}) {
  const readHeight = opts.conservative ? resolveMinMm : resolveMm;
  if (wall && typeof wall.heightMeasureId === 'string' && wall.heightMeasureId) {
    const local = readHeight(session, wall.heightMeasureId);
    if (local != null) {
      return { valueMm: local, origin: 'local', measureId: wall.heightMeasureId };
    }
    return { valueMm: null, origin: 'incomplete', measureId: wall.heightMeasureId };
  }
  const inherited = readHeight(session, PRO_GLOBAL_CEILING_HEIGHT_ID);
  if (inherited != null) {
    return {
      valueMm: inherited,
      origin: 'inherited',
      measureId: PRO_GLOBAL_CEILING_HEIGHT_ID,
    };
  }
  return { valueMm: null, origin: 'incomplete', measureId: PRO_GLOBAL_CEILING_HEIGHT_ID };
}

/**
 * Queda de forro na face. `ceilingDrop` ligado = variação declarada: sem
 * profundidade medida ⇒ incompleto (não usa `ceiling_drop_N_*` do cômodo).
 * Sem rebaixo local, origem inherited e valor null (teto contínuo).
 * @param {import('./session.js').Session|null|undefined} session
 * @param {ProWallItem|null|undefined} wall
 * @param {{ conservative?: boolean }} [opts]
 * @returns {EnvelopeResolution}
 */
export function resolveFaceDrop(session, wall, opts = {}) {
  const drop = wall?.ceilingDrop;
  if (!drop || typeof drop.depthMeasureId !== 'string' || !drop.depthMeasureId) {
    return { valueMm: null, origin: 'inherited', measureId: null };
  }
  const readDrop = opts.conservative ? resolveMaxMm : resolveMm;
  const local = readDrop(session, drop.depthMeasureId);
  if (local != null) {
    return { valueMm: local, origin: 'local', measureId: drop.depthMeasureId };
  }
  return { valueMm: null, origin: 'incomplete', measureId: drop.depthMeasureId };
}

/**
 * Resolve o pé-direito efetivo de uma parede para desenho/resumo.
 * Respeita variação declarada: se a face pediu altura própria e ela está
 * vazia, devolve null em vez de copiar o padrão do espaço.
 * @param {import('./session.js').Session} session
 * @param {ProWallItem} wall
 * @returns {number|null}
 */
export function resolveWallHeightMm(session, wall) {
  return resolveFaceHeight(session, wall).valueMm;
}

/**
 * Altura livre da face (NT-IA-002 §3.1):
 * altura da face − queda da face.
 * Altura da face = própria se declarada; senão o padrão do espaço.
 * Se altura ou queda estiver declarada e vazia ⇒ incompleto (A3: não
 * devolver o padrão cru para a intervenção).
 *
 * @typedef {EnvelopeResolution & { heightMm: number|null, dropMm: number }} FaceFreeHeight
 * @param {import('./session.js').Session|null|undefined} session
 * @param {ProWallItem|null|undefined} wall
 * @param {{ conservative?: boolean }} [opts]
 * @returns {FaceFreeHeight}
 */
export function resolveFaceFreeHeight(session, wall, opts = {}) {
  const height = resolveFaceHeight(session, wall, opts);
  const drop = resolveFaceDrop(session, wall, opts);
  if (height.origin === 'incomplete') {
    return {
      valueMm: null,
      origin: 'incomplete',
      measureId: height.measureId,
      heightMm: null,
      dropMm: drop.origin === 'local' && drop.valueMm != null ? drop.valueMm : 0,
    };
  }
  if (drop.origin === 'incomplete') {
    return {
      valueMm: null,
      origin: 'incomplete',
      measureId: drop.measureId,
      heightMm: height.valueMm,
      dropMm: 0,
    };
  }
  const heightMm = height.valueMm;
  const dropMm = drop.valueMm ?? 0;
  if (heightMm == null) {
    return {
      valueMm: null,
      origin: 'incomplete',
      measureId: height.measureId,
      heightMm: null,
      dropMm,
    };
  }
  const origin = height.origin === 'local' || drop.origin === 'local' ? 'local' : 'inherited';
  return {
    valueMm: heightMm - dropMm,
    origin,
    measureId: height.measureId,
    heightMm,
    dropMm,
  };
}

/**
 * Rótulo de origem da cota (NT-IA-002 §3.2) para a UI de revisão.
 * @param {EnvelopeOrigin} origin
 * @returns {string}
 */
export function formatEnvelopeOrigin(origin) {
  if (origin === 'local') return 'medida da face';
  if (origin === 'incomplete') return 'incompleto';
  return 'padrão do espaço';
}

/**
 * @param {Record<string, unknown>|null|undefined} raw
 * @param {string[]} keys
 * @returns {Record<string,string>|null}
 */
function normalizeSubMeasureGroup(raw, keys) {
  if (!raw || typeof raw !== 'object') return null;
  const ok = keys.every((k) => typeof raw[k] === 'string');
  if (!ok) return null;
  /** @type {Record<string,string>} */
  const out = {};
  for (const k of keys) out[k] = /** @type {string} */ (raw[k]);
  return out;
}

/** @param {Record<string, unknown>} raw @param {number} order */
function normalizeCeilingDropGroup(raw, order) {
  const group = normalizeSubMeasureGroup(raw, ['startMeasureId', 'endMeasureId', 'depthMeasureId']);
  return group
    ? {
        ...group,
        horizontalOrigin: raw.horizontalOrigin === 'right' ? 'right' : 'left',
        position3d: normalizeWallPosition(raw.position3d),
        projectionMeasureId:
          typeof raw.projectionMeasureId === 'string' && raw.projectionMeasureId
            ? raw.projectionMeasureId
            : `pro_wall_${order}_ceiling_drop_projection`,
        undersideCornerMeasureIds: storedUndersideCornerIds(
          /** @type {ProWallItem['ceilingDrop']} */ ({
            undersideCornerMeasureIds: raw.undersideCornerMeasureIds,
          }),
          order
        ),
      }
    : null;
}

/**
 * True se a sequência crua tiver parede com `id` ou `order` repetidos.
 * @param {unknown} raw
 */
export function proSequenceHasDuplicateWalls(raw) {
  if (!Array.isArray(raw)) return false;
  const ids = new Set();
  const orders = new Set();
  for (const it of raw) {
    if (!it || typeof it !== 'object') continue;
    const rec = /** @type {Record<string, unknown>} */ (it);
    if (rec.kind !== 'wall') continue;
    if (typeof rec.id === 'string') {
      if (ids.has(rec.id)) return true;
      ids.add(rec.id);
    }
    if (Number.isFinite(rec.order)) {
      if (orders.has(rec.order)) return true;
      orders.add(rec.order);
    }
  }
  return false;
}

/**
 * @param {string} typeId
 * @param {number} order
 * @param {unknown} raw
 * @returns {Record<string, string>}
 */
function plateDimsForTechnical(typeId, order, raw) {
  const dims =
    raw && typeof raw === 'object' ? { .../** @type {Record<string, string>} */ (raw) } : {};
  if (!WALL_TECHNICAL_TYPES[typeId]) return dims;
  for (const key of ['width', 'height', 'depth']) {
    if (typeof dims[key] !== 'string' || !dims[key]) dims[key] = `pro_${typeId}_${order}_${key}`;
  }
  return dims;
}

function normalizeCornerLengths(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const rec = /** @type {Record<string, unknown>} */ (raw);
  const angle = cornerAngleFromLengths(
    /** @type {number} */ (rec.oaMm),
    /** @type {number} */ (rec.obMm),
    /** @type {number} */ (rec.abMm)
  );
  if (!angle.ok) return null;
  return {
    oaMm: angle.oaMm,
    obMm: angle.obMm,
    abMm: angle.abMm,
    degrees: angle.degrees,
    shortcut: rec.shortcut === '3-4-5' ? '3-4-5' : null,
  };
}

/**
 * Sanitiza session.proSequence restaurado de storage: descarta itens com
 * forma inválida em vez de deixar dado corrompido quebrar o motor
 * geométrico mais tarde (mesmo espírito de normalizeSessionSlopes/
 * normalizePlanningZones — auditoria/hidratação sempre corrige em vez de
 * confiar cegamente no que veio do storage). Dedup de `id`/`order` de
 * parede (X15) — não apaga medidas.
 * @param {unknown} raw
 * @returns {ProSequenceItem[]}
 */
const SAFE_PRO_ENTITY_ID = /^[A-Za-z0-9_.:-]{1,120}$/;

function sanitizeProEntityId(raw, fallback) {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (
    !SAFE_PRO_ENTITY_ID.test(trimmed) ||
    trimmed === '__proto__' ||
    trimmed === 'constructor' ||
    trimmed === 'prototype'
  ) {
    return fallback;
  }
  return trimmed;
}

export function normalizeProSequence(raw) {
  if (!Array.isArray(raw)) return [];
  /** @type {ProSequenceItem[]} */
  const out = [];
  const seenWallIds = new Set();
  const seenWallOrders = new Set();
  const seenOpeningIds = new Set();
  const wallIdMap = new Map();
  let dupSeq = 1;
  let dupOpenSeq = 1;
  for (const it of raw) {
    if (!it || typeof it !== 'object') continue;
    const rec = /** @type {Record<string, unknown>} */ (it);
    if (rec.kind === 'wall' && typeof rec.id === 'string' && Number.isFinite(rec.order)) {
      let order = /** @type {number} */ (rec.order);
      if (seenWallOrders.has(order)) {
        order = Math.max(0, ...seenWallOrders) + 1;
      }
      seenWallOrders.add(order);
      let id = sanitizeProEntityId(rec.id, `prow_${order}`);
      if (seenWallIds.has(id)) {
        while (seenWallIds.has(`prow_dup_${dupSeq}`)) dupSeq += 1;
        id = `prow_dup_${dupSeq}`;
        dupSeq += 1;
      }
      seenWallIds.add(id);
      if (!wallIdMap.has(rec.id)) wallIdMap.set(rec.id, id);
      out.push({
        kind: 'wall',
        id,
        order,
        lengthMeasureId: sanitizeProEntityId(rec.lengthMeasureId, `pro_wall_${order}_length`),
        turnDeg: Number.isFinite(rec.turnDeg)
          ? Math.min(180, Math.max(0, /** @type {number} */ (rec.turnDeg)))
          : 90,
        turnDirection: rec.turnDirection === 'right' ? 'right' : 'left',
        heightMeasureId:
          typeof rec.heightMeasureId === 'string' && SAFE_PRO_ENTITY_ID.test(rec.heightMeasureId)
            ? rec.heightMeasureId
            : null,
        ceilingDrop: /** @type {ProWallItem['ceilingDrop']} */ (
          normalizeCeilingDropGroup(/** @type {Record<string,unknown>} */ (rec.ceilingDrop), order)
        ),
        plumb: /** @type {ProWallItem['plumb']} */ (
          normalizeSubMeasureGroup(/** @type {Record<string,unknown>} */ (rec.plumb), [
            'deltaMeasureId',
            'heightMeasureId',
          ])
        ),
        baseboard: /** @type {ProWallItem['baseboard']} */ (normalizeBaseboardGroup(rec.baseboard)),
        sectorId:
          typeof rec.sectorId === 'string' && SAFE_PRO_ENTITY_ID.test(rec.sectorId.trim())
            ? rec.sectorId.trim()
            : null,
        segments: Array.isArray(rec.segments)
          ? /** @type {import('./spatialLayout.js').WallSegment[]} */ (rec.segments)
          : [],
        ...(normalizeCornerLengths(rec.cornerLengths)
          ? { cornerLengths: normalizeCornerLengths(rec.cornerLengths) }
          : {}),
      });
    } else if (
      rec.kind === 'opening' &&
      typeof rec.id === 'string' &&
      typeof rec.typeId === 'string' &&
      PRO_OPENING_TYPE_IDS.includes(rec.typeId) &&
      typeof rec.hostWallId === 'string'
    ) {
      const order = Number.isFinite(rec.order) ? /** @type {number} */ (rec.order) : 1;
      const typeId = rec.typeId;
      const hostWallId =
        wallIdMap.get(rec.hostWallId) || sanitizeProEntityId(rec.hostWallId, 'prow_1');
      let openId = sanitizeProEntityId(rec.id, `proo_${typeId}_${order}`);
      if (seenOpeningIds.has(openId)) {
        while (seenOpeningIds.has(`proo_dup_${dupOpenSeq}`)) dupOpenSeq += 1;
        openId = `proo_dup_${dupOpenSeq}`;
        dupOpenSeq += 1;
      }
      seenOpeningIds.add(openId);
      out.push({
        kind: 'opening',
        id: openId,
        typeId: /** @type {ProOpeningItem['typeId']} */ (typeId),
        order,
        hostWallId,
        horizontalOrigin: rec.horizontalOrigin === 'right' ? 'right' : 'left',
        offsetMeasureId: sanitizeProEntityId(rec.offsetMeasureId, `pro_${typeId}_${order}_offset`),
        endOffsetMeasureId: sanitizeProEntityId(
          rec.endOffsetMeasureId,
          `pro_${typeId}_${order}_end_offset`
        ),
        dimMeasureIds: plateDimsForTechnical(typeId, order, rec.dimMeasureIds),
        position3d: normalizeWallPosition(rec.position3d),
        ...(WALL_TECHNICAL_TYPES[typeId]?.point
          ? {
              serviceType: normalizeServiceType(
                typeof rec.serviceType === 'string' ? rec.serviceType : ''
              ),
            }
          : {}),
        ...(typeId === 'sink' && rec.sinkAssembly
          ? { sinkAssembly: normalizeSinkAssembly(rec.sinkAssembly, openId) }
          : {}),
      });
    }
  }
  return out;
}

/** @param {unknown} raw */
function normalizeBaseboardGroup(raw) {
  const rec = /** @type {Record<string, unknown>|null} */ (raw);
  const base = normalizeSubMeasureGroup(rec, ['heightMeasureId', 'thicknessMeasureId']);
  if (!base) return null;
  for (const key of ['startMeasureId', 'endMeasureId']) {
    if (typeof rec?.[key] === 'string' && rec[key].trim()) base[key] = rec[key].trim();
  }
  return base
    ? {
        ...base,
        horizontalOrigin: /** @type {'left'|'right'} */ (
          rec?.horizontalOrigin === 'right' ? 'right' : 'left'
        ),
        position3d: normalizeWallPosition(rec?.position3d),
      }
    : base;
}

/** @param {ProOpeningItem} op @returns {import('./guide.js').GuideStep[]} */
function technicalSizeSteps(op) {
  const isPoint = Boolean(WALL_TECHNICAL_TYPES[op.typeId]?.point);
  return ['width', 'height', 'depth']
    .filter((key) => op.dimMeasureIds[key])
    .map((key) => ({
      id: op.dimMeasureIds[key],
      guidanceKey: `pro/${op.typeId}/${key}`,
      section: 'A. Dimensões do elemento',
      kind: 'measure',
      unit: 'mm',
      required: !isPoint,
      ...(isPoint
        ? {
            countsInProgress: false,
            emptyIsAttention: false,
            collectionTier: 'bonus',
            resolvedRequirement: 'bonus',
          }
        : {}),
      title:
        (OPENING_LABEL[op.typeId] || op.typeId) +
        ' ' +
        op.order +
        ' — ' +
        { width: 'largura da peça', height: 'altura da peça', depth: 'profundidade da peça' }[key],
      why: 'Tamanho físico do elemento; sua posição na parede é medida separadamente. Não informe distância ao piso ou ao canto aqui.',
      how:
        key === 'width'
          ? 'De uma borda lateral à outra.'
          : key === 'height'
            ? 'Da base ao topo da própria peça.'
            : 'Da face traseira à face frontal da própria peça, perpendicularmente à parede.',
      toolTip: '3 leituras da mesma dimensão.',
    }));
}

/** @param {import('./session.js').Session} session @param {string} itemId @param {string|null} detail */
export function findPositionSubject(session, itemId, detail = null) {
  const item = sequenceOf(session).find((it) => it.id === itemId);
  if (!item) return null;
  if (item.kind === 'opening' && !detail)
    return {
      item,
      subject: item,
      wall: sequenceOf(session).find((it) => it.kind === 'wall' && it.id === item.hostWallId),
      label: (OPENING_LABEL[item.typeId] || item.typeId) + ' ' + item.order,
      prefix: 'pro_' + item.typeId + '_' + item.order,
    };
  if (item.kind === 'wall' && (detail === 'ceilingDrop' || detail === 'baseboard') && item[detail])
    return {
      item,
      subject: item[detail],
      wall: item,
      label: (detail === 'ceilingDrop' ? 'Rebaixo' : 'Rodapé') + ' Parede ' + item.order,
      prefix:
        'pro_wall_' + item.order + '_' + (detail === 'ceilingDrop' ? 'ceiling_drop' : 'baseboard'),
    };
  return null;
}
/** @param {import('./session.js').Session} session @param {string} measureId */
export function findPositionMeasure(session, measureId) {
  for (const item of sequenceOf(session))
    for (const detail of item.kind === 'wall' ? ['ceilingDrop', 'baseboard'] : [null]) {
      const found = findPositionSubject(session, item.id, detail);
      if (!found?.subject.position3d) continue;
      const position = found.subject.position3d;
      const axis = POSITION_AXIS_ORDER.find((axis) => position[axis].measureId === measureId);
      if (axis) return { ...found, detail, axis, config: found.subject.position3d[axis] };
    }
  return null;
}
/** @param {import('./session.js').Session} session @param {string} itemId @param {string|null} detail
 * @param {import('./wallPosition.js').PositionAxis|null} axis @param {{reference:string,anchor:'min'|'center'|'max'}|null} config */
export function configureProPosition(session, itemId, detail = null, axis = null, config = null) {
  const found = findPositionSubject(session, itemId, detail);
  if (!found) return { ok: false, session, ids: [] };
  const previous = found.subject.position3d;
  let position =
    previous ||
    createWallPosition(
      found.prefix,
      found.item.kind === 'opening' && Boolean(WALL_TECHNICAL_TYPES[found.item.typeId]?.point)
    );
  if (axis && !POSITION_AXIS_ORDER.includes(axis)) return { ok: false, session, ids: [] };
  if (!previous && detail === 'ceilingDrop')
    position = { ...position, y: { ...position.y, reference: 'ceiling', anchor: 'max' } };
  if (axis && config) {
    if (
      !Object.hasOwn(POSITION_REFERENCES[axis], config.reference) ||
      !Object.hasOwn(POSITION_ANCHORS[axis], config.anchor)
    )
      return { ok: false, session, ids: [] };
    if (position[axis].reference !== config.reference || position[axis].anchor !== config.anchor) {
      session = {
        ...stripMeasureIds(session, [position[axis].measureId]),
        currentStepId: session.currentStepId,
      };
      position = {
        ...position,
        ...(axis === 'x' ? { referenceMigrated: false } : {}),
        [axis]: { ...position[axis], ...config },
      };
    }
  }
  const proSequence = sequenceOf(session).map((item) =>
    item.id !== itemId
      ? item
      : detail
        ? { ...item, [detail]: { ...found.subject, position3d: position } }
        : { ...item, position3d: position }
  );
  return {
    ok: true,
    session: invalidateWholePro({ ...session, proSequence }),
    ids: axis ? [position[axis].measureId] : wallPositionIds(position),
  };
}

/** @param {import('./session.js').Session} session @param {string} itemId */
export function enableProElementSize(session, itemId) {
  const item = sequenceOf(session).find((it) => it.kind === 'opening' && it.id === itemId);
  if (!item || item.kind !== 'opening') return { ok: false, session, ids: [] };
  const keys = WALL_TECHNICAL_TYPES[item.typeId]
    ? ['width', 'height', 'depth']
    : [item.dimMeasureIds.depth ? 'depth' : 'body_depth'];
  const dims = { ...item.dimMeasureIds };
  let changed = false;
  for (const key of keys)
    if (!dims[key]) {
      dims[key] = 'pro_' + item.typeId + '_' + item.order + '_' + key;
      changed = true;
    }
  const next = {
    ...session,
    proSequence: sequenceOf(session).map((it) =>
      it.id === itemId ? { ...item, dimMeasureIds: dims } : it
    ),
  };
  return {
    ok: true,
    session: changed ? invalidateWholePro(next) : next,
    ids: keys.map((key) => dims[key]),
  };
}

/** Additional dimensions specific to the positioned professional elements.
 * @param {ProOpeningItem} op
 * @returns {import('./guide.js').GuideStep[]}
 */
function hostedExtraSteps(op) {
  const definitions = [
    {
      key: 'body_depth',
      title: 'profundidade física da peça',
      how: 'Da face traseira até a face frontal da própria peça, perpendicularmente à parede. Não inclua a distância entre parede e peça.',
    },
    {
      key: 'body_height',
      title: 'altura do corpo da cuba',
      how: 'Da borda superior da pia até a parte inferior do corpo da cuba. Não inclua sifão ou tubulação. Esta medida define o contorno frontal; profundidade interna é outra medida.',
    },
    {
      key: 'slab_thickness',
      title: 'espessura do tampo',
      how: 'Da face superior até a face inferior do tampo. Não inclua armário, saia ou rodabanca.',
    },
    {
      key: 'top_gap',
      title: 'topo do vão até o teto / gesso — conferência',
      how: 'Do topo do vão da janela até o teto acabado acima dele. Havendo rebaixo sobre o vão, meça até a face inferior do gesso na parte mais baixa. Use o mesmo piso de referência do peitoril. Esta leitura confere a distância calculada e não a substitui.',
    },
  ];
  return definitions
    .filter((d) => op.dimMeasureIds[d.key])
    .map((d) => ({
      id: op.dimMeasureIds[d.key],
      guidanceKey: `element/${op.typeId}/${d.key}`,
      kind: 'measure',
      section: 'B. Elevação da parede',
      title: `${OPENING_LABEL[op.typeId]} ${op.order} — ${d.title}`,
      why: 'Posiciona o elemento na elevação e permite conferir a coleta.',
      how: d.how,
      toolTip: 'Trena ou laser; registre a medida real em milímetros.',
      unit: 'mm',
      required: false,
    }));
}

/** Enable a separate, measured check without adding work to every window.
 * @param {import('./session.js').Session} session
 * @param {string} openingId
 */
export function enableWindowTopGap(session, openingId) {
  const item = sequenceOf(session).find(
    (it) => it.kind === 'opening' && it.id === openingId && it.typeId === 'window'
  );
  if (!item || item.kind !== 'opening') return { session, measureId: null };
  const measureId = item.dimMeasureIds.top_gap || `pro_window_${item.order}_top_gap`;
  const changed = item.dimMeasureIds.top_gap !== measureId;
  const next = {
    ...session,
    proSequence: sequenceOf(session).map((it) =>
      it.id === item.id
        ? { ...item, dimMeasureIds: { ...item.dimMeasureIds, top_gap: measureId } }
        : it
    ),
  };
  return {
    session: changed ? invalidateWholePro(next) : next,
    measureId,
  };
}

/** Remaining numeric fields in an element; notes and explicit N/A do not block resuming.
 * @param {import('./session.js').Session} session
 * @param {string} itemId
 * @returns {string[]}
 */
export function pendingOpeningMeasureIds(session, itemId) {
  const item = sequenceOf(session).find((it) => it.kind === 'opening' && it.id === itemId);
  if (!item || item.kind !== 'opening') return [];
  const measureIds = new Set(
    stepsFromProSequence(session)
      .filter((step) => step.kind === 'measure')
      .map((step) => step.id)
  );
  return openingMeasureQueue(item).filter((id) => {
    const entry = session.measures[id];
    return (
      measureIds.has(id) &&
      !entry?.notApplicable &&
      entry?.status !== 'absent' &&
      resolveMm(session, id) == null
    );
  });
}

/** Explicit user correction of an imported route reference, retaining the measured values.
 * @param {import('./session.js').Session} session @param {string} itemId @param {string|null} [detail] */
export function adoptFrontLeftReading(session, itemId, detail = null) {
  const found = findPositionSubject(session, itemId, detail);
  const p = found?.subject.position3d;
  if (!found || !p?.referenceMigrated || p.x.reference !== 'end') return { ok: false, session };
  const position3d = {
    ...p,
    referenceMigrated: false,
    x: {
      ...p.x,
      reference: 'start',
      anchor: /** @type {'min'|'center'|'max'} */ (
        p.x.anchor === 'max' ? 'min' : p.x.anchor === 'min' ? 'max' : 'center'
      ),
    },
  };
  return {
    ok: true,
    session: invalidateWholePro({
      ...session,
      proSequence: sequenceOf(session).map((it) =>
        it.id !== itemId
          ? it
          : detail
            ? { ...it, [detail]: { ...found.subject, position3d } }
            : { ...it, position3d }
      ),
    }),
  };
}

/** Resolve the owning wall from the selected measure, never from the last wall in the route.
 * @param {import('./session.js').Session} session
 * @param {string|null|undefined} measureId
 * @returns {ProWallItem|null}
 */
export function proWallForMeasure(session, measureId) {
  if (!measureId) return null;
  const sequence = sequenceOf(session);
  for (const item of sequence) {
    if (item.kind === 'wall') {
      const ids = [
        item.lengthMeasureId,
        ...[
          ...wallDetailMeasureIds(item, 'height'),
          ...wallDetailMeasureIds(item, 'ceilingDrop'),
          ...wallDetailMeasureIds(item, 'baseboard'),
          ...wallDetailMeasureIds(item, 'plumb'),
        ],
      ];
      if (ids.includes(measureId)) return item;
    } else if (openingMeasureQueue(item).includes(measureId)) {
      const wall = sequence.find((w) => w.kind === 'wall' && w.id === item.hostWallId);
      return wall?.kind === 'wall' ? wall : null;
    }
  }
  return null;
}
