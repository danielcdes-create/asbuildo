// @ts-check
/** Four-point planar projectivity, normalized coordinates; no camera pose/depth inference.
 * Derivation: https://docs.opencv.org/4.0.0/d9/dab/tutorial_homography.html */
export function validateQuad(points, inside = true) {
  if (
    !Array.isArray(points) ||
    points.length !== 4 ||
    points.some(
      (p) => !p || ![p.u, p.v].every((n) => Number.isFinite(n) && (!inside || (n >= 0 && n <= 1)))
    )
  )
    throw new Error('Marque quatro cantos dentro da imagem.');
  const cross = points.map((p, i) => {
    const q = points[(i + 1) % 4],
      r = points[(i + 2) % 4];
    return (q.u - p.u) * (r.v - q.v) - (q.v - p.v) * (r.u - q.u);
  });
  if (
    cross.some((n) => Math.abs(n) < 0.0001) ||
    !(cross.every((n) => n > 0) || cross.every((n) => n < 0))
  )
    throw new Error('Cantos cruzados, colineares ou próximos demais. Marque o contorno em ordem.');
}
export function homography(from, to) {
  validateQuad(from, false);
  validateQuad(to, false);
  const rows = [];
  for (let i = 0; i < 4; i++) {
    const { u: x, v: y } = from[i],
      { u: X, v: Y } = to[i];
    rows.push([x, y, 1, 0, 0, 0, -X * x, -X * y, X], [0, 0, 0, x, y, 1, -Y * x, -Y * y, Y]);
  }
  for (let j = 0; j < 8; j++) {
    let pivot = j;
    for (let i = j + 1; i < 8; i++) if (Math.abs(rows[i][j]) > Math.abs(rows[pivot][j])) pivot = i;
    if (Math.abs(rows[pivot][j]) < 1e-10) throw new Error('Calibração degenerada.');
    [rows[j], rows[pivot]] = [rows[pivot], rows[j]];
    const d = rows[j][j];
    for (let k = j; k <= 8; k++) rows[j][k] /= d;
    for (let i = 0; i < 8; i++)
      if (i !== j) {
        const f = rows[i][j];
        for (let k = j; k <= 8; k++) rows[i][k] -= f * rows[j][k];
      }
  }
  const h = [...rows.map((r) => r[8]), 1];
  let denominators = from.map((p) => h[6] * p.u + h[7] * p.v + h[8]);
  if (denominators.every((n) => n < -1e-8)) {
    for (let i = 0; i < 9; i++) h[i] = -h[i];
    denominators = denominators.map((n) => -n);
  }
  if (denominators.some((n) => n <= 1e-8))
    throw new Error('Perspectiva cruza o horizonte. Refaça os controles.');
  return h;
}
export function project(h, p) {
  const d = h[6] * p.u + h[7] * p.v + h[8];
  if (!(d > 1e-8)) throw new Error('Ponto no horizonte da projeção.');
  return { u: (h[0] * p.u + h[1] * p.v + h[2]) / d, v: (h[3] * p.u + h[4] * p.v + h[5]) / d };
}
export const WALL_RECT = Object.freeze([
  { u: 0, v: 0 },
  { u: 1, v: 0 },
  { u: 1, v: 1 },
  { u: 0, v: 1 },
]);
/** Manual radial model, centered on the raster, normalized by its longer side.
 * Coefficients are explicit visual calibration; never inferred from a phone model. */
export function validateLens(lens) {
  if (lens == null) return;
  if (
    lens.model !== 'radial-v1' ||
    !Number.isFinite(lens.k1) ||
    Math.abs(lens.k1) > 0.4 ||
    !Number.isFinite(lens.k2) ||
    Math.abs(lens.k2) > 0.15 ||
    1 + lens.k1 * 0.5 + lens.k2 * 0.25 <= 0.2 ||
    1 + 3 * lens.k1 * 0.5 + 5 * lens.k2 * 0.25 < 0.15
  )
    throw new Error('Correção radial inválida.');
}
export function correctLensPoint(p, lens, width, height) {
  if (!lens) return { ...p };
  const scale = Math.max(width, height),
    x = ((p.u - 0.5) * width) / scale,
    y = ((p.v - 0.5) * height) / scale;
  const r2 = x * x + y * y,
    f = 1 + lens.k1 * r2 + lens.k2 * r2 * r2;
  return { u: 0.5 + (x * f * scale) / width, v: 0.5 + (y * f * scale) / height };
}
export function uncorrectLensPoint(p, lens, width, height) {
  if (!lens) return { ...p };
  const scale = Math.max(width, height),
    x = ((p.u - 0.5) * width) / scale,
    y = ((p.v - 0.5) * height) / scale,
    rd = Math.hypot(x, y);
  if (rd < 1e-12) return { ...p };
  let r = rd;
  for (let i = 0; i < 12; i++) {
    const r2 = r * r,
      f = 1 + lens.k1 * r2 + lens.k2 * r2 * r2,
      df = 1 + 3 * lens.k1 * r2 + 5 * lens.k2 * r2 * r2;
    if (!(df > 1e-4)) break;
    const nextR = r - (r * f - rd) / df;
    if (!Number.isFinite(nextR) || nextR < 0) break;
    r = nextR;
  }
  return { u: 0.5 + (((x * r) / rd) * scale) / width, v: 0.5 + (((y * r) / rd) * scale) / height };
}
