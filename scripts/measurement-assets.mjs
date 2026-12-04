import { createHash } from 'node:crypto';
import { inspectImageDataUrl } from '../js/domain/mediaPolicy.js';
import {
  isPhotoId,
  normalizeMeasurementAsset,
  hasMeasurementData,
  MEASUREMENT_MEDIA_KINDS,
  MAX_MEASUREMENT_IMAGE_BYTES,
} from '../js/domain/measurementPhotos.js';
import { rasterDimensions } from './measurement-photo-jobs.mjs';
import { mediaDocId, isSafeMongoId } from './mongo-documents.mjs';

/**
 * Cache efêmero por referência de documento para evitar decodificar 16 MiB
 * base64 duas vezes seguidas (measurementAssetDocument -> splitMeasurementMedia)
 * sem adicionar propriedades extras proibidas pelo JSON Schema BSON do MongoDB.
 * @type {WeakMap<object, Buffer>}
 */
export const DECODED_ASSET_BYTES = new WeakMap();

export function decodeDataUrlBase64(dataUrl) {
  const comma = String(dataUrl || '').indexOf(',');
  return Buffer.from(comma >= 0 ? dataUrl.slice(comma + 1) : '', 'base64');
}

export function safeAssetFileStem(assetId) {
  const raw = String(assetId || '');
  if (raw.length <= 80 && !raw.includes(':')) return raw;
  const prefix = [...raw]
    .filter((c) => /[A-Za-z0-9._-]/.test(c))
    .slice(0, 40)
    .join('');
  const digest = createHash('sha256').update(raw, 'utf8').digest('hex').slice(0, 16);
  return `${prefix}_${digest}`;
}

export function measurementAssetDocument(sessionId, assetId, body) {
  if (!isSafeMongoId(sessionId) || !isPhotoId(assetId) || body?.id !== assetId)
    throw new Error('Identidade do asset inválida.');
  const asset = normalizeMeasurementAsset(body);
  const image = inspectImageDataUrl(body.dataUrl, { maxBytes: MAX_MEASUREMENT_IMAGE_BYTES });
  if (!image.ok) throw new Error('Raster inválido ou acima de 16 MiB.');
  const bytes = decodeDataUrlBase64(image.dataUrl),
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
  const doc = {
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
  DECODED_ASSET_BYTES.set(doc, bytes);
  return doc;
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
