// @ts-check
import { adjustPhotoCanvas, correctLensPoint } from './photoAdjustments.js';
/** Render overlays into an export only. The stored photograph remains immutable. */
export function composePhotoOverlayCanvas(source, overlay, opts = {}) {
  const base = document.createElement('canvas');
  base.width = source.width;
  base.height = source.height;
  const ctx = base.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D indisponível.');
  ctx.drawImage(adjustPhotoCanvas(source, overlay), 0, 0);
  if (!overlay) return base;
  if (Object.keys(overlay.conflicts || {}).length)
    throw new Error('Resolva os conflitos de anotação antes de exportar.');
  const isCalibrated = Boolean(opts.calibrated ?? overlay.calibration);
  const isAiImage = Boolean(opts.isAi || String(overlay.id || '').startsWith('clar_'));
  let hasActiveAnnotations = false;
  for (const a of Object.values(overlay.annotations)) {
    if (a.deleted) continue;
    hasActiveAnnotations = true;
    const points = a.points
        .map((p) => correctLensPoint(p, overlay.lens, overlay.width, overlay.height))
        .map((p) => ({ x: p.u * base.width, y: p.v * base.height })),
      p = points[0],
      q = points[1] || p;
    ctx.strokeStyle = '#ffdd00';
    ctx.fillStyle = '#202020';
    ctx.lineWidth = Math.max(2, base.width / 350);
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (a.kind === 'pin') {
      ctx.arc(p.x, p.y, base.width / 70, 0, 2 * Math.PI);
      ctx.fill();
    } else if (a.kind === 'box')
      ctx.rect(Math.min(p.x, q.x), Math.min(p.y, q.y), Math.abs(p.x - q.x), Math.abs(p.y - q.y));
    else if (['arrow', 'dimension', 'polyline'].includes(a.kind)) {
      points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      if (a.kind === 'arrow') {
        const angle = Math.atan2(q.y - p.y, q.x - p.x),
          s = base.width / 45;
        ctx.moveTo(q.x - s * Math.cos(angle - 0.5), q.y - s * Math.sin(angle - 0.5));
        ctx.lineTo(q.x, q.y);
        ctx.lineTo(q.x - s * Math.cos(angle + 0.5), q.y - s * Math.sin(angle + 0.5));
      }
    }
    ctx.stroke();
    const labelText =
      a.kind === 'dimension' && !isCalibrated && !a.measureId
        ? `${a.text ? `${a.text} · ` : ''}cota anotada (sem calibração)`
        : a.text;
    if (labelText) {
      ctx.font = `bold ${base.width / 40}px sans-serif`;
      ctx.strokeStyle = '#111';
      ctx.lineWidth = base.width / 500;
      ctx.fillStyle = '#fff';
      ctx.strokeText(labelText, p.x + base.width / 70, p.y - base.width / 70);
      ctx.fillText(labelText, p.x + base.width / 70, p.y - base.width / 70);
    }
  }
  const { crop: c, rotation: r, flip } = overlay.view,
    w = base.width * c.w,
    h = base.height * c.h;
  const out = document.createElement('canvas');
  out.width = Math.round(r % 2 ? h : w);
  out.height = Math.round(r % 2 ? w : h);
  const target = out.getContext('2d');
  if (!target) throw new Error('Canvas 2D indisponível.');
  target.translate(out.width / 2, out.height / 2);
  target.rotate((r * Math.PI) / 2);
  target.scale(flip ? -1 : 1, 1);
  target.drawImage(base, c.u * base.width, c.v * base.height, w, h, -w / 2, -h / 2, w, h);
  if (opts.stampNotice || (isAiImage && hasActiveAnnotations)) {
    target.setTransform(1, 0, 0, 1, 0, 0);
    const stamp = isAiImage
      ? 'Croqui IA / Imagem sem escala'
      : isCalibrated
        ? 'Registro visual anotado · medidas físicas na tabela'
        : 'Imagem sem escala';
    const fontPx = Math.max(12, Math.round(Math.max(out.width, out.height) * 0.016));
    target.font = `600 ${fontPx}px sans-serif`;
    const padX = Math.max(6, Math.round(fontPx * 0.5));
    const boxH = Math.round(fontPx * 1.55);
    const textW = Math.ceil(target.measureText(stamp).width);
    target.fillStyle = 'rgba(17, 24, 39, 0.78)';
    target.fillRect(8, Math.max(0, out.height - boxH - 8), textW + padX * 2, boxH);
    target.fillStyle = '#fef08a';
    target.fillText(stamp, 8 + padX, Math.max(fontPx, out.height - 8 - Math.round(fontPx * 0.35)));
  }
  return out;
}
export async function exportPhotoOverlay(src, overlay, opts = {}) {
  const image = new Image();
  image.src = src;
  await image.decode();
  const source = document.createElement('canvas');
  source.width = image.naturalWidth;
  source.height = image.naturalHeight;
  const srcCtx = source.getContext('2d');
  if (!srcCtx) throw new Error('Canvas 2D indisponível.');
  srcCtx.drawImage(image, 0, 0);
  const canvas = composePhotoOverlayCanvas(source, overlay, opts);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Falha ao exportar foto.'))),
      'image/png'
    )
  );
}
