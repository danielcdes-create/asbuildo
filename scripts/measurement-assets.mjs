import { createHash } from 'node:crypto';
import { inspectImageDataUrl } from '../js/domain/mediaPolicy.js';
import {
  normalizeMeasurementAsset,
  hasMeasurementData,
  MEASUREMENT_MEDIA_KINDS,
  MAX_MEASUREMENT_IMAGE_BYTES,
} from '../js/domain/measurementPhotos.js';
import { rasterDimensions } from './measurement-photo-jobs.mjs';
import { mediaDocId, isSafeMongoId } from './mongo-documents.mjs';
export function measurementAssetDocument(sessionId, assetId, body) {
  if (!isSafeMongoId(sessionId) || !isSafeMongoId(assetId) || body?.id !== assetId)
    throw new Error('Identidade do asset inválida.');
  const asset = normalizeMeasurementAsset(body);
  const image = inspectImageDataUrl(body.dataUrl, { maxBytes: MAX_MEASUREMENT_IMAGE_BYTES });
  if (!image.ok) throw new Error('Raster inválido ou acima de 16 MiB.');
  const bytes = Buffer.from(image.dataUrl.split(',')[1], 'base64'),
    sha256 = createHash('sha256').update(bytes).digest('hex'),
    dimensions = rasterDimensions(bytes, image.mime);
  if (
    sha256 !== asset.sha256 ||
    image.mime !== asset.mime ||
    image.byteLength !== asset.byteLength ||
    dimensions.width !== asset.width ||
    dimensions.height !== asset.height
  )
    throw new Error('Hash ou metadados do asset divergentes.');
  return {
    _id: mediaDocId(sessionId, MEASUREMENT_MEDIA_KINDS[asset.kind], assetId),
    sessionId,
    assetId,
    kind: MEASUREMENT_MEDIA_KINDS[asset.kind],
    asset,
    dataUrl: image.dataUrl,
    sha256,
    byteLength: asset.byteLength,
    contentType: asset.mime,
    addedAt: new Date(asset.createdAt),
    state: 'staged',
  };
}
export function checkExpectedRevision(body, previousRevision, _hasNewData) {
  const expected = body?.expectedServerRevision;
  if (!Number.isSafeInteger(expected) || expected < 0)
    return {
      ok: false,
      status: 409,
      code: 'CLIENT_UPGRADE_REQUIRED',
      error: 'Atualize o app e puxe a revisão do cômodo antes de enviar.',
    };
  if (expected !== previousRevision)
    return {
      ok: false,
      status: 409,
      code: 'VERSION_CONFLICT',
      serverRevision: previousRevision,
      error: 'Outro aparelho alterou esta sessão. Puxe e revise antes de enviar.',
    };
  return null;
}
export const hasMeasurementPhotos = hasMeasurementData;
export const deletedSessionResult = () => ({
  ok: false,
  status: 410,
  code: 'SESSION_DELETED',
  error: 'Sessão excluída no servidor. Restaure como novo ambiente.',
});
