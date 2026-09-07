/**
 * Store Mongo in-memory (mesma interface do sync-store em disco).
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, recordTripleMeasure, addWidePhoto } from '../js/domain/session.js';
import { buildSessionFile } from '../js/domain/sessionFile.js';
import { createMongoStore } from '../scripts/mongo-store.mjs';

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
/** Outro 1×1 (pixel distinto) — addWidePhoto recusa dataUrl duplicada. */
const TINY_PNG_B =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP4z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function matchFilter(filter, doc) {
  if (!filter || Object.keys(filter).length === 0) return true;
  if (filter.sessionId !== undefined && doc.sessionId !== filter.sessionId) return false;
  if (filter._id && typeof filter._id === 'object' && filter._id.$nin) {
    if (filter._id.$nin.includes(doc._id)) return false;
  } else if (filter._id !== undefined) {
    if (doc._id !== filter._id) return false;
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

function memoryDb() {
  const maps = {
    sessions: new Map(),
    media: new Map(),
    projects: new Map(),
    snapshots: new Map(),
    catalog: new Map(),
  };
  function collection(name) {
    if (!maps[name]) maps[name] = new Map();
    const map = maps[name];
    return {
      find(filter = {}, opts = {}) {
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
          toArray: async () => rows,
        };
        return api;
      },
      async findOne(filter, opts = {}) {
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
      async replaceOne(_filter, doc) {
        map.set(doc._id, { ...doc });
        return { acknowledged: true };
      },
      async updateOne(filter, update) {
        const doc = [...map.values()].find((d) => matchFilter(filter, d));
        if (!doc) return { matchedCount: 0 };
        Object.assign(doc, update.$set || {});
        map.set(doc._id, doc);
        return { matchedCount: 1 };
      },
      async deleteOne(filter) {
        const doc = [...map.values()].find((d) => matchFilter(filter, d));
        if (!doc) return { deletedCount: 0 };
        map.delete(doc._id);
        return { deletedCount: 1 };
      },
      async deleteMany(filter) {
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
  return { collection };
}

describe('mongo-store CRUD', () => {
  /** @type {Awaited<ReturnType<typeof createMongoStore>>} */
  let store;

  before(async () => {
    store = await createMongoStore({ db: memoryDb() });
  });

  it('put/get/library/delete; includePhoto=false omite data:image', async () => {
    let session = createSession();
    session = { ...session, roomName: 'Cozinha Atlas', basicDescription: 'Casa Silva' };
    session = recordTripleMeasure(session, 'wall_1_length', 3100, 3100, 3100).session;
    const withPhoto = addWidePhoto(session, { dataUrl: TINY_PNG, fileName: 'foto.png' });
    assert.equal(withPhoto.ok, true);
    session = withPhoto.session;

    const put = await store.putSession(buildSessionFile(session, { includePhoto: true }), {
      libraryMeta: {
        title: 'Cozinha Atlas',
        projectId: 'proj_silva_casa',
        projectName: 'Casa Silva',
      },
    });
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
    const missing = await store.getSession(session.id);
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
    const again = await store.putSession(buildSessionFile(session));
    assert.equal(again.ok, true, again.error);
    const library = await store.readLibrary();
    const entry = library.entries.find((e) => e.id === session.id);
    assert.equal(entry.projectId, 'proj_keep');
    assert.equal(entry.projectName, 'Obra Keep');
    const projects = await store.db.collection('projects').find({}).toArray();
    assert.equal(projects.length, 1);
    assert.equal(projects[0]._id, 'proj_keep');
    assert.equal(projects[0].roomCount, 1);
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
    assert.equal(oldDoc, null);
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
