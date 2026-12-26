// @ts-check
import { isLightThemeActive } from '../domain/fieldPrefs.js';
import { uiText } from '../domain/uiSystemText.js';
import { guideCatalogEnglish } from '../domain/guideEnglishCatalog.js';
import { drawingColor } from '../domain/drawingPalette.js';
import { contextHelpHtml } from './contextHelp.js';
import { infoTipPair } from './infoTips.js';
import { WALL_FRONT_HELP } from '../domain/wallFrame.js';
import { findPositionSubject, resolveWallHeightMm } from '../domain/proSequence.js';
import {
  openingBoxSize,
  wallDetailBoxSize,
  resolveWallPosition,
  POSITION_AXIS_ORDER,
  POSITION_AXIS_LABELS,
  POSITION_REFERENCES,
  POSITION_ANCHORS,
  positionMm,
} from '../domain/wallPosition.js';
import { fitTransform, toSvg } from '../domain/floorPlanView.js';

const positionText = (text, locale) => uiText(text, guideCatalogEnglish(text) ?? text, locale);

/** @param {any} ctx @param {string} itemId @param {string|null} [detail] */
export function wallPositionCardHtml(ctx, itemId, detail = null) {
  const found = findPositionSubject(ctx.session, itemId, detail);
  if (!found) return '';
  const e = ctx.escapeHtml;
  const tr = (pt, en) => uiText(pt, en, ctx.session.settings?.locale);
  const data =
    ' data-position-item="' + e(itemId) + '" data-position-detail="' + e(detail || '') + '"';
  const position = found.subject.position3d;
  if (!position)
    return (
      '<div class="pro-position-start"><button type="button" class="pro-chip-edit" data-start-position' +
      data +
      '>' +
      tr('Posicionar em X, Y e Z', 'Set X, Y and Z position') +
      '</button>' +
      contextHelpHtml(
        tr('Como posicionar o elemento', 'How to position the element'),
        '<p>' +
          tr(
            'Escolha canto esquerdo/direito, piso/teto e a face da parede. Serão coletadas 3 posições; as medidas originais ficam preservadas.',
            'Choose the left or right corner, floor or ceiling and wall face. Collect three positions. The original measurements are preserved.'
          ) +
          '</p>'
      ) +
      '</div>'
    );
  const shape =
    found.item.kind === 'opening'
      ? openingBoxSize(found.item, ctx.session.measures)
      : wallDetailBoxSize(
          found.item,
          /** @type {'ceilingDrop'|'baseboard'} */ (detail),
          ctx.session.measures
        );
  const wall = /** @type {import('../domain/proSequence.js').ProWallItem} */ (found.wall);
  const height = wall ? resolveWallHeightMm(ctx.session, wall) : null;
  const width = wall ? positionMm(ctx.session.measures, wall.lengthMeasureId) : null;
  const box = resolveWallPosition(position, shape, { length: width, height }, ctx.session.measures);
  const rows = POSITION_AXIS_ORDER.map((axis) => {
    const c = position[axis];
    const mm = positionMm(ctx.session.measures, c.measureId);
    return (
      '<div class="pro-position-axis"><strong>' +
      positionText(POSITION_AXIS_LABELS[axis], ctx.session.settings?.locale) +
      '</strong><p>' +
      e(positionText(POSITION_REFERENCES[axis][c.reference], ctx.session.settings?.locale)) +
      ' → ' +
      e(positionText(POSITION_ANCHORS[axis][c.anchor], ctx.session.settings?.locale)) +
      '</p><button type="button" class="pro-chip-edit" data-edit-id="' +
      e(c.measureId) +
      '">' +
      (mm == null
        ? tr('Medir posição', 'Measure position')
        : e(ctx.fmt(mm)) + tr(' · editar', ' · edit')) +
      '</button></div>'
    );
  }).join('');
  const distances = [
    [tr('X · alvo desde canto esquerdo', 'X · target from left corner'), box.target.x],
    [tr('Y · alvo desde piso', 'Y · target from floor'), box.target.y],
    [tr('Z · alvo desde face da parede', 'Z · target from wall face'), box.target.z],
    [tr('Esquerda → borda esquerda', 'Left corner → left edge'), box.base.x],
    [
      tr('Borda direita → direita', 'Right edge → right corner'),
      box.base.x != null && shape.width != null && width != null
        ? width - box.base.x - shape.width
        : null,
    ],
    [tr('Piso → base', 'Floor → base'), box.base.y],
    [
      tr('Topo → teto alto', 'Top → upper ceiling'),
      box.base.y != null && shape.height != null && height != null
        ? height - box.base.y - shape.height
        : null,
    ],
    [tr('Face da parede → traseira (Z)', 'Wall face → rear face (Z)'), box.base.z],
  ]
    .filter(([, value]) => value != null)
    .map(
      ([label, value]) => '<div><dt>' + e(label) + '</dt><dd>' + e(ctx.fmt(value)) + '</dd></div>'
    )
    .join('');
  return (
    '<details class="pro-position-card"' +
    (box.missing.length ? ' open' : '') +
    '><summary>' +
    tr('Posição X / Y / Z', 'X / Y / Z position') +
    (box.missing.length ? tr(' · falta medir', ' · readings pending') : '') +
    '</summary>' +
    contextHelpHtml(
      tr('Referência da posição', 'Position reference'),
      '<p>' + e(positionText(WALL_FRONT_HELP, ctx.session.settings?.locale)) + '</p>'
    ) +
    '<div class="pro-position-axes">' +
    rows +
    '</div>' +
    (position.referenceMigrated
      ? '<p class="alert warn">' +
        tr(
          'Referência X importada do percurso e convertida para o lado correspondente da vista frontal. Confira se a sua leitura partiu do lado indicado acima.',
          'The route’s X reference was converted to the matching side in the front view. Check that you measured from the side shown above.'
        ) +
        '</p>'
      : '') +
    box.issues.map((text) => '<p class="alert warn">' + e(text) + '</p>').join('') +
    (distances
      ? contextHelpHtml(
          tr('Referências calculadas', 'Calculated references'),
          '<dl class="pro-position-distances">' + distances + '</dl>'
        )
      : '') +
    (position.referenceMigrated &&
    position.x.reference === 'end' &&
    positionMm(ctx.session.measures, position.x.measureId) != null
      ? (() => {
          const adoptTip = infoTipPair(
            'info-adopt-left-' + e(itemId) + '-' + e(detail || 'main'),
            tr('Ajuda: referência pela esquerda', 'Help: Left reference'),
            tr(
              'Ajusta o lado e a borda correspondentes, mantendo as leituras.',
              'Sets the corresponding side and edge while keeping the readings.'
            )
          );
          return (
            '<div class="label-with-info"><button type="button" class="pro-chip-edit" data-adopt-front-left' +
            data +
            '>' +
            tr('Minha leitura de ', 'My reading of ') +
            e(ctx.fmt(positionMm(ctx.session.measures, position.x.measureId))) +
            tr(' partiu da esquerda', ' started on the left') +
            '</button>' +
            adoptTip.btn +
            '</div>' +
            adoptTip.panel
          );
        })()
      : '') +
    sideViewHtml(
      ctx,
      box,
      height,
      detail === 'ceilingDrop'
        ? 'ceiling'
        : detail || ('typeId' in found.item ? found.item.typeId : 'wall'),
      itemId
    ) +
    '</details>'
  );
}
/** @param {any} ctx @param {ReturnType<typeof resolveWallPosition>} box @param {number|null} wallHeight */
function sideViewHtml(ctx, box, wallHeight, typeId, itemId = 'pos') {
  const tr = (pt, en) => uiText(pt, en, ctx.session.settings?.locale);
  const theme = isLightThemeActive() ? 'sun' : 'dark';
  const color = drawingColor(typeId, theme);
  const y = box.base.z ?? box.target.z;
  const z = box.base.y ?? box.target.y;
  if (y == null || z == null) return '';
  const depth = box.size.depth;
  const h = box.size.height;
  const maxZ = Math.max(wallHeight || 0, z + (h || 0), 1);
  const bounds = {
    minX: Math.min(0, y),
    minY: Math.min(0, z),
    maxX: Math.max(y + (depth || 0), 1),
    maxY: maxZ,
    width: 0,
    height: 0,
  };
  bounds.width = bounds.maxX - bounds.minX;
  bounds.height = bounds.maxY - bounds.minY;
  const t = fitTransform(bounds, 320, 220, 26);
  const p = (x, height) => toSvg({ x, y: height }, t);
  const floor = p(0, 0),
    ceiling = p(0, maxZ),
    base = p(y, z);
  const rect =
    depth != null && h != null && depth > 0 && h > 0 && box.base.z != null && box.base.y != null;
  const sideTip = infoTipPair(
    'info-side-view-' + ctx.escapeHtml(itemId),
    tr('Ajuda: Vista lateral', 'Help: Side view'),
    rect
      ? tr(
          'Contorno em escala; o círculo destaca peças pequenas.',
          'Outline to scale. The circle highlights small components.'
        )
      : tr(
          'Símbolo de posição; tamanho da peça ainda não medido.',
          'Position marker. Component size is still unmeasured.'
        )
  );
  const shape = rect
    ? '<rect x="' +
      base.x.toFixed(1) +
      '" y="' +
      p(y, z + h).y.toFixed(1) +
      '" width="' +
      (depth * t.scale).toFixed(1) +
      '" height="' +
      (h * t.scale).toFixed(1) +
      '" fill="' +
      color +
      '" fill-opacity="0.45" stroke="currentColor"/>'
    : '<circle cx="' +
      base.x.toFixed(1) +
      '" cy="' +
      base.y.toFixed(1) +
      '" r="5" fill="' +
      color +
      '"/>';
  return (
    '<div class="pro-position-side"><div class="label-with-info"><strong>' +
    tr('Vista lateral · profundidade e altura', 'Side view · depth and height') +
    '</strong>' +
    sideTip.btn +
    '</div>' +
    sideTip.panel +
    '<svg viewBox="0 0 320 220" role="img" aria-label="' +
    tr(
      'Posição lateral em relação à face da parede e ao piso',
      'Side view of the position relative to the wall face and floor'
    ) +
    '"><line x1="' +
    floor.x.toFixed(1) +
    '" y1="' +
    floor.y.toFixed(1) +
    '" x2="' +
    ceiling.x.toFixed(1) +
    '" y2="' +
    ceiling.y.toFixed(1) +
    '" stroke="' +
    drawingColor('wall', theme) +
    '" stroke-width="2"/>' +
    shape +
    (rect && (depth * t.scale < 4 || h * t.scale < 4)
      ? '<circle cx="' +
        p(y + depth / 2, z + h / 2).x.toFixed(1) +
        '" cy="' +
        p(y + depth / 2, z + h / 2).y.toFixed(1) +
        '" r="6" fill="none" stroke="' +
        color +
        '" stroke-width="2"/>'
      : '') +
    '<text x="' +
    (floor.x + 10).toFixed(1) +
    '" y="' +
    floor.y.toFixed(1) +
    '" fill="currentColor" font-size="12">' +
    tr('Piso', 'Floor') +
    '</text>' +
    '<text x="' +
    (ceiling.x + 10).toFixed(1) +
    '" y="' +
    ceiling.y.toFixed(1) +
    '" fill="currentColor" font-size="12">' +
    tr('Teto alto', 'Upper ceiling') +
    '</text>' +
    '</svg><p>' +
    tr('Face da parede → alvo: ', 'Wall face → target: ') +
    ctx.escapeHtml(ctx.fmt(box.target.z)) +
    tr(' · Piso → alvo: ', ' · Floor → target: ') +
    ctx.escapeHtml(ctx.fmt(box.target.y)) +
    '.</p></div>'
  );
}
/** Reference choices are shown beside the readings. @param {any} found @param {(s:string)=>string} escapeHtml @param {string} [locale] */
export function positionReferenceHtml(found, escapeHtml, locale) {
  const axis = found.axis;
  const e = escapeHtml;
  const tr = (pt, en) => uiText(pt, en, locale);
  const options = (values, current) =>
    Object.entries(values)
      .map(
        ([value, label]) =>
          '<option value="' +
          e(value) +
          '"' +
          (current === value ? ' selected' : '') +
          '>' +
          e(positionText(label, locale)) +
          '</option>'
      )
      .join('');
  return (
    '<strong>' +
    positionText(POSITION_AXIS_LABELS[axis], locale) +
    tr(' · posição ', ' · position ') +
    (POSITION_AXIS_ORDER.indexOf(axis) + 1) +
    tr(' de 3 · ', ' of 3 · ') +
    e(found.label) +
    '</strong><div class="pro-position-reference-fields"><label>' +
    tr('Medir a partir de', 'Measure from') +
    '<select id="position-reference">' +
    options(POSITION_REFERENCES[axis], found.config.reference) +
    '</select></label><label>' +
    tr('Até qual parte?', 'To which part?') +
    '<select id="position-anchor">' +
    options(POSITION_ANCHORS[axis], found.config.anchor) +
    '</select></label></div>' +
    contextHelpHtml(
      tr('Como usar estas referências', 'How to use these references'),
      '<p>' +
        tr(
          'Olhe a parede de frente pelo interior. Origem: canto inferior esquerdo.',
          'Face the wall from inside the room. The origin is the lower-left corner.'
        ) +
        '</p><p>' +
        tr(
          'Trocar a referência pede nova leitura apenas deste eixo. Use distâncias positivas; 0 é permitido.',
          'When you change the reference, retake the reading for this axis. Use a positive distance or 0.'
        ) +
        '</p>'
    )
  );
}
