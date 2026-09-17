/** Position a horizontal label clear of its segment, within the drawing viewport.
 * @param {{x:number,y:number}} from
 * @param {{x:number,y:number}} to
 * @param {{x:number,y:number}} center
 * @param {string} label
 * @param {{width:number,top:number,bottom:number}} viewport
 */
export function segmentLabelPosition(from, to, center, label, viewport) {
  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  let nx = -(to.y - from.y) / length,
    ny = (to.x - from.x) / length;
  if (
    nx * (mid.x - center.x) + ny * (mid.y - center.y) < 0 ||
    (Math.abs(mid.x - center.x) + Math.abs(mid.y - center.y) < 1 && ny > 0)
  ) {
    nx = -nx;
    ny = -ny;
  }
  const half = Math.min(viewport.width / 2 - 8, label.length * 3.9);
  const offset = Math.abs(nx) * half + Math.abs(ny) * 8 + 10;
  let x = mid.x + nx * offset,
    y = mid.y + ny * offset;
  if (
    x - half < 4 ||
    x + half > viewport.width - 4 ||
    y < viewport.top + 10 ||
    y > viewport.bottom - 10
  ) {
    x = mid.x - nx * offset;
    y = mid.y - ny * offset;
  }
  return {
    x: Math.max(half + 4, Math.min(viewport.width - half - 4, x)),
    y: Math.max(viewport.top + 10, Math.min(viewport.bottom - 10, y)),
  };
}
