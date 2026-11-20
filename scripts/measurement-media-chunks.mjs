/** Transactional binary chunks keep each BSON document well below Mongo's 16 MiB limit. */
import { Binary } from 'mongodb';
import { createHash } from 'node:crypto';
import { DECODED_ASSET_BYTES, decodeDataUrlBase64 } from './measurement-assets.mjs';

export const MEDIA_CHUNK_BYTES = 4 * 1024 * 1024;

export function splitMeasurementMedia(row) {
  const bytes = DECODED_ASSET_BYTES.get(row) || decodeDataUrlBase64(row.dataUrl);
  const chunks = [];
  for (let offset = 0, seq = 0; offset < bytes.length; offset += MEDIA_CHUNK_BYTES, seq++)
    chunks.push({
      _id: `${row._id}:${seq}`,
      sessionId: row.sessionId,
      assetId: row.assetId,
      seq,
      payload: new Binary(bytes.subarray(offset, offset + MEDIA_CHUNK_BYTES)),
    });
  return {
    metadata: { ...row, dataUrl: '', storage: 'chunks-v1', chunkCount: chunks.length },
    chunks,
  };
}

export function joinMeasurementMedia(row, chunks) {
  if (row.storage !== 'chunks-v1') return row.dataUrl;
  const ordered = [...chunks].sort((a, b) => a.seq - b.seq);
  if (
    ordered.length !== row.chunkCount ||
    ordered.some(
      (c, i) => c.seq !== i || c.sessionId !== row.sessionId || c.assetId !== row.assetId
    )
  )
    throw new Error('Imagem incompleta no Atlas. Tente sincronizar novamente.');
  const bytes = Buffer.concat(
    ordered.map((c) =>
      Buffer.isBuffer(c.payload) ? c.payload : Buffer.from(c.payload.value(true))
    )
  );
  if (
    bytes.length !== row.byteLength ||
    createHash('sha256').update(bytes).digest('hex') !== row.sha256
  )
    throw new Error('Imagem corrompida no Atlas: hash divergente.');
  return `data:${row.contentType};base64,${bytes.toString('base64')}`;
}
