import { revisionAwareStore } from './helpers/revisionAwareStore.js';
/**
 * Store Mongo in-memory (mesma interface do sync-store em disco).
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createSession, recordTripleMeasure, addWidePhoto } from '../js/domain/session.js';
import { buildSessionFile } from '../js/domain/sessionFile.js';
import { createMongoStore } from '../scripts/mongo-store.mjs';
import { nextPhotoVersion } from '../js/domain/photoDimensionMerge.js';

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
/** Outro 1×1 (pixel distinto) — addWidePhoto recusa dataUrl duplicada. */
const TINY_PNG_B =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP4z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function matchFilter(filter, doc) {
  if (!filter || Object.keys(filter).length === 0) return true;
  if (filter.sessionId !== undefined && doc.sessionId !== filter.sessionId) return false;
  if (filter.state !== undefined && doc.state !== filter.state) return false;
  if (filter.addedAt?.$lt && !(doc.addedAt instanceof Date && doc.addedAt < filter.addedAt.$lt))
    return false;
  if (filter.kind && typeof filter.kind === 'object' && filter.kind.$in) {
    if (!filter.kind.$in.includes(doc.kind)) return false;
  } else if (filter.kind && typeof filter.kind === 'object' && filter.kind.$nin) {
    if (filter.kind.$nin.includes(doc.kind)) return false;
  } else if (filter.kind !== undefined && doc.kind !== filter.kind) {
    return false;
  }
  if (filter.stepId !== undefined && doc.stepId !== filter.stepId) return false;
  if (filter._id && typeof filter._id === 'object' && filter._id.$in) {
    if (!filter._id.$in.includes(doc._id)) return false;
  } else if (filter._id && typeof filter._id === 'object' && filter._id.$nin) {
    if (filter._id.$nin.includes(doc._id)) return false;
  } else if (filter._id !== undefined) {
    if (doc._id !== filter._id) return false;
  }
  if (filter.assetId && typeof filter.assetId === 'object' && filter.assetId.$in) {
    if (!filter.assetId.$in.includes(doc.assetId)) return false;
  } else if (filter.assetId && typeof filter.assetId === 'object' && filter.assetId.$nin) {
    if (filter.assetId.$nin.includes(doc.assetId)) return false;
  } else if (filter.assetId !== undefined) {
    if (doc.assetId !== filter.assetId) return false;
  }
  if (filter['rooms.sessionId'] !== undefined) {
    if (
      !Array.isArray(doc.rooms) ||
      !doc.rooms.some((r) => r?.sessionId === filter['rooms.sessionId'])
    ) {
      return false;
    }
  }
  if (filter.serverRevision !== undefined) {
    const rev = filter.serverRevision;
    if (rev && typeof rev === 'object') {
      if (rev.$exists === false && doc.serverRevision !== undefined) return false;
      if (rev.$exists === true && doc.serverRevision === undefined) return false;
    } else if (doc.serverRevision !== rev) {
      return false;
    }
  }
  if (
    filter.projectId &&
    typeof filter.projectId === 'object' &&
    filter.projectId.$type === 'string'
  ) {
    return typeof doc.projectId === 'string' && doc.projectId.length > 0;
  }
  if (filter.projectId !== undefined) return doc.projectId === filter.projectId;
  return true;
}

function memoryDb({ transactional = false } = {}) {
  const maps = {
    sessions: new Map(),
    media: new Map(),
    projects: new Map(),
    snapshots: new Map(),
    catalog: new Map(),
  };
  const operations = [];
  let failure = null;
  function record(name, operation, opts) {
    operations.push({ name, operation, hasSession: Boolean(opts?.session) });
    if (failure?.name === name && failure?.operation === operation) {
      failure = null;
      throw new Error('injected Mongo failure');
    }
  }
  function collection(name) {
    if (!maps[name]) maps[name] = new Map();
    const map = maps[name];
    return {
      find(filter = {}, opts = {}) {
        record(name, 'find', opts);
        let rows = [...map.values()].filter((d) => matchFilter(filter, d));
        if (opts.projection && opts.projection.body === 0) {
          rows = rows.map((d) => {
            const copy = { ...d };
            delete copy.body;
            return copy;
          });
        }
        const api = {
          sort(spec) {
            const key = Object.keys(spec)[0];
            const dir = spec[key];
            rows = [...rows].sort((a, b) => {
              const av = a[key] instanceof Date ? a[key].getTime() : a[key];
              const bv = b[key] instanceof Date ? b[key].getTime() : b[key];
              return dir < 0 ? (bv > av ? 1 : -1) : av > bv ? 1 : -1;
            });
            return api;
          },
          limit(count) {
            rows = rows.slice(0, count);
            return api;
          },
          toArray: async () => rows,
        };
        return api;
      },
      async findOne(filter, opts = {}) {
        record(name, 'findOne', opts);
        const doc = [...map.values()].find((d) => matchFilter(filter, d)) || null;
        if (!doc) return null;
        if (opts.projection) {
          const copy = {};
          for (const [k, v] of Object.entries(opts.projection)) {
            if (v) copy[k] = doc[k];
          }
          if (copy._id === undefined) copy._id = doc._id;
          if (Object.values(opts.projection).every((v) => v === 1 || v === true)) return copy;
          const omitted = { ...doc };
          for (const [k, v] of Object.entries(opts.projection)) {
            if (v === 0) delete omitted[k];
          }
          return omitted;
        }
        return doc;
      },
      async replaceOne(filter, doc, opts = {}) {
        record(name, 'replaceOne', opts);
        const existing = [...map.values()].find((d) => matchFilter(filter, d));
        if (!existing) {
          if (opts.upsert) {
            map.set(doc._id, { ...doc });
            return { acknowledged: true, matchedCount: 0, modifiedCount: 0, upsertedCount: 1 };
          }
          return { acknowledged: true, matchedCount: 0, modifiedCount: 0 };
        }
        map.set(existing._id, { ...doc, _id: existing._id });
        return { acknowledged: true, matchedCount: 1, modifiedCount: 1 };
      },
      async updateOne(filter, update, opts = {}) {
        record(name, 'updateOne', opts);
        const doc = [...map.values()].find((d) => matchFilter(filter, d));
        if (!doc) return { matchedCount: 0, modifiedCount: 0 };
        Object.assign(doc, update.$set || {});
        if (update.$inc && typeof update.$inc === 'object') {
          for (const [key, delta] of Object.entries(update.$inc)) {
            doc[key] = (Number(doc[key]) || 0) + Number(delta);
          }
        }
        map.set(doc._id, doc);
        return { matchedCount: 1, modifiedCount: 1 };
      },
      async deleteOne(filter, opts = {}) {
        record(name, 'deleteOne', opts);
        const doc = [...map.values()].find((d) => matchFilter(filter, d));
        if (!doc) return { deletedCount: 0 };
        map.delete(doc._id);
        return { deletedCount: 1 };
      },
      async deleteMany(filter, opts = {}) {
        record(name, 'deleteMany', opts);
        let n = 0;
        for (const [id, doc] of [...map.entries()]) {
          if (matchFilter(filter, doc)) {
            map.delete(id);
            n += 1;
          }
        }
        return { deletedCount: n };
      },
      async insertMany(docs) {
        for (const d of docs) map.set(d._id, { ...d });
        return { insertedCount: docs.length };
      },
    };
  }
  const db = {
    collection,
    maps,
    operations,
    failNext(name, operation) {
      failure = { name, operation };
    },
  };
  if (transactional) {
    db.client = {
      startSession() {
        return {
          async withTransaction(work, options) {
            assert.equal(options.readConcern.level, 'snapshot');
            assert.equal(options.writeConcern.w, 'majority');
            const before = new Map(
              Object.entries(maps).map(([name, map]) => [
                name,
                globalThis.structuredClone([...map]),
              ])
            );
            try {
              return await work();
            } catch (error) {
              for (const [name, rows] of before) {
                maps[name].clear();
                for (const [id, row] of rows) maps[name].set(id, row);
              }
              throw error;
            }
          },
          async endSession() {
            operations.push({ operation: 'endSession' });
          },
        };
      },
    };
  }
  return db;
}

describe('mongo-store CRUD', () => {
  /** @type {Awaited<ReturnType<typeof createMongoStore>>} */
  let store;

  before(async () => {
    store = revisionAwareStore(await createMongoStore({ db: memoryDb() }));
  });

  it('put/get/library/delete; includePhoto=false omite data:image', async () => {
    let session = createSession();
    session = { ...session, roomName: 'Cozinha Atlas', basicDescription: 'Casa Silva' };
    session = recordTripleMeasure(session, 'wall_1_length', 3100, 3100, 3100).session;
    const withPhoto = addWidePhoto(session, { dataUrl: TINY_PNG, fileName: 'foto.png' });
    assert.equal(withPhoto.ok, true);
    session = withPhoto.session;

    const put = await store.putSession(
      { ...buildSessionFile(session, { includePhoto: true }), expectedServerRevision: 0 },
      {
        libraryMeta: {
          title: 'Cozinha Atlas',
          projectId: 'proj_silva_casa',
          projectName: 'Casa Silva',
        },
      }
    );
    assert.equal(put.ok, true, put.error);
    assert.equal(put.id, session.id);

    const library = await store.readLibrary();
    assert.equal(library.entries.length, 1);
    assert.equal(library.entries[0].title, 'Cozinha Atlas');
    assert.equal(library.entries[0].projectId, 'proj_silva_casa');
    assert.equal(library.entries[0].hasPhoto, true);

    const withMedia = await store.getSession(session.id, { includePhoto: true });
    assert.equal(withMedia.ok, true);
    assert.match(JSON.stringify(withMedia.envelope), /data:image/);
    assert.equal(withMedia.envelope.session.measures.wall_1_length.asBuiltMm, 3100);

    const stripped = await store.getSession(session.id, { includePhoto: false });
    assert.equal(stripped.ok, true);
    assert.doesNotMatch(JSON.stringify(stripped.envelope), /data:image/);

    const del = await store.deleteSession(session.id);
    assert.equal(del.ok, true);
    const deleted = await store.getSession(session.id);
    assert.equal(deleted.ok, false);
    assert.equal(deleted.status, 410);
    assert.equal(deleted.code, 'SESSION_DELETED');
    const missing = await store.getSession('sess_never_existed_0000');
    assert.equal(missing.ok, false);
    assert.equal(missing.status, 404);
    const empty = await store.readLibrary();
    assert.equal(empty.entries.length, 0);
  });

  it('put sem bytes (keepPhotoMeta) não apaga mídia; exclusão no meta remove do Atlas', async () => {
    let session = createSession();
    session = { ...session, roomName: 'Anotacao Atlas' };
    const a = addWidePhoto(session, { dataUrl: TINY_PNG, fileName: 'a.png' });
    assert.equal(a.ok, true);
    session = a.session;
    const b = addWidePhoto(session, { dataUrl: TINY_PNG_B, fileName: 'b.png (anotada)' });
    assert.equal(b.ok, true);
    session = b.session;
    const ids = session.widePhotos.map((p) => p.id);
    assert.equal(ids.length, 2);

    const first = await store.putSession(buildSessionFile(session, { includePhoto: true }));
    assert.equal(first.ok, true, first.error);
    const full = await store.getSession(session.id, { includePhoto: true });
    assert.equal(full.envelope.session.widePhotos.length, 2);
    assert.equal(
      full.envelope.session.widePhotos.some((p) => /anotada/.test(p.fileName)),
      true
    );

    const metaOnly = buildSessionFile(session, { includePhoto: false, keepPhotoMeta: true });
    assert.doesNotMatch(JSON.stringify(metaOnly.session.widePhotos), /data:image/);
    assert.equal(metaOnly.session.widePhotos.length, 2);
    const kept = await store.putSession(metaOnly);
    assert.equal(kept.ok, true, kept.error);
    const still = await store.getSession(session.id, { includePhoto: true });
    assert.equal(still.envelope.session.widePhotos.length, 2);
    assert.match(still.envelope.session.widePhotos[0].dataUrl, /^data:image/);

    session = { ...session, widePhotos: session.widePhotos.filter((p) => p.id === ids[0]) };
    const afterDelete = await store.putSession(
      buildSessionFile(session, { includePhoto: false, keepPhotoMeta: true })
    );
    assert.equal(afterDelete.ok, true, afterDelete.error);
    const one = await store.getSession(session.id, { includePhoto: true });
    assert.equal(one.envelope.session.widePhotos.length, 1);
    assert.equal(one.envelope.session.widePhotos[0].id, ids[0]);

    const quotaEmpty = buildSessionFile(session, { includePhoto: false, keepPhotoMeta: true });
    quotaEmpty.session.widePhotos = [];
    quotaEmpty.session.clarifiedPhotos = [];
    const quotaPut = await store.putSession(quotaEmpty);
    assert.equal(quotaPut.ok, true, quotaPut.error);
    const afterQuota = await store.getSession(session.id, { includePhoto: true });
    assert.equal(afterQuota.envelope.session.widePhotos.length, 1);
    assert.equal(afterQuota.envelope.session.widePhotos[0].id, ids[0]);

    const wipe = await store.putSession(quotaEmpty, { pruneMedia: true });
    assert.equal(wipe.ok, true, wipe.error);
    const emptyMedia = await store.getSession(session.id, { includePhoto: true });
    assert.equal(emptyMedia.envelope.session.widePhotos.length, 0);
  });

  it('put subsequente preserva projectId anterior se libraryMeta omitido (paridade com sync-store)', async () => {
    let session = createSession();
    session = { ...session, roomName: 'Sala Atlas' };
    const first = await store.putSession(buildSessionFile(session), {
      libraryMeta: { title: 'Sala Atlas', projectId: 'proj_keep', projectName: 'Obra Keep' },
    });
    assert.equal(first.ok, true, first.error);
    session = recordTripleMeasure(session, 'wall_1_length', 4000, 4000, 4000).session;
    const again = await store.putSession({
      ...buildSessionFile(session),
      expectedServerRevision: 1,
    });
    assert.equal(again.ok, true, again.error);
    const library = await store.readLibrary();
    const entry = library.entries.find((e) => e.id === session.id);
    assert.equal(entry.projectId, 'proj_keep');
    assert.equal(entry.projectName, 'Obra Keep');
    const projects = await store.db.collection('projects').find({}).toArray();
    const kept = projects.find((p) => p._id === 'proj_keep');
    assert.ok(kept);
    assert.equal(kept.roomCount, 1);
  });

  it('excluir um cômodo mantém a obra e o cômodo irmão', async () => {
    const db = memoryDb({ transactional: true });
    const store = revisionAwareStore(await createMongoStore({ db }));
    const kitchen = { ...createSession(), roomName: 'Cozinha' };
    const living = { ...createSession(), roomName: 'Sala' };
    const first = await store.putSession(buildSessionFile(kitchen), {
      libraryMeta: { title: 'Cozinha', projectId: 'proj_casa', projectName: 'Casa Silva' },
    });
    assert.equal(first.ok, true, first.error);
    const second = await store.putSession(buildSessionFile(living), {
      libraryMeta: { title: 'Sala', projectId: 'proj_casa', projectName: 'Casa Silva' },
    });
    assert.equal(second.ok, true, second.error);
    const del = await store.deleteSession(kitchen.id);
    assert.equal(del.ok, true);
    const lib = await store.readLibrary();
    assert.deepEqual(
      lib.entries.map((e) => e.id),
      [living.id]
    );
    assert.equal(lib.entries[0].projectId, 'proj_casa');
    const project = await store.db.collection('projects').findOne({ _id: 'proj_casa' });
    assert.equal(project.name, 'Casa Silva');
    assert.equal(project.roomCount, 1);
    await store.deleteSession(living.id);
    const empty = await store.db.collection('projects').findOne({ _id: 'proj_casa' });
    assert.equal(empty.roomCount, 0);
    assert.deepEqual(empty.rooms, []);
    assert.equal(empty.name, 'Casa Silva');
  });

  it('trocar de obra reconstrói o projeto antigo e o novo', async () => {
    let session = createSession();
    session = { ...session, roomName: 'Mudou de obra' };
    await store.putSession(buildSessionFile(session), {
      libraryMeta: { title: 'A', projectId: 'proj_old_room', projectName: 'Obra Velha' },
    });
    const moved = await store.putSession(buildSessionFile(session), {
      libraryMeta: { title: 'A', projectId: 'proj_new_room', projectName: 'Obra Nova' },
    });
    assert.equal(moved.ok, true, moved.error);
    const oldDoc = await store.db.collection('projects').findOne({ _id: 'proj_old_room' });
    const newDoc = await store.db.collection('projects').findOne({ _id: 'proj_new_room' });
    assert.equal(oldDoc.roomCount, 0);
    assert.deepEqual(oldDoc.rooms, []);
    assert.equal(oldDoc.name, 'Obra Velha');
    assert.equal(newDoc.roomCount, 1);
    assert.equal(newDoc.name, 'Obra Nova');
  });

  it('snapshots e catálogo de perfis custom persistem no store', async () => {
    let session = createSession();
    session = { ...session, roomName: 'Snap Atlas' };
    session = recordTripleMeasure(session, 'wall_1_length', 2000, 2000, 2000).session;
    const snap = {
      id: 'snap_1234567890_abcde',
      savedAt: new Date().toISOString(),
      title: 'Snap Atlas',
      sessionId: session.id,
      reason: 'manual',
      description: 'Snapshot manual',
      measureCount: 1,
      session: { ...session, widePhotos: [], widePhotoDataUrl: null },
    };
    const putSnap = await store.putSnapshot(snap);
    assert.equal(putSnap.ok, true, putSnap.error);
    const listed = await store.listSnapshots();
    assert.equal(listed.length, 1);
    assert.equal(listed[0].id, snap.id);
    assert.equal(listed[0].session.measures.wall_1_length.asBuiltMm, 2000);

    const cat = await store.putCatalog({
      items: [
        {
          id: 'custom:atlas_kitchen',
          label: 'Cozinha Atlas',
          modules: ['core', 'door'],
          updatedAt: '2026-09-05T12:00:00.000Z',
        },
      ],
    });
    assert.equal(cat.ok, true);
    assert.equal(
      cat.items.some((p) => p.id === 'custom:atlas_kitchen'),
      true
    );
    const again = await store.putCatalog({
      items: [
        {
          id: 'custom:atlas_bath',
          label: 'Banho Atlas',
          modules: ['core'],
          updatedAt: '2026-09-05T13:00:00.000Z',
        },
      ],
    });
    assert.ok(again.items.some((p) => p.id === 'custom:atlas_kitchen'));
    assert.ok(again.items.some((p) => p.id === 'custom:atlas_bath'));
    const del = await store.deleteSnapshot(snap.id);
    assert.equal(del.ok, true);
    assert.equal((await store.listSnapshots()).length, 0);
  });
});

describe('mongo-store atomicidade e metadados', () => {
  it('ASB-24-03: exclusão de foto cotada sobrevive à mesclagem e o tipo do asset é imutável', async () => {
    const store = await createMongoStore({ db: memoryDb() });
    const session = createSession();
    const bytes = Buffer.from(TINY_PNG.split(',')[1], 'base64');
    const createdAt = '2026-12-01T00:00:00.000Z';
    const asset = {
      id: 'asset_regression',
      photoId: 'photo_regression',
      kind: 'original',
      mime: 'image/png',
      width: 1,
      height: 1,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      byteLength: bytes.length,
      createdAt,
    };
    assert.equal(
      (await store.putMeasurementAsset(session.id, asset.id, { ...asset, dataUrl: TINY_PNG })).ok,
      true
    );
    const conflicting = await store.putMeasurementAsset(session.id, asset.id, {
      ...asset,
      dataUrl: TINY_PNG,
      kind: 'imagine',
      generation: {
        provider: 'xai',
        requestId: 'request_regression',
        sourceAssetId: 'source_regression',
        sourceSha256: asset.sha256,
        modelRequested: 'mock',
      },
    });
    assert.equal(conflicting.status, 409);
    const photo = {
      id: asset.photoId,
      ownerStepId: 'wall_1_length',
      originalAssetId: asset.id,
      activeBaseId: asset.id,
      baseIds: [asset.id],
      caption: '',
      createdAt,
      version: nextPhotoVersion(null, 'writer', 'add_photo'),
      deleted: false,
    };
    const envelope = buildSessionFile({
      ...session,
      measurementPhotos: { [photo.id]: photo },
      measurementPhotoAssets: { [asset.id]: asset },
    });
    assert.equal((await store.putSession({ ...envelope, expectedServerRevision: 0 })).ok, true);
    const deleted = await store.putSession(
      { ...envelope, expectedServerRevision: 1 },
      { mediaSyncMode: 'merge', deletedMedia: [{ id: asset.id, kind: 'measurementOriginal' }] }
    );
    assert.equal(deleted.ok, true);
    const loaded = await store.getSession(session.id);
    assert.equal(loaded.envelope.session.measurementPhotos[photo.id], undefined);
    assert.equal(loaded.envelope.session.measurementPhotoAssets[asset.id], undefined);
    assert.deepEqual(deleted.measurementMediaAvailability, {});
  });
  it('falha de mídia desfaz sessão, fotos e resumo da obra', async () => {
    const db = memoryDb({ transactional: true });
    const store = revisionAwareStore(await createMongoStore({ db }));
    const session = addWidePhoto(
      { ...createSession(), roomName: 'Teste atômico' },
      { dataUrl: TINY_PNG, fileName: 'foto.png' }
    ).session;
    db.failNext('media', 'replaceOne');
    await assert.rejects(
      store.putSession(buildSessionFile(session, { includePhoto: true }), {
        libraryMeta: { projectId: 'proj_atomic', projectName: 'Atomicidade' },
      }),
      /injected Mongo failure/
    );
    assert.equal(db.maps.sessions.size, 0);
    assert.equal(db.maps.media.size, 0);
    assert.equal(db.maps.projects.size, 0);
    assert.ok(db.operations.filter((item) => item.name).every((item) => item.hasSession));
    assert.equal(db.operations.at(-1).operation, 'endSession');
  });

  it('falha ao excluir cômodo restaura imagens removidas dentro da transação', async () => {
    const db = memoryDb({ transactional: true });
    const store = revisionAwareStore(await createMongoStore({ db }));
    const session = addWidePhoto(createSession(), {
      dataUrl: TINY_PNG,
      fileName: 'foto.png',
    }).session;
    await store.putSession(buildSessionFile(session, { includePhoto: true }));
    db.failNext('sessions', 'deleteOne');
    await assert.rejects(store.deleteSession(session.id), /injected Mongo failure/);
    const read = await store.getSession(session.id, { includePhoto: true });
    assert.equal(read.ok, true);
    assert.equal(read.envelope.session.widePhotos[0].dataUrl, TINY_PNG);
  });

  it('writeLibrary preserva obra omitida e data de criação do resumo', async () => {
    const db = memoryDb({ transactional: true });
    const store = revisionAwareStore(await createMongoStore({ db }));
    const session = createSession();
    await store.putSession(buildSessionFile(session), {
      libraryMeta: { projectId: 'proj_metadata', projectName: 'Obra' },
    });
    const createdAt = new Date('2020-01-01T00:00:00.000Z');
    db.maps.projects.get('proj_metadata').createdAt = createdAt;
    await store.writeLibrary({ entries: [{ id: session.id, title: 'Nome novo' }] });
    const entry = (await store.readLibrary()).entries[0];
    assert.equal(entry.projectId, 'proj_metadata');
    assert.equal(entry.title, 'Nome novo');
    assert.equal(
      db.maps.projects.get('proj_metadata').createdAt.toISOString(),
      createdAt.toISOString()
    );
  });

  it('X13: writeLibrary com revisão corrente incrementa serverRevision e grava título', async () => {
    const db = memoryDb({ transactional: true });
    const store = await createMongoStore({ db });
    const session = createSession();
    const put = await store.putSession(
      { ...buildSessionFile(session), expectedServerRevision: 0 },
      { libraryMeta: { title: 'Título N', projectId: 'proj_x13_ok', projectName: 'Obra' } }
    );
    assert.equal(put.ok, true, put.error);
    assert.equal(put.serverRevision, 1);
    await store.writeLibrary({
      entries: [{ id: session.id, title: 'Nome novo', expectedServerRevision: 1 }],
    });
    const lib = await store.readLibrary();
    assert.equal(lib.entries[0].title, 'Nome novo');
    assert.equal(lib.entries[0].serverRevision, 2);
    const got = await store.getSession(session.id);
    assert.equal(got.envelope.serverRevision, 2);
    assert.equal(got.envelope.session.id, session.id);
  });

  it('X13: rename obsoleto conflita com PUT que avançou serverRevision', async () => {
    const db = memoryDb({ transactional: true });
    const store = await createMongoStore({ db });
    const session = createSession();
    session.roomName = 'Cozinha';
    const first = await store.putSession(
      { ...buildSessionFile(session), expectedServerRevision: 0 },
      { libraryMeta: { title: 'Título N', projectId: 'proj_x13', projectName: 'Obra' } }
    );
    assert.equal(first.ok, true, first.error);
    assert.equal(first.serverRevision, 1);

    const measured = recordTripleMeasure(session, 'wall_1_length', 3100, 3100, 3100).session;
    const second = await store.putSession(
      { ...buildSessionFile(measured), expectedServerRevision: 1 },
      { libraryMeta: { projectId: 'proj_x13', projectName: 'Obra' } }
    );
    assert.equal(second.ok, true, second.error);
    assert.equal(second.serverRevision, 2);

    await assert.rejects(
      store.writeLibrary({
        entries: [{ id: session.id, title: 'Título stale', expectedServerRevision: 1 }],
      }),
      (err) => err && err.code === 'VERSION_CONFLICT'
    );

    const got = await store.getSession(session.id);
    assert.equal(got.ok, true);
    assert.equal(got.envelope.serverRevision, 2);
    assert.equal(got.envelope.session.measures.wall_1_length.asBuiltMm, 3100);
    const lib = await store.readLibrary();
    assert.equal(lib.entries[0].title, 'Título N');
    assert.notEqual(lib.entries[0].title, 'Título stale');
  });

  it('exclusão pontual da última foto mantém imagens remotas que não estavam no aparelho', async () => {
    const db = memoryDb({ transactional: true });
    const store = revisionAwareStore(await createMongoStore({ db }));
    let session = addWidePhoto(createSession(), { dataUrl: TINY_PNG, fileName: 'A.png' }).session;
    session = addWidePhoto(session, { dataUrl: TINY_PNG_B, fileName: 'B.png' }).session;
    await store.putSession(buildSessionFile(session, { includePhoto: true }));
    const incoming = buildSessionFile(
      { ...session, widePhotos: [], widePhotoDataUrl: null },
      { keepPhotoMeta: true }
    );
    await store.putSession(incoming, {
      mediaSyncMode: 'merge',
      deletedMedia: [{ kind: 'wide', id: session.widePhotos[0].id }],
    });
    const result = await store.getSession(session.id, { includePhoto: true });
    assert.deepEqual(
      result.envelope.session.widePhotos.map((photo) => photo.id),
      [session.widePhotos[1].id]
    );
    assert.equal(db.maps.media.size, 1);
    await store.putSession(incoming, {
      mediaSyncMode: 'merge',
      deletedMedia: [{ kind: 'wide', id: session.widePhotos[1].id }],
    });
    assert.equal(
      (await store.getSession(session.id, { includePhoto: true })).envelope.session.widePhotos
        .length,
      0
    );
    assert.equal(db.maps.media.size, 0);
  });

  it('resumo da obra recua createdAt quando entra um cômodo mais antigo', async () => {
    const db = memoryDb({ transactional: true });
    const store = revisionAwareStore(await createMongoStore({ db }));
    const newer = {
      ...createSession(),
      createdAt: '2026-01-01T00:00:00.000Z',
      roomName: 'Novo',
    };
    const older = {
      ...createSession(),
      createdAt: '2024-01-01T00:00:00.000Z',
      roomName: 'Antigo',
    };
    await store.putSession(buildSessionFile(newer), {
      libraryMeta: { projectId: 'proj_created_order', projectName: 'Obra' },
    });
    await store.putSession(buildSessionFile(older), {
      libraryMeta: { projectId: 'proj_created_order', projectName: 'Obra' },
    });
    const project = await store.db.collection('projects').findOne({ _id: 'proj_created_order' });
    assert.equal(project.createdAt.toISOString(), '2024-01-01T00:00:00.000Z');
    assert.equal(project.roomCount, 2);
  });

  it('PUT remove chunks cujo assetId não está mais no media', async () => {
    const db = memoryDb();
    const target = revisionAwareStore(await createMongoStore({ db }));
    const session = createSession();
    session.roomName = 'Chunks';
    assert.equal(
      (await target.putSession({ ...buildSessionFile(session), expectedServerRevision: 0 })).ok,
      true
    );
    db.maps.mediaChunks.set('orphan-chunk', {
      _id: 'orphan-chunk',
      sessionId: session.id,
      assetId: 'missing-asset',
      seq: 0,
      payload: Buffer.from('x'),
    });
    assert.equal(
      (await target.putSession({ ...buildSessionFile(session), expectedServerRevision: 1 })).ok,
      true
    );
    assert.equal(db.maps.mediaChunks.has('orphan-chunk'), false);
  });
});

it('exclusão de foto persiste no servidor e um cliente antigo não a ressuscita', async () => {
  const target = await createMongoStore({ db: memoryDb() });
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

it('AUD-06: recusa mutações em MongoDB standalone e reconcilia exclusão parcial preexistente', async () => {
  // 1. Standalone topology (hello sem setName / isdbgrid) recusa mutação antes de gravar qualquer documento
  const standaloneDb = memoryDb();
  standaloneDb.command = async () => ({
    ok: 1,
    ismaster: true,
    logicalSessionTimeoutMinutes: 30,
  });
  const standaloneClient = {
    startSession() {
      return {
        async withTransaction(fn) {
          return fn({ session: {} });
        },
        async endSession() {},
      };
    },
  };
  const standaloneStore = await createMongoStore({ db: standaloneDb, client: standaloneClient });
  const s1 = { ...createSession(), roomName: 'Standalone Recusado' };
  await assert.rejects(
    () => standaloneStore.putSession({ ...buildSessionFile(s1), expectedServerRevision: 0 }),
    (err) => err?.code === 'MONGO_TRANSACTIONS_UNSUPPORTED' && err?.status === 503
  );
  assert.equal(standaloneDb.maps.sessions.size, 0);

  // 2. Instalação com exclusão parcial anterior (tombstone gravado + corpo/mídia/projeto remanescentes):
  // readLibrary omite o ID tombstoned e repetir deleteSession limpa os remanescentes integralmente.
  const rsDb = memoryDb({ transactional: true });
  rsDb.command = async () => ({
    ok: 1,
    setName: 'rs0',
    logicalSessionTimeoutMinutes: 30,
  });
  const rsStore = await createMongoStore({ db: rsDb });
  const partialRoom = addWidePhoto(
    { ...createSession(), id: 'sess_partial_del_01', roomName: 'Quarto Parcial' },
    { dataUrl: TINY_PNG, fileName: 'q.png' }
  ).session;
  assert.equal(
    (
      await rsStore.putSession(
        { ...buildSessionFile(partialRoom, { includePhoto: true }), expectedServerRevision: 0 },
        { libraryMeta: { projectId: 'proj_partial_01', projectName: 'Obra Parcial' } }
      )
    ).ok,
    true
  );

  // Simula falha parcial antiga: tombstone presente enquanto sessions/media/projects continuaram gravados
  await rsDb
    .collection('sessionTombstones')
    .replaceOne(
      { _id: partialRoom.id },
      { _id: partialRoom.id, deletedAt: new Date(), deletionRevision: 2, operationId: 'op_legacy' },
      { upsert: true }
    );

  // readLibrary e getSession já convergem (cômodo não aparece na lista e retorna 410 no GET)
  const libBeforeRepeat = await rsStore.readLibrary();
  assert.equal(
    libBeforeRepeat.entries.some((e) => e.id === partialRoom.id),
    false
  );
  assert.equal((await rsStore.getSession(partialRoom.id)).status, 410);

  // Repetir deleteSession reconcilia todos os remanescentes em sessions, media e projects
  const delRepeat = await rsStore.deleteSession(partialRoom.id);
  assert.equal(delRepeat.ok, true);
  assert.equal(rsDb.maps.sessions.has(partialRoom.id), false);
  assert.equal(
    [...rsDb.maps.media.values()].some((m) => m.sessionId === partialRoom.id),
    false
  );
  const rebuiltProj = await rsDb.collection('projects').findOne({ _id: 'proj_partial_01' });
  assert.equal(rebuiltProj.roomCount, 0);
});
