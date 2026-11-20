/** IndexedDB is the only persistent store of new raster bytes. No base64 fallback. */
import { inspectImageDataUrl } from '../../domain/mediaPolicy.js';
import { isPhotoId, MAX_MEASUREMENT_IMAGE_BYTES } from '../../domain/measurementPhotos.js';
import { checkSessionDeletionState, loadDeletedSessionIds } from '../../domain/sessionSync.js';

export async function sha256Bytes(bytes) {
  return Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes)), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');
}
export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });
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
let sharedDefaultAdapter = null;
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

export function createMeasurementMediaAdapter(indexedDB = globalThis.indexedDB) {
  function assertWritableNamespace(sessionId) {
    const state = checkSessionDeletionState();
    if (!state.ok) throw new Error(state.error);
    if (loadDeletedSessionIds().includes(sessionId))
      throw new Error('Namespace excluído. Copie a evidência para uma nova identidade.');
  }
  let opening;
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
          db.onversionchange = () => {
            db.close();
            opening = null;
          };
          db.onclose = () => {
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
    getSyncBase(sessionId) {
      return operation('syncBases', 'readonly', (s) => s.get(key(sessionId, 'accepted')));
    },
    putSyncBase(sessionId, session, serverRevision) {
      assertWritableNamespace(sessionId);
      return operation('syncBases', 'readwrite', (s) =>
        s.put({ sessionId, id: 'accepted', session, serverRevision })
      );
    },
    getAsset(sessionId, id) {
      return operation('assets', 'readonly', (s) => s.get(key(sessionId, id)));
    },
    async putLegacyAsset(sessionId, id, blob, sha256) {
      assertWritableNamespace(sessionId);
      key(sessionId, id);
      if (id !== 'sha_' + sha256)
        throw new Error('ID do original deve corresponder ao hash imutável.');
      if ((await sha256Bytes(await blob.arrayBuffer())) !== sha256)
        throw new Error('Hash do original divergente.');
      return operation('assets', 'readwrite', (store) =>
        store.put({ sessionId, id, blob, sha256, mime: blob.type, byteLength: blob.size })
      );
    },
    async putAsset(sessionId, metadata, blob) {
      assertWritableNamespace(sessionId);
      key(sessionId, metadata.id);
      const actual = await inspectMeasurementBlob(blob);
      for (const field of ['mime', 'width', 'height', 'byteLength', 'sha256'])
        if (actual[field] !== metadata[field]) throw new Error(`Asset divergente: ${field}`);
      const db = await open();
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
    },
    putJournal(journal) {
      assertWritableNamespace(journal.sessionId);
      key(journal.sessionId, journal.id);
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
    putIntent(intent) {
      assertWritableNamespace(intent.sessionId);
      key(intent.sessionId, intent.id);
      return operation('generationIntents', 'readwrite', (s) => s.put(intent));
    },
    async clear() {
      for (const name of ['assets', 'generationIntents', 'migrationJournal', 'syncBases'])
        await operation(name, 'readwrite', (s) => s.clear());
    },
  };
}
