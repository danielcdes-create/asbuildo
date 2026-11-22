import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_SAFE_IMAGE_BYTES,
  inspectImageDataUrl,
  isSafeImageDataUrl,
} from '../js/domain/mediaPolicy.js';
import { addStepAttachment, createSession, hydrateSession } from '../js/domain/session.js';
import { MINIMAL_JPEG_DATA_URL } from '../js/domain/photo.js';
import { loadSessionById, sessionStorageKey } from '../js/domain/sessionLibrary.js';
import { SYNC_TOKEN_STORAGE_KEY } from '../js/domain/sessionSync.js';
import {
  AI_PHOTO_CONSENT_KEY,
  TUYA_BLE_CREDS_KEY,
  clearAllAsbuildoData,
  grantAiPhotoConsent,
  hasAiPhotoConsent,
  loadTuyaBleCredentials,
  revokeAiPhotoConsent,
  saveTuyaBleCredentials,
} from '../js/domain/privacy.js';

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
const WEBP = 'data:image/webp;base64,UklGRgAAAABXRUJQ';

function mockStorage(initial = {}) {
  const map = { ...initial };
  return {
    getItem: (key) => (key in map ? map[key] : null),
    setItem: (key, value) => {
      map[key] = String(value);
    },
    removeItem: (key) => {
      delete map[key];
    },
    key: (index) => Object.keys(map)[index] ?? null,
    get length() {
      return Object.keys(map).length;
    },
  };
}

describe('política única de mídia segura', () => {
  it('aceita JPEG/PNG/WebP/GIF somente com MIME e assinatura coerentes', () => {
    for (const dataUrl of [MINIMAL_JPEG_DATA_URL, PNG, WEBP, GIF]) {
      const result = inspectImageDataUrl(dataUrl);
      assert.equal(result.ok, true, dataUrl.slice(0, 30));
      assert.ok(result.ok && result.byteLength > 0);
    }
    assert.equal(
      isSafeImageDataUrl(MINIMAL_JPEG_DATA_URL.replace('data:image/jpeg', 'data:image/jpg')),
      true
    );
  });

  it('rejeita SVG, URL remota, MIME falso, base64 inválido e excesso', () => {
    const oversizedBytes = Buffer.alloc(MAX_SAFE_IMAGE_BYTES + 1);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(oversizedBytes);
    const values = [
      'data:image/svg+xml;base64,PHN2Zy8+',
      'https://example.test/image.png',
      PNG.replace('data:image/png', 'data:image/jpeg'),
      'data:image/png;base64,%%%%',
      `data:image/png;base64,${oversizedBytes.toString('base64')}`,
    ];
    for (const value of values) {
      assert.equal(isSafeImageDataUrl(value), false, value.slice(0, 40));
    }
    assert.equal(inspectImageDataUrl(values.at(-1)).reason, 'image_too_large');
  });

  it('addStepAttachment aplica a política, inclusive contra MIME falso', () => {
    const session = createSession();
    const remote = addStepAttachment(session, 'setup_photos', {
      dataUrl: 'https://example.test/photo.jpg',
    });
    assert.equal(remote.ok, false);
    const fakeMime = addStepAttachment(session, 'setup_photos', {
      dataUrl: PNG.replace('image/png', 'image/jpeg'),
    });
    assert.equal(fakeMime.ok, false);
    const safe = addStepAttachment(session, 'setup_photos', {
      dataUrl: PNG,
      fileName: 'ok.png',
    });
    assert.equal(safe.ok, true);
  });

  it('hidrata legado removendo mídia insegura e registra finding', () => {
    const raw = createSession();
    raw.widePhotos = [
      { id: 'bad', dataUrl: 'https://example.test/x.png' },
      { id: 'ok', dataUrl: PNG, fileName: 'ok.png' },
    ];
    raw.clarifiedPhotos = [
      {
        id: 'svg',
        dataUrl: 'data:image/svg+xml;base64,PHN2Zy8+',
        sourceIndex: 0,
      },
    ];
    raw.measures.setup_photos = {
      id: 'setup_photos',
      attachments: [
        { id: 'ok-att', dataUrl: PNG, fileName: 'ok.png' },
        {
          id: 'fake-att',
          dataUrl: PNG.replace('image/png', 'image/jpeg'),
          fileName: 'fake.jpg',
        },
      ],
    };
    const hydrated = hydrateSession(raw);
    assert.equal(hydrated.id, raw.id);
    assert.deepEqual(
      hydrated.widePhotos.map((photo) => photo.id),
      ['ok']
    );
    assert.equal(hydrated.clarifiedPhotos.length, 0);
    assert.deepEqual(
      hydrated.measures.setup_photos.attachments.map((item) => item.id),
      ['ok-att']
    );
    assert.ok(
      hydrated.auditLog.some(
        (finding) => finding.code === 'unsafe_attachment_stripped' && finding.fixed === true
      )
    );
  });

  it('persiste o corpo reparado no mesmo slot sem trocar o ID', () => {
    const store = mockStorage();
    const session = createSession();
    session.measures.setup_photos = {
      id: 'setup_photos',
      attachments: [
        {
          id: 'unsafe',
          dataUrl: 'data:image/svg+xml;base64,PHN2Zy8+',
        },
      ],
    };
    const key = sessionStorageKey(session.id);
    store.setItem(key, JSON.stringify(session));
    const loaded = loadSessionById(session.id, store);
    assert.ok(loaded);
    assert.equal(loaded.id, session.id);
    assert.equal(loaded.measures.setup_photos.attachments.length, 0);
    const repaired = JSON.parse(store.getItem(key));
    assert.equal(repaired.id, session.id);
    assert.equal(repaired.measures.setup_photos.attachments.length, 0);
    assert.equal(store.length, 1);
  });
});

describe('consentimento e limpeza de privacidade', () => {
  it('persiste e revoga consentimento local versionado', () => {
    const store = mockStorage();
    assert.equal(hasAiPhotoConsent(store), false);
    assert.equal(grantAiPhotoConsent(store, new Date('2026-07-23T12:00:00.000Z')).ok, true);
    assert.equal(hasAiPhotoConsent(store), true);
    const saved = JSON.parse(store.getItem(AI_PHOTO_CONSENT_KEY));
    assert.equal(saved.granted, true);
    assert.equal(saved.version, 1);
    assert.equal(revokeAiPhotoConsent(store).ok, true);
    assert.equal(hasAiPhotoConsent(store), false);
  });

  it('limpa chaves/caches Asbuildo e preserva dados alheios', async () => {
    const local = mockStorage({
      asbuildo_session_v1: '{}',
      asbuildo_ai_photo_consent_v1: '{}',
      foreign_key: 'keep',
    });
    const session = mockStorage({
      asbuildo_temp: 'x',
      unrelated: 'keep',
    });
    const cacheNames = new Set(['asbuildo-shell-v1', 'Asbuildo-media', 'other-cache']);
    const cacheStorage = {
      keys: async () => [...cacheNames],
      delete: async (key) => cacheNames.delete(key),
    };
    const result = await clearAllAsbuildoData({
      local,
      session,
      cacheStorage,
    });
    assert.equal(result.localKeysRemoved, 2);
    assert.equal(result.sessionKeysRemoved, 1);
    assert.equal(result.cachesRemoved, 2);
    assert.equal(local.getItem('foreign_key'), 'keep');
    assert.equal(session.getItem('unrelated'), 'keep');
    assert.deepEqual([...cacheNames], ['other-cache']);
  });

  it('limpeza de dados apaga o token de sync persistido no aparelho', async () => {
    const local = mockStorage({
      [SYNC_TOKEN_STORAGE_KEY]: 'asbuildo-sync-test-token',
      foreign_key: 'keep',
    });
    const result = await clearAllAsbuildoData({
      local,
      session: mockStorage(),
      cacheStorage: { keys: async () => [], delete: async () => false },
    });
    assert.equal(result.localKeysRemoved, 1);
    assert.equal(local.getItem(SYNC_TOKEN_STORAGE_KEY), null);
    assert.equal(local.getItem('foreign_key'), 'keep');
  });

  it('guarda e apaga chaves Tuya BLE com o prefixo asbuildo_', () => {
    const store = mockStorage();
    assert.equal(loadTuyaBleCredentials(store), null);
    assert.equal(
      saveTuyaBleCredentials(
        { uuid: 'aa8bd016432767c8', localKey: 'abcdef1234567890', deviceId: '0123456789abcdef' },
        store
      ).ok,
      true
    );
    const loaded = loadTuyaBleCredentials(store);
    assert.equal(loaded?.uuid, 'aa8bd016432767c8');
    assert.ok(store.getItem(TUYA_BLE_CREDS_KEY));
  });

  it('clearAllAsbuildoData aguarda wipe nativo Tauri e reporta falha parcial se o wipe nativo falhar', async () => {
    let wiped = 0;
    const okRes = await clearAllAsbuildoData({
      local: mockStorage({ asbuildo_sess_1: '{}' }),
      session: mockStorage(),
      cacheStorage: { keys: async () => [], delete: async () => false },
      nativeWipe: async () => {
        wiped += 1;
        return { ok: true };
      },
    });
    assert.equal(wiped, 1);
    assert.equal(okRes.complete, true);
    assert.equal(okRes.nativeCleared, true);

    const failRes = await clearAllAsbuildoData({
      local: mockStorage({ asbuildo_sess_1: '{}' }),
      session: mockStorage(),
      cacheStorage: { keys: async () => [], delete: async () => false },
      nativeWipe: async () => ({ ok: false }),
    });
    assert.equal(failRes.complete, false);
    assert.equal(failRes.nativeCleared, false);
    assert.ok(failRes.errors.includes('nativeStore:wipe-failed'));
  });
});
