// @ts-check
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

/** @param {any} ctx @param {string} itemId @param {string|null} [detail] */
export function wallPositionCardHtml(ctx, itemId, detail = null) {
  const found = findPositionSubject(ctx.session, itemId, detail);
  if (!found) return '';
  const e = ctx.escapeHtml;
  const data =
    ' data-position-item="' + e(itemId) + '" data-position-detail="' + e(detail || '') + '"';
  const position = found.subject.position3d;
  if (!position)
    return (
      '<div class="pro-position-start"><button type="button" class="pro-chip-edit" data-start-position' +
      data +
      '>Posicionar em X, Y e Z</button>' +
      contextHelpHtml(
        'Como posicionar o elemento',
        '<p>Escolha canto esquerdo/direito, piso/teto e a face da parede. Serão coletadas 3 posições; as medidas originais ficam preservadas.</p>'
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
      POSITION_AXIS_LABELS[axis] +
      '</strong><p>' +
      e(POSITION_REFERENCES[axis][c.reference]) +
      ' → ' +
      e(POSITION_ANCHORS[axis][c.anchor]) +
      '</p><button type="button" class="pro-chip-edit" data-edit-id="' +
      e(c.measureId) +
      '">' +
      (mm == null ? 'Medir posição' : e(ctx.fmt(mm)) + ' · editar') +
      '</button></div>'
    );
  }).join('');
  const distances = [
    ['X · alvo desde canto esquerdo', box.target.x],
    ['Y · alvo desde piso', box.target.y],
    ['Z · alvo desde face da parede', box.target.z],
    ['Esquerda → borda esquerda', box.base.x],
    [
      'Borda direita → direita',
      box.base.x != null && shape.width != null && width != null
        ? width - box.base.x - shape.width
        : null,
    ],
    ['Piso → base', box.base.y],
    [
      'Topo → teto alto',
      box.base.y != null && shape.height != null && height != null
        ? height - box.base.y - shape.height
        : null,
    ],
    ['Face da parede → traseira (Z)', box.base.z],
  ]
    .filter(([, value]) => value != null)
    .map(
      ([label, value]) => '<div><dt>' + e(label) + '</dt><dd>' + e(ctx.fmt(value)) + '</dd></div>'
    )
    .join('');
  return (
    '<details class="pro-position-card"' +
    (box.missing.length ? ' open' : '') +
    '><summary>Posição X / Y / Z' +
    (box.missing.length ? ' · falta medir' : '') +
    '</summary>' +
    contextHelpHtml('Referência da posição', '<p>' + WALL_FRONT_HELP + '</p>') +
    '<div class="pro-position-axes">' +
    rows +
    '</div>' +
    (position.referenceMigrated
      ? '<p class="alert warn">Referência X importada do percurso e convertida para o lado correspondente da vista frontal. Confira se a sua leitura partiu do lado indicado acima.</p>'
      : '') +
    box.issues.map((text) => '<p class="alert warn">' + e(text) + '</p>').join('') +
    (distances
      ? contextHelpHtml(
          'Referências calculadas',
          '<dl class="pro-position-distances">' + distances + '</dl>'
        )
      : '') +
    (position.referenceMigrated &&
    position.x.reference === 'end' &&
    positionMm(ctx.session.measures, position.x.measureId) != null
      ? (() => {
          const adoptTip = infoTipPair(
            'info-adopt-left-' + e(itemId) + '-' + e(detail || 'main'),
            'Ajuda: referência pela esquerda',
            'Ajusta o lado e a borda correspondentes, mantendo as leituras.'
          );
          return (
            '<div class="label-with-info"><button type="button" class="pro-chip-edit" data-adopt-front-left' +
            data +
            '>Minha leitura de ' +
            e(ctx.fmt(positionMm(ctx.session.measures, position.x.measureId))) +
            ' partiu da esquerda</button>' +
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
  const theme =
    typeof document !== 'undefined' && document.body?.classList.contains('sun-mode')
      ? 'sun'
      : 'dark';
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
    'Ajuda: Vista lateral',
    rect
      ? 'Contorno em escala; o círculo destaca peças pequenas.'
      : 'Símbolo de posição; tamanho da peça ainda não medido.'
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
    '<div class="pro-position-side"><div class="label-with-info"><strong>Vista lateral · profundidade e altura</strong>' +
    sideTip.btn +
    '</div>' +
    sideTip.panel +
    '<svg viewBox="0 0 320 220" role="img" aria-label="Posição lateral em relação à face da parede e ao piso"><line x1="' +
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
    '" fill="currentColor" font-size="12">Piso</text>' +
    '<text x="' +
    (ceiling.x + 10).toFixed(1) +
    '" y="' +
    ceiling.y.toFixed(1) +
    '" fill="currentColor" font-size="12">Teto alto</text>' +
    '</svg><p>Face da parede → alvo: ' +
    ctx.escapeHtml(ctx.fmt(box.target.z)) +
    ' · Piso → alvo: ' +
    ctx.escapeHtml(ctx.fmt(box.target.y)) +
    '.</p></div>'
  );
}
/** Reference choices are shown beside the readings, including on small screens. @param {any} found @param {(s:string)=>string} escapeHtml */
export function positionReferenceHtml(found, escapeHtml) {
  const axis = found.axis;
  const e = escapeHtml;
  const options = (values, current) =>
    Object.entries(values)
      .map(
        ([value, label]) =>
          '<option value="' +
          e(value) +
          '"' +
          (current === value ? ' selected' : '') +
          '>' +
          e(label) +
          '</option>'
      )
      .join('');
  return (
    '<strong>' +
    POSITION_AXIS_LABELS[axis] +
    ' · posição ' +
    (POSITION_AXIS_ORDER.indexOf(axis) + 1) +
    ' de 3 · ' +
    e(found.label) +
    '</strong><div class="pro-position-reference-fields"><label>Medir a partir de<select id="position-reference">' +
    options(POSITION_REFERENCES[axis], found.config.reference) +
    '</select></label><label>Até qual parte?<select id="position-anchor">' +
    options(POSITION_ANCHORS[axis], found.config.anchor) +
    '</select></label></div>' +
    contextHelpHtml(
      'Como usar estas referências',
      '<p>Olhe a parede de frente pelo interior. Origem: canto inferior esquerdo.</p><p>Trocar a referência pede nova leitura apenas deste eixo. Use distâncias positivas; 0 é permitido.</p>'
    )
  );
}
