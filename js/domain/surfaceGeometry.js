// @ts-check
/** Convex clipping and ear triangulation for contacts with concave room outlines. */
/** @typedef {{x:number,y:number}} Point */
const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
/** @param {Point[]} polygon */
export function polygonArea(polygon) {
  return (
    polygon.reduce((sum, p, i) => {
      const q = polygon[(i + 1) % polygon.length];
      return sum + p.x * q.y - q.x * p.y;
    }, 0) / 2
  );
}
/** @param {Point[]} subject @param {Point[]} clip */
export function clipConvex(subject, clip) {
  let output = subject;
  const sign = Math.sign(polygonArea(clip)) || 1;
  for (let i = 0; i < clip.length; i++) {
    const a = clip[i],
      b = clip[(i + 1) % clip.length],
      input = output;
    output = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j],
        q = input[(j + 1) % input.length],
        cp = sign * cross(a, b, p),
        cq = sign * cross(a, b, q);
      if (cp >= -1e-7) output.push(p);
      if ((cp < 0 && cq > 0) || (cp > 0 && cq < 0)) {
        const t = cp / (cp - cq);
        output.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
      }
    }
  }
  return output;
}
/** @param {Point[]} polygon @returns {Point[][]} */
export function triangulate(polygon) {
  const pts = polygon.filter(
    (p, i) => !i || Math.hypot(p.x - polygon[i - 1].x, p.y - polygon[i - 1].y) > 1e-7
  );
  if (
    pts.length > 1 &&
    Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < 1e-7
  )
    pts.pop();
  if (polygonArea(pts) < 0) pts.reverse();
  const triangles = [];
  let guard = pts.length * pts.length;
  while (pts.length > 3 && guard-- > 0) {
    let cut = false;
    for (let i = 0; i < pts.length; i++) {
      const prev = (i + pts.length - 1) % pts.length,
        next = (i + 1) % pts.length,
        a = pts[prev],
        b = pts[i],
        c = pts[next];
      if (Math.abs(cross(a, b, c)) < 1e-7) {
        pts.splice(i, 1);
        cut = true;
        break;
      }
      if (cross(a, b, c) <= 0) continue;
      if (
        pts.some(
          (p, k) =>
            k !== prev &&
            k !== i &&
            k !== next &&
            cross(a, b, p) >= -1e-7 &&
            cross(b, c, p) >= -1e-7 &&
            cross(c, a, p) >= -1e-7
        )
      )
        continue;
      triangles.push([a, b, c]);
      pts.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) return [];
  }
  if (pts.length === 3) triangles.push(pts);
  return triangles;
}
/** @param {Point[]} footprint @param {Point[]} room */
export function clipToRoom(footprint, room) {
  return triangulate(room)
    .map((triangle) => clipConvex(footprint, triangle))
    .filter((p) => Math.abs(polygonArea(p)) > 0.25);
}
