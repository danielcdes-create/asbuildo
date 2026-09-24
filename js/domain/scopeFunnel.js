// @ts-check
/**
 * Funil do Escopo: abrangência → estratégia, e piso → espessura.
 * Não grava milímetros e não apaga cômodos.
 */

/** @typedef {'wall'|'perimeter'|'niche'} RoomFocusId */
/** @typedef {'room_queue'|'continuous_plan'} WorkGroupingId */
/** @typedef {'room'|'wall'|'niche'} ProjectKindId */

export const ROOM_FOCUS = Object.freeze([
  { id: 'wall', projectKind: 'wall' },
  { id: 'perimeter', projectKind: 'room' },
  { id: 'niche', projectKind: 'niche' },
]);

/** @type {ReadonlyArray<{ id: 'room_queue'|'continuous_plan', projectKind: 'room', guideViewMode: 'list'|'pro', checklist: boolean }>} */
export const WORK_GROUPING = Object.freeze([
  { id: 'room_queue', projectKind: 'room', guideViewMode: 'list', checklist: true },
  { id: 'continuous_plan', projectKind: 'room', guideViewMode: 'pro', checklist: false },
]);

/**
 * @param {unknown} extent
 * @returns {'focus'|'grouping'|'none'}
 */
export function strategySetForExtent(extent) {
  if (extent === 'work') return 'grouping';
  if (extent === 'room') return 'focus';
  return 'none';
}

/**
 * @param {unknown} extent
 * @returns {string[]}
 */
export function strategyOptionsForExtent(extent) {
  const set = strategySetForExtent(extent);
  if (set === 'grouping') return WORK_GROUPING.map((row) => row.id);
  if (set === 'focus') return ROOM_FOCUS.map((row) => row.id);
  return [];
}

/**
 * Espessura do piso acabado só depois de contrapiso.
 * @param {unknown} floorState
 * @returns {boolean}
 */
export function showsFinishedFloorThickness(floorState) {
  return floorState === 'subfloor';
}

/**
 * @param {unknown} extent
 * @param {unknown} strategy
 * @returns {{
 *   locationKind: 'room'|'work',
 *   projectKind: ProjectKindId,
 *   guideViewMode: 'list'|'pro'|null,
 *   checklist: boolean,
 * }|null}
 */
export function scopeStrategyPatch(extent, strategy) {
  if (extent === 'room') {
    const row = ROOM_FOCUS.find((item) => item.id === strategy);
    if (!row) return null;
    return {
      locationKind: 'room',
      projectKind: /** @type {ProjectKindId} */ (row.projectKind),
      guideViewMode: null,
      checklist: false,
    };
  }
  if (extent === 'work') {
    const row = WORK_GROUPING.find((item) => item.id === strategy);
    if (!row) return null;
    return {
      locationKind: 'work',
      projectKind: 'room',
      guideViewMode: row.guideViewMode,
      checklist: row.checklist,
    };
  }
  return null;
}

/**
 * Mantém os cômodos já gravados e acrescenta o atual se ainda não estiver na fila.
 * Não remove ids e não mescla sessões.
 * @param {Array<{ id?: string, title?: string, roomName?: string }>|null|undefined} existingRooms
 * @param {{ id?: string, title?: string, roomName?: string }|null|undefined} [currentRoom]
 * @returns {{ rooms: Array<{ id: string, title: string }>, removedIds: string[], merged: false }}
 */
export function keepRoomChecklist(existingRooms, currentRoom) {
  /** @type {Array<{ id: string, title: string }>} */
  const rooms = [];
  const seen = new Set();
  for (const row of existingRooms || []) {
    const id = typeof row?.id === 'string' ? row.id.trim() : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    rooms.push({ id, title: String(row.title || row.roomName || '').trim() });
  }
  const currentId = typeof currentRoom?.id === 'string' ? currentRoom.id.trim() : '';
  if (currentId && !seen.has(currentId)) {
    rooms.push({
      id: currentId,
      title: String(currentRoom?.title || currentRoom?.roomName || '').trim(),
    });
  }
  return { rooms, removedIds: [], merged: false };
}
