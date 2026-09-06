/**
 * View do Modo Profissional (percurso livre/sequencial): prévia da planta
 * ao vivo, timeline dos itens já inseridos (parede/abertura, editáveis, só
 * o último desfazível) e os pickers de tipo/parede-anfitriã/ângulo de giro.
 * Mesmo padrão `ctx` de freeGuideView.js — toda captura numérica de verdade
 * (3 leituras) continua acontecendo no formulário reaproveitado
 * (#guide-step-view / js/ui/guideView.js); esta view só cobre o que é
 * genuinamente novo: escolher o quê/onde/quanto virar, e visualizar o
 * resultado.
 *
 * Os botões de ação (+ parede / + elemento / Fechar / Ambiente aberto)
 * NÃO são renderizados aqui — vivem em #pro-action-bar (index.html), uma
 * barra fixa no rodapé (mesmo padrão de #field-action-bar) sincronizada por
 * js/app/shell/guideHandlers.js's renderGuidePanel(). Isso resolve o achado
 * P0-1 da auditoria de UX: com a timeline crescendo a cada parede, botões
 * dentro do fluxo normal ficavam a até 4 telas de rolagem do usuário.
 */

import { generateProFloorPlanSvg } from '../domain/proPlanView.js';
import { generateProWallElevationSvg } from '../domain/proElevationView.js';
import {
  interiorAngleFromTurn,
  turnFromInteriorAngle,
  PRO_GLOBAL_CEILING_HEIGHT_ID,
} from '../domain/proSequence.js';
import { infoTipPair } from './infoTips.js';

const OPENING_TYPE_LABEL = {
  door: 'Porta',
  window: 'Janela',
  niche: 'Nicho',
  curtain: 'Cortina/persiana',
};
const OPENING_TYPES = ['door', 'window', 'niche', 'curtain'];

/**
 * Mesma lógica de reviewPanels.js's currentSvgTheme() — 'sun' espelha o
 * Modo sol (alto contraste pra leitura sob sol de obra).
 * @returns {'dark'|'sun'}
 */
function currentSvgTheme() {
  return typeof document !== 'undefined' && document.body?.classList.contains('sun-mode')
    ? 'sun'
    : 'dark';
}

/**
 * @typedef {object} ProGuideViewCtx
 * @property {(id: string) => HTMLElement|null} $
 * @property {import('../domain/session.js').Session} session
 * @property {(s: string) => string} escapeHtml
 * @property {(mm: number|null|undefined) => string} fmt
 * @property {(m2: number|null|undefined) => string} fmtArea
 * @property {import('../app/store.js').ProPendingAction} pendingAction
 * @property {import('../domain/proSequence.js').ProWalkResult} walk
 * @property {() => void} onAddWall
 * @property {() => void} onAddOpeningStart
 * @property {(typeId: string) => void} onOpeningTypeChosen
 * @property {() => void} onCancelPendingAction
 * @property {(typeId: string, hostWallId: string) => void} onHostWallChosen
 * @property {(typeId: string, hostWallId: string) => void} [onOpeningOnWall]
 * @property {(wallItemId: string, turnDeg: number, turnDirection: 'left'|'right') => void} onTurnChosen
 * @property {(wallItemId: string) => void} onEditTurn
 * @property {(wallItemId: string, detail: 'height'|'ceilingDrop'|'plumb', enabled: boolean) => void} onToggleWallDetail
 * @property {() => void} onUndoLast
 * @property {() => void} onCloseSequence
 * @property {() => void} onReopenSequence
 * @property {() => void} [onFinishOpen]
 * @property {(measureId: string) => void} onEditField
 */

/**
 * @param {number|null} mm
 * @param {(mm: number|null|undefined) => string} fmt
 */
function fmtOrPending(mm, fmt) {
  return mm == null ? 'pendente' : fmt(mm);
}

/**
 * Texto do canto no vocabulário de quem mede (ângulo interno), não a
 * deflexão de heading que o motor usa internamente — achado P2-1 da
 * auditoria de UX: perguntar/mostrar a deflexão direto confundia porque,
 * num canto de 135°, a leitura intuitiva do transferidor (135) é a resposta
 * ERRADA pro campo antigo (a certa seria 45).
 * @param {number} turnDeg
 * @param {'left'|'right'} turnDirection
 * @returns {string}
 */
function cornerText(turnDeg, turnDirection) {
  if (turnDeg === 0) return 'segue reto (sem canto)';
  const dir = turnDirection === 'right' ? 'à direita' : 'à esquerda';
  const interiorDeg = Math.round(interiorAngleFromTurn(turnDeg, turnDirection));
  if (turnDeg === 90) return `vira ${dir} (90°)`;
  return interiorDeg > 180
    ? `vira ${dir} · canto ${interiorDeg}° (reentrante)`
    : `vira ${dir} · canto ${interiorDeg}°`;
}

/**
 * @param {ProGuideViewCtx} ctx
 * @param {number} [width]
 * @param {number} [height]
 */
function planSvg(ctx, width = 340, height = 260) {
  return generateProFloorPlanSvg(ctx.walk, {
    width,
    height,
    theme: currentSvgTheme(),
  });
}

/**
 * Elevação da última parede com comprimento — aparece junto da planta
 * assim que houver pé-direito (padrão ou próprio).
 * @param {ProGuideViewCtx} ctx
 * @param {import('../domain/proSequence.js').ProWallItem|null} [wall]
 */
function elevationHtml(ctx, wall) {
  if (!wall) return '';
  const svg = generateProWallElevationSvg(ctx.session, wall, ctx.walk, {
    width: 340,
    height: 200,
    theme: currentSvgTheme(),
  });
  return `<div class="pro-elevation-preview" aria-label="Elevação da Parede ${wall.order}">${svg}</div>`;
}

/**
 * @param {ProGuideViewCtx} ctx
 * @param {import('../domain/proSequence.js').ProWallItem} wall
 */
function wallDetailRow(ctx, wall, detail, label, measureIdForDisplay) {
  const { escapeHtml } = ctx;
  const enabled = detail === 'height' ? Boolean(wall.heightMeasureId) : Boolean(wall[detail]);
  if (!enabled) {
    return `<button type="button" class="pro-chip-add" data-wall-detail="${detail}" data-wall-id="${escapeHtml(wall.id)}">+ ${escapeHtml(label)}</button>`;
  }
  const mm = measureIdForDisplay ? ctx.session.measures[measureIdForDisplay]?.asBuiltMm : null;
  return `<button type="button" class="pro-chip-edit" data-edit-id="${escapeHtml(measureIdForDisplay || '')}">${escapeHtml(label)}: ${escapeHtml(fmtOrPending(mm ?? null, ctx.fmt))}</button>`;
}

/**
 * @param {ProGuideViewCtx} ctx
 * @param {import('../domain/proSequence.js').ProWallItem} wall
 * @param {boolean} isLast
 */
function renderWallRow(ctx, wall, isLast) {
  const { escapeHtml, session, fmt } = ctx;
  const lengthMm = session.measures[wall.lengthMeasureId]?.asBuiltMm ?? null;
  const turnText = cornerText(wall.turnDeg, wall.turnDirection);
  const extras = [
    wallDetailRow(ctx, wall, 'height', 'Pé-direito próprio', wall.heightMeasureId),
    wallDetailRow(ctx, wall, 'ceilingDrop', 'Rebaixo de teto', wall.ceilingDrop?.depthMeasureId),
    wallDetailRow(ctx, wall, 'plumb', 'Prumo', wall.plumb?.deltaMeasureId),
  ].join('');
  return `<li>
    <details class="pro-item pro-item-wall" data-item-id="${escapeHtml(wall.id)}" ${isLast ? 'open' : ''}>
      <summary class="pro-item-summary">
        <span class="pro-item-title">Parede ${wall.order}</span>
        <span class="pro-item-value">${escapeHtml(fmtOrPending(lengthMm, fmt))}</span>
        <span class="pro-item-turn">${escapeHtml(turnText)}</span>
      </summary>
      <div class="pro-item-body">
        <div class="pro-item-extras">${extras}</div>
        <div class="pro-item-actions">
          <button type="button" class="pro-item-edit" data-edit-id="${escapeHtml(wall.lengthMeasureId)}">Editar comprimento</button>
          <button type="button" class="pro-item-edit-turn" data-turn-wall-id="${escapeHtml(wall.id)}">Editar canto</button>
          ${isLast ? '<button type="button" class="pro-item-undo">Desfazer</button>' : ''}
        </div>
      </div>
    </details>
  </li>`;
}

/**
 * @param {ProGuideViewCtx} ctx
 * @param {import('../domain/proSequence.js').ProOpeningItem} opening
 * @param {import('../domain/proSequence.js').ProWallItem|undefined} hostWall
 * @param {boolean} isLast
 */
function renderOpeningRow(ctx, opening, hostWall, isLast) {
  const { escapeHtml, session, fmt } = ctx;
  const offsetMm = session.measures[opening.offsetMeasureId]?.asBuiltMm ?? null;
  const label = OPENING_TYPE_LABEL[opening.typeId] || opening.typeId;
  const hostLabel = hostWall ? `Parede ${hostWall.order}` : 'parede-anfitriã';
  const dimsText = Object.values(opening.dimMeasureIds)
    .map((id) => session.measures[id]?.asBuiltMm)
    .filter((mm) => mm != null)
    .map((mm) => fmt(mm))
    .join(' × ');
  return `<li>
    <details class="pro-item pro-item-opening" data-item-id="${escapeHtml(opening.id)}" ${isLast ? 'open' : ''}>
      <summary class="pro-item-summary">
        <span class="pro-item-title">${escapeHtml(label)} ${opening.order}</span>
        <span class="pro-item-value">na ${escapeHtml(hostLabel)}, a ${escapeHtml(fmtOrPending(offsetMm, fmt))} do início</span>
        ${dimsText ? `<span class="pro-item-value">${escapeHtml(dimsText)}</span>` : ''}
      </summary>
      <div class="pro-item-body">
        <div class="pro-item-actions">
          <button type="button" class="pro-item-edit" data-edit-id="${escapeHtml(opening.offsetMeasureId)}">Editar</button>
          ${isLast ? '<button type="button" class="pro-item-undo">Desfazer</button>' : ''}
        </div>
      </div>
    </details>
  </li>`;
}

function renderOpeningTypePicker() {
  const chips = OPENING_TYPES.map(
    (typeId) =>
      `<button type="button" class="pro-picker-chip" data-type="${typeId}">${OPENING_TYPE_LABEL[typeId]}</button>`
  ).join('');
  return `<div class="pro-picker" role="group" aria-labelledby="pro-picker-heading">
    <h4 id="pro-picker-heading">Que tipo de elemento?</h4>
    <div class="pro-picker-chips">${chips}</div>
    <button type="button" class="secondary pro-picker-cancel">Cancelar</button>
  </div>`;
}

/**
 * @param {ProGuideViewCtx} ctx
 * @param {string} typeId
 */
function renderHostWallPicker(ctx, typeId) {
  const { escapeHtml, session, fmt } = ctx;
  const walls = /** @type {import('../domain/proSequence.js').ProWallItem[]} */ (
    (session.proSequence || []).filter((it) => it.kind === 'wall')
  )
    .slice()
    .reverse(); // mais recente primeiro — provavelmente a que o usuário está olhando agora
  const label = OPENING_TYPE_LABEL[typeId] || typeId;
  const rows = walls
    .map((w) => {
      const mm = session.measures[w.lengthMeasureId]?.asBuiltMm ?? null;
      const entryTag = w.order === 1 ? ' (entrada)' : '';
      return `<button type="button" class="pro-picker-row" data-host-wall-id="${escapeHtml(w.id)}">Parede ${w.order} — ${escapeHtml(fmtOrPending(mm, fmt))}${entryTag}</button>`;
    })
    .join('');
  // Prévia da planta acima da lista — pra casar "Parede 3" com o traço
  // certo no desenho, em vez de decorar números de cabeça (achado P3-7 da
  // auditoria de UX).
  const planPreview = planSvg(ctx, 320, 200);
  return `<div class="pro-picker" role="group" aria-labelledby="pro-picker-heading">
    <h4 id="pro-picker-heading">${escapeHtml(label)} — em qual parede?</h4>
    <div class="pro-plan-preview">${planPreview}</div>
    <div class="pro-picker-list">${rows}</div>
    <button type="button" class="secondary pro-picker-cancel">Cancelar</button>
  </div>`;
}

/**
 * SVG decorativo (não é dado de verdade) só pra ilustrar o ângulo interno
 * escolhido — atualizado ao vivo enquanto o usuário digita "Outro ângulo…".
 * @param {number} interiorDeg
 * @returns {string}
 */
function cornerPreviewSvg(interiorDeg) {
  const clamped = Math.min(359, Math.max(1, interiorDeg || 180));
  const signed = 180 - clamped;
  const rad = (signed * Math.PI) / 180;
  const vx = 45;
  const vy = 68;
  const armLen = 34;
  const ox = vx + armLen * Math.cos(rad);
  const oy = vy - armLen * Math.sin(rad);
  return `<svg viewBox="0 0 90 90" width="90" height="90" role="img" aria-label="Canto de ${Math.round(clamped)} graus">
    <line x1="${vx - armLen}" y1="${vy}" x2="${vx}" y2="${vy}" stroke="var(--accent)" stroke-width="4" stroke-linecap="round"/>
    <line x1="${vx}" y1="${vy}" x2="${ox.toFixed(1)}" y2="${oy.toFixed(1)}" stroke="var(--accent)" stroke-width="4" stroke-linecap="round"/>
    <circle cx="${vx}" cy="${vy}" r="3" fill="var(--text)"/>
  </svg>`;
}

/**
 * @param {ProGuideViewCtx} ctx
 * @param {string} wallItemId
 */
function renderTurnPicker(ctx, wallItemId) {
  const sequence = ctx.session.proSequence || [];
  const wall = sequence.find((it) => it.kind === 'wall' && it.id === wallItemId);
  const order = wall?.order ?? '?';
  const openingsHere = sequence.filter(
    (it) => it.kind === 'opening' && it.hostWallId === wallItemId
  );
  const openingChips = OPENING_TYPES.map(
    (typeId) =>
      `<button type="button" class="pro-picker-chip" data-opening-on-wall="${typeId}">${OPENING_TYPE_LABEL[typeId]} nesta parede</button>`
  ).join('');
  const alreadyHtml = openingsHere.length
    ? `<p class="help-rule">Já nesta parede: ${openingsHere
        .map((o) => `${OPENING_TYPE_LABEL[o.typeId] || o.typeId} ${o.order}`)
        .join(', ')}.</p>`
    : '';
  const wallForElev = /** @type {import('../domain/proSequence.js').ProWallItem|undefined} */ (
    wall
  );
  const turnTip = infoTipPair(
    'info-pro-turn',
    'Ajuda: esquerda, direita e ambiente aberto',
    'Percorra no sentido anti-horário (como no croqui). “À esquerda/direita” é olhando no sentido em que você está medindo. Se o cômodo não fecha (U, L, cozinha integrada à sala), toque <strong>Acaba aqui — ambiente aberto</strong> — o vão até a entrada não é parede.'
  );
  return `<div class="pro-picker pro-turn-picker" role="group" aria-labelledby="pro-picker-heading">
    <div class="heading-with-info">
      <h4 id="pro-picker-heading">Parede ${order} medida. O que vem agora?</h4>
      ${turnTip.btn}
    </div>
    ${turnTip.panel}
    <div class="pro-plan-preview">${planSvg(ctx, 320, 220)}</div>
    ${wallForElev ? elevationHtml(ctx, wallForElev) : ''}
    <h5 class="pro-picker-sub">Nesta parede, tem porta / janela / nicho / cortina?</h5>
    ${alreadyHtml}
    <div class="pro-picker-chips">${openingChips}</div>
    <h5 class="pro-picker-sub">No fim desta parede, o próximo trecho encontra outro:</h5>
    <div class="pro-picker-chips pro-turn-dir-chips">
      <button type="button" class="pro-picker-chip pro-turn-default" data-turn-deg="90" data-turn-dir="left">À esquerda (90°)</button>
      <button type="button" class="pro-picker-chip" data-turn-deg="90" data-turn-dir="right">À direita (90°)</button>
      <button type="button" class="pro-picker-chip" data-interior-deg="180">Segue reto</button>
      <button type="button" class="pro-picker-chip" data-turn-other>Outro ângulo…</button>
    </div>
    <div id="pro-turn-custom" class="pro-turn-custom hidden">
      <div id="pro-turn-mini-preview" class="pro-turn-mini-preview">${cornerPreviewSvg(90)}</div>
      <div class="pro-turn-custom-input">
        <label for="pro-turn-custom-deg">Ângulo interno do canto (1–359°)</label>
        <input type="number" id="pro-turn-custom-deg" min="1" max="359" step="1" inputmode="numeric" value="90" />
        <button type="button" id="pro-turn-custom-confirm">Confirmar ângulo</button>
      </div>
      <p id="pro-turn-180-warning" class="help-rule hidden">Perto de 180° = parede praticamente reta. Se você quis dizer "canto reto", o valor é 90°.</p>
    </div>
    <button type="button" class="pro-picker-chip" data-finish-open>Acaba aqui — ambiente aberto (U / integrado)</button>
    <button type="button" class="pro-picker-chip pro-turn-continue">Pronto — seguir o percurso</button>
    <button type="button" class="secondary pro-picker-cancel">Cancelar</button>
  </div>`;
}

/**
 * @param {ProGuideViewCtx} ctx
 */
function renderPending(ctx) {
  const p = ctx.pendingAction;
  if (!p) return '';
  if (p.kind === 'openingType') return renderOpeningTypePicker();
  if (p.kind === 'hostWall') return renderHostWallPicker(ctx, p.typeId);
  if (p.kind === 'turn') return renderTurnPicker(ctx, p.wallItemId);
  return '';
}

/**
 * Linha de perímetro/área/fechamento — some (não mostra "—") o que ainda
 * não dá pra calcular, em vez de poluir com traços (achado P2-6 da
 * auditoria de UX: os dois números já existiam internamente em
 * walkProSequence e eram descartados).
 * @param {ProGuideViewCtx} ctx
 */
function countLineHtml(ctx) {
  const { session, walk, escapeHtml, fmt, fmtArea } = ctx;
  const sequence = session.proSequence || [];
  const wallCount = sequence.filter((it) => it.kind === 'wall').length;
  const openingCount = sequence.filter((it) => it.kind === 'opening').length;
  const bits = [`${wallCount} parede(s)`, `${openingCount} abertura(s)`];
  if (walk.wallSegments.length) bits.push(`perímetro ${fmt(walk.perimeterMm)}`);
  if (walk.areaMm2 != null) bits.push(`área ${fmtArea(walk.areaMm2 / 1e6)}`);
  let closureHtml = '';
  if (session.proSequenceOpen) {
    const gap =
      walk.openGapMm != null ? `vão ${fmt(walk.openGapMm)}` : 'vão ainda sem leitura completa';
    closureHtml = `<p class="alert success">Ambiente aberto — ${escapeHtml(gap)}. O vão até a entrada não é parede.</p>`;
  } else if (session.proSequenceClosed) {
    const gapOk = walk.closeGapMm != null && walk.closeGapMm <= walk.toleranceMm;
    if (walk.closeGapMm == null) {
      closureHtml = `<p class="alert warn">Perímetro fechado, mas ainda faltam paredes com leitura pra calcular o desvio.</p>`;
    } else if (gapOk) {
      closureHtml = `<p class="alert success">Perímetro fechado — desvio ${Math.round(walk.closeGapMm)} mm (tolerância ${Math.round(walk.toleranceMm)} mm) ✓</p>`;
    } else {
      closureHtml = `<p class="alert warn">Perímetro fechado, mas o desvio é de ${Math.round(walk.closeGapMm)} mm (tolerância ${Math.round(walk.toleranceMm)} mm). Reveja os comprimentos ou os cantos antes de exportar.</p>`;
    }
  }
  return `<p class="pro-count-line">${escapeHtml(bits.join(' · '))}</p>${closureHtml}`;
}

/**
 * Destaque do pé-direito padrão do ambiente — é o que destrava TODAS as
 * elevações de parede na revisão, mas antes era só mais uma linha perdida
 * na lista reaproveitada de baixo (achado P1-... / P4.2 da auditoria de UX).
 * @param {ProGuideViewCtx} ctx
 */
function defaultCeilingHeightHtml(ctx) {
  const { session, fmt, escapeHtml } = ctx;
  const mm = session.measures[PRO_GLOBAL_CEILING_HEIGHT_ID]?.asBuiltMm ?? null;
  if (mm == null) {
    return `<p class="alert warn">Pé-direito padrão do ambiente: pendente — sem ele nenhuma elevação de parede é gerada na revisão. <button type="button" class="pro-chip-edit" data-edit-id="${PRO_GLOBAL_CEILING_HEIGHT_ID}">Medir agora</button></p>`;
  }
  return `<p class="help-rule">Pé-direito padrão: ${escapeHtml(fmt(mm))} <button type="button" class="pro-chip-edit" data-edit-id="${PRO_GLOBAL_CEILING_HEIGHT_ID}">Editar</button></p>`;
}

/**
 * Faixa "próximo passo" — o percurso precisa mandar, não a lista de extras.
 * @param {ProGuideViewCtx} ctx
 */
function coachHtml(ctx) {
  const sequence = ctx.session.proSequence || [];
  const walls = sequence.filter((it) => it.kind === 'wall');
  const wallCount = walls.length;
  const closed = Boolean(ctx.session.proSequenceClosed);
  const open = Boolean(ctx.session.proSequenceOpen);
  if (wallCount === 0) {
    const tip = infoTipPair(
      'info-pro-coach',
      'Ajuda: por onde começar o percurso',
      'Meça a Parede 1 a partir do batente interno da porta de entrada, no sentido anti-horário. Depois de cada trecho o app pergunta se tem porta/janela e se o próximo vira à esquerda ou à direita. O cômodo pode <strong>fechar</strong> (volta à entrada) ou ficar <strong>aberto</strong> (U, L, integrado com outro ambiente) — o vão não é parede. Pilar, viga e eletros só se existirem, depois das paredes.'
    );
    return `<div class="pro-coach" role="status">
      <div class="heading-with-info">
        <p class="pro-coach-title">Próximo passo</p>
        ${tip.btn}
      </div>
      ${tip.panel}
      <button type="button" class="pro-coach-cta" data-pro-coach-add-wall>+ Medir Parede 1</button>
    </div>`;
  }
  if (open) {
    const tip = infoTipPair(
      'info-pro-coach',
      'Ajuda: ambiente aberto',
      'O percurso terminou sem fechar. O vão tracejado na planta é a integração com o outro ambiente (sala, corredor…). Ainda pode medir o que existir: rodapé, pilar, MEP. Sem pilar? Toque “Não tem” em Outras medidas. “Continuar percurso” reabre se faltar parede.'
    );
    return `<div class="pro-coach" role="status">
      <div class="heading-with-info">
        <p class="pro-coach-title">Ambiente aberto</p>
        ${tip.btn}
      </div>
      ${tip.panel}
    </div>`;
  }
  if (closed) {
    const tip = infoTipPair(
      'info-pro-coach',
      'Ajuda: perímetro fechado',
      'A planta já mostra o cômodo fechado. Agora só o que existir de verdade: rodapé, pilar, MEP. Sem pilar? Toque “Não tem” em Outras medidas.'
    );
    return `<div class="pro-coach" role="status">
      <div class="heading-with-info">
        <p class="pro-coach-title">Perímetro fechado</p>
        ${tip.btn}
      </div>
      ${tip.panel}
    </div>`;
  }
  const nextN = wallCount + 1;
  const tip = infoTipPair(
    'info-pro-coach',
    'Ajuda: próxima parede ou terminar',
    'Meça o trecho depois do último canto. Se o cômodo volta à entrada, feche o perímetro (mínimo 3 paredes). Se é aberto — U, L, cozinha integrada à sala — termine como <strong>ambiente aberto</strong> (mínimo 2 paredes); o vão até a entrada não é parede.'
  );
  return `<div class="pro-coach" role="status">
    <div class="heading-with-info">
      <p class="pro-coach-title">Próximo passo</p>
      ${tip.btn}
    </div>
    ${tip.panel}
    <button type="button" class="pro-coach-cta" data-pro-coach-add-wall>+ Medir Parede ${nextN}</button>
  </div>`;
}

/**
 * @param {ProGuideViewCtx} ctx
 */
function renderMain(ctx) {
  const { session } = ctx;
  const sequence = session.proSequence || [];
  const walls = /** @type {import('../domain/proSequence.js').ProWallItem[]} */ (
    sequence.filter((it) => it.kind === 'wall')
  );
  const wallsById = new Map(walls.map((w) => [w.id, w]));
  const lastId = sequence.length ? sequence[sequence.length - 1].id : null;
  const lastWall = walls.length ? walls[walls.length - 1] : null;
  const rows = sequence
    .map((item) =>
      item.kind === 'wall'
        ? renderWallRow(ctx, item, item.id === lastId)
        : renderOpeningRow(ctx, item, wallsById.get(item.hostWallId), item.id === lastId)
    )
    .join('');
  const pathTip = infoTipPair(
    'info-pro-path',
    'Ajuda: percurso e ambiente aberto',
    'Origem no batente interno da porta de entrada, sentido anti-horário. Depois de cada parede: porta/janela neste trecho e se o próximo vira à esquerda ou à direita. Cômodo fechado = volta à entrada. Cômodo aberto (U, L, integrado) = termine o percurso; o vão até a entrada não é parede.'
  );

  return `${coachHtml(ctx)}
  <div id="pro-plan-preview" class="pro-plan-preview">${planSvg(ctx, 340, 280)}</div>
  ${lastWall ? elevationHtml(ctx, lastWall) : ''}
  ${countLineHtml(ctx)}
  ${defaultCeilingHeightHtml(ctx)}
  <div class="heading-with-info">
    <h3 class="pro-section-heading">Percurso</h3>
    ${pathTip.btn}
  </div>
  ${pathTip.panel}
  <ul class="pro-timeline">${rows}</ul>`;
}

/**
 * @param {ProGuideViewCtx} ctx
 */
export function renderProGuideView(ctx) {
  const host = ctx.$('pro-guide-view');
  if (!host) return;
  const pending = Boolean(ctx.pendingAction);
  host.innerHTML = pending ? renderPending(ctx) : renderMain(ctx);
  wire(ctx, host);
  if (pending) {
    // Achado P0-2 da auditoria de UX: sem isto, confirmar um campo abria o
    // picker fora da viewport (a tela ficava parada na faixa de fotos, e o
    // usuário achava que nada tinha acontecido).
    host.scrollIntoView({ block: 'start' });
    const focusTarget =
      /** @type {HTMLElement|null} */ (host.querySelector('.pro-turn-default')) ||
      /** @type {HTMLElement|null} */ (host.querySelector('.pro-picker-chip, .pro-picker-row'));
    focusTarget?.focus();
  }
}

/**
 * @param {ProGuideViewCtx} ctx
 * @param {HTMLElement} host
 */
function wire(ctx, host) {
  host.querySelectorAll('[data-edit-id]').forEach((el) => {
    el.addEventListener('click', () => {
      const id = el.getAttribute('data-edit-id');
      if (id) ctx.onEditField(id);
    });
  });
  host.querySelectorAll('[data-wall-detail]').forEach((el) => {
    el.addEventListener('click', () => {
      const detail = /** @type {'height'|'ceilingDrop'|'plumb'} */ (
        el.getAttribute('data-wall-detail')
      );
      const wallId = el.getAttribute('data-wall-id');
      if (detail && wallId) ctx.onToggleWallDetail(wallId, detail, true);
    });
  });
  host.querySelectorAll('[data-turn-wall-id]').forEach((el) => {
    el.addEventListener('click', () => {
      // Reabre o picker de ângulo pra esta parede (mesma UI da criação).
      const wallId = el.getAttribute('data-turn-wall-id');
      if (wallId) ctx.onEditTurn(wallId);
    });
  });
  host.querySelectorAll('.pro-item-undo').forEach((el) => {
    el.addEventListener('click', () => ctx.onUndoLast());
  });
  host
    .querySelector('.pro-picker-cancel')
    ?.addEventListener('click', () => ctx.onCancelPendingAction());
  host
    .querySelector('.pro-turn-continue')
    ?.addEventListener('click', () => ctx.onCancelPendingAction());
  host.querySelectorAll('[data-pro-coach-add-wall]').forEach((el) => {
    el.addEventListener('click', () => ctx.onAddWall());
  });
  host.querySelectorAll('[data-finish-open]').forEach((el) => {
    el.addEventListener('click', () => {
      if (typeof ctx.onFinishOpen === 'function') ctx.onFinishOpen();
    });
  });
  host.querySelectorAll('[data-opening-on-wall]').forEach((el) => {
    el.addEventListener('click', () => {
      const typeId = el.getAttribute('data-opening-on-wall');
      const p = ctx.pendingAction;
      if (typeId && p && p.kind === 'turn' && typeof ctx.onOpeningOnWall === 'function') {
        ctx.onOpeningOnWall(typeId, p.wallItemId);
      }
    });
  });
  host.querySelectorAll('[data-type]').forEach((el) => {
    el.addEventListener('click', () => {
      const typeId = el.getAttribute('data-type');
      if (typeId) ctx.onOpeningTypeChosen(typeId);
    });
  });
  host.querySelectorAll('[data-turn-deg][data-turn-dir]').forEach((el) => {
    el.addEventListener('click', () => {
      const p = ctx.pendingAction;
      if (!p || p.kind !== 'turn') return;
      const turnDeg = Number(el.getAttribute('data-turn-deg'));
      const turnDirection = /** @type {'left'|'right'} */ (el.getAttribute('data-turn-dir'));
      if (!Number.isFinite(turnDeg) || (turnDirection !== 'left' && turnDirection !== 'right'))
        return;
      ctx.onTurnChosen(p.wallItemId, turnDeg, turnDirection);
    });
  });
  host.querySelectorAll('[data-host-wall-id]').forEach((el) => {
    el.addEventListener('click', () => {
      const hostWallId = el.getAttribute('data-host-wall-id');
      const p = ctx.pendingAction;
      if (hostWallId && p && p.kind === 'hostWall') ctx.onHostWallChosen(p.typeId, hostWallId);
    });
  });
  // Chips de ângulo interno (reto/reentrante/reto-sem-canto) confirmam
  // direto — convertidos pra deflexão via turnFromInteriorAngle (o modelo
  // de dados não muda, só a pergunta feita ao usuário).
  host.querySelectorAll('[data-interior-deg]').forEach((el) => {
    el.addEventListener('click', () => {
      const p = ctx.pendingAction;
      if (!p || p.kind !== 'turn') return;
      const interiorDeg = Number(el.getAttribute('data-interior-deg'));
      const { turnDeg, turnDirection } = turnFromInteriorAngle(interiorDeg);
      ctx.onTurnChosen(p.wallItemId, turnDeg, turnDirection);
    });
  });
  // "Outro ângulo…" abre o input numérico + preview ao vivo.
  const otherBtn = host.querySelector('[data-turn-other]');
  const customBox = host.querySelector('#pro-turn-custom');
  otherBtn?.addEventListener('click', () => customBox?.classList.remove('hidden'));
  const customInput = /** @type {HTMLInputElement|null} */ (
    host.querySelector('#pro-turn-custom-deg')
  );
  const miniPreview = host.querySelector('#pro-turn-mini-preview');
  const warning180 = host.querySelector('#pro-turn-180-warning');
  customInput?.addEventListener('input', () => {
    const v = Number(customInput.value);
    if (!Number.isFinite(v)) return;
    if (miniPreview) miniPreview.innerHTML = cornerPreviewSvg(v);
    warning180?.classList.toggle('hidden', !(v >= 170 && v <= 190));
  });
  host.querySelector('#pro-turn-custom-confirm')?.addEventListener('click', () => {
    const p = ctx.pendingAction;
    if (!p || p.kind !== 'turn') return;
    const interiorDeg = Number(customInput?.value);
    if (!Number.isFinite(interiorDeg) || interiorDeg < 1 || interiorDeg > 359) return;
    const { turnDeg, turnDirection } = turnFromInteriorAngle(interiorDeg);
    ctx.onTurnChosen(p.wallItemId, turnDeg, turnDirection);
  });
}
