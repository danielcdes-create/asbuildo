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

function matchFilter(filter, doc) {
  if (!filter || Object.keys(filter).length === 0) return true;
  if (filter._id && typeof filter._id === 'object' && filter._id.$nin) {
    return !filter._id.$nin.includes(doc._id);
  }
  if (filter._id !== undefined) return doc._id === filter._id;
  if (filter.sessionId !== undefined) return doc.sessionId === filter.sessionId;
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
  };
  function collection(name) {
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
});
