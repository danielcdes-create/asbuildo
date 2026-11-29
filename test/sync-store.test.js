import { revisionAwareStore } from './helpers/revisionAwareStore.js';
/**
 * D-S5 S1: CRUD em disco do sync-store (tmp dir).
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  createSyncStore,
  isSafeSessionId,
  normalizeSyncToken,
  SYNC_TOKEN_MIN_LENGTH,
} from '../scripts/sync-store.mjs';
import { createSession, recordTripleMeasure, addWidePhoto } from '../js/domain/session.js';
import { buildSessionFile } from '../js/domain/sessionFile.js';

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** @type {string} */
let tmpRoot;
/** @type {ReturnType<typeof createSyncStore>} */
let store;

before(async () => {
  tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'asbuildo-sync-'));
  store = revisionAwareStore(createSyncStore(tmpRoot));
});

after(async () => {
  await fs.rm(tmpRoot, { recursive: true, force: true });
});

describe('sync-store helpers', () => {
  it('isSafeSessionId aceita ids de sessão reais e recusa traversal', () => {
    assert.equal(isSafeSessionId('sess_1234567890_abcdefg'), true);
    assert.equal(isSafeSessionId('abcde'), false);
    assert.equal(isSafeSessionId('../etc/passwd'), false);
    assert.equal(isSafeSessionId('sess/../../../x'), false);
    assert.equal(isSafeSessionId('sess\\win'), false);
    assert.equal(isSafeSessionId(''), false);
  });

  it('normalizeSyncToken exige ≥ 16 caracteres', () => {
    assert.equal(normalizeSyncToken('short'), '');
    assert.equal(normalizeSyncToken('x'.repeat(SYNC_TOKEN_MIN_LENGTH - 1)), '');
    assert.equal(normalizeSyncToken(`  ${'t'.repeat(16)}  `), 't'.repeat(16));
  });
});

describe('sync-store CRUD', () => {
  it('put/get/library/delete em disco; includePhoto=false omite data:image', async () => {
    let session = createSession();
    session = { ...session, roomName: 'Cozinha LAN', basicDescription: 'Casa Silva' };
    session = recordTripleMeasure(session, 'wall_1_length', 3000, 3001, 3000).session;
    const withPhoto = addWidePhoto(session, { dataUrl: TINY_PNG, fileName: 'foto.png' });
    assert.equal(withPhoto.ok, true);
    session = withPhoto.session;

    const put = await store.putSession(
      { ...buildSessionFile(session, { includePhoto: true }), expectedServerRevision: 0 },
      {
        libraryMeta: { title: 'Cozinha LAN', projectId: 'proj_silva', projectName: 'Casa Silva' },
      }
    );
    assert.equal(put.ok, true);
    assert.equal(put.id, session.id);

    const library = await store.readLibrary();
    assert.equal(library.entries.length, 1);
    assert.equal(library.entries[0].title, 'Cozinha LAN');
    assert.equal(library.entries[0].projectId, 'proj_silva');

    const withMedia = await store.getSession(session.id, { includePhoto: true });
    assert.equal(withMedia.ok, true);
    const withMediaJson = JSON.stringify(withMedia.envelope);
    assert.match(withMediaJson, /data:image/);

    const stripped = await store.getSession(session.id, { includePhoto: false });
    assert.equal(stripped.ok, true);
    assert.doesNotMatch(JSON.stringify(stripped.envelope), /data:image/);
    assert.equal(
      stripped.envelope.session.measures.wall_1_length.asBuiltMm,
      session.measures.wall_1_length.asBuiltMm
    );

    const rawOnDisk = await fs.readFile(
      path.join(tmpRoot, 'sessions', `${session.id}.json`),
      'utf8'
    );
    assert.match(rawOnDisk, /data:image/);

    const del = await store.deleteSession(session.id);
    assert.equal(del.ok, true);
    const after = await store.getSession(session.id);
    assert.equal(after.ok, false);
    assert.equal(after.status, 404);
    const empty = await store.readLibrary();
    assert.equal(empty.entries.length, 0);
  });

  it('put sem bytes (keepPhotoMeta) não apaga JPEG; exclusão no meta remove', async () => {
    let session = createSession();
    session = { ...session, roomName: 'Anotacao disco' };
    const a = addWidePhoto(session, { dataUrl: TINY_PNG, fileName: 'a.png' });
    assert.equal(a.ok, true);
    session = a.session;
    const ids = session.widePhotos.map((p) => p.id);
    assert.equal(ids.length, 1);

    const first = await store.putSession(buildSessionFile(session, { includePhoto: true }));
    assert.equal(first.ok, true, first.error);

    const metaOnly = buildSessionFile(session, { includePhoto: false, keepPhotoMeta: true });
    assert.doesNotMatch(JSON.stringify(metaOnly.session.widePhotos), /data:image/);
    const kept = await store.putSession(metaOnly);
    assert.equal(kept.ok, true, kept.error);
    const still = await store.getSession(session.id, { includePhoto: true });
    assert.equal(still.envelope.session.widePhotos.length, 1);
    assert.match(still.envelope.session.widePhotos[0].dataUrl, /^data:image/);

    const quotaEmpty = buildSessionFile(session, { includePhoto: false, keepPhotoMeta: true });
    quotaEmpty.session.widePhotos = [];
    quotaEmpty.session.clarifiedPhotos = [];
    const quotaPut = await store.putSession(quotaEmpty);
    assert.equal(quotaPut.ok, true, quotaPut.error);
    const afterQuota = await store.getSession(session.id, { includePhoto: true });
    assert.equal(afterQuota.envelope.session.widePhotos.length, 1);

    session = { ...session, widePhotos: [] };
    const afterDelete = await store.putSession(
      buildSessionFile(session, { includePhoto: false, keepPhotoMeta: true }),
      { pruneMedia: true }
    );
    assert.equal(afterDelete.ok, true, afterDelete.error);
    const gone = await store.getSession(session.id, { includePhoto: true });
    assert.equal(gone.envelope.session.widePhotos.length, 0);
  });

  it('put rejeita ID inseguro e get 404 de id desconhecido', async () => {
    const bad = await store.putSession({
      format: 'asbuildo-session-v1',
      session: { id: '../escape', roomName: 'x' },
    });
    assert.equal(bad.ok, false);
    const missing = await store.getSession('sess_no_such_id_zzzz');
    assert.equal(missing.ok, false);
    assert.equal(missing.status, 404);
  });

  it('put subsequente preserva projectId anterior se libraryMeta omitido', async () => {
    let session = createSession();
    session = { ...session, roomName: 'Sala' };
    await store.putSession(buildSessionFile(session), {
      libraryMeta: { title: 'Sala', projectId: 'proj_keep', projectName: 'Obra Keep' },
    });
    session = recordTripleMeasure(session, 'wall_1_length', 4000, 4000, 4000).session;
    const again = await store.putSession({
      ...buildSessionFile(session),
      expectedServerRevision: 1,
    });
    assert.equal(again.ok, true);
    const library = await store.readLibrary();
    const entry = library.entries.find((e) => e.id === session.id);
    assert.equal(entry.projectId, 'proj_keep');
    assert.equal(entry.projectName, 'Obra Keep');
  });
});

it('exclusão de foto persiste no servidor e um cliente antigo não a ressuscita', async () => {
  const target = store;
  const session = addWidePhoto(createSession(), {
    dataUrl: TINY_PNG,
    fileName: 'original.png',
  }).session;
  const full = buildSessionFile(session, { includePhoto: true });
  assert.equal((await target.putSession({ ...full, expectedServerRevision: 0 })).ok, true);
  const removed = await target.putSession(
    { ...full, expectedServerRevision: 1 },
    { deletedMedia: [{ kind: 'wide', id: session.widePhotos[0].id }], mediaSyncMode: 'merge' }
  );
  assert.equal(removed.ok, true);
  assert.equal((await target.putSession({ ...full, expectedServerRevision: 2 })).ok, true);
  const read = await target.getSession(session.id, { includePhoto: true });
  assert.equal(read.envelope.session.widePhotos.length, 0);
  assert.ok(read.envelope.session.mediaTombstones.some((r) => r.id === session.widePhotos[0].id));
});

describe('AUD-16 & AUD-18: integridade do catálogo e prontidão do disco', () => {
  it('AUD-16: catalog.json corrompido falha com CATALOG_CORRUPT (503) e preserva os bytes existentes em PUT', async () => {
    const isolatedDir = await fs.mkdtemp(path.join(os.tmpdir(), 'asbuildo-cat-corrupt-'));
    try {
      const catStore = createSyncStore(isolatedDir);
      await catStore.ensureLayout();
      const catalogFile = path.join(isolatedDir, 'catalog.json');
      const truncated = '{"items": [{"id": "perfil_cliente_a"';
      await fs.writeFile(catalogFile, truncated, 'utf8');

      await assert.rejects(
        () => catStore.getCatalog(),
        (err) => err?.code === 'CATALOG_CORRUPT' && err?.status === 503
      );

      const putRes = await catStore.putCatalog({
        items: [{ id: 'perfil_cliente_b', label: 'Novo Perfil' }],
      });
      assert.equal(putRes.ok, false);
      assert.equal(putRes.status, 503);
      assert.equal(putRes.code, 'CATALOG_CORRUPT');
      assert.equal(await fs.readFile(catalogFile, 'utf8'), truncated);
    } finally {
      await fs.rm(isolatedDir, { recursive: true, force: true });
    }
  });

  it('AUD-18: pingReady retorna true em diretório íntegro e false quando root aponta para arquivo comum', async () => {
    assert.equal(await createSyncStore(tmpRoot).pingReady(), true);
    const tmpFileDir = await fs.mkdtemp(path.join(os.tmpdir(), 'asbuildo-ping-bad-'));
    try {
      const regularFile = path.join(tmpFileDir, 'arquivo-comum.txt');
      await fs.writeFile(regularFile, 'nao-e-diretorio', 'utf8');
      const badStore = createSyncStore(regularFile);
      assert.equal(await badStore.pingReady(), false);
    } finally {
      await fs.rm(tmpFileDir, { recursive: true, force: true });
    }
  });
});
