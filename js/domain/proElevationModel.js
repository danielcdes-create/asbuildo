// @ts-check
import { resolveMm, resolveWallHeightMm, OPENING_LABEL } from './proSequence.js';
import { fmtMm } from './floorPlanView.js';

/** Measured geometry plus explicit missing data and consistency checks.
 * @param {import('./session.js').Session} session
 * @param {import('./proSequence.js').ProWallItem} wall
 */
export function buildProElevationModel(session, wall) {
  const width = resolveMm(session, wall.lengthMeasureId);
  const height = resolveWallHeightMm(session, wall);
  /** @type {string[]} */
  const notices = [];
  /** @type {{start:number,end:number,depth:number}|null} */
  let drop = null;
  if (wall.ceilingDrop) {
    const d = wall.ceilingDrop;
    const start = resolveMm(session, d.startMeasureId);
    const end = resolveMm(session, d.endMeasureId);
    const depth = resolveMm(session, d.depthMeasureId);
    const missing = [
      [start, 'início'],
      [end, 'fim'],
      [depth, 'queda'],
    ]
      .filter(([value]) => value == null)
      .map(([, label]) => label);
    if (missing.length) notices.push('Rebaixo de gesso: falta medir ' + missing.join(', ') + '.');
    else if (start != null && end != null && depth != null) {
      if (
        start < 0 ||
        end <= start ||
        depth <= 0 ||
        (width != null && end > width) ||
        (height != null && depth >= height)
      ) {
        notices.push(
          'Rebaixo de gesso: medidas incompatíveis com a parede. Confira início, fim e queda.'
        );
      } else {
        drop = { start, end, depth };
        notices.push(
          'Rebaixo de gesso: início ' +
            fmtMm(start) +
            '; fim ' +
            fmtMm(end) +
            '; queda ' +
            fmtMm(depth) +
            (height != null ? '; piso ao gesso ' + fmtMm(height - depth) + ' (calculado).' : '.')
        );
      }
    }
  }
  const items = (session.proSequence || [])
    .filter((it) => it.kind === 'opening')
    .filter((it) => it.hostWallId === wall.id)
    .map((item) => {
      /** @type {Record<string, number|null>} */
      const dims = {};
      for (const [key, id] of Object.entries(item.dimMeasureIds))
        dims[key] = resolveMm(session, id);
      const x0 = resolveMm(session, item.offsetMeasureId);
      const w = dims.width ?? dims.opening_width ?? dims.outer ?? dims.length ?? null;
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
      const belowDrop = drop && x0 != null && x1 != null && x0 < drop.end && x1 > drop.start;
      const localCeiling = height != null ? height - (belowDrop && drop ? drop.depth : 0) : null;
      if (x0 != null && x1 != null && (x0 < 0 || x1 <= x0 || (width != null && x1 > width)))
        issues.push('ultrapassa a parede ou tem largura inválida');
      if (
        y0 != null &&
        y1 != null &&
        (y0 < 0 || y1 <= y0 || (localCeiling != null && y1 > localCeiling))
      )
        issues.push('altura incompatível com piso, teto ou rebaixo');
      const measuredEnd = resolveMm(session, item.endOffsetMeasureId);
      if (
        x1 != null &&
        width != null &&
        measuredEnd != null &&
        Math.abs(x1 + measuredEnd - width) > 15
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
            if (dims.top_gap < 0 || Math.abs(dims.top_gap - topGap) > 15)
              issues.push(
                'peitoril + altura do vão + distância superior não conferem com a altura local (tolerância 15 mm)'
              );
          } else if (item.dimMeasureIds.top_gap)
            details.push('Conferência superior: leitura pendente');
        }
      }
      return {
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
  return { width, height, drop, notices, items };
}
