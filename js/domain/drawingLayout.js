// @ts-check
/** Position a wall label clear of its segment (rotated along steep/vertical walls so labels stay outside the polygon without colliding), within the drawing viewport.
 * @param {{x:number,y:number}} from
 * @param {{x:number,y:number}} to
 * @param {{x:number,y:number}} center
 * @param {string} label
 * @param {{width:number,top:number,bottom:number}} viewport
 * @returns {{x:number,y:number,angleDeg:number}}
 */
export function segmentLabelPosition(from, to, center, label, viewport) {
  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  let nx = -dy / length;
  let ny = dx / length;
  if (
    nx * (mid.x - center.x) + ny * (mid.y - center.y) < 0 ||
    (Math.abs(mid.x - center.x) + Math.abs(mid.y - center.y) < 1 && ny > 0)
  ) {
    nx = -nx;
    ny = -ny;
  }

  const steep = Math.abs(dy) > Math.abs(dx) * 1.15;
  let angleDeg = 0;
  let halfX;
  let halfY;

  if (steep) {
    angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (angleDeg > 90) angleDeg -= 180;
    if (angleDeg <= -90) angleDeg += 180;
    const rad = (Math.abs(angleDeg) * Math.PI) / 180;
    const availH = Math.max(24, (viewport.bottom - viewport.top) / 2 - 8);
    const halfLen = Math.min(availH, label.length * 3.9);
    const halfFont = 7.5;
    halfX = Math.abs(Math.cos(rad)) * halfLen + Math.abs(Math.sin(rad)) * halfFont;
    halfY = Math.abs(Math.sin(rad)) * halfLen + Math.abs(Math.cos(rad)) * halfFont;
  } else {
    halfX = Math.min(viewport.width / 2 - 8, label.length * 3.9);
    halfY = 8;
  }

  const offset = Math.abs(nx) * halfX + Math.abs(ny) * halfY + (steep ? 10 : 12);
  let x = mid.x + nx * offset;
  let y = mid.y + ny * offset;

  if (
    x - halfX < 4 ||
    x + halfX > viewport.width - 4 ||
    y - halfY < viewport.top + 4 ||
    y + halfY > viewport.bottom - 4
  ) {
    const altX = mid.x - nx * offset;
    const altY = mid.y - ny * offset;
    if (
      altX - halfX >= 4 &&
      altX + halfX <= viewport.width - 4 &&
      altY - halfY >= viewport.top + 4 &&
      altY + halfY <= viewport.bottom - 4
    ) {
      x = altX;
      y = altY;
    }
  }

  return {
    x: Math.max(halfX + 4, Math.min(viewport.width - halfX - 4, x)),
    y: Math.max(viewport.top + halfY + 4, Math.min(viewport.bottom - halfY - 4, y)),
    angleDeg,
  };
}
