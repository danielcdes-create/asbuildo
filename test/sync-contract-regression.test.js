import { revisionAwareStore } from './helpers/revisionAwareStore.js';
import { it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createSession, setRoomName, addWidePhoto, removeWidePhoto } from '../js/domain/session.js';
import {
  buildSessionFile,
  parseSessionFile,
  normalizeDeletedMedia,
  applyDeletedMedia,
  mergeStoredSessionMedia,
} from '../js/domain/sessionFile.js';
import {
  saveSyncToken,
  loadDeletedSessionIds,
  loadDeletedMedia,
  markSessionDeleted,
  queueDeletedMedia,
  acknowledgeDeletedMedia,
} from '../js/domain/sessionSync.js';
import { createLibraryController } from '../js/app/controllers/libraryController.js';
import { createStorageAdapter } from '../js/app/adapters/storageAdapter.js';
import { createAppStore } from '../js/app/store.js';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { createSyncStore } from '../scripts/sync-store.mjs';
import { pushSessionSnapshot } from '../js/domain/sessionHistory.js';

const TOKEN = 'sync-contract-memory-test';
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
function memory() {
  const entries = new Map();
  return {
    rejectMedia: false,
    getItem: (key) => entries.get(key) ?? null,
    setItem(key, value) {
      if (this.rejectMedia && String(value).includes('data:image/'))
        throw Object.assign(new Error('quota'), { name: 'QuotaExceededError', code: 22 });
      entries.set(key, String(value));
    },
    removeItem: (key) => entries.delete(key),
    key: (index) => [...entries.keys()][index] ?? null,
    get length() {
      return entries.size;
    },
  };
}
function client(
  overrides = {},
  session = setRoomName(createSession(), 'Sync contract'),
  extraDeps = {}
) {
  const local = memory();
  const tokenStore = memory();
  saveSyncToken(TOKEN, tokenStore);
  const storage = createStorageAdapter({ local });
  const saved = storage.saveSessionToLibrary(session);
  const store = createAppStore({ session: saved.session, library: saved.library });
  const network = {
    fetchSyncStatus: async () => json({ ok: true, syncEnabled: true, entryCount: 0 }),
    fetchSyncLibrary: async () => json({ ok: true, library: { entries: [] } }),
    putSyncSession: async (id) =>
      json({
        ok: true,
        id,
        serverRevision: 1,
        entry: { id, serverRevision: 1 },
        measurementMediaAvailability: {},
      }),
    deleteSyncSession: async (id) => json({ ok: true, id }),
    ...overrides,
  };
  const controller = createLibraryController(store, {
    storage,
    network,
    sessionStorage: tokenStore,
    files: {},
    ensureSession: (s) => s,
    restoreStepIndex: () => {},
    onlineSyncDelayMs: -1,
    ...extraDeps,
  });
  return { controller, store, storage, local, tokenStore, session };
}

for (const status of [413, 500, 200]) {
  it(`sync não anuncia sucesso quando PUT retorna falha HTTP/JSON ${status}`, async () => {
    const c = client({
      putSyncSession: async () => json({ ok: false, error: 'Rejected payload' }, status),
    });
    const result = await c.controller.syncOnlineNow();
    assert.equal(result.ok, false);
    assert.equal(result.pushed, 0);
    assert.equal(result.error, 'Rejected payload');
  });
}

it('edição após sincronizar a biblioteca usa a versão reconciliada como base', async () => {
  const c = client({
    putSyncSession: async (id, envelope) =>
      json({
        ok: true,
        id,
        serverRevision: 2,
        reconciledSession: setRoomName(envelope.session, 'Nome vindo do servidor'),
      }),
  });
  assert.equal((await c.controller.syncOnlineNow()).ok, true);
  const reconciled = c.store.getState().session;
  assert.equal(reconciled.roomName, 'Nome vindo do servidor');

  c.store.setState({ session: setRoomName(reconciled, c.session.roomName) });
  assert.equal(c.controller.persist({ online: false }).ok, true);
  assert.equal(c.store.getState().session.roomName, c.session.roomName);
  assert.equal(c.storage.loadSessionById(c.session.id).roomName, c.session.roomName);
});

it('DELETE durante PUT não ressuscita o cômodo e mantém tombstone após ACK', async () => {
  let remote = null;
  let releasePut;
  let reportStart;
  const started = new Promise((resolve) => {
    reportStart = resolve;
  });
  const c = client({
    putSyncSession: async (id, envelope) => {
      reportStart();
      return new Promise((resolve) => {
        releasePut = () => {
          remote = envelope;
          resolve(json({ ok: true, id }));
        };
      });
    },
    deleteSyncSession: async (id) => {
      remote = null;
      return json({ ok: true, id });
    },
    fetchSyncLibrary: async () =>
      json({ ok: true, library: { entries: remote ? [{ id: remote.session.id }] : [] } }),
    fetchSyncSession: async () => json(remote),
  });
  const sync = c.controller.syncOnlineNow();
  await started;
  c.controller.deleteLibraryEntry(c.session.id);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.ok(loadDeletedSessionIds(c.tokenStore).includes(c.session.id));
  releasePut();
  const result = await sync;
  assert.equal(result.ok, true);
  assert.equal(result.pushed, 0);
  assert.equal(remote, null);
  assert.equal(
    c.storage.loadLibrary().entries.some((e) => e.id === c.session.id),
    false
  );
});

it('pull em andamento não grava um ID excluído em outra aba', async () => {
  const remote = setRoomName(createSession(), 'Deleted in another tab');
  let finishRead;
  let reportStart;
  const started = new Promise((resolve) => {
    reportStart = resolve;
  });
  const c = client({
    fetchSyncLibrary: async () => json({ ok: true, library: { entries: [{ id: remote.id }] } }),
    fetchSyncSession: async () => {
      reportStart();
      return new Promise((resolve) => {
        finishRead = () => resolve(json(buildSessionFile(remote)));
      });
    },
  });
  const pulling = c.controller.pullMissingFromSync();
  await started;
  markSessionDeleted(remote.id, c.tokenStore);
  finishRead();
  assert.deepEqual(await pulling, { ok: true, pulled: 0 });
  assert.equal(c.storage.loadSessionById(remote.id), null);
});

it('rota rejeita IDs divergentes em sessão crua e envelope antes de chamar store', async () => {
  const received = [];
  const syncStore = {
    putSession: async (body, opts) => {
      received.push({ body, opts });
      return { ok: true, id: parseSessionFile(body).session.id };
    },
  };
  const server = createAsbuildoServer({ syncToken: TOKEN, syncStore });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  try {
    const session = { ...createSession(), id: 'sess_contract_body' };
    const send = (id, body) =>
      fetch(`http://127.0.0.1:${server.address().port}/api/sync/sessions/${id}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    for (const body of [session, buildSessionFile(session)]) {
      assert.equal((await send('sess_wrong_route', body)).status, 400);
    }
    assert.equal(received.length, 0);
    assert.equal((await send(session.id, session)).status, 200);
    const envelope = {
      ...buildSessionFile(session),
      mediaSyncMode: 'merge',
      deletedMedia: [{ kind: 'attachment', id: 'same', stepId: 'width_1' }],
    };
    assert.equal((await send(session.id, envelope)).status, 200);
    assert.equal(received[1].opts.mediaSyncMode, 'merge');
    assert.deepEqual(received[1].opts.deletedMedia, envelope.deletedMedia);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

it('exclusão pontual preserva stubs remotos e distingue anexos por etapa', () => {
  const previous = {
    widePhotos: [
      { id: 'a', dataUrl: '', fileName: 'a.jpg' },
      { id: 'b', dataUrl: '', fileName: 'b.jpg' },
    ],
    measures: {
      width_1: { asBuiltMm: 1200, attachments: [{ id: 'same', dataUrl: '' }] },
      width_2: { asBuiltMm: 1300, attachments: [{ id: 'same', dataUrl: '' }] },
    },
  };
  const deleted = [
    { kind: 'wide', id: 'a' },
    { kind: 'attachment', id: 'same', stepId: 'width_1' },
  ];
  const before = JSON.stringify(previous);
  const current = {
    widePhotos: [],
    measures: {
      width_1: { asBuiltMm: 1400, attachments: [] },
      width_2: { asBuiltMm: 1300, attachments: [] },
    },
  };
  const merged = mergeStoredSessionMedia(
    applyDeletedMedia(current, deleted),
    applyDeletedMedia(previous, deleted),
    { merge: true, keepPhotoMeta: true }
  );
  assert.deepEqual(
    merged.widePhotos.map((photo) => photo.id),
    ['b']
  );
  assert.equal(merged.widePhotos[0].dataUrl, '');
  assert.equal(merged.measures.width_1.asBuiltMm, 1400);
  assert.equal(merged.measures.width_1.attachments.length, 0);
  assert.equal(merged.measures.width_2.attachments[0].id, 'same');
  assert.equal(JSON.stringify(previous), before);
  assert.deepEqual(
    normalizeDeletedMedia([{ kind: 'attachment', id: 'same' }, ...deleted, ...deleted]),
    deleted
  );
});

it('ACK de mídia mantém exclusões criadas enquanto o PUT estava em andamento', () => {
  const local = memory();
  const a = { kind: 'wide', id: 'a' };
  const b = { kind: 'attachment', id: 'a', stepId: 'width_1' };
  queueDeletedMedia('sess_ack_media', [a], local);
  queueDeletedMedia('sess_ack_media', [b], local);
  acknowledgeDeletedMedia('sess_ack_media', [a], local);
  assert.deepEqual(loadDeletedMedia('sess_ack_media', local), [b]);
});

it('fallback de cota não registra remoção de foto como exclusão remota', () => {
  const session = addWidePhoto(setRoomName(createSession(), 'Quota'), {
    dataUrl: PNG,
    fileName: 'photo.png',
  }).session;
  const c = client({}, session);
  c.local.rejectMedia = true;
  const result = c.controller.persist({ online: false });
  assert.equal(result.ok, true);
  assert.equal(result.photoStripped, true);
  assert.equal(c.store.getState().session.widePhotos.length, 0);
  assert.deepEqual(loadDeletedMedia(session.id, c.tokenStore), []);
  assert.equal(c.controller.persist({ online: false }).ok, true);
  assert.deepEqual(loadDeletedMedia(session.id, c.tokenStore), []);
});

it('última foto é excluída no store disco e payload lean não apaga foto remota', async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'asbuildo-sync-contract-'));
  try {
    const disk = revisionAwareStore(createSyncStore(temp));
    const session = addWidePhoto(setRoomName(createSession(), 'Last photo'), {
      dataUrl: PNG,
      fileName: 'only.png',
    }).session;
    await disk.putSession(buildSessionFile(session, { includePhoto: true }), { pruneMedia: true });
    await disk.putSession(buildSessionFile(session), { mediaSyncMode: 'merge' });
    assert.equal(
      (await disk.getSession(session.id, { includePhoto: true })).envelope.session.widePhotos
        .length,
      1
    );
    const c = client(
      {
        putSyncSession: async (_id, envelope) =>
          json(
            await disk.putSession(envelope, {
              mediaSyncMode: envelope.mediaSyncMode,
              deletedMedia: envelope.deletedMedia,
            })
          ),
      },
      session
    );
    c.store.setState({
      session: removeWidePhoto(c.store.getState().session, session.widePhotos[0].id),
    });
    assert.equal(c.controller.persist({ online: false }).ok, true);
    assert.ok(loadDeletedMedia(session.id, c.tokenStore).some((item) => item.kind === 'wide'));
    assert.equal((await c.controller.pushActiveToSync()).ok, true);
    const result = await disk.getSession(session.id, { includePhoto: true });
    assert.equal(result.envelope.session.widePhotos.length, 0);
    assert.equal(result.envelope.session.widePhotoDataUrl, null);
    assert.deepEqual(loadDeletedMedia(session.id, c.tokenStore), []);
  } finally {
    assert.ok(path.resolve(temp).startsWith(path.resolve(os.tmpdir()) + path.sep));
    await fs.rm(temp, { recursive: true, force: true });
  }
});

it('exclusão de anexo normaliza alias legado e remove todas as chaves equivalentes', () => {
  const removed = [{ kind: 'attachment', id: 'a', stepId: 'width_near_fridge' }];
  assert.equal(normalizeDeletedMedia(removed)[0].stepId, 'width_1');
  const cleaned = applyDeletedMedia(
    {
      measures: {
        width_near_fridge: { attachments: [{ id: 'a', dataUrl: '' }] },
        width_1: { attachments: [{ id: 'a', dataUrl: '' }] },
        width_2: { attachments: [{ id: 'a', dataUrl: '' }] },
      },
    },
    removed
  );
  assert.equal(cleaned.measures.width_near_fridge.attachments.length, 0);
  assert.equal(cleaned.measures.width_1.attachments.length, 0);
  assert.equal(cleaned.measures.width_2.attachments.length, 1);
});

it('falha HTTP em snapshot é devolvida mesmo após enviar cômodos', async () => {
  const c = client({
    putSyncSnapshot: async () => json({ ok: false, error: 'Snapshot rejected' }, 500),
    fetchSyncSnapshots: async () => json({ ok: true, items: [] }),
  });
  assert.equal(pushSessionSnapshot(c.session, { store: c.local }).ok, true);
  const result = await c.controller.syncOnlineNow();
  assert.equal(result.ok, false);
  assert.equal(result.error, 'Snapshot rejected');
  assert.equal(result.pushed, 1);
});

it('JSON inválido de snapshots não é tratado como coleção sincronizada', async () => {
  const c = client({
    putSyncSnapshot: async (id) => json({ ok: true, id }),
    fetchSyncSnapshots: async () => json({ ok: true, items: {} }),
  });
  const result = await c.controller.syncOnlineNow();
  assert.equal(result.ok, false);
  assert.match(result.error, /snapshots/);
});

for (const operation of ['read', 'write']) {
  it('falha HTTP no catálogo (' + operation + ') impede confirmação de sync', async () => {
    const c = client(
      {
        fetchSyncCatalog: async () =>
          operation === 'read'
            ? json({ ok: false, error: 'Catalog rejected' }, 503)
            : json({ ok: true, items: [] }),
        putSyncCatalog: async () => json({ ok: false, error: 'Catalog rejected' }, 500),
      },
      undefined,
      { customProfiles: { list: () => [], mergeFromRemote: () => [] } }
    );
    const result = await c.controller.syncOnlineNow();
    assert.equal(result.ok, false);
    assert.equal(result.error, 'Catalog rejected');
    assert.equal(result.pushed, 1);
  });
}

it('falha de persistência do catálogo recebido impede confirmação de sync', async () => {
  let uploaded = false;
  const c = client(
    {
      fetchSyncCatalog: async () => json({ ok: true, items: [{ id: 'custom:remote' }] }),
      putSyncCatalog: async () => {
        uploaded = true;
        return json({ ok: true, items: [] });
      },
    },
    undefined,
    { customProfiles: { list: () => [], mergeFromRemote: (items) => items } }
  );
  const result = await c.controller.syncOnlineNow();
  assert.equal(result.ok, false);
  assert.match(result.error, /gravar o catálogo/);
  assert.equal(uploaded, false);
});

it('AUD-12: dois aparelhos convergem perante 410 SESSION_DELETED e edições locais divergentes viram cópia recuperável', async () => {
  const shared = setRoomName(createSession(), 'Cozinha Compartilhada');

  // Caso 1: Aparelho B sincronizou antes, não editou localmente, e o Aparelho A excluiu no servidor
  let serverDeletedCase1 = false;
  let putCalls1 = 0;
  const deviceB1 = client(
    {
      putSyncSession: async (id) => {
        putCalls1 += 1;
        if (serverDeletedCase1) {
          return json(
            {
              ok: false,
              code: 'SESSION_DELETED',
              error: 'Sessão excluída no servidor. Restaure como novo ambiente.',
            },
            410
          );
        }
        return json({ ok: true, id, serverRevision: 1 });
      },
    },
    shared
  );
  assert.equal((await deviceB1.controller.syncOnlineNow()).ok, true);
  assert.equal(putCalls1, 1);

  serverDeletedCase1 = true;
  const syncAfterDeleteClean = await deviceB1.controller.syncOnlineNow();
  assert.equal(syncAfterDeleteClean.ok, true);
  assert.equal(putCalls1, 2);
  assert.equal(deviceB1.storage.loadLibrary().entries.length, 0);
  assert.notEqual(deviceB1.store.getState().session.id, shared.id);

  // Rodada seguinte não reenvia o ID morto
  const syncNextRound = await deviceB1.controller.syncOnlineNow();
  assert.equal(syncNextRound.ok, true);
  assert.equal(putCalls1, 2);

  // Caso 2: Aparelho B sincronizou antes, fez edição local offline, e o Aparelho A excluiu no servidor
  let serverDeletedCase2 = false;
  const pushedIds2 = [];
  const deviceB2 = client(
    {
      putSyncSession: async (id) => {
        pushedIds2.push(id);
        if (serverDeletedCase2 && id === shared.id) {
          return json(
            {
              ok: false,
              code: 'SESSION_DELETED',
              error: 'Sessão excluída no servidor. Restaure como novo ambiente.',
            },
            410
          );
        }
        return json({ ok: true, id, serverRevision: 1 });
      },
    },
    shared
  );
  assert.equal((await deviceB2.controller.syncOnlineNow()).ok, true);

  serverDeletedCase2 = true;
  deviceB2.store.setState({
    session: setRoomName(deviceB2.store.getState().session, 'Cozinha Editada Offline'),
  });
  assert.equal(deviceB2.controller.persist({ online: false }).ok, true);

  const syncAfterDeleteDirty = await deviceB2.controller.syncOnlineNow();
  assert.equal(syncAfterDeleteDirty.ok, true);
  const libEntries = deviceB2.storage.loadLibrary().entries;
  assert.equal(
    libEntries.some((e) => e.id === shared.id),
    false
  );
  assert.equal(libEntries.length, 1);
  const recoveredEntry = libEntries[0];
  assert.notEqual(recoveredEntry.id, shared.id);
  assert.match(recoveredEntry.title, /\(recuperado\)/);
  assert.equal(deviceB2.store.getState().session.id, recoveredEntry.id);
  assert.equal(deviceB2.store.getState().session.roomName, 'Cozinha Editada Offline (recuperado)');

  pushedIds2.length = 0;
  assert.equal((await deviceB2.controller.syncOnlineNow()).ok, true);
  assert.deepEqual(pushedIds2, [recoveredEntry.id]);
});
