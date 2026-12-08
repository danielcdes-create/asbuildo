// @ts-check
import { projectSurveyPoints } from '../../domain/surveyPoints.js';
import { composePhotoOverlayCanvas } from '../../ui/photoOverlayExport.js';
import { dimensionPresentation } from '../../domain/photoDimensions.js';
import { linearDimensionGeometry } from '../../domain/photoDimensionGeometry.js';
import { buildSessionFile } from '../../domain/sessionFile.js';
import { blobToDataUrl } from './measurementMediaAdapter.js';
import { isTauriNativeRuntime, tauriExportBlob } from './tauriNativeBridge.js';

export async function buildMeasurementPhotoBackup(session, media, opts = {}) {
  const assets = [];
  const missingAssetIds = [];
  let bytes = 0;
  for (const asset of Object.values(session.measurementPhotoAssets || {})) {
    const stored = await media.getAsset(session.id, asset.id);
    if (!stored) {
      if (opts.allowPartial === true) {
        missingAssetIds.push(asset.id);
        continue;
      }
      throw new Error(
        'Backup completo indisponível: falta a imagem ' +
          asset.id +
          '. Sincronize a mídia pendente ou exporte backup sem fotos.'
      );
    }
    bytes += stored.blob.size;
    if (bytes > 100 * 1024 * 1024) throw new Error('Backup excede o limite de 100 MiB.');
    assets.push({ sessionId: session.id, ...asset, dataUrl: await blobToDataUrl(stored.blob) });
  }
  return {
    ...buildSessionFile(session, { includePhoto: true }),
    measurementMediaAssets: assets,
    ...(missingAssetIds.length ? { missingMeasurementAssetIds: missingAssetIds } : {}),
  };
}
export async function downloadMeasurementBlob(blob, name) {
  if (isTauriNativeRuntime()) {
    return await tauriExportBlob(blob, name, { share: false });
  }
  const url = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  a.remove();
  /** @type {any} */ (setTimeout(() => URL.revokeObjectURL(url), 60_000))?.unref?.();
  return { ok: true };
}
export async function composeMeasurementPhoto(
  session,
  photoId,
  media,
  { validOnly = false, format = 'image/png', baseId = null } = {}
) {
  const photo = session.measurementPhotos[photoId];
  if (!photo || photo.deleted) throw new Error('Foto indisponível.');
  const selectedBase = baseId || photo.activeBaseId;
  if (!photo.baseIds.includes(selectedBase)) throw new Error('Fundo indisponível.');
  const asset = session.measurementPhotoAssets[selectedBase];
  const dimensions = Object.values(session.photoDimensions).filter(
    (d) => !d.deleted && d.photoId === photoId
  );
  let omitted = 0;
  const drawings = dimensions.flatMap((d) => {
    const state = dimensionPresentation(session, d, asset.id);
    const geometry = linearDimensionGeometry(state.placement, asset.width, asset.height);
    if (!state.exportable || !geometry) {
      omitted++;
      return [];
    }
    return [{ geometry, label: state.binding.label }];
  });
  if (omitted && !validOnly)
    throw new Error(
      `${omitted} cota(s) precisam de posicionamento, medida válida ou revisão de conflito.`
    );
  const stored = await media.getAsset(session.id, asset.id);
  if (!stored) throw new Error('Imagem ainda não disponível neste aparelho.');
  const url = URL.createObjectURL(stored.blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = asset.width;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Contexto 2D indisponível.');
    const fontSize = Math.max(16, Math.max(asset.width, asset.height) * 0.018);
    const caption = `${asset.kind === 'imagine' ? 'Croqui ilustrativo gerado por IA. ' : ''}Cotas provenientes de medições de campo; imagem sem escala. As-built / seguro conforme rótulo. ${new Date().toISOString().slice(0, 10)}. ${omitted ? omitted + ' cota(s) omitida(s).' : ''}`;
    ctx.font = `${fontSize}px sans-serif`;
    const lines = [];
    let line = '';
    for (const word of caption.split(' ')) {
      if (ctx.measureText(line + word).width > asset.width - 24 && line) {
        lines.push(line);
        line = '';
      }
      line += word + ' ';
    }
    lines.push(line);
    canvas.height = asset.height;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, asset.width, asset.height);
    for (const { geometry: g, label } of drawings) {
      for (const color of ['#171717', '#FFD400']) {
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(2, asset.width * 0.002) + (color === '#171717' ? 3 : 0);
        for (const [a, b] of g.lines) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
      for (const polygon of g.arrows) {
        ctx.beginPath();
        polygon.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.closePath();
        ctx.fillStyle = '#FFD400';
        ctx.fill();
        ctx.strokeStyle = '#171717';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.font = `bold ${fontSize}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const half = ctx.measureText(label).width / 2 + 6;
      if (
        g.label.x - half < 0 ||
        g.label.x + half > asset.width ||
        g.label.y - fontSize < 0 ||
        g.label.y + fontSize > asset.height
      )
        throw new Error('Reposicione o texto: ele ultrapassa a borda da imagem.');
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#171717';
      ctx.strokeText(label, g.label.x, g.label.y);
      ctx.fillStyle = '#FFD400';
      ctx.fillText(label, g.label.x, g.label.y);
    }
    const composed = composePhotoOverlayCanvas(
      canvas,
      session.photoOverlays?.[asset.id]
        ? projectSurveyPoints(session.photoOverlays[asset.id], session, { forExport: true })
        : null
    );
    const view = session.photoOverlays?.[asset.id]?.view;
    const imageHeight = view
      ? Math.round(view.rotation % 2 ? asset.width * view.crop.w : asset.height * view.crop.h)
      : asset.height;
    canvas.width = composed.width;
    ctx.font = `${fontSize}px sans-serif`;
    lines.length = 0;
    line = '';
    for (const word of caption.split(' ')) {
      if (ctx.measureText(line + word).width > canvas.width - 24 && line) {
        lines.push(line);
        line = '';
      }
      line += word + ' ';
    }
    lines.push(line);
    canvas.height = imageHeight + (lines.length + 1) * fontSize * 1.5;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(composed, 0, 0, composed.width, imageHeight, 0, 0, canvas.width, imageHeight);
    ctx.fillStyle = '#171717';
    ctx.font = `${fontSize}px sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    lines.forEach((text, i) => ctx.fillText(text, 12, imageHeight + 12 + i * fontSize * 1.5));
    return await new Promise((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('Falha ao exportar.'))),
        format === 'image/jpeg' ? 'image/jpeg' : 'image/png',
        0.92
      )
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
