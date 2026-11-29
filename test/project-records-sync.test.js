import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  createSession,
  recordTripleMeasure,
  SESSION_SCHEMA_VERSION,
} from '../js/domain/session.js';
import {
  addSurveyProject,
  archiveSurveyProject,
  completeSurveyProject,
  listSurveyProjects,
  projectMeasureId,
} from '../js/domain/surveyProjects.js';
import { buildSessionFile, parseSessionFile } from '../js/domain/sessionFile.js';
import {
  checkSyncSessionSchema,
  joinSessionFromMongo,
  libraryEntryFromSessionDoc,
  splitSessionForMongo,
} from '../scripts/mongo-documents.mjs';
import { createMongoStore } from '../scripts/mongo-store.mjs';
import { createSyncStore } from '../scripts/sync-store.mjs';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { MONGO_SCHEMA_REVISION, VALIDATORS } from '../scripts/ensure-mongo.mjs';

function projectFixture() {
  let session = { ...createSession(), roomName: 'Suíte', workId: 'obra_2304', workName: '2304' };
  session = addSurveyProject(session, { name: 'Parede da suíte', kind: 'wall' });
  const projectId = session.activeProjectId;
  session = recordTripleMeasure(
    session,
    projectMeasureId(projectId, 'width_bottom'),
    1250,
    1251,
    1250
  ).session;
  session = completeSurveyProject(session);
  session = addSurveyProject(session, { name: 'Cortina arquivada', kind: 'curtain' });
  const archivedId = session.activeProjectId;
  session = archiveSurveyProject(session, archivedId);
  return { session, projectId, archivedId };
}

const lifecycle = (session) =>
  listSurveyProjects(session, { includeArchived: true }).map((project) => ({
    id: project.id,
    name: project.name,
    status: project.status,
    archived: project.archived,
    startedAt: project.startedAt,
    completedAt: project.completedAt,
    statusUpdatedAt: project.statusUpdatedAt,
    completionSignature: project.completionSignature,
  }));

const acknowledged = (result) => {
  const { exportedAt: _exportedAt, ...envelope } = result.envelope;
  return { ...result, envelope };
};

describe('project lifecycle through sync and Mongo without external connections', () => {
  it('Mongo body and summary count only real projects and keep lifecycle through split/join', () => {
    const empty = { ...createSession(), roomName: 'Novo cômodo', workName: '2304' };
    const emptySplit = splitSessionForMongo(empty);
    assert.equal(emptySplit.sessionDoc.surveyProjectCount, 0);
    assert.deepEqual(emptySplit.sessionDoc.surveyProjects, []);
    assert.equal(emptySplit.sessionDoc.body.surveyProjects[0].id, 'whole');
    const { session, projectId, archivedId } = projectFixture();
    const split = splitSessionForMongo(session);
    assert.equal(split.sessionDoc.schemaVersion, SESSION_SCHEMA_VERSION);
    assert.equal(split.sessionDoc.surveyProjectCount, 1);
    assert.deepEqual(
      split.sessionDoc.surveyProjects.map((project) => project.id),
      [projectId, archivedId]
    );
    const joined = joinSessionFromMongo(split.sessionDoc, split.media);
    assert.deepEqual(lifecycle(joined), lifecycle(session));
    assert.deepEqual(joined.measures, session.measures);
    const { body: _body, ...header } = split.sessionDoc;
    header.surveyProjectCount = 99;
    const entry = libraryEntryFromSessionDoc(header);
    assert.equal(entry.surveyProjectCount, 1);
    assert.equal(
      entry.surveyProjects.find((project) => project.id === projectId).status,
      'completed'
    );
    assert.equal(entry.surveyProjects.find((project) => project.id === archivedId).archived, true);
  });

  it('legacy files migrate locally while incompatible sync envelopes are rejected', () => {
    const { session } = projectFixture();
    const current = buildSessionFile(session);
    assert.equal(checkSyncSessionSchema(current), null);
    for (const version of [SESSION_SCHEMA_VERSION - 1, SESSION_SCHEMA_VERSION + 1, undefined]) {
      const incoming = globalThis.structuredClone(current);
      incoming.sessionSchemaVersion = version;
      incoming.session.sessionSchemaVersion = version;
      const result = checkSyncSessionSchema(incoming);
      assert.equal(result.status, 409);
      assert.equal(result.code, 'CLIENT_UPGRADE_REQUIRED');
    }
    const legacy = globalThis.structuredClone(current);
    legacy.sessionSchemaVersion = legacy.session.sessionSchemaVersion = 9;
    const migrated = parseSessionFile(legacy);
    assert.equal(migrated.ok, true);
    assert.equal(migrated.session.sessionSchemaVersion, SESSION_SCHEMA_VERSION);
    assert.deepEqual(lifecycle(migrated.session), lifecycle(session));
    assert.equal(checkSyncSessionSchema(buildSessionFile(migrated.session)), null);
  });

  it('disk and memory Mongo stores refuse old/future writes without changing acknowledged evidence', async () => {
    const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'asbuildo-project-lifecycle-'));
    const db = memoryDb();
    try {
      const targets = [createSyncStore(temporary), await createMongoStore({ db })];
      for (const store of targets) {
        const { session } = projectFixture();
        const current = { ...buildSessionFile(session), expectedServerRevision: 0 };
        const first = await store.putSession(current);
        assert.equal(first.ok, true, first.error);
        assert.equal(first.entry.surveyProjectCount, 1);
        const before = await store.getSession(session.id, { includePhoto: true });
        assert.equal(before.ok, true, before.error);
        assert.deepEqual(lifecycle(before.envelope.session), lifecycle(session));
        const savedEvidence = () =>
          store === targets[0]
            ? fs.readFile(path.join(temporary, 'sessions', `${session.id}.json`), 'utf8')
            : Promise.resolve(
                JSON.stringify([...db.maps].map(([name, rows]) => [name, [...rows]]))
              );
        const beforeBytes = await savedEvidence();
        const library = await store.readLibrary();
        assert.equal(
          library.entries.find((entry) => entry.id === session.id).surveyProjectCount,
          1
        );
        for (const version of [9, SESSION_SCHEMA_VERSION + 1]) {
          const incompatible = globalThis.structuredClone(current);
          incompatible.expectedServerRevision = first.serverRevision;
          incompatible.sessionSchemaVersion = incompatible.session.sessionSchemaVersion = version;
          incompatible.session.roomName = 'Este nome não deve substituir Suíte';
          incompatible.session.surveyProjects = [];
          incompatible.session.measures = {};
          const result = await store.putSession(incompatible);
          assert.equal(result.ok, false);
          assert.equal(result.status, 409);
          assert.equal(result.code, 'CLIENT_UPGRADE_REQUIRED');
          assert.deepEqual(
            acknowledged(await store.getSession(session.id, { includePhoto: true })),
            acknowledged(before)
          );
          assert.equal(await savedEvidence(), beforeBytes);
        }
      }
    } finally {
      await removeTemporary(temporary);
    }
  });

  it('Mongo library reads legacy bodies without writes and retains completed summary without loading new bodies', async () => {
    const db = memoryDb();
    const store = await createMongoStore({ db });
    const { session, projectId } = projectFixture();
    const current = splitSessionForMongo(session).sessionDoc;
    db.maps.get('sessions').set(current._id, current);
    await store.readLibrary();
    assert.equal(db.calls.filter((call) => call === 'sessions.findOne').length, 0);
    const legacy = globalThis.structuredClone(current);
    delete legacy.surveyProjects;
    legacy.surveyProjectCount = 99;
    db.maps.get('sessions').set(legacy._id, legacy);
    db.calls.length = 0;
    const before = JSON.stringify([...db.maps.get('sessions')]);
    const library = await store.readLibrary();
    assert.equal(library.entries[0].surveyProjectCount, 1);
    assert.equal(
      library.entries[0].surveyProjects.find((project) => project.id === projectId).status,
      'completed'
    );
    assert.deepEqual(db.calls, ['sessions.find', 'sessionTombstones.find', 'sessions.findOne']);
    assert.equal(JSON.stringify([...db.maps.get('sessions')]), before);
  });

  it('a current client cannot downgrade a stored future session in either store', async () => {
    const temporary = await fs.mkdtemp(
      path.join(os.tmpdir(), 'asbuildo-project-lifecycle-future-')
    );
    const db = memoryDb();
    try {
      const { session } = projectFixture();
      const incoming = { ...buildSessionFile(session), expectedServerRevision: 1 };
      const document = splitSessionForMongo(session).sessionDoc;
      document.schemaVersion = document.body.sessionSchemaVersion = SESSION_SCHEMA_VERSION + 1;
      document.serverRevision = 1;
      db.maps.get('sessions')?.set(document._id, document);
      const mongo = await createMongoStore({ db });
      db.maps.get('sessions').set(document._id, document);
      const beforeMongo = JSON.stringify(document);
      const rejectedMongo = await mongo.putSession(incoming);
      assert.equal(rejectedMongo.status, 409);
      assert.equal(rejectedMongo.code, 'CLIENT_UPGRADE_REQUIRED');
      assert.equal(JSON.stringify(db.maps.get('sessions').get(document._id)), beforeMongo);
      const disk = createSyncStore(temporary);
      await disk.readLibrary();
      const future = globalThis.structuredClone(incoming);
      future.sessionSchemaVersion = future.session.sessionSchemaVersion =
        SESSION_SCHEMA_VERSION + 1;
      future.serverRevision = 1;
      const filename = path.join(temporary, 'sessions', `${session.id}.json`);
      const beforeDisk = JSON.stringify(future);
      await fs.writeFile(filename, beforeDisk);
      const rejectedDisk = await disk.putSession(incoming);
      assert.equal(rejectedDisk.status, 409);
      assert.equal(rejectedDisk.code, 'CLIENT_UPGRADE_REQUIRED');
      assert.equal(await fs.readFile(filename, 'utf8'), beforeDisk);
    } finally {
      await removeTemporary(temporary);
    }
  });

  it('HTTP sync propagates upgrade errors and does not overwrite the stored project', async () => {
    const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'asbuildo-project-lifecycle-http-'));
    const store = createSyncStore(temporary);
    const token = 'synthetic-project-lifecycle-token';
    const server = createAsbuildoServer({ syncStore: store, syncToken: token });
    try {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const { session } = projectFixture();
      const endpoint = `http://127.0.0.1:${server.address().port}/api/sync/sessions/${session.id}`;
      const send = (body) =>
        fetch(endpoint, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'X-Asbuildo-Sync-Token': token },
          body: JSON.stringify(body),
        });
      const current = { ...buildSessionFile(session), expectedServerRevision: 0 };
      const accepted = await send(current);
      assert.equal(accepted.status, 200);
      const acknowledgement = await accepted.json();
      const before = await store.getSession(session.id);
      for (const version of [9, SESSION_SCHEMA_VERSION + 1]) {
        const incoming = globalThis.structuredClone(current);
        incoming.expectedServerRevision = acknowledgement.serverRevision;
        incoming.sessionSchemaVersion = incoming.session.sessionSchemaVersion = version;
        incoming.session.measures = {};
        const rejected = await send(incoming);
        assert.equal(rejected.status, 409);
        assert.equal((await rejected.json()).code, 'CLIENT_UPGRADE_REQUIRED');
        assert.deepEqual(acknowledged(await store.getSession(session.id)), acknowledged(before));
      }
    } finally {
      if (server.listening) {
        server.closeAllConnections?.();
        await new Promise((resolve) => server.close(resolve));
      }
      await removeTemporary(temporary);
    }
  });

  it('DDL validates optional lifecycle fields in body and lightweight summary', () => {
    assert.equal(MONGO_SCHEMA_REVISION, 7);
    const session = VALIDATORS.sessions.$jsonSchema;
    for (const projects of [
      session.properties.surveyProjects,
      session.properties.body.properties.surveyProjects,
    ]) {
      assert.deepEqual(projects.items.properties.status.enum, [
        'not_started',
        'started',
        'in_progress',
        'completed',
      ]);
      assert.equal(projects.items.required.includes('status'), false);
      assert.equal(projects.items.properties.completionSignature.bsonType, 'string');
    }
    assert.equal(session.required.includes('surveyProjects'), false);
  });
});

async function removeTemporary(directory) {
  const resolved = path.resolve(directory);
  assert.ok(resolved.startsWith(path.resolve(os.tmpdir()) + path.sep));
  assert.ok(path.basename(resolved).startsWith('asbuildo-project-lifecycle-'));
  await fs.rm(resolved, { recursive: true, force: true });
}

function memoryDb() {
  const maps = new Map(),
    calls = [];
  const matches = (row, filter = {}) =>
    Object.entries(filter).every(([key, expected]) => {
      if (expected && typeof expected === 'object') {
        if ('$exists' in expected) return (row[key] !== undefined) === expected.$exists;
        if ('$in' in expected) return expected.$in.includes(row[key]);
        if ('$nin' in expected) return !expected.$nin.includes(row[key]);
        if ('$type' in expected) return typeof row[key] === expected.$type;
      }
      return row[key] === expected;
    });
  return {
    maps,
    calls,
    collection(name) {
      if (!maps.has(name)) maps.set(name, new Map());
      const rows = maps.get(name);
      return {
        find(filter = {}, options = {}) {
          calls.push(`${name}.find`);
          let result = [...rows.values()].filter((row) => matches(row, filter));
          if (options.projection?.body === 0)
            result = result.map(({ body: _body, ...header }) => header);
          const cursor = {
            sort: () => cursor,
            toArray: async () => result,
          };
          return cursor;
        },
        async findOne(filter) {
          calls.push(`${name}.findOne`);
          return [...rows.values()].find((row) => matches(row, filter)) || null;
        },
        async replaceOne(filter, row, options = {}) {
          calls.push(`${name}.replaceOne`);
          const existing = [...rows.values()].find((value) => matches(value, filter));
          if (!existing && !options.upsert) return { matchedCount: 0 };
          rows.set(row._id, globalThis.structuredClone(row));
          return { matchedCount: existing ? 1 : 0, upsertedCount: existing ? 0 : 1 };
        },
        async updateOne(filter, update, options = {}) {
          calls.push(`${name}.updateOne`);
          const existing = [...rows.values()].find((row) => matches(row, filter));
          const row = existing || (options.upsert ? { ...filter, ...update.$setOnInsert } : null);
          if (!row) return { matchedCount: 0 };
          Object.assign(row, update.$set || {});
          rows.set(row._id, row);
          return { matchedCount: 1 };
        },
        async deleteMany(filter) {
          calls.push(`${name}.deleteMany`);
          for (const [id, row] of rows) if (matches(row, filter)) rows.delete(id);
        },
      };
    },
  };
}
