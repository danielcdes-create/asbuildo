import {
  getDefaultMeasurementMediaAdapter,
  blobToDataUrl,
  dataUrlToBlob,
  sha256Bytes,
} from './measurementMediaAdapter.js';
import { checkSessionDeletionState, loadDeletedSessionIds } from '../../domain/sessionSync.js';

async function readJsonSafe(response) {
  try {
    const parsed = await response.json();
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function createMeasurementPhotoTransfer({
  fetchFn,
  headers,
  media = getDefaultMeasurementMediaAdapter(),
}) {
  const url = (sid, aid) =>
    `/api/sync/sessions/${encodeURIComponent(sid)}/measurement-assets/${encodeURIComponent(aid)}`;
  async function matchesAsset(stored, asset) {
    return (
      stored?.blob &&
      ['id', 'photoId', 'kind', 'mime', 'width', 'height', 'byteLength', 'sha256'].every(
        (field) => stored[field] === asset[field]
      ) &&
      stored.blob.size === asset.byteLength &&
      (await sha256Bytes(await stored.blob.arrayBuffer())) === asset.sha256
    );
  }
  return {
    async push(session, token) {
      const missing = [];
      if (!Object.keys(session.measurementPhotoAssets || {}).length) return { missing };
      const journal = {
        sessionId: session.id,
        id: 'sync_upload',
        state: 'pending',
        assets: session.measurementPhotoAssets,
      };
      if (globalThis.indexedDB) await media.putJournal(journal);
      for (const asset of Object.values(session.measurementPhotoAssets || {})) {
        let stored;
        try {
          stored = await media.getAsset(session.id, asset.id);
        } catch {
          stored = null;
        }
        if (!(await matchesAsset(stored, asset))) {
          missing.push(asset.id);
          continue;
        }
        const response = await fetchFn(url(session.id, asset.id), {
          method: 'PUT',
          credentials: 'same-origin',
          headers: { ...headers(token), 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...asset, dataUrl: await blobToDataUrl(stored.blob) }),
        });
        if (!response.ok) throw new Error('Falha ao sincronizar imagem: ' + response.status);
        const acknowledged = await readJsonSafe(response);
        if (acknowledged.id !== asset.id || acknowledged.sha256 !== asset.sha256)
          throw new Error('ACK da imagem não corresponde ao asset enviado.');
      }
      if (globalThis.indexedDB)
        await media.putJournal({
          ...journal,
          state: missing.length ? 'pending' : 'uploaded',
          missing,
        });
      return { missing };
    },
    async pull(session, token) {
      const missing = [];
      if (!Object.keys(session.measurementPhotoAssets || {}).length) return missing;
      const journal = {
        sessionId: session.id,
        id: 'sync_download',
        state: 'pending',
        assets: session.measurementPhotoAssets,
      };
      if (globalThis.indexedDB) await media.putJournal(journal);
      for (const asset of Object.values(session.measurementPhotoAssets || {})) {
        try {
          if (await matchesAsset(await media.getAsset(session.id, asset.id), asset)) continue;
          const response = await fetchFn(url(session.id, asset.id), {
            credentials: 'same-origin',
            cache: 'no-store',
            headers: headers(token),
          });
          if (!response.ok) {
            missing.push(asset.id);
            continue;
          }
          const body = await readJsonSafe(response);
          if (!body?.asset?.dataUrl) {
            missing.push(asset.id);
            continue;
          }
          await media.putAsset(session.id, asset, dataUrlToBlob(body.asset.dataUrl));
        } catch {
          missing.push(asset.id);
        }
      }
      if (globalThis.indexedDB)
        await media.putJournal({
          ...journal,
          state: missing.length ? 'pending' : 'committed',
          missing,
        });
      return missing;
    },
    async retry(token) {
      if (!globalThis.indexedDB) return { missing: [] };
      const deletionState = checkSessionDeletionState();
      if (!deletionState.ok) throw new Error(deletionState.error);
      const deleted = new Set(loadDeletedSessionIds());
      const missing = [];
      for (const journal of await media.listJournals()) {
        if (deleted.has(journal.sessionId)) continue;
        try {
          if (journal.state === 'pending' && journal.id === 'session_clone') {
            const copied = await copyMeasurementSessionAssets(
              { id: journal.sourceId, measurementPhotoAssets: journal.assets || {} },
              journal.sessionId,
              media
            );
            missing.push(...copied.missing);
            continue;
          }
          if (
            !['pending', 'uploaded'].includes(journal.state) ||
            !['sync_upload', 'sync_download'].includes(journal.id)
          )
            continue;
          const session = { id: journal.sessionId, measurementPhotoAssets: journal.assets || {} };
          if (journal.id === 'sync_download') missing.push(...(await this.pull(session, token)));
          if (journal.id === 'sync_upload') {
            if (journal.state === 'pending')
              missing.push(...(await this.push(session, token)).missing);
            const pending = [];
            for (const asset of Object.values(journal.assets || {})) {
              const response = await fetchFn(url(journal.sessionId, asset.id), {
                credentials: 'same-origin',
                cache: 'no-store',
                headers: headers(token),
              });
              const ack = response.ok ? await readJsonSafe(response) : null;
              if (
                !ack ||
                ack.state !== 'committed' ||
                ack.asset?.id !== asset.id ||
                ack.asset?.sha256 !== asset.sha256
              )
                pending.push(asset.id);
            }
            const current = await media.getJournal(journal.sessionId, 'sync_upload');
            await media.putJournal({
              ...current,
              state: pending.length ? 'uploaded' : 'committed',
              missing: pending,
            });
            missing.push(...pending);
          }
        } catch {
          for (const asset of Object.values(journal.assets || {})) {
            if (asset?.id) missing.push(asset.id);
          }
        }
      }
      return { missing: [...new Set(missing)] };
    },
    async acknowledge(sessionId, availability) {
      if (!globalThis.indexedDB || loadDeletedSessionIds().includes(sessionId)) return;
      const journal = await media.getJournal(sessionId, 'sync_upload');
      if (
        journal &&
        Object.keys(journal.assets || {}).every((id) => availability[id] === 'committed')
      )
        await media.putJournal({ ...journal, state: 'committed', missing: [] });
    },
  };
}

/** Clone namespaces without removing or changing the source's immutable bytes. */
export async function copyMeasurementSessionAssets(
  source,
  targetId,
  media = getDefaultMeasurementMediaAdapter()
) {
  const missing = [];
  for (const asset of Object.values(source.measurementPhotoAssets || {})) {
    const target = await media.getAsset(targetId, asset.id);
    const original = target || (await media.getAsset(source.id, asset.id));
    if (!original?.blob) {
      missing.push(asset.id);
      continue;
    }
    await media.putAsset(targetId, asset, original.blob);
    const verified = await media.getAsset(targetId, asset.id);
    if (!verified?.blob || verified.sha256 !== asset.sha256)
      throw new Error('Não foi possível verificar os bytes copiados.');
  }
  if (Object.keys(source.measurementPhotoAssets || {}).length)
    await media.putJournal({
      sessionId: targetId,
      id: 'session_clone',
      sourceId: source.id,
      state: missing.length ? 'pending' : 'assets_staged',
      assets: source.measurementPhotoAssets,
      missing,
    });
  return { missing };
}
export async function prepareMeasurementBackupImport(
  envelope,
  targetId,
  media = getDefaultMeasurementMediaAdapter()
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
  media = getDefaultMeasurementMediaAdapter()
) {
  const journal = await media.getJournal(sessionId, 'backup_import');
  if (journal) await media.putJournal({ ...journal, state: 'committed' });
}
