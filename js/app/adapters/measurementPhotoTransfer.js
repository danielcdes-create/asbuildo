import {
  createMeasurementMediaAdapter,
  blobToDataUrl,
  dataUrlToBlob,
} from './measurementMediaAdapter.js';
export function createMeasurementPhotoTransfer({ fetchFn, headers }) {
  const media = createMeasurementMediaAdapter();
  const uploaded = new Map();
  const url = (sid, aid) =>
    `/api/sync/sessions/${encodeURIComponent(sid)}/measurement-assets/${encodeURIComponent(aid)}`;
  return {
    async push(session, token) {
      for (const asset of Object.values(session.measurementPhotoAssets || {})) {
        const key = session.id + ':' + asset.id;
        if (uploaded.get(key) === asset.sha256) continue;
        const stored = await media.getAsset(session.id, asset.id);
        if (!stored) continue;
        const response = await fetchFn(url(session.id, asset.id), {
          method: 'PUT',
          credentials: 'same-origin',
          headers: { ...headers(token), 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...asset, dataUrl: await blobToDataUrl(stored.blob) }),
        });
        if (!response.ok) throw new Error('Falha ao sincronizar imagem: ' + response.status);
        uploaded.set(key, asset.sha256);
      }
    },
    async pull(session, token) {
      const missing = [];
      for (const asset of Object.values(session.measurementPhotoAssets || {})) {
        if (await media.getAsset(session.id, asset.id)) continue;
        const response = await fetchFn(url(session.id, asset.id), {
          credentials: 'same-origin',
          cache: 'no-store',
          headers: headers(token),
        });
        if (!response.ok) {
          missing.push(asset.id);
          continue;
        }
        const body = await response.json();
        await media.putAsset(session.id, asset, dataUrlToBlob(body.asset.dataUrl));
      }
      return missing;
    },
  };
}
export async function prepareMeasurementBackupImport(
  envelope,
  targetId,
  media = createMeasurementMediaAdapter()
) {
  const rows = envelope.measurementMediaAssets;
  if (rows == null) return;
  if (!Array.isArray(rows) || rows.length > 1800) throw new Error('Pacote de imagens inválido.');
  const seen = new Set(),
    prepared = [];
  let bytes = 0;
  for (const row of rows) {
    const metadata = envelope.session.measurementPhotoAssets?.[row.id];
    if (
      !metadata ||
      seen.has(row.id) ||
      row.sessionId !== envelope.session.id ||
      row.sha256 !== metadata.sha256
    )
      throw new Error('Referência de backup inválida.');
    seen.add(row.id);
    const blob = dataUrlToBlob(row.dataUrl);
    bytes += blob.size;
    if (bytes > 100 * 1024 * 1024) throw new Error('Backup de imagens acima de 100 MiB.');
    prepared.push({ metadata, blob });
  }
  if (seen.size !== Object.keys(envelope.session.measurementPhotoAssets || {}).length)
    throw new Error('Backup completo está faltando imagens.');
  for (const { metadata, blob } of prepared) await media.putAsset(targetId, metadata, blob);
  await media.putJournal({
    sessionId: targetId,
    id: 'backup_import',
    state: 'assets_staged',
    assetIds: [...seen],
  });
}

export async function confirmMeasurementBackupImport(
  sessionId,
  media = createMeasurementMediaAdapter()
) {
  const journal = await media.getJournal(sessionId, 'backup_import');
  if (journal) await media.putJournal({ ...journal, state: 'committed' });
}
