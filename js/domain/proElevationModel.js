// @ts-check
import { buildSpatialElements, sharedWallContacts } from './spatialElements.js';
import { frontOffset, frontSpan } from './wallFrame.js';
import {
  resolveMm,
  resolveWallHeightMm,
  OPENING_LABEL,
  openingWallRunTolMm,
} from './proSequence.js';
import {
  openingBoxSize,
  wallDetailBoxSize,
  resolveWallPosition,
  POSITION_AXIS_ORDER,
  POSITION_REFERENCES,
  POSITION_ANCHORS,
  positionMm,
  WALL_TECHNICAL_TYPES,
} from './wallPosition.js';
import { fmtMm } from './floorPlanView.js';
import { withPublicationMeasures } from './measureAvailability.js';

/** Measured geometry plus explicit missing data and consistency checks.
 * @param {import('./session.js').Session} session
 * @param {import('./proSequence.js').ProWallItem} wall
 * @param {import('./spatialElements.js').SpatialElementsModel} [spatial]
 */
export function buildProElevationModel(session, wall, spatial) {
  session = withPublicationMeasures(session);
  spatial = spatial || buildSpatialElements(session);
  const shared = sharedWallContacts(spatial, wall.id);
  const width = resolveMm(session, wall.lengthMeasureId);
  const height = resolveWallHeightMm(session, wall);
  /** @type {string[]} */
  const notices = [];
  /** @type {{start:number,end:number,depth:number,projection:number|null,bottom:number|null,top:number|null,y:number|null,positioned:boolean}|null} */
  let drop = null;
  if (wall.ceilingDrop) {
    const d = wall.ceilingDrop;
    let start = resolveMm(session, d.startMeasureId);
    let end = resolveMm(session, d.endMeasureId);
    if (!d.position3d) ({ start, end } = frontSpan(d, start, end, width));
    const depth = resolveMm(session, d.depthMeasureId);
    let bottom = height != null && depth != null ? height - depth : null;
    let top = height;
    /** @type {number|null} */ let y = null;
    if (d.position3d) {
      const size = wallDetailBoxSize(wall, 'ceilingDrop', session.measures);
      const placed = resolveWallPosition(
        d.position3d,
        size,
        { length: width, height },
        session.measures
      );
      start = placed.base.x;
      end = start != null && size.width != null ? start + size.width : null;
      bottom = placed.base.y;
      top = bottom != null && depth != null ? bottom + depth : null;
      y = placed.base.z;
      notices.push(
        ...placed.missing.map((text) => 'Rebaixo de gesso: falta medir ' + text + '.'),
        ...placed.issues
      );
    }
    const projection = d.projectionMeasureId ? resolveMm(session, d.projectionMeasureId) : null;
    if (projection == null)
      notices.push(
        'Rebaixo de gesso: falta medir profundidade horizontal (parede até borda). A vista frontal usa início, fim e queda.'
      );
    else if (projection <= 0)
      notices.push('Rebaixo de gesso: profundidade horizontal deve ser maior que zero.');
    const missing = [
      [start, 'início'],
      [end, 'fim'],
      [depth, 'queda'],
    ]
      .filter(([value]) => value == null)
      .map(([, label]) => label);
    if (missing.length) notices.push('Rebaixo de gesso: falta medir ' + missing.join(', ') + '.');
    else if (start != null && end != null && depth != null && (!d.position3d || bottom != null)) {
      if (
        start < 0 ||
        end <= start ||
        depth <= 0 ||
        (width != null && end > width) ||
        (height != null && (depth >= height || (top != null && top > height))) ||
        (bottom != null && bottom < 0)
      ) {
        notices.push(
          'Rebaixo de gesso: medidas incompatíveis com a parede. Confira início, fim e queda.'
        );
      } else {
        drop = {
          start,
          end,
          depth,
          bottom,
          top,
          y,
          positioned: Boolean(d.position3d),
          projection: projection != null && projection > 0 ? projection : null,
        };
        notices.push(
          'Rebaixo de gesso: início ' +
            fmtMm(start) +
            '; fim ' +
            fmtMm(end) +
            '; largura ' +
            fmtMm(end - start) +
            '; queda ' +
            fmtMm(depth) +
            (projection != null && projection > 0
              ? '; profundidade horizontal ' + fmtMm(projection)
              : '') +
            (bottom != null ? '; piso ao gesso ' + fmtMm(bottom) + ' (calculado).' : '.')
        );
      }
    }
  }
  const localContact =
    drop &&
    (!drop.positioned ||
      (drop.y != null &&
        drop.y <= 0.5 &&
        drop.projection != null &&
        drop.y + drop.projection >= -0.5));
  const drops = [
    ...(drop && localContact ? [drop] : []),
    ...shared
      .filter((c) => c.source.typeId === 'ceiling_drop')
      .map((c) => ({
        start: c.start,
        end: c.end,
        bottom: c.bottom,
        top: c.top,
        depth: c.top - c.bottom,
      })),
  ];
  for (const contact of shared)
    notices.push(
      contact.source.label +
        (contact.projected
          ? ' · projeção frontal da envoltória medida: X '
          : ' · compartilhado: X ') +
        fmtMm(contact.start) +
        ' a ' +
        fmtMm(contact.end) +
        '; piso à base ' +
        fmtMm(contact.bottom) +
        '. Edite o cadastro de origem para atualizar todas as vistas.'
    );
  const items = (session.proSequence || [])
    .filter((it) => it.kind === 'opening')
    .filter((it) => !it.sinkAssembly)
    .filter((it) => it.hostWallId === wall.id)
    .map((item) => {
      /** @type {Record<string, number|null>} */
      const dims = {};
      for (const [key, id] of Object.entries(item.dimMeasureIds))
        dims[key] = resolveMm(session, id);
      if (item.position3d)
        return positionedOpeningModel(
          session,
          item,
          width,
          height,
          drops,
          Boolean(wall.ceilingDrop && !drop)
        );
      const w = dims.width ?? dims.opening_width ?? dims.outer ?? dims.length ?? null;
      const x0 = frontOffset(item, resolveMm(session, item.offsetMeasureId), w, width);
      /** @type {string[]} */
      const missing = [];
      /** @type {string[]} */
      const issues = [];
      /** @type {string[]} */
      const details = [];
      if (x0 == null) missing.push('posição desde o início da parede');
      if (w == null) missing.push('largura / comprimento');
      if (width == null) missing.push('comprimento da parede');
      if (height == null) missing.push('pé-direito');
      /** @type {number|null} */ let y0 = null;
      /** @type {number|null} */ let y1 = null;
      if (item.typeId === 'door') {
        y0 = 0;
        y1 = dims.height ?? null;
        if (y1 == null) missing.push('altura da porta');
      } else if (item.typeId === 'window') {
        y0 = dims.sill_height ?? null;
        if (y0 == null) missing.push('piso ao peitoril');
        if (dims.opening_height == null) missing.push('altura do vão');
        if (y0 != null && dims.opening_height != null) y1 = y0 + dims.opening_height;
      } else if (item.typeId === 'niche') {
        y0 = dims.floor_height ?? null;
        if (y0 == null) missing.push('piso à base do nicho');
        if (dims.height == null) missing.push('altura do nicho');
        if (y0 != null && dims.height != null) y1 = y0 + dims.height;
      } else if (item.typeId === 'curtain') {
        y1 = dims.track_height ?? null;
        if (y1 == null) missing.push('altura do trilho');
        if (dims.drop_height == null) missing.push('altura da cortina');
        if (y1 != null && dims.drop_height != null) y0 = y1 - dims.drop_height;
      } else {
        y1 = dims.height ?? null;
        const body = item.typeId === 'sink' ? dims.body_height : dims.slab_thickness;
        if (y1 == null) missing.push('piso à face superior');
        if (body == null)
          missing.push(item.typeId === 'sink' ? 'altura do corpo da cuba' : 'espessura do tampo');
        if (y1 != null && body != null) y0 = y1 - body;
      }
      const x1 = x0 != null && w != null ? x0 + w : null;
      const localCeiling = ceilingAt(drops, x0, x1, height);
      const belowDrop = localCeiling != null && height != null && localCeiling < height;
      if (x0 != null && x1 != null && (x0 < 0 || x1 <= x0 || (width != null && x1 > width)))
        issues.push('ultrapassa a parede ou tem largura inválida');
      if (
        y0 != null &&
        y1 != null &&
        (y0 < 0 || y1 <= y0 || (localCeiling != null && y1 > localCeiling))
      )
        issues.push('altura incompatível com piso, teto ou rebaixo');
      const wallRunTol = openingWallRunTolMm(session);
      const measuredEnd = resolveMm(session, item.endOffsetMeasureId);
      if (
        x1 != null &&
        width != null &&
        measuredEnd != null &&
        Math.abs(
          (item.horizontalOrigin === 'right' ? width - (x0 ?? 0) : x1) + measuredEnd - width
        ) > wallRunTol
      )
        issues.push('as distâncias laterais e a largura não fecham o comprimento da parede');
      if (item.typeId === 'sink' || item.typeId === 'counter')
        details.push('Contorno frontal medido');
      if (x0 != null) details.push('Início: ' + fmtMm(x0));
      if (w != null)
        details.push((item.typeId === 'counter' ? 'Comprimento: ' : 'Largura: ') + fmtMm(w));
      if (y0 != null)
        details.push(
          (item.typeId === 'window' ? 'Piso ao peitoril: ' : 'Piso à base: ') +
            fmtMm(y0) +
            (item.typeId === 'sink' || item.typeId === 'counter' ? ' (calculado)' : '')
        );
      if (y0 != null && y1 != null) {
        const label =
          item.typeId === 'sink'
            ? 'Corpo da cuba: '
            : item.typeId === 'counter'
              ? 'Espessura do tampo: '
              : 'Altura do vão: ';
        details.push(label + fmtMm(y1 - y0));
        if (item.typeId === 'sink' || item.typeId === 'counter')
          details.push('Piso à face superior: ' + fmtMm(y1));
      }
      /** @type {number|null} */ let topGap = null;
      if (
        item.typeId === 'window' &&
        y1 != null &&
        localCeiling != null &&
        x0 != null &&
        x1 != null
      ) {
        // Do not infer a ceiling clearance while a declared drop is incomplete or invalid.
        if (wall.ceilingDrop && !drop)
          details.push('Topo ao teto: indisponível até conferir o rebaixo');
        else {
          topGap = localCeiling - y1;
          details.push(
            'Topo ao ' + (belowDrop ? 'gesso' : 'teto') + ': ' + fmtMm(topGap) + ' (calculado)'
          );
          if (dims.top_gap != null) {
            details.push('Conferência medida: ' + fmtMm(dims.top_gap));
            if (dims.top_gap < 0 || Math.abs(dims.top_gap - topGap) > wallRunTol)
              issues.push(
                `peitoril + altura do vão + distância superior não conferem com a altura local (tolerância ${wallRunTol} mm)`
              );
          } else if (item.dimMeasureIds.top_gap)
            details.push('Conferência superior: leitura pendente');
        }
      }
      return {
        point: false,
        id: item.id,
        typeId: item.typeId,
        label: (OPENING_LABEL[item.typeId] || item.typeId) + ' ' + item.order,
        x0,
        x1,
        y0,
        y1,
        width: w,
        dims,
        topGap,
        missing,
        issues,
        details,
        drawable:
          missing.length === 0 &&
          x0 != null &&
          x1 != null &&
          y0 != null &&
          y1 != null &&
          x1 > x0 &&
          y1 > y0,
      };
    });
  return { width, height, drop, drops, shared, notices, items };
}

/** @param {import('./session.js').Session} session @param {import('./proSequence.js').ProOpeningItem} item
 * @param {number|null} width @param {number|null} height @param {{start:number,end:number,bottom:number|null}[]} drops @param {boolean} incompleteDrop */
function positionedOpeningModel(session, item, width, height, drops, incompleteDrop) {
  const size = openingBoxSize(item, session.measures);
  const position = /** @type {import('./wallPosition.js').WallPosition} */ (item.position3d);
  const box = resolveWallPosition(position, size, { length: width, height }, session.measures);
  const missing = [...box.missing];
  const issues = [...box.issues];
  const point = size.width == null || size.height == null;
  if (point && !WALL_TECHNICAL_TYPES[item.typeId]?.point)
    missing.push('largura e altura da peça para desenhar seu contorno');
  const x0 = box.base.x ?? box.target.x;
  const y0 = box.base.y ?? box.target.y;
  const x1 = x0 != null ? x0 + (size.width || 0) : null;
  const y1 = y0 != null ? y0 + (size.height || 0) : null;
  const dims = Object.fromEntries(
    Object.entries(item.dimMeasureIds).map(([key, id]) => [key, positionMm(session.measures, id)])
  );
  const details = POSITION_AXIS_ORDER.map((axis) => {
    const c = position[axis];
    const value = positionMm(session.measures, c.measureId);
    return (
      axis.toUpperCase() +
      ' · ' +
      POSITION_REFERENCES[axis][c.reference] +
      ' → ' +
      POSITION_ANCHORS[axis][c.anchor] +
      ': ' +
      (value == null ? 'pendente' : fmtMm(value))
    );
  });
  if (size.width != null) details.push('Largura: ' + fmtMm(size.width));
  if (size.height != null) details.push('Altura da peça: ' + fmtMm(size.height));
  if (size.depth != null) details.push('Profundidade da peça: ' + fmtMm(size.depth));
  if (point) details.push('Símbolo de posição; dimensões da peça não medidas.');
  if (box.base.x != null)
    details.push('Canto esquerdo à borda: ' + fmtMm(box.base.x) + ' (calculado)');
  if (box.base.x != null && size.width != null && width != null)
    details.push(
      'Borda ao canto direito: ' + fmtMm(width - box.base.x - size.width) + ' (calculado)'
    );
  if (box.base.y != null) details.push('Piso à base: ' + fmtMm(box.base.y) + ' (calculado)');
  const localCeiling = ceilingAt(drops, x0, x1, height);
  const topGap =
    y1 != null && localCeiling != null && !point && !incompleteDrop ? localCeiling - y1 : null;
  if (topGap != null) {
    details.push('Topo ao teto/gesso: ' + fmtMm(topGap) + ' (calculado)');
    if (topGap < 0) issues.push('O topo ultrapassa o teto ou rebaixo neste trecho.');
  } else if (incompleteDrop) details.push('Topo ao teto: indisponível até conferir o rebaixo');
  if (item.typeId === 'window' && dims.top_gap != null) {
    const wallRunTol = openingWallRunTolMm(session);
    details.push('Conferência medida: ' + fmtMm(dims.top_gap));
    if (topGap != null && (dims.top_gap < 0 || Math.abs(dims.top_gap - topGap) > wallRunTol))
      issues.push(
        `A distância superior medida não confere com a posição e a altura do vão (tolerância ${wallRunTol} mm).`
      );
  }
  return {
    id: item.id,
    typeId: item.typeId,
    label: (OPENING_LABEL[item.typeId] || item.typeId) + ' ' + item.order,
    x0,
    x1,
    y0,
    y1,
    width: size.width,
    dims,
    topGap,
    missing,
    issues,
    details,
    point,
    drawable:
      x0 != null && y0 != null && (!point || (box.target.x != null && box.target.y != null)),
  };
}

/** @param {{start:number,end:number,bottom:number|null}[]} drops @param {number|null} x0 @param {number|null} x1 @param {number|null} height */
function ceilingAt(drops, x0, x1, height) {
  if (height == null || x0 == null || x1 == null) return height;
  return Math.min(
    height,
    ...drops
      .filter((d) => d.bottom != null && x0 < d.end && x1 > d.start)
      .map((d) => Number(d.bottom))
  );
}
