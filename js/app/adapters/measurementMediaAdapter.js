// @ts-check
/** IndexedDB is the only persistent store of new raster bytes. No base64 fallback. */
import { inspectImageDataUrl } from '../../domain/mediaPolicy.js';
import { isPhotoId, MAX_MEASUREMENT_IMAGE_BYTES } from '../../domain/measurementPhotos.js';
import { checkSessionDeletionState, loadDeletedSessionIds } from '../../domain/sessionSync.js';
import {
  base64ToUint8,
  blobToRawBase64,
  enqueueNativeStorageMutation,
  getNativeWipeEpoch,
  isTauriNativeRuntime,
  tauriInvoke,
} from './tauriNativeBridge.js';

let mediaWipeEpoch = 0;

export function getMediaWipeEpoch() {
  return mediaWipeEpoch;
}

export async function sha256Bytes(bytes) {
  return Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes)), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');
}
export async function blobToDataUrl(blob) {
  if (typeof FileReader === 'function') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
      reader.onload = () => resolve(String(reader.result));
      reader.readAsDataURL(blob);
    });
  }
  const b64 = await blobToRawBase64(blob);
  return `data:${blob.type || 'application/octet-stream'};base64,${b64}`;
}
export function dataUrlToBlob(dataUrl) {
  const inspected = inspectImageDataUrl(dataUrl, { maxBytes: MAX_MEASUREMENT_IMAGE_BYTES });
  if (!inspected.ok) throw new Error('Imagem inválida ou acima do limite persistível.');
  const comma = dataUrl.indexOf(',');
  const bin = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: inspected.mime });
}
export async function inspectMeasurementBlob(blob) {
  const dataUrl = await blobToDataUrl(blob);
  dataUrlToBlob(dataUrl);
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (
      image.naturalWidth < 2 ||
      image.naturalHeight < 2 ||
      image.naturalWidth * image.naturalHeight > 16000000
    )
      throw new Error('Dimensões de imagem inválidas.');
    return {
      mime: blob.type,
      width: image.naturalWidth,
      height: image.naturalHeight,
      byteLength: blob.size,
      sha256: await sha256Bytes(await blob.arrayBuffer()),
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
/** @type {ReturnType<typeof createMeasurementMediaAdapter> | null} */
let sharedDefaultAdapter = null;
/** @type {IDBFactory | undefined} */
let sharedDefaultIndexedDB = undefined;

export function getDefaultMeasurementMediaAdapter(indexedDB = globalThis.indexedDB) {
  if (indexedDB && indexedDB === globalThis.indexedDB) {
    if (!sharedDefaultAdapter || sharedDefaultIndexedDB !== indexedDB) {
      sharedDefaultIndexedDB = indexedDB;
      sharedDefaultAdapter = createMeasurementMediaAdapter(indexedDB);
    }
    return sharedDefaultAdapter;
  }
  return createMeasurementMediaAdapter(indexedDB);
}

export function abortMediaOperationsForWipe() {
  mediaWipeEpoch += 1;
  sharedDefaultAdapter?.closeDb?.();
  return mediaWipeEpoch;
}

export function createMeasurementMediaAdapter(indexedDB = globalThis.indexedDB) {
  const mirrorNative = Boolean(
    indexedDB && indexedDB === globalThis.indexedDB && isTauriNativeRuntime()
  );
  function assertWritableNamespace(sessionId) {
    const state = checkSessionDeletionState();
    if (!state.ok) throw new Error(state.error);
    if (loadDeletedSessionIds().includes(sessionId))
      throw new Error('Namespace excluído. Copie a evidência para uma nova identidade.');
  }
  let opening;
  /** @type {IDBDatabase | null} */
  let activeDb = null;
  function closeDb() {
    if (activeDb) {
      try {
        activeDb.close();
      } catch {
        /* ignore */
      }
      activeDb = null;
    }
    opening = null;
  }
  function open() {
    if (!indexedDB)
      return Promise.reject(new Error('IndexedDB indisponível. A foto não foi salva.'));
    if (!opening)
      opening = new Promise((resolve, reject) => {
        const request = indexedDB.open('asbuildo_measurement_media_v1', 2);
        request.onupgradeneeded = () => {
          for (const name of ['assets', 'generationIntents', 'migrationJournal', 'syncBases'])
            if (!request.result.objectStoreNames.contains(name))
              request.result.createObjectStore(name, { keyPath: ['sessionId', 'id'] });
        };
        request.onerror = () => {
          opening = null;
          reject(request.error);
        };
        request.onblocked = () => {
          opening = null;
          reject(new Error('Feche a versão antiga do app para liberar as fotos.'));
        };
        request.onsuccess = () => {
          const db = request.result;
          activeDb = db;
          db.onversionchange = () => {
            db.close();
            if (activeDb === db) activeDb = null;
            opening = null;
          };
          db.onclose = () => {
            if (activeDb === db) activeDb = null;
            opening = null;
          };
          resolve(db);
        };
      });
    return opening;
  }
  async function operation(storeName, mode, callback) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onabort = tx.onerror = () => reject(tx.error || new Error('Falha ao salvar foto.'));
      const request = callback(tx.objectStore(storeName));
      if (request)
        request.onsuccess = () => {
          result = request.result;
        };
    });
  }
  function key(sessionId, id) {
    if (!isPhotoId(sessionId) || !isPhotoId(id)) throw new Error('Namespace de foto inválido.');
    return [sessionId, id];
  }
  return {
    closeDb,
    async getSyncBase(sessionId) {
      const idbVal = await operation('syncBases', 'readonly', (s) =>
        s.get(key(sessionId, 'accepted'))
      );
      if (idbVal || !mirrorNative) return idbVal;
      try {
        const rustVal = await tauriInvoke('asbuildo_media_get_sync_base', { sessionId });
        if (rustVal?.session) {
          return {
            sessionId,
            id: 'accepted',
            session: rustVal.session,
            serverRevision: rustVal.serverRevision,
          };
        }
      } catch {
        /* fallback */
      }
      return undefined;
    },
    async putSyncBase(sessionId, session, serverRevision) {
      const startEpoch = mediaWipeEpoch;
      const nativeEpoch = getNativeWipeEpoch();
      assertWritableNamespace(sessionId);
      const res = await operation('syncBases', 'readwrite', (s) =>
        s.put({ sessionId, id: 'accepted', session, serverRevision })
      );
      if (mediaWipeEpoch !== startEpoch) return undefined;
      if (mirrorNative) {
        void enqueueNativeStorageMutation(
          () =>
            tauriInvoke('asbuildo_media_put_sync_base', {
              sessionId,
              session,
              serverRevision,
            }),
          nativeEpoch
        ).catch(() => {});
      }
      return res;
    },
    async getAsset(sessionId, id) {
      const found = await operation('assets', 'readonly', (s) => s.get(key(sessionId, id)));
      if (found || !mirrorNative) return found;
      try {
        const payload = await tauriInvoke('asbuildo_media_get_asset', {
          sessionId,
          assetId: id,
        });
        if (payload?.base64Bytes && payload?.meta) {
          const bytes = base64ToUint8(payload.base64Bytes);
          const buf = new ArrayBuffer(bytes.byteLength);
          new Uint8Array(buf).set(bytes);
          const blob = new Blob([buf], { type: payload.meta.mimeType });
          return {
            sessionId,
            id,
            blob,
            mime: payload.meta.mimeType,
            width: payload.meta.width,
            height: payload.meta.height,
            byteLength: payload.meta.byteLength,
            sha256: payload.meta.sha256,
          };
        }
      } catch {
        /* fallback */
      }
      return undefined;
    },
    async putLegacyAsset(sessionId, id, blob, sha256) {
      const startEpoch = mediaWipeEpoch;
      const nativeEpoch = getNativeWipeEpoch();
      assertWritableNamespace(sessionId);
      key(sessionId, id);
      if (id !== 'sha_' + sha256)
        throw new Error('ID do original deve corresponder ao hash imutável.');
      if ((await sha256Bytes(await blob.arrayBuffer())) !== sha256)
        throw new Error('Hash do original divergente.');
      if (mediaWipeEpoch !== startEpoch) return undefined;
      const res = await operation('assets', 'readwrite', (store) =>
        store.put({ sessionId, id, blob, sha256, mime: blob.type, byteLength: blob.size })
      );
      if (mediaWipeEpoch !== startEpoch) return undefined;
      if (mirrorNative) {
        void blobToRawBase64(blob)
          .then((base64Bytes) => {
            if (mediaWipeEpoch !== startEpoch) return undefined;
            return enqueueNativeStorageMutation(
              () =>
                tauriInvoke('asbuildo_media_put_asset', {
                  sessionId,
                  assetId: id,
                  mimeType: blob.type,
                  base64Bytes,
                }),
              nativeEpoch
            );
          })
          .catch(() => {});
      }
      return res;
    },
    async putAsset(sessionId, metadata, blob) {
      const startEpoch = mediaWipeEpoch;
      const nativeEpoch = getNativeWipeEpoch();
      assertWritableNamespace(sessionId);
      key(sessionId, metadata.id);
      const actual = await inspectMeasurementBlob(blob);
      if (mediaWipeEpoch !== startEpoch) return;
      for (const field of ['mime', 'width', 'height', 'byteLength', 'sha256'])
        if (actual[field] !== metadata[field]) throw new Error(`Asset divergente: ${field}`);
      const db = await open();
      if (mediaWipeEpoch !== startEpoch) return;
      assertWritableNamespace(sessionId);
      await new Promise((resolve, reject) => {
        const tx = db.transaction('assets', 'readwrite'),
          store = tx.objectStore('assets');
        tx.oncomplete = resolve;
        tx.onabort = tx.onerror = () =>
          reject(tx.error || new Error('Conflito de asset imutável.'));
        const request = store.get([sessionId, metadata.id]);
        request.onsuccess = () => {
          if (request.result && request.result.sha256 !== metadata.sha256) {
            tx.abort();
            return;
          }
          store.put({ ...metadata, sessionId, blob });
        };
      });
      if (mediaWipeEpoch !== startEpoch) return;
      if (mirrorNative) {
        void blobToRawBase64(blob)
          .then((base64Bytes) => {
            if (mediaWipeEpoch !== startEpoch) return undefined;
            return enqueueNativeStorageMutation(
              () =>
                tauriInvoke('asbuildo_media_put_asset', {
                  sessionId,
                  assetId: metadata.id,
                  mimeType: metadata.mime || blob.type,
                  base64Bytes,
                }),
              nativeEpoch
            );
          })
          .catch(() => {});
      }
    },
    async putJournal(journal) {
      const startEpoch = mediaWipeEpoch;
      assertWritableNamespace(journal.sessionId);
      key(journal.sessionId, journal.id);
      if (mediaWipeEpoch !== startEpoch) return undefined;
      return operation('migrationJournal', 'readwrite', (s) => s.put(journal));
    },
    getJournal(sessionId, id) {
      return operation('migrationJournal', 'readonly', (s) => s.get(key(sessionId, id)));
    },
    async listJournals(sessionId) {
      const all = await operation('migrationJournal', 'readonly', (s) => s.getAll());
      return sessionId === undefined ? all : all.filter((j) => j.sessionId === sessionId);
    },
    listIntents() {
      return operation('generationIntents', 'readonly', (s) => s.getAll());
    },
    getIntent(sessionId, id) {
      return operation('generationIntents', 'readonly', (s) => s.get(key(sessionId, id)));
    },
    async putIntent(intent) {
      const startEpoch = mediaWipeEpoch;
      assertWritableNamespace(intent.sessionId);
      key(intent.sessionId, intent.id);
      if (mediaWipeEpoch !== startEpoch) return undefined;
      return operation('generationIntents', 'readwrite', (s) => s.put(intent));
    },
    async deleteAsset(sessionId, id) {
      const nativeEpoch = getNativeWipeEpoch();
      const k = key(sessionId, id);
      if (indexedDB) {
        await operation('assets', 'readwrite', (s) => s.delete(k));
      }
      if (mirrorNative) {
        await enqueueNativeStorageMutation(
          () => tauriInvoke('asbuildo_media_delete_asset', { sessionId, assetId: id }),
          nativeEpoch
        );
      }
    },
    async deleteSessionAssets(sessionId) {
      const nativeEpoch = getNativeWipeEpoch();
      if (!isPhotoId(sessionId)) throw new Error('Namespace de foto inválido.');
      if (indexedDB) {
        for (const name of ['assets', 'generationIntents', 'migrationJournal', 'syncBases']) {
          const rows = await operation(name, 'readonly', (s) => s.getAll());
          for (const row of rows || []) {
            if (row?.sessionId === sessionId && row?.id) {
              await operation(name, 'readwrite', (s) => s.delete([sessionId, row.id]));
            }
          }
        }
      }
      if (mirrorNative || (!indexedDB && isTauriNativeRuntime())) {
        await enqueueNativeStorageMutation(
          () => tauriInvoke('asbuildo_media_delete_session_assets', { sessionId }),
          nativeEpoch
        );
      }
    },
    async clear() {
      mediaWipeEpoch += 1;
      const nativeEpoch = getNativeWipeEpoch();
      if (indexedDB) {
        for (const name of ['assets', 'generationIntents', 'migrationJournal', 'syncBases'])
          await operation(name, 'readwrite', (s) => s.clear());
      }
      if (mirrorNative) {
        await enqueueNativeStorageMutation(
          () => tauriInvoke('asbuildo_media_clear_all'),
          nativeEpoch
        );
      }
    },
  };
}
