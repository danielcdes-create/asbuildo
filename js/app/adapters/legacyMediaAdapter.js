// @ts-check
import {
  getDefaultMeasurementMediaAdapter,
  getMediaWipeEpoch,
  dataUrlToBlob,
  blobToDataUrl,
  sha256Bytes,
} from './measurementMediaAdapter.js';
import {
  LOCAL_MEDIA_PREFIX,
  rememberLocalMedia,
  localMediaReference,
  serializeLocalMedia,
} from '../../domain/localMediaCodec.js';
import { isSafeImageDataUrl } from '../../domain/mediaPolicy.js';
const namespace = 'legacy_library';
const backend = () => getDefaultMeasurementMediaAdapter();
function strings(value, out = new Set()) {
  if (
    typeof value === 'string' &&
    (value.startsWith(LOCAL_MEDIA_PREFIX) || isSafeImageDataUrl(value))
  )
    out.add(value);
  else if (Array.isArray(value)) for (const v of value) strings(v, out);
  else if (value && typeof value === 'object')
    for (const v of Object.values(value)) strings(v, out);
  return out;
}
async function hashOf(blob) {
  return blob ? sha256Bytes(await blob.arrayBuffer()) : '';
}

/**
 * Stage all bytes before committing references. Existing bytes are immutable and verified.
 * @param {any} value
 * @param {any} [adapter]
 */
export async function prepareLegacyMedia(value, adapter = null) {
  const startEpoch = getMediaWipeEpoch();
  const missing = [];
  if (!adapter && !globalThis.indexedDB) return { missing };
  const db = adapter || backend();
  for (const valueString of strings(value)) {
    if (getMediaWipeEpoch() !== startEpoch) return { missing, cancelled: true };
    if (valueString.startsWith(LOCAL_MEDIA_PREFIX)) {
      const id = valueString.slice(LOCAL_MEDIA_PREFIX.length);
      const expected = id.startsWith('sha_') ? id.slice(4) : '';
      try {
        const asset = await db.getAsset(namespace, id);
        if (getMediaWipeEpoch() !== startEpoch) return { missing, cancelled: true };
        if (!asset?.blob || (await hashOf(asset.blob)) !== expected) {
          missing.push(id);
          continue;
        }
        const dataUrl = await blobToDataUrl(asset.blob);
        if (getMediaWipeEpoch() !== startEpoch) return { missing, cancelled: true };
        rememberLocalMedia(valueString, dataUrl);
      } catch {
        missing.push(id);
      }
      continue;
    }
    if (localMediaReference(valueString)) continue;
    const blob = dataUrlToBlob(valueString),
      hash = await sha256Bytes(await blob.arrayBuffer()),
      id = 'sha_' + hash;
    if (getMediaWipeEpoch() !== startEpoch) return { missing, cancelled: true };
    await db.putLegacyAsset(namespace, id, blob, hash);
    if (getMediaWipeEpoch() !== startEpoch) return { missing, cancelled: true };
    const check = await db.getAsset(namespace, id);
    if (getMediaWipeEpoch() !== startEpoch) return { missing, cancelled: true };
    if (!check?.blob || (await hashOf(check.blob)) !== hash)
      throw new Error('Não foi possível verificar o original salvo.');
    rememberLocalMedia(LOCAL_MEDIA_PREFIX + id, valueString);
  }
  return { missing };
}
/** Migrate every app JSON key, including inactive rooms, snapshots and old backups.
 * Compare-before-write avoids replacing an edit made while IndexedDB was pending. */
export async function migrateLegacyMediaStorage(storage = globalThis.localStorage, adapter = null) {
  const startEpoch = getMediaWipeEpoch();
  if (!storage || (!adapter && !globalThis.indexedDB)) return { migrated: 0, missing: [] };
  const db = adapter || backend();
  let migrated = 0;
  const missing = [];
  const keys = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith('asbuildo_')) keys.push(key);
  }
  for (const key of keys) {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (getMediaWipeEpoch() !== startEpoch) {
        return { migrated, missing: [...new Set(missing)], cancelled: true };
      }
      const before = storage.getItem(key);
      if (before == null) break;
      let parsed;
      try {
        parsed = JSON.parse(before);
      } catch {
        break;
      }
      const prepared = await prepareLegacyMedia(parsed, db);
      if (getMediaWipeEpoch() !== startEpoch || prepared?.cancelled) {
        return { migrated, missing: [...new Set(missing)], cancelled: true };
      }
      if (prepared?.missing?.length) missing.push(...prepared.missing);
      const after = serializeLocalMedia(parsed);
      if (after === before || !strings(parsed).size) break;
      const id = 'storage_' + (await sha256Bytes(new TextEncoder().encode(key))).slice(0, 32);
      if (getMediaWipeEpoch() !== startEpoch) {
        return { migrated, missing: [...new Set(missing)], cancelled: true };
      }
      await db.putJournal({ sessionId: namespace, id, key, before, after, status: 'staged' });
      if (getMediaWipeEpoch() !== startEpoch) {
        return { migrated, missing: [...new Set(missing)], cancelled: true };
      }
      if (storage.getItem(key) !== before) continue;
      storage.setItem(key, after);
      await db.putJournal({ sessionId: namespace, id, key, after, status: 'committed' });
      migrated++;
      break;
    }
  }
  return { migrated, missing: [...new Set(missing)] };
}
