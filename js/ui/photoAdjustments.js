// @ts-check
import { correctLensPoint, uncorrectLensPoint } from '../domain/photoGeometry.js';
export { correctLensPoint };
/** Local SDR tone mapping for HDR-looking captures. No recovery of clipped samples. */
export function toneChannel(value, { exposure = 0, shadows = 0, highlights = 0 } = {}) {
  const x = value / 255;
  const linear = x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  const lit = Math.max(0, Math.min(1, linear * 2 ** exposure));
  let v = lit <= 0.0031308 ? lit * 12.92 : 1.055 * lit ** (1 / 2.4) - 0.055;
  v += shadows * (1 - v) ** 2 * v - highlights * v ** 2 * (1 - v);
  return Math.round(255 * Math.max(0, Math.min(1, v)));
}
/** Inverse sampling with bilinear interpolation; transparent pixels outside the source. */
export function warpPhotoCanvas(
  source,
  map,
  width = source.naturalWidth || source.width,
  height = source.naturalHeight || source.height
) {
  const input = document.createElement('canvas');
  input.width = source.naturalWidth || source.width;
  input.height = source.naturalHeight || source.height;
  const inCtx = input.getContext('2d');
  if (!inCtx) throw new Error('Canvas 2D indisponível.');
  inCtx.drawImage(source, 0, 0);
  const pixels = inCtx.getImageData(0, 0, input.width, input.height).data;
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D indisponível.');
  const result = ctx.createImageData(width, height),
    target = result.data;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      let p;
      try {
        p = map({ u: (x + 0.5) / width, v: (y + 0.5) / height });
      } catch {
        continue;
      }
      if (p.u < 0 || p.v < 0 || p.u > 1 || p.v > 1) continue;
      const sx = Math.max(0, Math.min(input.width - 1, p.u * input.width - 0.5)),
        sy = Math.max(0, Math.min(input.height - 1, p.v * input.height - 0.5));
      const x0 = Math.floor(sx),
        y0 = Math.floor(sy),
        x1 = Math.min(input.width - 1, x0 + 1),
        y1 = Math.min(input.height - 1, y0 + 1),
        fx = sx - x0,
        fy = sy - y0;
      for (let c = 0; c < 4; c++)
        target[(y * width + x) * 4 + c] =
          pixels[(y0 * input.width + x0) * 4 + c] * (1 - fx) * (1 - fy) +
          pixels[(y0 * input.width + x1) * 4 + c] * fx * (1 - fy) +
          pixels[(y1 * input.width + x0) * 4 + c] * (1 - fx) * fy +
          pixels[(y1 * input.width + x1) * 4 + c] * fx * fy;
    }
  ctx.putImageData(result, 0, 0);
  return out;
}
export function adjustPhotoCanvas(source, overlay, maxEdge = Infinity) {
  const w = source.naturalWidth || source.width,
    h = source.naturalHeight || source.height,
    scale = Math.min(1, maxEdge / Math.max(w, h));
  const width = Math.max(1, Math.round(w * scale)),
    height = Math.max(1, Math.round(h * scale));
  let canvas;
  if (overlay?.lens && (overlay.lens.k1 || overlay.lens.k2))
    canvas = warpPhotoCanvas(
      source,
      (p) => uncorrectLensPoint(p, overlay.lens, w, h),
      width,
      height
    );
  else {
    canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const baseCtx = canvas.getContext('2d');
    if (!baseCtx) throw new Error('Canvas 2D indisponível.');
    baseCtx.drawImage(source, 0, 0, width, height);
  }
  if (overlay?.tone && Object.values(overlay.tone).some(Boolean)) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D indisponível.');
    const data = ctx.getImageData(0, 0, width, height);
    const lut = Array.from({ length: 256 }, (_, i) => toneChannel(i, overlay.tone));
    for (let i = 0; i < data.data.length; i += 4)
      for (let c = 0; c < 3; c++) data.data[i + c] = lut[data.data[i + c]];
    ctx.putImageData(data, 0, 0);
  }
  return canvas;
}
