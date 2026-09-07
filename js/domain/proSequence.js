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
 *   ceilingDrop: null | { startMeasureId: string, endMeasureId: string, depthMeasureId: string },
 *   plumb: null | { deltaMeasureId: string, heightMeasureId: string },
 *   sectorId?: string|null,
 *   segments?: import('./spatialLayout.js').WallSegment[],
 * }} ProWallItem
 *
 * @typedef {{
 *   kind: 'opening',
 *   id: string,
 *   typeId: 'door'|'window'|'niche'|'curtain',
 *   order: number,
 *   hostWallId: string,
 *   offsetMeasureId: string,
 *   dimMeasureIds: Record<string, string>,
 * }} ProOpeningItem
 *
 * @typedef {ProWallItem|ProOpeningItem} ProSequenceItem
 */

import { buildDimStepsForInstance } from './elementCatalog.js';
import { headingVector } from './floorPlanLayout.js';

/**
 * Tipos de abertura suportados no Modo Profissional — todos hospedados numa
 * única parede + deslocamento lateral a partir do início dela. Pilar fica de
 * fora de propósito: seu posicionamento nativo no catálogo é por distância a
 * DUAS paredes (to_wall_a/to_wall_b), não se encaixa no modelo de 1
 * parede-anfitriã — é tratado como elemento solto (só planta, sem elevação).
 * @type {string[]}
 */
export const PRO_OPENING_TYPE_IDS = ['door', 'window', 'niche', 'curtain'];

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

/**
 * Acrescenta uma nova parede ao final da sequência. Giro padrão: 90° à
 * esquerda — bate com a convenção anti-horária desde a entrada já usada no
 * resto do app, então o caso comum (ambiente retangular) não pede nenhum
 * toque extra além de confirmar o chip.
 * @param {import('./session.js').Session} session
 * @returns {{ session: import('./session.js').Session, item: ProWallItem }}
 */
export function addProWall(session) {
  const sequence = sequenceOf(session);
  const order = nextWallOrder(sequence);
  /** @type {ProWallItem} */
  const item = {
    kind: 'wall',
    id: `prow_${order}`,
    order,
    lengthMeasureId: `pro_wall_${order}_length`,
    turnDeg: 90,
    turnDirection: 'left',
    heightMeasureId: null,
    ceilingDrop: null,
    plumb: null,
    sectorId: null,
    segments: [],
  };
  return {
    session: {
      ...session,
      proSequence: [...sequence, item],
      proSequenceRemovedIds: withoutRemovedId(session, item.id),
      proSequenceClosed: false,
      proSequenceOpen: false,
    },
    item,
  };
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
  /** @type {ProOpeningItem} */
  const item = {
    kind: 'opening',
    id: `proo_${typeId}_${order}`,
    typeId: /** @type {ProOpeningItem['typeId']} */ (typeId),
    order,
    hostWallId,
    offsetMeasureId: `pro_${typeId}_${order}_offset`,
    dimMeasureIds,
  };
  return {
    ok: true,
    session: {
      ...session,
      proSequence: [...sequence, item],
      proSequenceRemovedIds: withoutRemovedId(session, item.id),
    },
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
      item.plumb?.deltaMeasureId,
      item.plumb?.heightMeasureId,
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
  return [item.offsetMeasureId, ...Object.values(item.dimMeasureIds)];
}

/**
 * Desfaz só o ÚLTIMO item da sequência — inserção é sempre por append, então
 * não há cascata de renumeração a resolver (mesmo raciocínio de
 * profiles.js's STRUCTURAL_COUNT_KEYS: mudar contagem no meio da coleta
 * reabriria a numeração inteira). Não precisa checar aberturas órfãs: uma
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
  const removedIds = Array.isArray(session.proSequenceRemovedIds)
    ? session.proSequenceRemovedIds
    : [];
  const nextSession = {
    ...session,
    proSequence: sequence.slice(0, -1),
    proSequenceRemovedIds: removedIds.includes(last.id) ? removedIds : [...removedIds, last.id],
    measures,
    currentStepId:
      session.currentStepId != null && staleIds.has(session.currentStepId)
        ? null
        : session.currentStepId,
    ...(last.kind === 'wall' ? { proSequenceClosed: false, proSequenceOpen: false } : null),
  };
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
  const clamped = Math.min(359, Math.max(1, Number(interiorAngleDeg) || 180));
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
  return {
    ...session,
    proSequence: sequence.map((it) =>
      it.kind === 'wall' && it.id === wallItemId ? { ...it, turnDeg: deg, turnDirection: dir } : it
    ),
  };
}

/**
 * Liga/desliga um sub-detalhe opcional de uma parede (pé-direito próprio ≠
 * do padrão do ambiente, rebaixo de teto local, desaprumo) — só aloca/libera
 * o(s) measureId(s) correspondente(s); a entrada em session.measures nasce
 * no primeiro save do formulário reaproveitado, como qualquer outro step.
 * @param {import('./session.js').Session} session
 * @param {string} wallItemId
 * @param {'height'|'ceilingDrop'|'plumb'} detail
 * @param {boolean} enabled
 * @returns {import('./session.js').Session}
 */
export function toggleProWallDetail(session, wallItemId, detail, enabled) {
  const sequence = sequenceOf(session);
  return {
    ...session,
    proSequence: sequence.map((it) => {
      if (it.kind !== 'wall' || it.id !== wallItemId) return it;
      if (detail === 'height') {
        return { ...it, heightMeasureId: enabled ? `pro_wall_${it.order}_height` : null };
      }
      if (detail === 'ceilingDrop') {
        return {
          ...it,
          ceilingDrop: enabled
            ? {
                startMeasureId: `pro_wall_${it.order}_ceiling_drop_start`,
                endMeasureId: `pro_wall_${it.order}_ceiling_drop_end`,
                depthMeasureId: `pro_wall_${it.order}_ceiling_drop_depth`,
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
      return it;
    }),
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
  return { ...session, proSequenceClosed: true, proSequenceOpen: false };
}

/**
 * Termina o percurso como ambiente aberto (U, L, cozinha integrada à sala):
 * as paredes medidas existem; o vão entre o fim e a entrada NÃO é parede.
 * @param {import('./session.js').Session} session
 * @returns {import('./session.js').Session}
 */
export function finishProSequenceOpen(session) {
  return { ...session, proSequenceOpen: true, proSequenceClosed: false };
}

/**
 * @param {import('./session.js').Session} session
 * @returns {import('./session.js').Session}
 */
export function reopenProSequence(session) {
  return { ...session, proSequenceClosed: false, proSequenceOpen: false };
}

// ---------------------------------------------------------------------------
// Motor geométrico — anda o polígono com os ângulos/sentidos REAIS
// coletados (generaliza floorPlanLayout.js's walkPolygon, que só sabe girar
// 90° fixo numa única reentrância, para deflexão livre por parede e N
// ilimitado — agora tem o dado, angle real, que faltava pra esse solver).
// ---------------------------------------------------------------------------

/**
 * @typedef {{ x: number, y: number }} ProPoint
 * @typedef {{ id: string, order: number, mm: number, from: ProPoint, to: ProPoint, heading: number, midpoint: ProPoint }} ProWallSegment
 * @typedef {{
 *   id: string, typeId: string, hostWallId: string,
 *   offsetMm: number|null, point: ProPoint|null, wallHeading: number,
 *   dimsMm: Record<string, number|null>, warning: string|null,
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
 *   selfIntersections: { aId: string, bId: string }[],
 *   boundsMm: ProBounds,
 *   perimeterMm: number,
 *   areaMm2: number|null,
 *   endPos: ProPoint,
 *   nextHeading: number,
 * }} ProWalkResult
 */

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
  const measure = session?.measures?.[measureId];
  if (!measure) return null;
  const absent = Boolean(measure.notApplicable || measure.status === 'absent');
  if (absent || measure.needsRecollect) return null;
  return measure.asBuiltMm != null && Number.isFinite(measure.asBuiltMm) ? measure.asBuiltMm : null;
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
 * @param {ProWallSegment[]} wallSegments
 * @returns {{ aId: string, bId: string }[]}
 */
export function detectSelfIntersections(wallSegments) {
  /** @type {{ aId: string, bId: string }[]} */
  const out = [];
  for (let i = 0; i < wallSegments.length; i++) {
    for (let j = i + 2; j < wallSegments.length; j++) {
      const a = wallSegments[i];
      const b = wallSegments[j];
      if (segmentsIntersect(a.from, a.to, b.from, b.to)) {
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

  const wallMm = walls.map((w) => resolveMm(session, w.lengthMeasureId));
  let lastResolvedIndex = -1;
  for (let i = 0; i < wallMm.length; i++) {
    if (wallMm[i] != null) lastResolvedIndex = i;
  }

  let heading = 0;
  const start = { x: 0, y: 0 };
  let pos = start;
  /** @type {ProWallSegment[]} */
  const wallSegments = [];
  let missingWallCount = 0;
  let hasInteriorGap = false;
  let perimeterMm = 0;

  for (let i = 0; i < walls.length; i++) {
    const wall = walls[i];
    const mm = wallMm[i];
    if (mm == null) {
      missingWallCount++;
      if (i < lastResolvedIndex) hasInteriorGap = true;
    } else {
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
        midpoint: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 },
      });
      perimeterMm += mm;
      pos = to;
    }
    // Deflexão avançada SEMPRE, mesmo sem leitura de comprimento — o ângulo
    // é dado independente do comprimento e já foi coletado. Pular isto (bug
    // corrigido aqui) fazia toda parede seguinte a um buraco no meio do
    // percurso herdar o heading errado — a prévia saía geometricamente
    // ERRADA, não só incompleta (achado P2-2 da auditoria de UX).
    heading += wall.turnDirection === 'right' ? -wall.turnDeg : wall.turnDeg;
  }

  const closed = Boolean(session?.proSequenceClosed);
  const open = Boolean(session?.proSequenceOpen) && !closed;
  const toleranceMm = Math.max(15, perimeterMm * 0.004);
  const closeGapMm =
    closed && missingWallCount === 0 && wallSegments.length ? distance(pos, start) : null;
  const openGapMm =
    open && missingWallCount === 0 && wallSegments.length ? distance(pos, start) : null;
  const selfIntersections = detectSelfIntersections(wallSegments);

  const points = wallSegments.map((s) => s.from);
  if (wallSegments.length) points.push(wallSegments[wallSegments.length - 1].to);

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
  for (const op of openingItems) {
    const hostSeg = wallSegments.find((s) => s.id === op.hostWallId);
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
    const offsetMm = resolveMm(session, op.offsetMeasureId);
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
    const warning =
      offsetMm < 0
        ? 'Deslocamento negativo — confira a leitura.'
        : offsetMm > hostSeg.mm
          ? `Deslocamento (${Math.round(offsetMm)} mm) maior que a parede-anfitriã (${Math.round(hostSeg.mm)} mm) — confira.`
          : null;
    const clampedMm = Math.min(Math.max(offsetMm, 0), hostSeg.mm);
    const { dx, dy } = headingVector(hostSeg.heading);
    const point = { x: hostSeg.from.x + dx * clampedMm, y: hostSeg.from.y + dy * clampedMm };
    openings.push({
      id: op.id,
      typeId: op.typeId,
      hostWallId: op.hostWallId,
      offsetMm,
      point,
      wallHeading: hostSeg.heading,
      dimsMm,
      warning,
    });
  }

  const boundsMm = computeBounds(points.length ? points : [start]);
  const ok = wallSegments.length > 0;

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
    selfIntersections,
    boundsMm,
    perimeterMm,
    areaMm2,
    endPos: pos,
    nextHeading: heading,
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
  door: 'Porta',
  window: 'Janela',
  niche: 'Nicho',
  curtain: 'Cortina/persiana',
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
export const PRO_MANAGED_MODULE_IDS = ['door', 'window', 'niche', 'curtains', 'wall_plumb'];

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
  return /^pro_wall_\d+_/.test(id) || /^pro_(door|window|niche|curtain)_\d+_/.test(id);
}

/**
 * @param {ProWallItem} wall
 * @returns {import('./guide.js').GuideStep}
 */
function wallLengthStep(wall) {
  return {
    id: wall.lengthMeasureId,
    section: 'A. Planta baixa',
    kind: 'measure',
    title: `Parede ${wall.order} — comprimento`,
    why: `Segmento ${wall.order} do percurso livre (Modo Profissional). O ângulo/sentido de giro até a próxima parede é definido separadamente, na timeline.`,
    how: 'Face a face acabada (Cint) em 3 alturas da mesma parede: NPA/rodapé, bancada (~90 cm) e aéreos (~140–150 cm). Parede fora de prumo e barriga são variação real — o mínimo é o que a corrida precisa caber.',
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
    section: 'B. Alturas',
    kind: 'measure',
    title: `Parede ${wall.order} — pé-direito próprio`,
    why: `Pé-direito específico desta parede, diferente do padrão do ambiente (pé-direito padrão).`,
    how: 'Do NPA até o teto acabado em 3 pontos desta parede (extremos da corrida + meio). Não meça o mesmo lugar 3 vezes. O mínimo é o controlante para piso–teto.',
    toolTip:
      'D9 Pro vertical. Variação entre pontos é normal. Só recolete se um valor estiver absurdo (viga, furo).',
    unit: 'mm',
    required: false,
  };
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
      section: 'B. Alturas',
      kind: 'measure',
      title: `Parede ${wall.order} — rebaixo de teto: início`,
      why: 'Onde o rebaixo (sanca/forro) começa, medido a partir do início desta parede.',
      how: 'Do início da parede (mesmo ponto de referência usado no comprimento) até o início do rebaixo.',
      toolTip: 'Trena ao longo da parede. 3 leituras.',
      unit: 'mm',
      required: false,
    },
    {
      id: cd.endMeasureId,
      section: 'B. Alturas',
      kind: 'measure',
      title: `Parede ${wall.order} — rebaixo de teto: fim`,
      why: 'Onde o rebaixo termina, medido a partir do início desta parede.',
      how: 'Do início da parede até o fim do rebaixo.',
      toolTip: 'Trena ao longo da parede. 3 leituras.',
      unit: 'mm',
      required: false,
    },
    {
      id: cd.depthMeasureId,
      section: 'B. Alturas',
      kind: 'measure',
      title: `Parede ${wall.order} — rebaixo de teto: profundidade`,
      why: 'Quanto o forro/sanca desce em relação ao pé-direito normal desta parede.',
      how: 'Do teto original até a face inferior do rebaixo.',
      toolTip: 'D9 Pro vertical ou trena. 3 leituras.',
      unit: 'mm',
      required: false,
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
  const label = OPENING_LABEL[op.typeId] || op.typeId;
  const hostLabel = hostWall ? `Parede ${hostWall.order}` : 'parede-anfitriã';
  /** @type {import('./guide.js').GuideStep} */
  const offsetStep = {
    id: op.offsetMeasureId,
    section: 'A. Planta baixa',
    kind: 'measure',
    title: `${label} ${op.order} — posição na ${hostLabel}`,
    why: `Distância do início da ${hostLabel} até a borda mais próxima de ${label} ${op.order} — é o que posiciona o elemento na planta gerada.`,
    how: `Do início da ${hostLabel} (mesmo ponto de referência usado para medi-la) até a borda de ${label} ${op.order}, ao longo da parede.`,
    toolTip: 'Trena de 5 m ou D9 Pro, ao longo da parede. 3 leituras.',
    unit: 'mm',
    required: true,
  };
  const dimSteps = /** @type {import('./guide.js').GuideStep[]} */ (
    /** @type {unknown} */ (
      buildDimStepsForInstance(op.typeId, op.order, (dimKey) => op.dimMeasureIds[dimKey], {
        excludeDimKeys: positionDimKeysFor(op.typeId),
      }).map((entry) => entry.step)
    )
  );
  return [offsetStep, ...dimSteps];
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
        const order = [
          item.ceilingDrop.startMeasureId,
          item.ceilingDrop.endMeasureId,
          item.ceilingDrop.depthMeasureId,
        ];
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
    } else {
      const order = [item.offsetMeasureId, ...Object.values(item.dimMeasureIds)];
      const idx = order.indexOf(stepId);
      if (idx >= 0) {
        const label = OPENING_LABEL[item.typeId] || item.typeId;
        return { itemLabel: `${label} ${item.order}`, index: idx + 1, total: order.length };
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
      section: 'B. Alturas',
      kind: 'measure',
      title: 'Pé-direito padrão do ambiente',
      why: 'Usado em toda parede que não tiver um pé-direito próprio marcado — evita medir altura em toda parede quando o teto é uniforme. O mínimo dos 3 pontos é o que o piso–teto precisa caber.',
      how: 'Do NPA (piso acabado) até o teto acabado em 3 pontos distintos da corrida de armários: um extremo, o meio da área de trabalho, o outro extremo. Não meça o mesmo lugar 3 vezes.',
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
      if (item.heightMeasureId) out.push(wallHeightStep(item));
      if (item.ceilingDrop) out.push(...ceilingDropSteps(item));
      if (item.plumb) out.push(...plumbSteps(item));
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
 * @returns {EnvelopeResolution}
 */
export function resolveFaceHeight(session, wall) {
  if (wall && typeof wall.heightMeasureId === 'string' && wall.heightMeasureId) {
    const local = resolveMm(session, wall.heightMeasureId);
    if (local != null) {
      return { valueMm: local, origin: 'local', measureId: wall.heightMeasureId };
    }
    return { valueMm: null, origin: 'incomplete', measureId: wall.heightMeasureId };
  }
  const inherited = resolveMm(session, PRO_GLOBAL_CEILING_HEIGHT_ID);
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
 * @returns {EnvelopeResolution}
 */
export function resolveFaceDrop(session, wall) {
  const drop = wall?.ceilingDrop;
  if (!drop || typeof drop.depthMeasureId !== 'string' || !drop.depthMeasureId) {
    return { valueMm: null, origin: 'inherited', measureId: null };
  }
  const local = resolveMm(session, drop.depthMeasureId);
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
 * @returns {FaceFreeHeight}
 */
export function resolveFaceFreeHeight(session, wall) {
  const height = resolveFaceHeight(session, wall);
  const drop = resolveFaceDrop(session, wall);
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

/**
 * Sanitiza session.proSequence restaurado de storage: descarta itens com
 * forma inválida em vez de deixar dado corrompido quebrar o motor
 * geométrico mais tarde (mesmo espírito de normalizeSessionSlopes/
 * normalizePlanningZones — auditoria/hidratação sempre corrige em vez de
 * confiar cegamente no que veio do storage).
 * @param {unknown} raw
 * @returns {ProSequenceItem[]}
 */
export function normalizeProSequence(raw) {
  if (!Array.isArray(raw)) return [];
  /** @type {ProSequenceItem[]} */
  const out = [];
  for (const it of raw) {
    if (!it || typeof it !== 'object') continue;
    const rec = /** @type {Record<string, unknown>} */ (it);
    if (rec.kind === 'wall' && typeof rec.id === 'string' && Number.isFinite(rec.order)) {
      const order = /** @type {number} */ (rec.order);
      out.push({
        kind: 'wall',
        id: rec.id,
        order,
        lengthMeasureId:
          typeof rec.lengthMeasureId === 'string'
            ? rec.lengthMeasureId
            : `pro_wall_${order}_length`,
        turnDeg: Number.isFinite(rec.turnDeg)
          ? Math.min(180, Math.max(0, /** @type {number} */ (rec.turnDeg)))
          : 90,
        turnDirection: rec.turnDirection === 'right' ? 'right' : 'left',
        heightMeasureId: typeof rec.heightMeasureId === 'string' ? rec.heightMeasureId : null,
        ceilingDrop: /** @type {ProWallItem['ceilingDrop']} */ (
          normalizeSubMeasureGroup(/** @type {Record<string,unknown>} */ (rec.ceilingDrop), [
            'startMeasureId',
            'endMeasureId',
            'depthMeasureId',
          ])
        ),
        plumb: /** @type {ProWallItem['plumb']} */ (
          normalizeSubMeasureGroup(/** @type {Record<string,unknown>} */ (rec.plumb), [
            'deltaMeasureId',
            'heightMeasureId',
          ])
        ),
        sectorId:
          typeof rec.sectorId === 'string' && rec.sectorId.trim() ? rec.sectorId.trim() : null,
        segments: Array.isArray(rec.segments)
          ? /** @type {import('./spatialLayout.js').WallSegment[]} */ (rec.segments)
          : [],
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
      out.push({
        kind: 'opening',
        id: rec.id,
        typeId: /** @type {ProOpeningItem['typeId']} */ (typeId),
        order,
        hostWallId: rec.hostWallId,
        offsetMeasureId:
          typeof rec.offsetMeasureId === 'string'
            ? rec.offsetMeasureId
            : `pro_${typeId}_${order}_offset`,
        dimMeasureIds:
          rec.dimMeasureIds && typeof rec.dimMeasureIds === 'object'
            ? { .../** @type {Record<string,string>} */ (rec.dimMeasureIds) }
            : {},
      });
    }
  }
  return out;
}
