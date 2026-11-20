// @ts-check
/** A measured element has one owner. Contacts are derived, never copied into another wall. */
import { clipToRoom } from './surfaceGeometry.js';
import { withPublicationMeasures } from './measureAvailability.js';
import { walkProSequence, resolveMm, resolveWallHeightMm, OPENING_LABEL } from './proSequence.js';
import { wallFaceFrame, routeIsCounterClockwise, frontSpan, frontOffset } from './wallFrame.js';
import { openingBoxSize, wallDetailBoxSize, resolveWallPosition } from './wallPosition.js';
import { sinkAssemblySummary, sinkComponentWallBounds } from './sinkAssembly.js';

const EPS = 0.5; // mm: numeric/contact tolerance, not a construction allowance.
/** @typedef {{x:number,y:number}} PlanPoint */
/** @typedef {{key:string,itemId:string,hostWallId:string,detail:string|null,typeId:string,label:string,editMeasureId:string,footprint:PlanPoint[],bottom:number,top:number,missing:string[]}} SpatialVolume */
/** @typedef {{source:SpatialVolume,wallId:string,start:number,end:number,bottom:number,top:number,projected?:boolean}} WallContact */

/** Intersect a convex footprint with a finite wall face, in that wall's local X/Z frame.
 * Point-only contact at a corner has no drawn area.
 * @param {PlanPoint[]} polygon @param {ReturnType<typeof wallFaceFrame>} frame @param {number} length
 */
export function wallFootprintSpan(polygon, frame, length) {
  const local = polygon.map((p) => {
    const dx = p.x - frame.origin.x,
      dy = p.y - frame.origin.y;
    const z = dx * frame.normal.dx + dy * frame.normal.dy;
    return { x: dx * frame.along.dx + dy * frame.along.dy, z: Math.abs(z) <= EPS ? 0 : z };
  });
  const hits = [];
  for (let i = 0; i < local.length; i++) {
    const a = local[i],
      b = local[(i + 1) % local.length];
    if (a.z === 0) hits.push(a.x);
    if (a.z * b.z < 0) hits.push(a.x + ((b.x - a.x) * -a.z) / (b.z - a.z));
  }
  if (hits.length < 2) return null;
  const start = Math.max(0, Math.min(...hits)),
    end = Math.min(length, Math.max(...hits));
  return end - start > EPS ? { start, end } : null;
}

/** @param {import('./session.js').Session} session @param {import('./proSequence.js').ProWalkResult} [walk] */
export function buildSpatialElements(session, walk) {
  session = withPublicationMeasures(session);
  walk = walk || walkProSequence(session);
  walk = {
    ...walk,
    wallSegments: walk.wallSegments.filter((segment) => segment.positionKnown !== false),
  };
  const walls = (session?.proSequence || []).filter((w) => w.kind === 'wall');
  const ccw = routeIsCounterClockwise(session);
  /** @type {SpatialVolume[]} */ const volumes = [];
  /** @type {{key:string,itemId:string,hostWallId:string,detail:string|null,label:string,missing:string[],editMeasureId:string}[]} */ const pending =
    [];
  /** @type {string[]} */ const notices = [];
  const reliable =
    walk.ok &&
    !walk.hasInteriorGap &&
    !walk.selfIntersections.length &&
    (!walk.closed || walk.closeGapMm == null || walk.closeGapMm <= walk.toleranceMm);
  if (!reliable)
    notices.push(
      'Compartilhamento pendente: confira os comprimentos e os cruzamentos do percurso.'
    );

  /** @param {any} item @param {any} wall @param {'ceilingDrop'|'baseboard'|null} detail */
  const add = (item, wall, detail) => {
    const subject = detail ? wall[detail] : item;
    if (!subject) return;
    const key = detail ? wall.id + ':' + detail : item.id;
    const typeId =
      detail === 'ceilingDrop'
        ? 'ceiling_drop'
        : detail === 'baseboard'
          ? 'baseboard'
          : item.typeId;
    const label =
      (detail === 'ceilingDrop'
        ? 'Rebaixo'
        : detail === 'baseboard'
          ? 'Rodapé'
          : OPENING_LABEL[item.typeId] || item.typeId) +
      (detail ? ' · Parede ' + wall.order : ' ' + item.order);
    const segment = walk.wallSegments.find((w) => w.id === wall.id);
    const height = resolveWallHeightMm(session, wall);
    const size = detail
      ? wallDetailBoxSize(wall, detail, session.measures)
      : openingBoxSize(item, session.measures);
    const missing = [];
    if (!segment) missing.push('comprimento da parede de origem');
    for (const [name, value] of [
      ['largura', size.width],
      ['altura da peça', size.height],
      ['profundidade', size.depth],
    ])
      if (value == null || Number(value) <= 0) missing.push(String(name));
    /** @type {number|null} */ let x = null;
    /** @type {number|null} */ let y = null;
    /** @type {number|null} */ let z = null;
    if (subject.position3d) {
      const box = resolveWallPosition(
        subject.position3d,
        size,
        { length: segment?.mm ?? null, height },
        session.measures
      );
      ({ x, y, z } = box.base);
      missing.push(...box.missing);
    } else if (detail) {
      const span = frontSpan(
        subject,
        resolveMm(session, subject.startMeasureId),
        resolveMm(session, subject.endMeasureId),
        segment?.mm ?? null
      );
      x = span.start;
      y =
        detail === 'ceilingDrop'
          ? height != null && size.height != null
            ? height - size.height
            : null
          : 0;
      z = 0;
    } else {
      x = frontOffset(
        item,
        resolveMm(session, item.offsetMeasureId),
        size.width,
        segment?.mm ?? null
      );
      const mm = (key) => resolveMm(session, item.dimMeasureIds[key]);
      if (item.typeId === 'door') y = 0;
      else if (item.typeId === 'window') y = mm('sill_height');
      else if (item.typeId === 'niche') y = mm('floor_height');
      else {
        const top = mm(item.typeId === 'curtain' ? 'track_height' : 'height');
        y = top != null && size.height != null ? top - size.height : null;
      }
      // Legacy wall-mounted pieces are collected from the wall face; recesses go into it.
      z = item.typeId === 'niche' && size.depth != null ? -size.depth : 0;
    }
    if (x == null) missing.push('posição X');
    if (y == null) missing.push('posição Y / piso à base');
    if (z == null) missing.push('posição Z');
    const editMeasureId =
      subject.position3d?.x.measureId || (detail ? subject.startMeasureId : item.offsetMeasureId);
    const owner = {
      key,
      itemId: detail ? wall.id : item.id,
      hostWallId: wall.id,
      detail,
      label,
      editMeasureId,
    };
    if (
      missing.length ||
      !reliable ||
      !segment ||
      x == null ||
      y == null ||
      z == null ||
      size.width == null ||
      size.height == null ||
      size.depth == null
    ) {
      pending.push({
        ...owner,
        missing: [...new Set(missing.length ? missing : ['geometria do percurso'])],
      });
      return;
    }
    const frame = wallFaceFrame(segment, ccw);
    const footprint = [
      [x, z],
      [x + size.width, z],
      [x + size.width, z + size.depth],
      [x, z + size.depth],
    ].map(([a, b]) => ({
      x: frame.origin.x + a * frame.along.dx + b * frame.normal.dx,
      y: frame.origin.y + a * frame.along.dy + b * frame.normal.dy,
    }));
    if (![...footprint.flatMap((p) => [p.x, p.y]), y, y + size.height].every(Number.isFinite))
      return;
    volumes.push({ ...owner, typeId, footprint, bottom: y, top: y + size.height, missing: [] });
  };
  /** Each measured component owns one envelope, even when it crosses several surfaces.
   * Free access spaces and unconfirmed/absent components are not physical obstacles.
   * @param {any} item @param {any} wall
   */
  const addSink = (item, wall) => {
    const summary = sinkAssemblySummary(session, item);
    const stone = summary.groups.find((g) => g.kind === 'stone')?.components[0];
    const segment = walk.wallSegments.find((w) => w.id === wall.id);
    const measured = (value) =>
      typeof value === 'number' && Number.isFinite(value) ? value : null;
    const stoneX = measured(stone?.values.wall_x);
    for (const group of summary.groups) {
      if (group.presence !== 'present' || group.kind === 'access') continue;
      for (const component of group.components) {
        const values = component.values;
        const isStone = group.kind === 'stone';
        const width = measured(values.width),
          height = measured(isStone ? values.thickness : values.height),
          depth = measured(values.depth);
        const wallBounds = sinkComponentWallBounds(component, stoneX);
        const x = wallBounds?.minX ?? null;
        const y = wallBounds?.minY ?? null;
        const z = wallBounds?.minZ ?? null;
        const geometryKeys = isStone
          ? ['wall_x', 'z', 'width', 'depth', 'thickness', 'underside']
          : ['x', 'y', 'z', 'width', 'height', 'depth'];
        const missingFields = component.fields.filter(
          (f) => geometryKeys.includes(f.fieldKey) && f.mm == null
        );
        const originMissing = !isStone && stoneX == null;
        const missing = missingFields.map((f) => f.title);
        if (originMissing) missing.unshift('X da pedra · parede → borda esquerda');
        if (!reliable || !segment) missing.push('geometria da parede de referência');
        const editMeasureId =
          (originMissing ? stone?.fields.find((f) => f.fieldKey === 'wall_x')?.id : null) ||
          missingFields[0]?.id ||
          component.fields.find((f) => f.fieldKey === (isStone ? 'wall_x' : 'x'))?.id ||
          component.fields[0]?.id;
        const owner = {
          key: `${item.id}:sink:${component.id}`,
          itemId: item.id,
          hostWallId: wall.id,
          detail: 'sinkAssembly',
          label: `Pia ${item.order} · ${component.label} · ${group.label}`,
          editMeasureId,
        };
        if (
          missing.length ||
          !segment ||
          x == null ||
          y == null ||
          z == null ||
          width == null ||
          height == null ||
          depth == null ||
          width <= 0 ||
          height <= 0 ||
          depth <= 0
        ) {
          pending.push({
            ...owner,
            missing: missing.length ? missing : ['dimensões externas medidas'],
          });
          continue;
        }
        const frame = wallFaceFrame(segment, ccw);
        const footprint = [
          [x, z],
          [x + width, z],
          [x + width, z + depth],
          [x, z + depth],
        ].map(([a, b]) => ({
          x: frame.origin.x + a * frame.along.dx + b * frame.normal.dx,
          y: frame.origin.y + a * frame.along.dy + b * frame.normal.dy,
        }));
        volumes.push({
          ...owner,
          typeId: `sink_${group.kind}`,
          footprint,
          bottom: y,
          top: y + height,
          missing: [],
        });
      }
    }
  };
  for (const wall of walls) {
    add(wall, wall, 'ceilingDrop');
    add(wall, wall, 'baseboard');
    for (const item of session.proSequence || [])
      if (item.kind === 'opening' && item.hostWallId === wall.id) {
        if (item.typeId === 'sink' && item.sinkAssembly) addSink(item, wall);
        else add(item, wall, null);
      }
  }
  for (const panel of session.ceilingPanels || []) {
    const placement = panel.placement,
      wall = walls.find((w) => w.id === placement?.wallId);
    const segment = walk.wallSegments.find((w) => w.id === wall?.id);
    const width = resolveMm(session, panel.planLengthMeasureId),
      depth = resolveMm(session, panel.planWidthMeasureId);
    const x = placement ? resolveMm(session, placement.xMeasureId) : null,
      z = placement ? resolveMm(session, placement.zMeasureId) : null;
    const height = wall ? resolveWallHeightMm(session, wall) : null;
    const rawDrop = panel.dropMeasureId ? resolveMm(session, panel.dropMeasureId) : null;
    const bottom = panel.heightMeasureId
      ? resolveMm(session, panel.heightMeasureId)
      : height != null && rawDrop != null
        ? height - rawDrop
        : null;
    const drop =
      rawDrop != null
        ? rawDrop
        : !panel.dropMeasureId && height != null && bottom != null && height > bottom
          ? height - bottom
          : null;
    const owner = {
      key: 'ceiling-panel:' + panel.id,
      itemId: panel.id,
      hostWallId: wall?.id || '',
      detail: 'ceilingPanel',
      label: panel.label || 'Pano de forro',
      editMeasureId: placement?.xMeasureId || panel.planLengthMeasureId,
    };
    const missing = [];
    if (!placement || !wall) missing.push('parede de referência e posição do pano (na revisão)');
    for (const [label, v] of [
      ['largura', width],
      ['profundidade', depth],
      ['queda', drop],
    ])
      if (v == null || Number(v) <= 0) missing.push(String(label));
    if (x == null || z == null) missing.push('posição X e Z');
    if (bottom == null) missing.push('altura sob o pano');
    if (!reliable || !segment) missing.push('geometria do percurso');
    if (
      missing.length ||
      !segment ||
      width == null ||
      depth == null ||
      drop == null ||
      x == null ||
      z == null ||
      bottom == null
    ) {
      pending.push({ ...owner, missing });
      continue;
    }
    const frame = wallFaceFrame(segment, ccw);
    const footprint = [
      [x, z],
      [x + width, z],
      [x + width, z + depth],
      [x, z + depth],
    ].map(([a, b]) => ({
      x: frame.origin.x + a * frame.along.dx + b * frame.normal.dx,
      y: frame.origin.y + a * frame.along.dy + b * frame.normal.dy,
    }));
    volumes.push({
      ...owner,
      typeId: 'ceiling_drop',
      footprint,
      bottom,
      top: bottom + drop,
      missing: [],
    });
  }
  /** @type {WallContact[]} */ const wallContacts = [];
  /** Owner elevations project sink envelopes, including components away from the wall.
   * These projections are kept separate from physical contacts. @type {WallContact[]} */
  const ownerProjections = [];
  /** @type {{source:SpatialVolume,surface:'floor'|'ceiling',height:number,footprint:PlanPoint[]}[]} */ const horizontalContacts =
    [];
  const roomKnown =
    reliable &&
    walk.missingWallCount === 0 &&
    walk.wallSegments.length >= 3 &&
    walk.closeGapMm != null &&
    walk.closeGapMm <= walk.toleranceMm;
  for (const source of volumes) {
    if (source.detail === 'sinkAssembly') {
      const wall = walls.find((w) => w.id === source.hostWallId),
        segment = walk.wallSegments.find((s) => s.id === source.hostWallId),
        height = wall ? resolveWallHeightMm(session, wall) : null;
      if (wall && segment && height != null) {
        const frame = wallFaceFrame(segment, ccw);
        const along = source.footprint.map(
          (p) => (p.x - frame.origin.x) * frame.along.dx + (p.y - frame.origin.y) * frame.along.dy
        );
        const start = Math.max(0, Math.min(...along)),
          end = Math.min(segment.mm, Math.max(...along)),
          bottom = Math.max(0, source.bottom),
          top = Math.min(height, source.top);
        if (end - start > EPS && top - bottom > EPS)
          ownerProjections.push({
            source,
            wallId: wall.id,
            start,
            end,
            bottom,
            top,
            projected: true,
          });
      }
    }
    for (const wall of walls) {
      const segment = walk.wallSegments.find((s) => s.id === wall.id),
        height = resolveWallHeightMm(session, wall);
      if (!segment || height == null) continue;
      const span = wallFootprintSpan(source.footprint, wallFaceFrame(segment, ccw), segment.mm);
      const bottom = Math.max(0, source.bottom),
        top = Math.min(height, source.top);
      if (span && top - bottom > EPS)
        wallContacts.push({ source, wallId: wall.id, ...span, bottom, top });
    }
    const roomPolygon =
      walk.closed && walk.closeGapMm != null && walk.closeGapMm <= walk.toleranceMm
        ? walk.wallSegments.map((s) => s.from)
        : walk.points;
    const pieces = roomKnown ? clipToRoom(source.footprint, roomPolygon) : [source.footprint];
    if (source.bottom <= EPS && source.top >= -EPS)
      for (const footprint of pieces)
        horizontalContacts.push({ source, surface: 'floor', height: 0, footprint });
    const host = walls.find((w) => w.id === source.hostWallId);
    const ceiling = host ? resolveWallHeightMm(session, host) : null;
    if (ceiling != null && source.bottom <= ceiling + EPS && source.top >= ceiling - EPS)
      for (const footprint of pieces)
        horizontalContacts.push({ source, surface: 'ceiling', height: ceiling, footprint });
  }
  if (walk.missingWallCount)
    notices.push(
      'Paredes ainda não medidas entram no cálculo assim que a geometria estiver completa.'
    );
  if (!roomKnown && horizontalContacts.length)
    notices.push(
      'Piso e teto: projeções parciais; os limites dependem do fechamento medido do ambiente.'
    );
  return {
    volumes,
    pending,
    wallContacts,
    ownerProjections,
    horizontalContacts,
    notices,
    roomKnown,
  };
}

/** @param {ReturnType<typeof buildSpatialElements>} model @param {string} wallId */
export function sharedWallContacts(model, wallId) {
  return model.wallContacts
    .filter(
      (c) =>
        c.wallId === wallId &&
        (c.source.hostWallId !== wallId || c.source.detail === 'ceilingPanel')
    )
    .concat(model.ownerProjections.filter((c) => c.wallId === wallId));
}

/** @typedef {ReturnType<typeof buildSpatialElements>} SpatialElementsModel */

/** Export one volume per source; contacts refer to its key. Public coordinates follow X/Y/Z.
 * @param {import('./session.js').Session} session */
export function exportSpatialElements(session) {
  const model = buildSpatialElements(session);
  const points = walkProSequence(session).points;
  const minX = points.length ? Math.min(...points.map((p) => p.x)) : 0,
    minZ = points.length ? Math.min(...points.map((p) => p.y)) : 0;
  const plan = (points) => points.map((p) => ({ x: p.x - minX, z: p.y - minZ }));
  return {
    derived: true,
    unit: 'mm',
    origin:
      'Plan origin is the bottom-left bounding corner; wall contacts use the local front-left origin. Y is height from the reference floor.',
    volumes: model.volumes.map(({ footprint, bottom, top, ...volume }) => ({
      ...volume,
      footprint: plan(footprint),
      minY: bottom,
      maxY: top,
    })),
    wallContacts: model.wallContacts.map(({ source, start, end, bottom, top, ...contact }) => ({
      ...contact,
      sourceKey: source.key,
      minX: start,
      maxX: end,
      minY: bottom,
      maxY: top,
    })),
    ownerProjections: model.ownerProjections.map(
      ({ source, start, end, bottom, top, ...projection }) => ({
        ...projection,
        sourceKey: source.key,
        minX: start,
        maxX: end,
        minY: bottom,
        maxY: top,
      })
    ),
    horizontalContacts: model.horizontalContacts.map(
      ({ source, footprint, height, ...contact }) => ({
        ...contact,
        sourceKey: source.key,
        y: height,
        footprint: plan(footprint),
      })
    ),
    pending: model.pending,
    notices: model.notices,
    roomKnown: model.roomKnown,
  };
}
