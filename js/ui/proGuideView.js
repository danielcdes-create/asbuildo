// @ts-check
import { drawingLegendHtml } from './drawingLegend.js';
import { drawingColor } from '../domain/drawingPalette.js';
import { isLightThemeActive } from '../domain/fieldPrefs.js';
import { contextHelpHtml } from './contextHelp.js';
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

import { sinkAssemblySummary } from '../domain/sinkAssembly.js';
import { sinkAssemblyHtml, bindSinkAssemblyEvents } from './sinkAssemblyView.js';
import { buildSpatialElements } from '../domain/spatialElements.js';
import { sharedWallHtml, sharedSurfacesHtml } from './spatialElementsView.js';
import { WALL_TECHNICAL_TYPES } from '../domain/wallPosition.js';
import { wallPositionCardHtml } from './wallPositionView.js';
import { generateProFloorPlanSvg } from '../domain/proPlanView.js';
import { buildProElevationModel } from '../domain/proElevationModel.js';
import { generateProWallElevationSvg } from '../domain/proElevationView.js';
import {
  interiorAngleFromTurn,
  turnFromInteriorAngle,
  PRO_GLOBAL_CEILING_HEIGHT_ID,
  resolveWallHeightMm,
  wallDetailMeasureIds,
  stepsFromProSequence,
  pendingOpeningMeasureIds,
} from '../domain/proSequence.js';
import { isMeasureResolved, isSurveyDebtStep } from '../domain/session.js';
import { systemText, uiText } from '../domain/uiSystemText.js';
import { infoTipPair } from './infoTips.js';

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const OPENING_TYPE_LABEL = {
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
const OPENING_TYPES = ['door', 'window', 'niche', 'curtain', 'sink', 'counter'];

/**
 * Mesma lógica de reviewPanels.js's currentSvgTheme() — 'sun' espelha o
 * Modo sol (alto contraste pra leitura sob sol de obra).
 * @returns {'dark'|'sun'}
 */
function currentSvgTheme() {
  return isLightThemeActive() ? 'sun' : 'dark';
}

/**
 * @typedef {object} ProGuideViewCtx
 * @property {(id: string) => HTMLElement|null} $
 * @property {import('../domain/session.js').Session} session
 * @property {(s: string) => string} escapeHtml
 * @property {(mm: number|null|undefined) => string} fmt
 * @property {(m2: number|null|undefined) => string} fmtArea
 * @property {import('../domain/proSequence.js').ProPendingAction} pendingAction
 * @property {import('../domain/proSequence.js').ProWalkResult} walk
 * @property {ReturnType<typeof buildSpatialElements>} [spatial]
 * @property {() => void} onAddWall
 * @property {(afterWallId: string) => void} [onInsertWallAfter]
 * @property {() => void} onAddOpeningStart
 * @property {(typeId: string) => void} onOpeningTypeChosen
 * @property {() => void} onCancelPendingAction
 * @property {(typeId: string, hostWallId: string) => void} onHostWallChosen
 * @property {(typeId: string, hostWallId: string) => void} [onOpeningOnWall]
 * @property {(wallItemId: string, turnDeg: number, turnDirection: 'left'|'right') => void} onTurnChosen
 * @property {(wallItemId: string) => void} onEditTurn
 * @property {(wallItemId: string, detail: 'height'|'ceilingDrop'|'plumb'|'baseboard', enabled: boolean) => void} onToggleWallDetail
 * @property {(itemId:string, detail:string|null) => void} [onStartPosition]
 * @property {(itemId:string, detail:string|null) => void} [onAdoptFrontLeft]
 * @property {(itemId:string) => void} [onMeasureElementSize]
 * @property {(openingId: string) => void} [onRemoveOpening]
 * @property {() => void} onUndoLast
 * @property {() => void} onCloseSequence
 * @property {() => void} onReopenSequence
 * @property {() => void} [onFinishOpen]
 * @property {(id:string,action:string,kind?:string,value?:string) => void} [onSinkAction]
 * @property {(measureId: string) => void} onEditField
 * @property {() => void} [onReview]
 * @property {(itemId: string) => void} [onResumeElement]
 * @property {(openingId: string) => void} [onMeasureWindowTopGap]
 * @property {import('../domain/guide.js').GuideStep[]} [steps]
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
    spatial: ctx.spatial,
  });
}

/**
 * @param {ProGuideViewCtx} ctx
 * @param {import('../domain/proSequence.js').ProWallItem} wall
 * @param {ReturnType<typeof buildProElevationModel>} model
 */
function ceilingDropSummaryHtml(ctx, wall, model) {
  if (!wall.ceilingDrop) return '';
  const { escapeHtml: esc, fmt } = ctx;
  const height = resolveWallHeightMm(ctx.session, wall);
  const d = model.drop;
  const notices = model.notices.filter((text) =>
    /falta medir|incompatíveis|maior que zero/.test(text)
  );
  const metrics = d
    ? [
        ['Largura na parede (fim − início)', fmt(d.end - d.start)],
        ['Queda desde o teto alto', fmt(d.depth)],
        [
          'Piso → gesso (calculado)',
          height == null ? 'Falta pé-direito' : fmt(d.bottom ?? height - d.depth),
        ],
        ['Profundidade para o ambiente', d.projection == null ? 'Falta medir' : fmt(d.projection)],
      ]
        .map(
          ([label, value]) => '<div><dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd></div>'
        )
        .join('')
    : '';
  let cut = '';
  if (d?.projection != null) {
    const scale = Math.min(240 / d.projection, 64 / d.depth);
    const w = d.projection * scale;
    const h = d.depth * scale;
    cut =
      '<p><strong>Corte lateral</strong> · parede à esquerda</p>' +
      '<svg class="pro-drop-cut" viewBox="0 0 320 128" role="img" aria-label="Corte lateral do gesso: profundidade ' +
      esc(fmt(d.projection)) +
      ', queda ' +
      esc(fmt(d.depth)) +
      '">' +
      '<line x1="24" y1="12" x2="24" y2="90" stroke="' +
      drawingColor('wall', currentSvgTheme()) +
      '" stroke-width="4"/>' +
      '<rect x="24" y="20" width="' +
      w.toFixed(1) +
      '" height="' +
      h.toFixed(1) +
      '" fill="' +
      drawingColor('ceiling', currentSvgTheme()) +
      '" fill-opacity="0.65" stroke="' +
      drawingColor('ceiling', currentSvgTheme()) +
      '"/>' +
      '<text x="24" y="110" fill="currentColor" font-size="13">Parede → borda: ' +
      esc(fmt(d.projection)) +
      '</text></svg>';
  }
  const prerequisite =
    height == null
      ? '<p>Para desenhar o rebaixo, meça do piso acabado ao teto alto, antes da queda do gesso.</p><button type="button" class="pro-chip-edit" data-edit-id="' +
        esc(wall.heightMeasureId || PRO_GLOBAL_CEILING_HEIGHT_ID) +
        '">Medir pé-direito do teto alto</button>'
      : '';
  return (
    '<div class="pro-drop-summary"><strong>Rebaixo de gesso / forro</strong>' +
    prerequisite +
    (metrics ? '<dl class="pro-drop-dimensions">' + metrics + '</dl>' : '') +
    notices.map((text) => '<p>' + esc(text) + '</p>').join('') +
    cut +
    '</div>'
  );
}

/**
 * Elevação da última parede com comprimento — aparece junto da planta
 * assim que houver pé-direito (padrão ou próprio).
 * @param {ProGuideViewCtx} ctx
 * @param {import('../domain/proSequence.js').ProWallItem|null} [wall]
 */
function elevationHtml(ctx, wall) {
  if (!wall) return '';
  const model = buildProElevationModel(ctx.session, wall, ctx.spatial);
  const pending = model.items.filter(
    (item) => pendingOpeningMeasureIds(ctx.session, item.id).length
  ).length;
  const conflicts = model.items.filter((item) => item.issues.length).length;
  const dropNeedsCheck = model.notices.some((notice) => /falta medir|incompatíveis/.test(notice));
  const svg = generateProWallElevationSvg(ctx.session, wall, ctx.walk, {
    width: 340,
    height: 270,
    theme: currentSvgTheme(),
    includeLegend: false,
    interactive: true,
  });
  const rows = model.items
    .map(
      (item, index) =>
        '<li><strong>' +
        (index + 1) +
        '. ' +
        ctx.escapeHtml(item.label) +
        '</strong><p>' +
        ctx.escapeHtml(
          item.missing.length ? 'Falta medir: ' + item.missing.join(', ') : item.details.join(' · ')
        ) +
        '</p>' +
        item.issues
          .map((issue) => '<p class="alert warn">' + ctx.escapeHtml(issue) + '</p>')
          .join('') +
        '<button type="button" class="pro-chip-edit" data-resume-element="' +
        ctx.escapeHtml(item.id) +
        '">' +
        (pendingOpeningMeasureIds(ctx.session, item.id).length
          ? 'Continuar coleta'
          : 'Editar posição') +
        '</button></li>'
    )
    .join('');
  const notices = model.notices.map((notice) => '<p>' + ctx.escapeHtml(notice) + '</p>').join('');
  const wallMeasureIds = [
    wall.lengthMeasureId,
    ...wallDetailMeasureIds(wall, 'height'),
    ...wallDetailMeasureIds(wall, 'ceilingDrop'),
    ...wallDetailMeasureIds(wall, 'baseboard'),
    ...wallDetailMeasureIds(wall, 'plumb'),
  ];
  const wallMeasures = wallMeasureIds.length
    ? '<div class="pro-elevation-wall-measures"><p><strong>Cotas desta parede</strong></p>' +
      measureFieldsHtml(ctx, wallMeasureIds) +
      '</div>'
    : '';
  const elevTip = model.items.length
    ? infoTipPair(
        'info-pro-elev-' + wall.order,
        'Ajuda: Elevação da Parede ' + wall.order,
        'Toque no número de um elemento no desenho para abrir sua coleta.'
      )
    : null;
  return (
    '<div class="pro-elevation-preview" aria-label="Elevação da Parede ' +
    wall.order +
    '"><div class="heading-with-info pro-elevation-heading"><span>Parede ' +
    wall.order +
    ' · vista de frente</span>' +
    (elevTip ? elevTip.btn : '') +
    '</div>' +
    (elevTip ? elevTip.panel : '') +
    svg +
    ceilingDropSummaryHtml(ctx, wall, model) +
    sharedWallHtml(ctx, wall) +
    (pending
      ? '<div class="pro-elevation-pending"><strong>Elementos com medidas pendentes</strong><div>' +
        model.items
          .filter((item) => pendingOpeningMeasureIds(ctx.session, item.id).length)
          .map(
            (item) =>
              '<button type="button" class="pro-chip-edit" data-resume-element="' +
              ctx.escapeHtml(item.id) +
              '">Continuar ' +
              ctx.escapeHtml(item.label) +
              '</button>'
          )
          .join('') +
        '</div></div>'
      : '') +
    '<details class="pro-elevation-data"><summary>Cotas e conferência' +
    (pending || conflicts
      ? ' · ' + pending + ' incompleto(s), ' + conflicts + ' conflito(s)'
      : '') +
    (dropNeedsCheck ? ' · conferir rebaixo' : '') +
    '</summary>' +
    wallMeasures +
    notices +
    '<ol>' +
    rows +
    '</ol></details></div>'
  );
}

/**
 * @param {ProGuideViewCtx} ctx
 * @param {import('../domain/proSequence.js').ProWallItem} wall
 */
function wallDetailRow(ctx, wall, detail, addLabel, editLabel, _measureIdForDisplay, _hint) {
  const { escapeHtml } = ctx;
  const enabled = detail === 'height' ? Boolean(wall.heightMeasureId) : Boolean(wall[detail]);
  if (!enabled) {
    return `<button type="button" class="pro-chip-add" data-wall-detail="${detail}" data-wall-id="${escapeHtml(wall.id)}">+ ${escapeHtml(addLabel)}</button>`;
  }
  const ids = wallDetailMeasureIds(wall, detail);
  const steps = ctx.steps || stepsFromProSequence(ctx.session);
  const fields = measureFieldsHtml(ctx, ids, steps);
  const missing = ids.filter((id) =>
    hasPendingField(
      ctx.session.measures[id],
      steps.find((step) => step.id === id)
    )
  ).length;
  return `<details class="pro-detail-card${missing ? ' has-pendency' : ''}" data-detail-card="${detail}" ${missing ? 'open' : ''}>
    <summary>${escapeHtml(editLabel)} <span class="${missing ? 'measure-pending' : ''}">${missing ? missing + ' por medir' : 'Medidas registradas'}</span></summary>
    <div class="pro-chip-group">
    ${detail === 'ceilingDrop' || detail === 'baseboard' ? contextHelpHtml('Referência das extremidades', `<p>Extremidades medidas desde o canto ${wall[detail]?.horizontalOrigin === 'right' ? 'direito (leitura original importada)' : 'esquerdo'}, olhando de frente pelo interior.</p>`) : ''}
    ${fields}
    ${detail === 'ceilingDrop' || detail === 'baseboard' ? wallPositionCardHtml(ctx, wall.id, detail) : ''}
    <button type="button" class="pro-chip-remove" data-wall-detail="${detail}" data-wall-id="${escapeHtml(wall.id)}" data-wall-detail-off="1" aria-label="Remover ${escapeHtml(editLabel)}">Remover</button>
  </div></details>`;
}

/**
 * Mesmos chips de extra na timeline e no picker da parede — inserir e remover
 * no hospedeiro, não noutro menu.
 * @param {ProGuideViewCtx} ctx
 * @param {import('../domain/proSequence.js').ProWallItem} wall
 */
function wallExtrasHtml(ctx, wall) {
  return [
    wallDetailRow(
      ctx,
      wall,
      'height',
      'Pé-direito desta parede',
      'Pé-direito',
      wall.heightMeasureId,
      'Altura piso → teto só desta face, se for diferente do padrão do ambiente.'
    ),
    wallDetailRow(
      ctx,
      wall,
      'ceilingDrop',
      'Rebaixo de gesso / forro',
      'Rebaixo',
      wall.ceilingDrop?.depthMeasureId,
      '8 medidas: início, fim, queda desde o teto alto, profundidade para dentro do ambiente e os quatro cantos da face inferior. Largura e altura desde o piso são calculadas.'
    ),
    wallDetailRow(
      ctx,
      wall,
      'baseboard',
      'Rodapé',
      'Rodapé',
      wall.baseboard?.heightMeasureId,
      'Só se esta parede tiver rodapé. Paredes sem rodapé: não ligue.'
    ),
    wallDetailRow(
      ctx,
      wall,
      'plumb',
      'Prumo',
      'Prumo',
      wall.plumb?.deltaMeasureId,
      'Se esta parede “cai”. Dá para remover se ligou por engano.'
    ),
  ].join('');
}

function wallExtrasHelpPair(panelId) {
  return infoTipPair(
    panelId,
    'Ajuda: detalhes desta parede',
    'Adicione só o que existir nesta parede e confira o desenho depois de medir: <strong>Pé-direito</strong> (altura só desta face, se diferir do padrão); <strong>Rebaixo</strong> (8 medidas de início, fim, queda, profundidade e cantos); <strong>Rodapé</strong> (só se esta parede tiver); <strong>Prumo</strong> (se a parede inclina).'
  );
}

/**
 * @param {ProGuideViewCtx} ctx
 * @param {import('../domain/proSequence.js').ProWallItem} wall
 * @param {boolean} isLast
 */
function renderWallRow(ctx, wall, isLast, openings = []) {
  const { escapeHtml, session, fmt } = ctx;
  const lengthMm = session.measures[wall.lengthMeasureId]?.asBuiltMm ?? null;
  const turnText = cornerText(wall.turnDeg, wall.turnDirection);
  const extras = wallExtrasHtml(ctx, wall);
  const extrasTip = wallExtrasHelpPair(`info-pro-wall-extras-${wall.order}`);
  const openingAdds = OPENING_TYPES.map(
    (typeId) =>
      `<button type="button" class="pro-chip-add" data-opening-on-wall="${typeId}" data-wall-id="${escapeHtml(wall.id)}">+ ${escapeHtml(OPENING_TYPE_LABEL[typeId])}</button>`
  ).join('');
  const nestedOpenings = openings.length
    ? `<ul class="pro-wall-openings">${openings
        .map((opening) => renderOpeningRow(ctx, opening, wall, false))
        .join('')}</ul>`
    : '';
  return `<li>
    <details id="pro-wall-${wall.order}" class="pro-item pro-item-wall" data-item-id="${escapeHtml(wall.id)}" ${isLast ? 'open' : ''}>
      <summary class="pro-item-summary">
        <span class="pro-item-title">Parede ${wall.order}</span>
        <span class="pro-item-value">${escapeHtml(fmtOrPending(lengthMm, fmt))}</span>
        <span class="pro-item-turn">${escapeHtml(turnText)}</span>
      </summary>
      <div class="pro-item-body">
        ${elevationHtml(ctx, wall)}
        <div class="label-with-info"><span>Detalhes e elementos</span>${extrasTip.btn}</div>
        ${extrasTip.panel}
        <div class="pro-item-extras">${extras}${openingAdds}${technicalPickerHtml(wall.id)}</div>
        ${nestedOpenings}
        <div class="pro-item-actions">
          <button type="button" class="pro-item-edit" data-edit-id="${escapeHtml(wall.lengthMeasureId)}">Editar comprimento</button>
          <button type="button" class="pro-item-edit-turn" data-turn-wall-id="${escapeHtml(wall.id)}">Editar canto</button>
          <button type="button" class="pro-item-insert-wall" data-insert-wall-after="${escapeHtml(wall.id)}">Inserir parede a seguir</button>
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
  const sinkStone = opening.sinkAssembly
    ? sinkAssemblySummary(session, opening).groups.find((g) => g.kind === 'stone')?.components[0]
    : null;
  const offsetMm = session.measures[opening.offsetMeasureId]?.asBuiltMm ?? null;
  const endOffsetMm = opening.endOffsetMeasureId
    ? (session.measures[opening.endOffsetMeasureId]?.asBuiltMm ?? null)
    : null;
  const label = OPENING_TYPE_LABEL[opening.typeId] || opening.typeId;
  const hostLabel = hostWall ? `Parede ${hostWall.order}` : 'parede-anfitriã';
  const dimsText = Object.values(opening.dimMeasureIds)
    .map((id) => session.measures[id]?.asBuiltMm)
    .filter((mm) => mm != null)
    .map((mm) => fmt(mm))
    .join(' × ');
  const currentDimsText = opening.sinkAssembly
    ? [
        ['width', 'X'],
        ['thickness', 'Y · espessura'],
        ['depth', 'Z'],
      ]
        .filter(([key]) => sinkStone?.values[key] != null)
        .map(([key, axis]) => axis + ': ' + fmt(sinkStone.values[key]))
        .join(' · ')
    : dimsText;
  const endBit = endOffsetMm != null ? ` · ${escapeHtml(fmt(endOffsetMm))} até o outro canto` : '';
  const legacySinkTip = opening.sinkAssembly
    ? infoTipPair(
        `info-legacy-sink-${escapeHtml(opening.id)}`,
        'Ajuda: medições anteriores da pia',
        'As medidas abaixo pertencem à coleta simples anterior. A coleta detalhada identifica cada componente separadamente.'
      )
    : null;
  return `<li>
    <details class="pro-item pro-item-opening" data-item-id="${escapeHtml(opening.id)}" ${isLast || opening.sinkAssembly ? 'open' : ''}>
      <summary class="pro-item-summary">
        <span class="pro-item-title">${escapeHtml(label)} ${opening.order}</span>
        <span class="pro-item-value">${opening.sinkAssembly ? `na ${escapeHtml(hostLabel)} · pedra a ${escapeHtml(fmtOrPending(sinkStone?.values.wall_x ?? null, fmt))} do canto esquerdo` : opening.position3d ? `na ${escapeHtml(hostLabel)} · posição por referências X / Y / Z` : `na ${escapeHtml(hostLabel)}, a ${escapeHtml(fmtOrPending(offsetMm, fmt))} desde o canto ${opening.horizontalOrigin === 'right' ? 'direito' : 'esquerdo'}${endBit}`}</span>
        ${currentDimsText ? `<span class="pro-item-value">${escapeHtml(currentDimsText)}</span>` : ''}
      </summary>
      <div class="pro-item-body">
        ${sinkAssemblyHtml(ctx, opening)}
        ${opening.sinkAssembly && legacySinkTip ? `<details><summary>Medições anteriores da pia (registro preservado)</summary><div class="label-with-info"><span>Registro simples</span>${legacySinkTip.btn}</div>${legacySinkTip.panel}` : ''}
        ${opening.sinkAssembly ? '' : wallPositionCardHtml(ctx, opening.id)}
        ${opening.sinkAssembly ? '' : '<button type="button" class="pro-chip-edit" data-element-size="' + escapeHtml(opening.id) + '">Medir tamanho / profundidade da peça</button>'}
        ${opening.sinkAssembly ? (dimsText ? '<p>' + escapeHtml(dimsText) + '</p>' : '<p>Sem medidas anteriores.</p>') : measureFieldsHtml(ctx, Object.values(opening.dimMeasureIds))}
        ${opening.sinkAssembly ? '</details>' : ''}
        ${opening.typeId === 'window' && !opening.dimMeasureIds.top_gap ? '<button type="button" class="pro-chip-add" data-window-top-gap="' + escapeHtml(opening.id) + '">Conferir topo da janela até teto / gesso</button>' : ''}
        <div class="pro-item-actions">
          ${WALL_TECHNICAL_TYPES[opening.typeId] || opening.sinkAssembly ? '' : `<button type="button" class="pro-item-edit" data-edit-id="${escapeHtml(opening.offsetMeasureId)}">Editar canto ${opening.horizontalOrigin === 'right' ? 'direito' : 'esquerdo'} original</button>`}
          ${
            opening.endOffsetMeasureId &&
            !opening.sinkAssembly &&
            !WALL_TECHNICAL_TYPES[opening.typeId]
              ? `<button type="button" class="pro-item-edit" data-edit-id="${escapeHtml(opening.endOffsetMeasureId)}">Editar outro canto</button>`
              : ''
          }
          <button type="button" class="pro-item-remove-opening" data-remove-opening="${escapeHtml(opening.id)}">Remover desta parede</button>
        </div>
      </div>
    </details>
  </li>`;
}

/** @param {string|null} [wallId] */
function technicalPickerHtml(wallId = null) {
  return (
    '<details class="pro-technical-elements"><summary>Instalações e outros elementos</summary><div class="pro-picker-chips pro-element-grid">' +
    Object.entries(WALL_TECHNICAL_TYPES)
      .map(
        ([type, spec]) =>
          '<button type="button" class="pro-picker-chip" ' +
          (wallId
            ? 'data-opening-on-wall="' + escHtml(type) + '" data-wall-id="' + escHtml(wallId) + '"'
            : 'data-type="' + escHtml(type) + '"') +
          '>' +
          escHtml(spec.label) +
          '</button>'
      )
      .join('') +
    '</div></details>'
  );
}

function renderOpeningTypePicker() {
  const chips = OPENING_TYPES.map(
    (typeId) =>
      `<button type="button" class="pro-picker-chip" data-type="${escHtml(typeId)}">${escHtml(OPENING_TYPE_LABEL[typeId])}</button>`
  ).join('');
  return `<div class="pro-picker" role="group" aria-labelledby="pro-picker-heading">
    <h4 id="pro-picker-heading" tabindex="-1">Que tipo de elemento?</h4>
    <div class="pro-picker-chips">${chips}</div>${technicalPickerHtml()}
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
    <line x1="${vx - armLen}" y1="${vy}" x2="${vx}" y2="${vy}" stroke="${drawingColor('wall', currentSvgTheme())}" stroke-width="4" stroke-linecap="round"/>
    <line x1="${vx}" y1="${vy}" x2="${ox.toFixed(1)}" y2="${oy.toFixed(1)}" stroke="${drawingColor('wall', currentSvgTheme())}" stroke-width="4" stroke-linecap="round"/>
    <circle cx="${vx}" cy="${vy}" r="3" fill="var(--text)"/>
  </svg>`;
}

/**
 * @param {ProGuideViewCtx} ctx
 * @param {string} wallItemId
 */
function renderTurnPicker(ctx, wallItemId) {
  const { escapeHtml } = ctx;
  const sequence = ctx.session.proSequence || [];
  const wall = sequence.find((it) => it.kind === 'wall' && it.id === wallItemId);
  const order = wall?.order ?? '?';
  const openingsHere = sequence.filter(
    (it) => it.kind === 'opening' && it.hostWallId === wallItemId
  );
  const openingChips = OPENING_TYPES.map(
    (typeId) =>
      `<button type="button" class="pro-picker-chip" data-opening-on-wall="${escHtml(typeId)}" data-wall-id="${escapeHtml(wallItemId)}">${escapeHtml(OPENING_TYPE_LABEL[typeId])} nesta parede</button>`
  ).join('');
  const wallForElev = /** @type {import('../domain/proSequence.js').ProWallItem|undefined} */ (
    wall && wall.kind === 'wall' ? wall : undefined
  );
  const extras = wallForElev ? wallExtrasHtml(ctx, wallForElev) : '';
  const turnExtrasTip = wallExtrasHelpPair(`info-pro-turn-extras-${escapeHtml(wallItemId)}`);
  const turnTip = infoTipPair(
    'info-pro-turn',
    'Ajuda: esquerda, direita e ambiente aberto',
    'Percorra no sentido anti-horário (como no croqui). “À esquerda/direita” é olhando no sentido em que você está medindo. Se o cômodo não fecha (U, L, cozinha integrada à sala), toque <strong>Acaba aqui — ambiente aberto</strong> — o vão até a entrada não é parede.'
  );
  return `<div class="pro-picker pro-turn-picker" role="group" aria-labelledby="pro-picker-heading">
    ${wallStepperHtml(ctx, wallItemId)}
    <div class="heading-with-info">
      <h4 id="pro-picker-heading" tabindex="-1">${ctx.walk.wallSegments.some((segment) => segment.id === wallItemId) ? `Parede ${order} medida. O que vem agora?` : `Parede ${order} · coleta em andamento`}</h4>
      ${turnTip.btn}
    </div>
    ${turnTip.panel}
    <button type="button" class="secondary pro-summary-back" data-pro-summary>← Resumo do ambiente</button>
    <nav class="pro-section-nav" aria-label="Atalhos desta parede">
      <button type="button" data-pro-jump="pro-wall-details" aria-controls="pro-wall-details">Detalhes</button>
      <button type="button" data-pro-jump="pro-wall-elements" aria-controls="pro-wall-elements">Elementos</button>
      <button type="button" data-pro-jump="pro-wall-next" aria-controls="pro-wall-next">Próximo trecho</button>
    </nav>
    <details class="pro-location"><summary>Ver localização na planta</summary><div class="pro-plan-preview">${planSvg(ctx, 320, 220)}</div></details>
    ${wallForElev ? elevationHtml(ctx, wallForElev) : ''}
    <div class="heading-with-info">
      <h5 id="pro-wall-details" class="pro-picker-sub pro-nav-target" tabindex="-1">Nesta parede, ligue só o que existir:</h5>
      ${turnExtrasTip.btn}
    </div>
    ${turnExtrasTip.panel}
    <div class="pro-item-extras">${extras}</div>
    <h5 id="pro-wall-elements" class="pro-picker-sub pro-nav-target" tabindex="-1">Adicionar elemento nesta parede</h5>
    <ul class="pro-wall-openings">${openingsHere.map((o) => renderOpeningRow(ctx, /** @type {import('../domain/proSequence.js').ProOpeningItem} */ (o), wallForElev, false)).join('')}</ul>
    <div class="pro-picker-chips pro-element-grid">${openingChips}</div>${technicalPickerHtml(wallItemId)}
    <h5 id="pro-wall-next" class="pro-picker-sub pro-nav-target" tabindex="-1">No fim desta parede, o próximo trecho encontra outro:</h5>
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
    <button type="button" class="pro-picker-chip pro-turn-continue">Voltar ao resumo do ambiente</button>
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
  const bits = [`${wallCount} parede(s)`, `${openingCount} elemento(s)`];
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
    if (walk.routeIsCcw === false) {
      closureHtml += `<p class="alert warn">Percurso fechado no sentido horário. A convenção de campo é anti-horário (P1 = entrada, faces Int à esquerda).</p>`;
    }
    if (walk.turnSumOk === false) {
      closureHtml += `<p class="alert warn">Soma dos giros ${Math.round(walk.signedTurnDeg)}° (esperado ±360°). O fecho linear não foi desfeito; o app não inventa mm.</p>`;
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
    return `<p class="alert warn">Altura de referência: ainda não medida. Meça do piso ao teto; paredes com altura própria usam sua própria medida. <button type="button" class="pro-chip-edit" data-edit-id="${PRO_GLOBAL_CEILING_HEIGHT_ID}">Medir agora</button></p>`;
  }
  return `<p class="help-rule">Pé-direito padrão: ${escapeHtml(fmt(mm))} <button type="button" class="pro-chip-edit" data-edit-id="${PRO_GLOBAL_CEILING_HEIGHT_ID}">Editar</button></p>`;
}

/**
 * Barra rápida sempre visível para o Pé-direito padrão no topo de `2 · Medir` (F-03),
 * sem depender de abrir `<details id="pro-room-summary">`.
 * @param {ProGuideViewCtx} ctx
 */
function quickCeilingBarHtml(ctx) {
  const { session, fmt, escapeHtml } = ctx;
  const locale = session?.settings?.locale;
  const mm = session.measures[PRO_GLOBAL_CEILING_HEIGHT_ID]?.asBuiltMm ?? null;
  const label = systemText('Pé-direito padrão', locale);
  if (mm == null) {
    return `<div class="pro-ceiling-quick-bar is-pending" id="pro-ceiling-quick-bar">
      <div class="pro-ceiling-quick-copy">
        <strong>${escapeHtml(label)}</strong>
        <span class="measure-pending">${escapeHtml(systemText('Não definido — necessário para elevações', locale))}</span>
      </div>
      <button type="button" class="secondary pro-ceiling-quick-btn" data-ceiling-quick-id="${PRO_GLOBAL_CEILING_HEIGHT_ID}">${escapeHtml(systemText('Definir agora', locale))}</button>
    </div>`;
  }
  return `<div class="pro-ceiling-quick-bar" id="pro-ceiling-quick-bar">
    <div class="pro-ceiling-quick-copy">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(fmt(mm))}</strong>
    </div>
    <button type="button" class="secondary pro-ceiling-quick-btn" data-ceiling-quick-id="${PRO_GLOBAL_CEILING_HEIGHT_ID}">${escapeHtml(systemText('Editar', locale))}</button>
  </div>`;
}

/**
 * Stepper horizontal persistente de paredes (`P1..Pn` + `+ Parede`) em `renderMain`
 * e `renderTurnPicker`, eliminando a armadilha de contexto (F-07).
 * @param {ProGuideViewCtx} ctx
 * @param {string|null} [activeWallId]
 */
function wallStepperHtml(ctx, activeWallId = null) {
  const { session, fmt, escapeHtml } = ctx;
  const locale = session?.settings?.locale;
  const walls = /** @type {import('../domain/proSequence.js').ProWallItem[]} */ (
    (session.proSequence || []).filter((it) => it.kind === 'wall')
  );
  if (!walls.length) return '';
  const finished = Boolean(session.proSequenceClosed || session.proSequenceOpen);
  const summaryChip = activeWallId
    ? `<button type="button" class="pro-wall-chip" data-pro-summary>${escapeHtml(systemText('Visão geral', locale))}</button>`
    : '';
  const wallChips = walls
    .map((w) => {
      const mm = session.measures[w.lengthMeasureId]?.asBuiltMm ?? null;
      const isCurrent = activeWallId === w.id;
      const valText = mm != null ? ` · ${escapeHtml(fmt(mm))}` : '';
      if (activeWallId) {
        return `<button type="button" class="pro-wall-chip${isCurrent ? ' is-active' : ''}" data-wall-chip-id="${escapeHtml(w.id)}"${isCurrent ? ' aria-current="step"' : ''}>P${w.order}${valText}</button>`;
      }
      return `<button type="button" class="pro-wall-chip" data-pro-jump="pro-wall-${w.order}">P${w.order}${valText}</button>`;
    })
    .join('');
  const addChip = !finished
    ? `<button type="button" class="pro-wall-chip pro-wall-chip-add" data-pro-coach-add-wall>+ ${escapeHtml(systemText('Parede', locale))} ${walls.length + 1}</button>`
    : '';
  return `<nav class="pro-wall-stepper" aria-label="${escapeHtml(systemText('Paredes do ambiente', locale))}">${summaryChip}${wallChips}${addChip}</nav>`;
}

/**
 * Faixa "próximo passo" — o percurso precisa mandar, não a lista de extras.
 * @param {ProGuideViewCtx} ctx
 */
function coachHtml(ctx) {
  const locale = ctx.session?.settings?.locale;
  const sequence = ctx.session.proSequence || [];
  const walls = sequence.filter((it) => it.kind === 'wall');
  const wallCount = walls.length;
  const closed = Boolean(ctx.session.proSequenceClosed);
  const open = Boolean(ctx.session.proSequenceOpen);
  if (wallCount === 0) {
    const tip = infoTipPair(
      'info-pro-coach',
      uiText('Ajuda: por onde começar o percurso', 'Help: where to start the walk', locale),
      uiText(
        'Meça a Parede 1 a partir do batente interno da porta de entrada, no sentido anti-horário. Depois de cada trecho o app pergunta se tem porta/janela e se o próximo vira à esquerda ou à direita. Pé-direito, rebaixo, rodapé, prumo, porta e janela ligam <strong>nesta parede</strong> e dão para remover. Forro que desce junto da janela não é viga. Pilar e viga estrutural só se existirem no cômodo.',
        'Measure Wall 1 starting from the interior jamb of the entry door, going counter-clockwise. After each segment, the app asks whether there is a door/window and whether the next wall turns left or right. Ceiling height, drop ceiling, baseboard, plumb, door, and window attach to <strong>this wall</strong> and can be removed. A bulkhead dropping next to a window is not a structural beam. Record columns and structural beams only when present.',
        locale
      )
    );
    return `<div class="pro-coach" role="status">
      <div class="heading-with-info">
        <p class="pro-coach-title">${ctx.escapeHtml(uiText('Próximo passo', 'Next step', locale))}</p>
        ${tip.btn}
      </div>
      ${tip.panel}
      <p class="help-rule pro-coach-sub">${ctx.escapeHtml(uiText('Comece à esquerda da entrada e siga no sentido anti-horário (P1 → P2 → …).', 'Start to the left of the entry door and go counter-clockwise (P1 → P2 → …).', locale))}</p>
      <button type="button" class="pro-coach-cta" data-pro-coach-add-wall>${ctx.escapeHtml(uiText('+ Medir Parede 1', '+ Measure Wall 1', locale))}</button>
    </div>`;
  }
  if (open) {
    const tip = infoTipPair(
      'info-pro-coach',
      uiText('Ajuda: ambiente aberto', 'Help: open room', locale),
      uiText(
        'O percurso terminou sem fechar. O vão tracejado na planta é a integração com o outro ambiente (sala, corredor…). Pé-direito e rebaixo de gesso ficam na parede. Ainda pode medir rodapé, pilar, MEP. Sem o extra? Toque “Não tem” em Outras medidas. “Continuar percurso” reabre se faltar parede.',
        'The walk ended without closing a loop. The dashed span on the plan represents the open boundary into an adjacent space. Ceiling height and drop ceiling stay attached to each wall. You can still record baseboards, columns, and MEP points. Use “Continue walk” to reopen if a wall is missing.',
        locale
      )
    );
    return `<div class="pro-coach" role="status">
      <div class="heading-with-info">
        <p class="pro-coach-title">${ctx.escapeHtml(uiText('Ambiente aberto', 'Open room', locale))}</p>
        ${tip.btn}
      </div>
      ${tip.panel}
    </div>`;
  }
  if (closed) {
    const tip = infoTipPair(
      'info-pro-coach',
      uiText('Ajuda: perímetro fechado', 'Help: closed perimeter', locale),
      uiText(
        'A planta já mostra o cômodo fechado. Pé-direito e rebaixo de gesso ficam na parede. Agora só o extra que existir: rodapé, pilar, viga estrutural, MEP. Sem o extra? Toque “Não tem” em Outras medidas.',
        'The floor plan now shows the closed room perimeter. Ceiling height and drop ceiling stay attached to each wall. Next, measure only extra elements that exist (baseboards, columns, structural beams, MEP).',
        locale
      )
    );
    return `<div class="pro-coach" role="status">
      <div class="heading-with-info">
        <p class="pro-coach-title">${ctx.escapeHtml(uiText('Perímetro fechado', 'Closed perimeter', locale))}</p>
        ${tip.btn}
      </div>
      ${tip.panel}
    </div>`;
  }
  const nextN = wallCount + 1;
  const tip = infoTipPair(
    'info-pro-coach',
    uiText('Ajuda: próxima parede ou terminar', 'Help: next wall or finish walk', locale),
    uiText(
      'Meça o trecho depois do último canto. Se o cômodo volta à entrada, feche o perímetro (mínimo 3 paredes). Se é aberto — U, L, cozinha integrada à sala — termine como <strong>ambiente aberto</strong> (mínimo 2 paredes); o vão até a entrada não é parede.',
      'Measure the segment after the last corner. If the room returns to the entry door, close the perimeter (at least 3 walls). If it is open — U-shaped, L-shaped, or integrated — finish as an <strong>open room</strong> (at least 2 walls); the open span back to the entry is not a wall.',
      locale
    )
  );
  return `<div class="pro-coach" role="status">
    <div class="heading-with-info">
      <p class="pro-coach-title">${ctx.escapeHtml(uiText('Próximo passo', 'Next step', locale))}</p>
      ${tip.btn}
    </div>
    ${tip.panel}
    <p class="help-rule pro-coach-sub">${ctx.escapeHtml(
      uiText(
        wallCount >= 3
          ? 'Siga no sentido anti-horário ou finalize na barra inferior: Fechar perímetro (volta à entrada) ou Ambiente aberto.'
          : 'Siga no sentido anti-horário (mín. 2 paredes para Ambiente aberto; 3 para Fechar perímetro).',
        wallCount >= 3
          ? 'Continue counter-clockwise or finish on the bottom bar: Close perimeter (returns to entry) or Open room.'
          : 'Continue counter-clockwise (min. 2 walls for Open room; 3 to Close perimeter).',
        locale
      )
    )}</p>
    <button type="button" class="pro-coach-cta" data-pro-coach-add-wall>${ctx.escapeHtml(uiText(`+ Medir Parede ${nextN}`, `+ Measure Wall ${nextN}`, locale))}</button>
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
  const lastId = sequence.length ? sequence[sequence.length - 1].id : null;
  const hostedIds = new Set();
  const rows = walls
    .map((wall) => {
      const hosted = /** @type {import('../domain/proSequence.js').ProOpeningItem[]} */ (
        sequence.filter((it) => it.kind === 'opening' && it.hostWallId === wall.id)
      );
      hosted.forEach((o) => hostedIds.add(o.id));
      const isLast = wall.id === lastId || hosted.some((o) => o.id === lastId);
      return renderWallRow(ctx, wall, isLast, hosted);
    })
    .join('');
  const locale = session?.settings?.locale;
  const pathTip = infoTipPair(
    'info-pro-path',
    uiText('Ajuda: percurso e ambiente aberto', 'Help: room walk and open spaces', locale),
    uiText(
      'Inicie o percurso no batente interno da porta de entrada, em sentido anti-horário. Para medir cada parede, olhe de frente pelo interior: zero no canto inferior esquerdo. Depois de cada parede: porta/janela neste trecho e se o próximo vira à esquerda ou à direita. Cômodo fechado = volta à entrada. Cômodo aberto (U, L, integrado) = termine o percurso; o vão até a entrada não é parede.',
      'Start the walk at the interior jamb of the entry door, going counter-clockwise. Face each wall from the inside: origin (0) is at the bottom-left corner. After each wall: record doors/windows on that segment and whether the next wall turns left or right. Closed room = returns to entry. Open room (U, L, integrated) = finish the walk; the open span back to entry is not a wall.',
      locale
    )
  );

  return `<div class="pro-col-visual">
    ${coachHtml(ctx)}
    ${quickCeilingBarHtml(ctx)}
    <div id="pro-plan-preview" class="pro-plan-preview">${planSvg(ctx, 340, 280)}</div>
    ${drawingLegendHtml(locale)}
    ${sharedSurfacesHtml(ctx)}
    <details id="pro-room-summary" class="pro-room-summary context-help"><summary>${ctx.escapeHtml(uiText('Resumo do ambiente', 'Room summary', locale))}</summary>${countLineHtml(ctx)}${defaultCeilingHeightHtml(ctx)}</details>
  </div>
  <div class="pro-col-work">
    <div class="heading-with-info">
      <h3 id="pro-percurso-heading" class="pro-section-heading" tabindex="-1">${ctx.escapeHtml(uiText('Percurso', 'Walk sequence', locale))}</h3>
      ${pathTip.btn}
    </div>
    ${pathTip.panel}
    ${wallStepperHtml(ctx, null)}
    ${walls.length > 1 ? `<div class="pro-wall-navigation"><label for="pro-wall-select">${ctx.escapeHtml(uiText('Ir para uma parede', 'Jump to wall', locale))}</label><select id="pro-wall-select"><option value="">${ctx.escapeHtml(uiText('Selecione a parede…', 'Select a wall…', locale))}</option>${walls.map((wall) => `<option value="pro-wall-${wall.order}">${ctx.escapeHtml(uiText(`Parede ${wall.order}`, `Wall ${wall.order}`, locale))} · ${ctx.escapeHtml(fmtOrPending(session.measures[wall.lengthMeasureId]?.asBuiltMm ?? null, ctx.fmt))}</option>`).join('')}</select></div>` : ''}
    <ul class="pro-timeline">${rows}</ul>${handoffHtml(ctx)}
  </div>`;
}

/**
 * @param {ProGuideViewCtx} ctx
 */
export function renderProGuideView(ctx) {
  ctx = { ...ctx, spatial: buildSpatialElements(ctx.session, ctx.walk) };
  const host = ctx.$('pro-guide-view');
  if (!host) return;
  const pending = Boolean(ctx.pendingAction);
  const navigationKey =
    ctx.session.id +
    '|' +
    (ctx.pendingAction?.kind === 'turn'
      ? ctx.pendingAction.wallItemId
      : ctx.pendingAction?.kind || 'summary');
  const expanded = new Set(
    (host.dataset?.navigationKey === navigationKey
      ? [...host.querySelectorAll('details[open]')]
      : []
    )
      .filter(
        (el) =>
          el.hasAttribute('data-sink-expand') ||
          el.querySelector('.sink-assembly') ||
          (el.id && el.classList.contains('context-help'))
      )
      .map((el) => el.getAttribute('data-sink-expand') || el.getAttribute('data-item-id') || el.id)
      .filter(Boolean)
  );
  if (host.dataset) host.dataset.navigationKey = navigationKey;
  host.innerHTML = pending ? renderPending(ctx) : renderMain(ctx);
  host.querySelectorAll('details').forEach((el) => {
    const key = el.getAttribute('data-sink-expand') || el.getAttribute('data-item-id') || el.id;
    if (key && expanded.has(key)) el.open = true;
  });
  const topInset = ctx.$('app-topbar')?.getBoundingClientRect?.().height || 0;
  host.style?.setProperty('--pro-scroll-offset', `${Math.ceil(topInset) + 12}px`);
  wire(ctx, host);
  // A entrada no topo é coordenada pelo shell, após a renderização completa.
}

/**
 * @param {ProGuideViewCtx} ctx
 * @param {HTMLElement} host
 */
function wire(ctx, host) {
  host.querySelectorAll('[data-adopt-front-left]').forEach((el) =>
    el.addEventListener('click', () => {
      const item = el.getAttribute('data-position-item');
      if (item) ctx.onAdoptFrontLeft?.(item, el.getAttribute('data-position-detail') || null);
    })
  );
  host.querySelectorAll('[data-start-position]').forEach((el) =>
    el.addEventListener('click', () => {
      const item = el.getAttribute('data-position-item');
      if (item) ctx.onStartPosition?.(item, el.getAttribute('data-position-detail') || null);
    })
  );
  host.querySelectorAll('[data-element-size]').forEach((el) =>
    el.addEventListener('click', () => {
      const sizeId = el.getAttribute('data-element-size');
      if (sizeId) ctx.onMeasureElementSize?.(sizeId);
    })
  );
  /** @param {string|null} id */
  const jumpTo = (id) => {
    const target = id ? ctx.$(id) : null;
    if (!target || !host.contains(target)) return;
    if (target.tagName === 'DETAILS') /** @type {HTMLDetailsElement} */ (target).open = true;
    const focusTarget = /** @type {HTMLElement} */ (target.querySelector('summary') || target);
    target.scrollIntoView({ block: 'start', behavior: 'auto' });
    focusTarget.focus({ preventScroll: true });
  };
  host.querySelectorAll('[data-pro-jump]').forEach((el) => {
    el.addEventListener('click', () => jumpTo(el.getAttribute('data-pro-jump')));
  });
  host.querySelector('#pro-wall-select')?.addEventListener('change', (event) => {
    const select = /** @type {HTMLSelectElement} */ (event.currentTarget);
    jumpTo(select.value);
    select.value = '';
  });
  host.querySelectorAll('[data-pro-summary]').forEach((el) => {
    el.addEventListener('click', () => ctx.onCancelPendingAction());
  });
  host.querySelectorAll('[data-wall-chip-id]').forEach((el) => {
    el.addEventListener('click', () => {
      const wallId = el.getAttribute('data-wall-chip-id');
      if (wallId) ctx.onEditTurn(wallId);
    });
  });
  host.querySelectorAll('[data-ceiling-quick-id]').forEach((el) => {
    el.addEventListener('click', () => {
      const id = el.getAttribute('data-ceiling-quick-id');
      if (id) ctx.onEditField(id);
    });
  });
  host.querySelectorAll('[data-elevation-element], [data-resume-element]').forEach((el) => {
    const open = () => {
      const id =
        el.getAttribute('data-elevation-element') || el.getAttribute('data-resume-element');
      if (id) ctx.onResumeElement?.(id);
    };
    el.addEventListener('click', open);
    if (el.hasAttribute('data-elevation-element'))
      el.addEventListener('keydown', (event) => {
        const keyEvent = /** @type {KeyboardEvent} */ (event);
        if (keyEvent.key === 'Enter' || keyEvent.key === ' ') {
          keyEvent.preventDefault();
          open();
        }
      });
  });
  host.querySelector('[data-pro-review]')?.addEventListener('click', () => ctx.onReview?.());
  bindSinkAssemblyEvents(host, ctx);
  host.querySelectorAll('[data-edit-id], [data-shared-edit]').forEach((el) => {
    el.addEventListener('click', () => {
      const id = el.getAttribute('data-edit-id') || el.getAttribute('data-shared-edit');
      if (id) ctx.onEditField(id);
    });
    if (el.hasAttribute('data-shared-source'))
      el.addEventListener('keydown', (event) => {
        const key = /** @type {KeyboardEvent} */ (event).key;
        if (key === 'Enter' || key === ' ') {
          event.preventDefault();
          const id = el.getAttribute('data-edit-id') || el.getAttribute('data-shared-edit');
          if (id) ctx.onEditField(id);
        }
      });
  });
  host.querySelectorAll('[data-wall-detail]').forEach((el) => {
    el.addEventListener('click', () => {
      const detail = /** @type {'height'|'ceilingDrop'|'plumb'|'baseboard'} */ (
        el.getAttribute('data-wall-detail')
      );
      const wallId = el.getAttribute('data-wall-id');
      const off = el.getAttribute('data-wall-detail-off') === '1';
      if (detail && wallId) ctx.onToggleWallDetail(wallId, detail, !off);
    });
  });
  host.querySelectorAll('[data-window-top-gap]').forEach((el) => {
    el.addEventListener('click', () => {
      const id = el.getAttribute('data-window-top-gap');
      if (id) ctx.onMeasureWindowTopGap?.(id);
    });
  });
  host.querySelectorAll('[data-remove-opening]').forEach((el) => {
    el.addEventListener('click', () => {
      const id = el.getAttribute('data-remove-opening');
      if (id && typeof ctx.onRemoveOpening === 'function') ctx.onRemoveOpening(id);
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
  host.querySelectorAll('[data-insert-wall-after]').forEach((el) => {
    el.addEventListener('click', () => {
      const wallId = el.getAttribute('data-insert-wall-after');
      if (wallId && typeof ctx.onInsertWallAfter === 'function') ctx.onInsertWallAfter(wallId);
    });
  });
  host.querySelectorAll('[data-finish-open]').forEach((el) => {
    el.addEventListener('click', () => {
      if (typeof ctx.onFinishOpen === 'function') ctx.onFinishOpen();
    });
  });
  host.querySelectorAll('[data-opening-on-wall]').forEach((el) => {
    el.addEventListener('click', () => {
      const typeId = el.getAttribute('data-opening-on-wall');
      const fromChip = el.getAttribute('data-wall-id');
      const p = ctx.pendingAction;
      const wallId = fromChip || (p && p.kind === 'turn' ? p.wallItemId : '');
      if (typeId && wallId && typeof ctx.onOpeningOnWall === 'function') {
        ctx.onOpeningOnWall(typeId, wallId);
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

/**
 * Detalhes ativados da parede têm cotas por coletar. Recomendações e bônus
 * só viram dívida com adiamento, restrição de coleta ou recoleta registrada.
 * @param {import('../domain/session.js').MeasureEntry|undefined} entry
 * @param {import('../domain/guide.js').GuideStep|undefined} step
 */
function hasPendingField(entry, step) {
  return (
    !isMeasureResolved(entry) &&
    ((step?.collectionTier !== 'bonus' &&
      step?.collectionTier !== 'optional' &&
      step?.collectionTier !== 'recommended') ||
      entry?.needsRecollect ||
      entry?.status === 'recollect' ||
      entry?.status === 'unmeasured' ||
      entry?.status === 'later' ||
      entry?.measureLater)
  );
}

/** Todas as cotas ficam editáveis no contexto do elemento.
 * @param {ProGuideViewCtx} ctx
 * @param {string[]} ids
 * @param {import('../domain/guide.js').GuideStep[]} [steps]
 */
function measureFieldsHtml(ctx, ids, steps = ctx.steps || stepsFromProSequence(ctx.session)) {
  const locale = ctx.session?.settings?.locale;
  const [bonusLabel, recommendedLabel] =
    locale === 'en-US' ? ['Bonus', 'Recommended'] : ['Bônus', 'Recomendável'];
  const conflicts = new Set(
    Object.values(ctx.session.measureConflicts || {}).map((conflict) => conflict?.measureId)
  );
  return (
    '<div class="pro-measure-fields">' +
    ids
      .map((id) => {
        const step = steps.find((item) => item.id === id);
        const entry = ctx.session.measures[id];
        const label = step?.title ? systemText(step.title, locale) : id;
        const pending = hasPendingField(entry, step);
        const optional = !pending && !isMeasureResolved(entry);
        const bonus = step?.collectionTier === 'bonus';
        let value = fmtOrPending(entry?.asBuiltMm, ctx.fmt);
        if (optional) value = bonus ? bonusLabel : recommendedLabel;
        else if (entry?.status === 'recollect')
          value = uiText('Conferir leitura', 'Recheck reading', locale);
        else if (entry?.notApplicable || entry?.status === 'absent') value = 'N/A';
        const optionalClass = bonus ? ' measure-bonus' : ' measure-recommended';
        const statusClass = pending
          ? ' measure-pending'
          : conflicts.has(id)
            ? ' measure-issue-pending'
            : optional
              ? optionalClass
              : '';
        return (
          '<button type="button" class="pro-chip-edit' +
          statusClass +
          '" data-edit-id="' +
          ctx.escapeHtml(id) +
          '"><span>' +
          ctx.escapeHtml(label) +
          '</span><strong>' +
          ctx.escapeHtml(value) +
          '</strong></button>'
        );
      })
      .join('') +
    '</div>'
  );
}

/** @param {ProGuideViewCtx} ctx */
function handoffHtml(ctx) {
  const steps = (ctx.steps || stepsFromProSequence(ctx.session)).filter(
    (step) => step.kind === 'measure' && isSurveyDebtStep(ctx.session, step.id)
  );
  const pending = steps.filter((step) => {
    const entry = ctx.session.measures[step.id];
    if (entry?.status === 'absent' || entry?.notApplicable) return false;
    return entry?.status !== 'ok' || !Number.isFinite(entry?.asBuiltMm);
  });
  const applicable = steps.filter((step) => {
    const entry = ctx.session.measures[step.id];
    return entry?.status !== 'absent' && !entry?.notApplicable;
  });
  const completed = applicable.length - pending.length;
  const recheck = pending.filter((step) => ctx.session.measures[step.id]?.status === 'recollect');
  const next = recheck[0] || pending[0];
  const finished = ctx.session.proSequenceClosed || ctx.session.proSequenceOpen;
  const locale = ctx.session?.settings?.locale;
  const list = pending
    .map(
      (step) =>
        '<li><button type="button" class="pro-chip-edit measure-pending" data-edit-id="' +
        ctx.escapeHtml(step.id) +
        '">' +
        ctx.escapeHtml(systemText(step.title, locale)) +
        ' — ' +
        (ctx.session.measures[step.id]?.status === 'recollect'
          ? uiText('conferir leitura', 'recheck reading', locale)
          : uiText('medir', 'measure', locale)) +
        '</button></li>'
    )
    .join('');
  const handoffTip = infoTipPair(
    'pro-handoff-help',
    uiText('O que conferir antes de entregar', 'What to verify before handoff', locale),
    (finished
      ? uiText('Percurso encerrado.', 'Walk completed.', locale)
      : uiText(
          'Ainda falta encerrar o percurso como fechado ou aberto.',
          'Still need to close the perimeter or finish as an open room.',
          locale
        )) +
      ' ' +
      uiText(
        `${pending.length} medida(s) para conferir. O progresso considera as medidas cadastradas; confira também se todos os elementos do ambiente foram incluídos e revise os avisos nos desenhos.`,
        `${pending.length} measurement(s) to check. Progress counts registered measurements; verify all room elements were included and review warnings on the drawings.`,
        locale
      )
  );
  return (
    '<section class="pro-handoff" aria-labelledby="pro-handoff-heading"><div class="heading-with-info"><h3 id="pro-handoff-heading" tabindex="-1">' +
    ctx.escapeHtml(uiText('Conferência', 'Verification', locale)) +
    '</h3>' +
    handoffTip.btn +
    '</div>' +
    handoffTip.panel +
    '<div class="pro-collection-progress"><label for="pro-measure-progress">' +
    ctx.escapeHtml(
      uiText(
        `${completed} de ${applicable.length} medidas cadastradas confirmadas`,
        `${completed} of ${applicable.length} registered measurements confirmed`,
        locale
      )
    ) +
    '</label><progress id="pro-measure-progress" value="' +
    completed +
    '" max="' +
    Math.max(applicable.length, 1) +
    '"></progress><p class="' +
    (pending.length ? 'measure-pending' : '') +
    '">' +
    ctx.escapeHtml(
      uiText(
        `${pending.length - recheck.length} por medir · ${recheck.length} para conferir novamente`,
        `${pending.length - recheck.length} to measure · ${recheck.length} to recheck`,
        locale
      )
    ) +
    '</p></div>' +
    (next
      ? '<button type="button" class="pro-resume-next" data-edit-id="' +
        ctx.escapeHtml(next.id) +
        '">' +
        ctx.escapeHtml(
          recheck.length
            ? uiText('Conferir leitura: ', 'Recheck reading: ', locale)
            : uiText('Continuar coleta: ', 'Continue collection: ', locale)
        ) +
        ctx.escapeHtml(systemText(next.title, locale)) +
        '</button>'
      : '') +
    (pending.length
      ? '<details id="pro-pending-measures" class="context-help"><summary class="measure-pending">' +
        ctx.escapeHtml(
          uiText(
            `Medidas pendentes (${pending.length})`,
            `Pending measurements (${pending.length})`,
            locale
          )
        ) +
        '</summary><ul class="pro-pending-list">' +
        list +
        '</ul></details>'
      : '') +
    '<button type="button" class="' +
    (next ? 'secondary' : '') +
    '" data-pro-review>' +
    ctx.escapeHtml(
      uiText('Revisar desenhos e preparar as-built', 'Review drawings and prepare as-built', locale)
    ) +
    '</button></section>'
  );
}
